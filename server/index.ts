import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { marked } from 'marked';
import type { VoxPilotDatabase } from '../electron/db';
import { PostgresProjectDatabase } from './postgresDb';
import { runAiAssistant } from '../electron/ai';
import {
  analyzeDocumentsAndBuildPlan,
  extractTextFromBuffer,
} from '../electron/importer';
import { buildProjectExcelBuffer } from '../electron/exporter';
import { getPhaseLabel, getPhaseShortLabel } from '../shared/templates';
import { formatWebhookPayload } from '../shared/integrations';
import type {
  AiRequestInput,
  ApplyDocumentPlanInput,
  ApplyDocumentPlanResult,
  AppSettings,
  AuthUser,
  CreateDocInput,
  CreateProjectInput,
  CreateTaskInput,
  LiveSyncEvent,
  UpdateDocInput,
  UpdateProjectInput,
  UpdateTaskInput,
  UploadProjectFileInput,
  UserRole,
  WebhookPlatform,
} from '../shared/types';

function loadDotEnvIfPresent(): void {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignore .env read errors
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const MASK_PREFIX = '••••••••';

function maskApiKey(key: string): string {
  const clean = (key ?? '').trim();
  if (!clean) return '';
  if (clean.length <= 6) return MASK_PREFIX;
  return `${MASK_PREFIX}${clean.slice(-4)}`;
}

function isMaskedApiKey(value: unknown): boolean {
  return typeof value === 'string' && value.trim().startsWith(MASK_PREFIX);
}

function sanitizeSettingsForClient(settings: AppSettings): AppSettings {
  return {
    ...settings,
    geminiApiKey: maskApiKey(settings.geminiApiKey),
    openaiApiKey: maskApiKey(settings.openaiApiKey),
  };
}

function resolveTokenSecret(): string {
  const explicit = (process.env.PM_AUTH_SECRET || '').trim();
  if (explicit) return explicit;
  const entropy = (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SUPABASE_DB_URL ||
    `${os.hostname()}_${os.userInfo().username}`
  ).trim();
  return crypto.createHash('sha256').update(`${entropy}|project-hub-auth-v1`).digest('hex');
}

function signAuthToken(user: AuthUser): string {
  const secret = resolveTokenSecret();
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token: string | null): AuthUser | null {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const secret = resolveTokenSecret();
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as AuthUser & {
      exp?: number;
    };
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return {
      id: parsed.id,
      username: parsed.username,
      displayName: parsed.displayName,
      role: parsed.role,
      createdAt: parsed.createdAt ?? '',
    };
  } catch {
    return null;
  }
}

const MAX_BODY_BYTES = 35 * 1024 * 1024; // 35 MB (supports large Excel/PDF/SQLite restore)

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPrintableHtml(title: string, subtitle: string, bodyHtml: string): string {
  const safeTitle = escapeHtml(title);
  const safeSubtitle = escapeHtml(subtitle);
  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    @page { size: A4; margin: 18mm 16mm; }
    body { font-family: 'Segoe UI', 'Noto Sans Thai', sans-serif; color: #1e293b; line-height: 1.6; font-size: 13px; margin: 0; padding: 24px; background: #fff; }
    .header { background: linear-gradient(135deg, #4258E8, #3448D4); color: #fff; padding: 20px 24px; border-radius: 14px; margin-bottom: 22px; }
    .header h1 { margin: 0; font-size: 20px; border: none; color: #fff; padding: 0; }
    .header p { margin: 6px 0 0; font-size: 12px; opacity: 0.9; color: #e0e7ff; }
    h1 { font-size: 18px; color: #1e3a8a; border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; margin-top: 20px; }
    h2 { font-size: 15px; color: #1e3a8a; margin-top: 18px; }
    h3 { font-size: 13.5px; color: #4258E8; margin-top: 14px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
    th { background: #eff4ff; color: #1e3a8a; text-align: left; padding: 8px; border: 1px solid #cbd5e1; }
    td { padding: 7px 8px; border: 1px solid #e2e8f0; vertical-align: top; }
    code { background: #eef2ff; color: #2563eb; padding: 2px 5px; border-radius: 4px; font-family: Consolas, monospace; font-size: 11.5px; }
    pre { background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px; overflow-x: auto; }
    pre code { background: none; color: #334155; padding: 0; }
    blockquote { border-left: 4px solid #4258E8; background: #eff6ff; padding: 8px 14px; margin: 12px 0; border-radius: 0 8px 8px 0; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #f8faff; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 18px; font-weight: 800; color: #1e3a8a; margin-top: 4px; }
    .footer { margin-top: 28px; border-top: 1px solid #e2e8f0; padding-top: 10px; font-size: 11px; color: #94a3b8; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${safeTitle}</h1>
    <p>${safeSubtitle}</p>
  </div>
  ${bodyHtml}
  <div class="footer">
    <span>Generated by Project Management Web App</span>
    <span>${new Date().toISOString().slice(0, 16).replace('T', ' ')}</span>
  </div>
</body>
</html>`;
}

type VercelCompatibleRequest = IncomingMessage & { body?: unknown };

async function readRawBody(req: VercelCompatibleRequest): Promise<Buffer> {
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return Buffer.from(req.body, 'utf-8');
    return Buffer.from(JSON.stringify(req.body), 'utf-8');
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody<T>(req: VercelCompatibleRequest): Promise<T> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      const trimmed = req.body.trim();
      if (!trimmed) return {} as T;
      try {
        return JSON.parse(trimmed) as T;
      } catch {
        const err = new Error('Invalid JSON request body') as Error & { statusCode?: number };
        err.statusCode = 400;
        throw err;
      }
    }
    if (Buffer.isBuffer(req.body)) {
      const trimmed = req.body.toString('utf-8').trim();
      if (!trimmed) return {} as T;
      return JSON.parse(trimmed) as T;
    }
    if (req.body && typeof req.body === 'object') {
      return req.body as T;
    }
  }
  const buf = await readRawBody(req);
  const text = buf.toString('utf-8').trim();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    const err = new Error('Invalid JSON request body') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function resolveDefaultDbPath(): string {
  if (process.env.DB_PATH) return path.resolve(process.env.DB_PATH);
  const dataDir = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.resolve(process.cwd(), 'data');
  const targetPath = path.join(dataDir, 'project-management.sqlite');

  // If no web DB exists yet and user previously used the desktop app on this Windows PC, copy it seamlessly
  if (!fs.existsSync(targetPath) && !process.env.DATA_DIR && process.env.APPDATA) {
    const desktopCandidates = [
      path.join(process.env.APPDATA, 'Project Management', 'project-management.sqlite'),
      path.join(process.env.APPDATA, 'voxpilot-pm', 'project-management.sqlite'),
      path.join(process.env.APPDATA, 'voxpilot-pm', 'voxpilot.sqlite'),
    ];
    for (const candidate of desktopCandidates) {
      if (fs.existsSync(candidate)) {
        fs.mkdirSync(dataDir, { recursive: true });
        fs.copyFileSync(candidate, targetPath);
        break;
      }
    }
  }
  return targetPath;
}

export type AnyProjectDb = VoxPilotDatabase | PostgresProjectDatabase;
export type ServerDbEngine = 'postgres' | 'sqlite';

function isTeamAuthDb(db: AnyProjectDb): db is PostgresProjectDatabase {
  return typeof (db as PostgresProjectDatabase).listUsers === 'function';
}

export interface ApiRequestHandlerOptions {
  db: AnyProjectDb;
  dbEngine: ServerDbEngine;
  distDir?: string;
  sseClients?: Set<ServerResponse>;
  broadcastEvent?: (ev: LiveSyncEvent) => void;
  getShareInfo?: () => {
    isWebMode: boolean;
    localUrl: string;
    networkUrls: string[];
    onlineCount: number;
  };
  isServerless?: boolean;
}

export interface WebServerHandle {
  server: http.Server;
  db: AnyProjectDb;
  dbEngine: ServerDbEngine;
  port: number;
  close: () => Promise<void>;
}

export function createApiRequestHandler(opts: ApiRequestHandlerOptions) {
  const { db, dbEngine, distDir } = opts;
  const sseClients = opts.sseClients ?? new Set<ServerResponse>();
  const broadcastEvent = opts.broadcastEvent ?? (() => {});
  const isServerless = Boolean(opts.isServerless);

  const READ_ONLY_ALLOWED_POSTS = new Set([
    '/api/docs/parse',
    '/api/docs/analyze',
    '/api/docs/export-html',
  ]);

  const PUBLIC_API_ROUTES = new Set([
    '/api/health',
    '/api/auth/me',
    '/api/auth/login',
    '/api/auth/register',
    '/api/share/info',
  ]);

  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );

  let cachedHasUsers: { value: boolean; expiresAt: number } | null = null;
  const checkHasUsers = async (): Promise<boolean> => {
    if (!isTeamAuthDb(db)) return false;
    const now = Date.now();
    if (cachedHasUsers && cachedHasUsers.expiresAt > now) {
      return cachedHasUsers.value;
    }
    const exists =
      typeof (db as PostgresProjectDatabase).hasUsers === 'function'
        ? await (db as PostgresProjectDatabase).hasUsers()
        : (await db.listUsers()).length > 0;
    cachedHasUsers = { value: exists, expiresAt: now + 5_000 };
    return exists;
  };
  const invalidateHasUsersCache = () => {
    cachedHasUsers = null;
  };

  return async (req: VercelCompatibleRequest, res: ServerResponse): Promise<void> => {
    try {
      const method = req.method ?? 'GET';
      const host = String(req.headers.host ?? 'localhost');
      const urlObj = new URL(req.url ?? '/', `http://${host}`);
      let pathname = '/';
      try {
        pathname = decodeURIComponent(urlObj.pathname);
      } catch {
        return sendJson(res, 400, { error: 'Malformed URL path' });
      }

      // Security response headers
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

      // Scoped CORS (same-origin, localhost dev, or explicit ALLOWED_ORIGINS)
      const origin = String(req.headers.origin ?? '').trim();
      if (origin) {
        let originAllowed = allowedOrigins.has(origin);
        if (!originAllowed) {
          try {
            const originUrl = new URL(origin);
            const isLocalhost =
              originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1';
            originAllowed = originUrl.host === host || isLocalhost;
          } catch {
            originAllowed = false;
          }
        }
        if (originAllowed) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        }
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-PM-ReadOnly, Authorization');
      if (method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      // === API Routes ===
      if (pathname.startsWith('/api/')) {
        const authHeader = String(req.headers.authorization ?? '');
        const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
        const currentUser = verifyAuthToken(bearerToken);
        const hasUsers = await checkHasUsers();

        // Team Authentication & Roles API
        if (method === 'GET' && pathname === '/api/auth/me') {
          return sendJson(res, 200, {
            user: currentUser,
            hasUsers,
            dbEngine,
          });
        }
        if (method === 'POST' && pathname === '/api/auth/login') {
          if (!isTeamAuthDb(db)) {
            return sendJson(res, 400, {
              ok: false,
              error: 'Team Auth requires Supabase PostgreSQL mode',
            });
          }
          const body = await readJsonBody<{ username: string; password: string }>(req);
          const found = await db.findUserByUsername(body.username || '');
          if (!found || !verifyPassword(body.password || '', found.passwordHash)) {
            return sendJson(res, 200, { ok: false, error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
          }
          const user: AuthUser = {
            id: found.id,
            username: found.username,
            displayName: found.displayName,
            role: found.role,
            createdAt: found.createdAt,
          };
          const token = signAuthToken(user);
          return sendJson(res, 200, { ok: true, user, token });
        }
        if (method === 'POST' && pathname === '/api/auth/register') {
          if (!isTeamAuthDb(db)) {
            return sendJson(res, 400, {
              ok: false,
              error: 'Team Auth requires Supabase PostgreSQL mode',
            });
          }
          const body = await readJsonBody<{
            username: string;
            displayName?: string;
            password: string;
            role?: UserRole;
          }>(req);
          const uname = (body.username || '').trim();
          const pwd = body.password || '';
          if (uname.length < 2 || pwd.length < 4) {
            return sendJson(res, 200, {
              ok: false,
              error: 'กรุณากรอกชื่อผู้ใช้ (2+ ตัวอักษร) และรหัสผ่าน (4+ ตัวอักษร)',
            });
          }
          const existingUsers = await db.listUsers();
          if (existingUsers.length > 0 && currentUser?.role !== 'admin') {
            return sendJson(res, 403, { ok: false, error: 'เฉพาะ Admin เท่านั้นที่เพิ่มบัญชีใหม่ได้' });
          }
          const duplicate = await db.findUserByUsername(uname);
          if (duplicate) {
            return sendJson(res, 200, { ok: false, error: 'ชื่อผู้ใช้นี้มีอยู่แล้วในระบบ' });
          }
          const assignedRole: UserRole =
            existingUsers.length === 0 ? 'admin' : body.role ?? 'member';
          const created = await db.createUser({
            username: uname,
            displayName: (body.displayName || uname).trim(),
            role: assignedRole,
            passwordHash: hashPassword(pwd),
          });
          const user: AuthUser = {
            id: created.id,
            username: created.username,
            displayName: created.displayName,
            role: created.role,
            createdAt: created.createdAt,
          };
          const token = existingUsers.length === 0 ? signAuthToken(user) : undefined;
          invalidateHasUsersCache();
          return sendJson(res, 201, { ok: true, user, token });
        }
        if (method === 'GET' && pathname === '/api/auth/users') {
          if (!isTeamAuthDb(db)) return sendJson(res, 200, []);
          if (hasUsers && currentUser?.role !== 'admin') {
            return sendJson(res, currentUser ? 403 : 401, {
              error: currentUser ? 'Admin role required' : 'Authentication required',
            });
          }
          const users = await db.listUsers();
          return sendJson(
            res,
            200,
            users.map((u) => ({
              id: u.id,
              username: u.username,
              displayName: u.displayName,
              role: u.role,
              createdAt: u.createdAt,
            }))
          );
        }
        const deleteUserMatch = pathname.match(/^\/api\/auth\/users\/([^/]+)$/);
        if (method === 'DELETE' && deleteUserMatch) {
          if (!isTeamAuthDb(db)) return sendJson(res, 200, { deleted: false });
          if (currentUser?.role !== 'admin') {
            return sendJson(res, currentUser ? 403 : 401, { error: 'Admin role required' });
          }
          const deleted = await db.deleteUser(deleteUserMatch[1]);
          invalidateHasUsersCache();
          return sendJson(res, 200, { deleted });
        }

        // Real-Time Server-Sent Events stream for team live sync & presence
        if (method === 'GET' && pathname === '/api/events') {
          if (isServerless) {
            return sendJson(res, 200, { mode: 'poll', onlineCount: 1 });
          }
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
          });
          sseClients.add(res);
          broadcastEvent({ type: 'presence', onlineCount: sseClients.size });
          req.on('close', () => {
            sseClients.delete(res);
            broadcastEvent({ type: 'presence', onlineCount: sseClients.size });
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/share/info') {
          if (opts.getShareInfo) {
            return sendJson(res, 200, opts.getShareInfo());
          }
          const origin = req.headers.host ? `https://${req.headers.host}` : '';
          return sendJson(res, 200, {
            isWebMode: true,
            localUrl: origin,
            networkUrls: origin ? [origin] : [],
            onlineCount: 1,
          });
        }

        // Enforce Authentication & RBAC once at least one team user account exists
        if (hasUsers && !PUBLIC_API_ROUTES.has(pathname) && !currentUser) {
          return sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
        }

        // Enforce Read-Only guard on mutating endpoints when client sends X-PM-ReadOnly: 1 OR user has viewer role
        const isMutation =
          method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
        const isReportPost = /^\/api\/projects\/[^/]+\/report$/.test(pathname);
        if (
          isMutation &&
          (req.headers['x-pm-readonly'] === '1' || currentUser?.role === 'viewer') &&
          !READ_ONLY_ALLOWED_POSTS.has(pathname) &&
          !isReportPost
        ) {
          return sendJson(res, 403, { error: 'Read-only access: editing is disabled' });
        }

        if (method === 'GET' && pathname === '/api/health') {
          return sendJson(res, 200, {
            ok: true,
            dbPath: db.getPath(),
            dbEngine,
            serverless: isServerless,
          });
        }

        // Projects
        if (method === 'GET' && pathname === '/api/projects') {
          return sendJson(res, 200, await db.listProjects());
        }
        if (method === 'POST' && pathname === '/api/projects') {
          const input = await readJsonBody<CreateProjectInput>(req);
          if (!input.name || !String(input.name).trim()) {
            return sendJson(res, 400, { error: 'Project name is required' });
          }
          const created = await db.createProject({
            ...input,
            name: String(input.name).trim(),
            code: String(input.code ?? '').trim(),
            category: input.category || 'general',
            description: String(input.description ?? ''),
            clientName: String(input.clientName ?? ''),
            targetGoLive: String(input.targetGoLive ?? ''),
            techStack: String(input.techStack ?? ''),
          });
          broadcastEvent({ type: 'sync', reason: 'projects:create', projectId: created.project.id });
          return sendJson(res, 201, created);
        }
        const projectBundleMatch = pathname.match(/^\/api\/projects\/([^/]+)\/bundle$/);
        if (method === 'GET' && projectBundleMatch) {
          const bundle = await db.getProjectBundle(projectBundleMatch[1]);
          return sendJson(res, bundle ? 200 : 404, bundle);
        }
        const projectReportMatch = pathname.match(/^\/api\/projects\/([^/]+)\/report$/);
        if (method === 'POST' && projectReportMatch) {
          const bundle = await db.getProjectBundle(projectReportMatch[1]);
          if (!bundle) return sendJson(res, 404, { error: 'Project not found' });
          const { project, tasks, documents, guidelines, recommendations } = bundle;
          const phaseLabel = getPhaseLabel(project.phase, project.customPhases);

          const taskRows = tasks
            .map((t) => {
              const subs = t.subtasks ?? [];
              const subSummary =
                subs.length > 0
                  ? `${subs.filter((s) => s.isCompleted).length}/${subs.length}`
                  : '-';
              return `<tr><td>${escapeHtml(t.title)}</td><td>${escapeHtml(
                getPhaseShortLabel(t.phase, project.customPhases)
              )}</td><td>${escapeHtml(t.status)}</td><td>${escapeHtml(
                t.priority
              )}</td><td>${escapeHtml(t.owner || '-')}</td><td>${escapeHtml(
                t.assignee || '-'
              )}</td><td>${escapeHtml(subSummary)}</td><td>${escapeHtml(
                t.startDate || '-'
              )}</td><td>${escapeHtml(t.dueDate || '-')}</td></tr>`;
            })
            .join('');

          const docRows = documents
            .map(
              (d) =>
                `<tr><td>${escapeHtml(d.title)}</td><td>${escapeHtml(
                  d.category
                )}</td><td>${escapeHtml(d.status)}</td><td>v${d.version}</td></tr>`
            )
            .join('');

          const recRows = recommendations
            .map(
              (r) =>
                `<li><strong>[${escapeHtml(r.urgency.toUpperCase())}] ${escapeHtml(
                  r.title
                )}</strong> — ${escapeHtml(r.reason)}</li>`
            )
            .join('');

          const bodyHtml = `
            <div class="kpi-grid">
              <div class="kpi"><div class="kpi-label">Progress</div><div class="kpi-val">${project.stats.progressPercent}%</div></div>
              <div class="kpi"><div class="kpi-label">Health Score</div><div class="kpi-val">${project.stats.healthScore}/100</div></div>
              <div class="kpi"><div class="kpi-label">Documents</div><div class="kpi-val">${project.stats.approvedDocs}/${project.stats.totalDocs}</div></div>
              <div class="kpi"><div class="kpi-label">Tasks Done</div><div class="kpi-val">${project.stats.doneTasks}/${project.stats.totalTasks}</div></div>
            </div>
            <h2>1. ข้อมูลโปรเจ็ค</h2>
            <p>${escapeHtml(project.description || '-')}</p>
            <table>
              <tr><th>เฟสปัจจุบัน</th><td>${escapeHtml(phaseLabel)}</td><th>เป้าหมายวันแล้วเสร็จ</th><td>${escapeHtml(project.targetGoLive || 'TBD')}</td></tr>
              <tr><th>ลูกค้า / หน่วยงาน</th><td>${escapeHtml(project.clientName || '-')}</td><th>เครื่องมือ / ทรัพยากรหลัก</th><td>${escapeHtml(project.techStack || '-')}</td></tr>
            </table>
            <h2>2. ขั้นตอนถัดไปที่แนะนำ (Smart Next Steps)</h2>
            <ul>${recRows || '<li>ไม่มีประเด็นค้างเร่งด่วน</li>'}</ul>
            <h2>3. รายการงานทั้งหมด (${tasks.length} รายการ)</h2>
            <table><thead><tr><th>ชื่องาน</th><th>เฟส</th><th>สถานะ</th><th>ความสำคัญ</th><th>Owner</th><th>ผู้รับผิดชอบ</th><th>Sub-tasks</th><th>วันที่เริ่ม</th><th>กำหนดส่ง</th></tr></thead><tbody>${taskRows}</tbody></table>
            <h2>4. คลังเอกสารโปรเจ็ค (${documents.length} ฉบับ)</h2>
            <table><thead><tr><th>ชื่อเอกสาร</th><th>หมวด</th><th>สถานะ</th><th>เวอร์ชัน</th></tr></thead><tbody>${docRows}</tbody></table>
            <h2>5. ความพร้อมตามเช็คลิสต์คุณภาพ</h2>
            <p>ผ่านเช็คลิสต์แล้ว <strong>${guidelines.filter((g) => g.isCompleted).length} / ${guidelines.length}</strong> ข้อ</p>
          `;

          const html = buildPrintableHtml(
            `${project.name} (${project.code})`,
            `Project Status Report · Client/Org: ${project.clientName || '-'} · Phase: ${phaseLabel}`,
            bodyHtml
          );
          const safeCode = project.code.replace(/[<>:"/\\|?*]+/g, '_');
          const fileName = `${safeCode}-Status-Report-${new Date().toISOString().slice(0, 10)}`;
          return sendJson(res, 200, { html, fileName });
        }
        const projectExcelMatch = pathname.match(/^\/api\/projects\/([^/]+)\/export-xlsx$/);
        if (method === 'GET' && projectExcelMatch) {
          const bundle = await db.getProjectBundle(projectExcelMatch[1]);
          if (!bundle) return sendJson(res, 404, { error: 'Project not found' });
          const { buffer, fileName } = buildProjectExcelBuffer(bundle);
          const asciiFileName =
            fileName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'project-tasks.xlsx';
          res.writeHead(200, {
            'Content-Type':
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${asciiFileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
            'Content-Length': buffer.length,
          });
          res.end(buffer);
          return;
        }
        const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
        if (projectMatch) {
          if (method === 'PATCH') {
            const input = await readJsonBody<UpdateProjectInput>(req);
            const updated = await db.updateProject({ ...input, id: projectMatch[1] });
            broadcastEvent({ type: 'sync', reason: 'projects:update', projectId: projectMatch[1] });
            return sendJson(res, 200, updated);
          }
          if (method === 'DELETE') {
            if (hasUsers && currentUser?.role !== 'admin') {
              return sendJson(res, 403, { error: 'Admin role required to delete projects' });
            }
            const deleted = await db.deleteProject(projectMatch[1]);
            broadcastEvent({ type: 'sync', reason: 'projects:delete', projectId: projectMatch[1] });
            return sendJson(res, 200, { deleted });
          }
        }

        // Tasks
        if (method === 'GET' && pathname === '/api/tasks') {
          return sendJson(res, 200, await db.listAllTasks());
        }
        if (method === 'POST' && pathname === '/api/tasks') {
          const input = await readJsonBody<CreateTaskInput>(req);
          const created = await db.createTask(input);
          broadcastEvent({ type: 'sync', reason: 'tasks:create', projectId: created.projectId });
          return sendJson(res, 201, created);
        }
        const taskDuplicateMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/duplicate$/);
        if (method === 'POST' && taskDuplicateMatch) {
          const dup = await db.duplicateTask(taskDuplicateMatch[1]);
          if (dup) {
            broadcastEvent({ type: 'sync', reason: 'tasks:create', projectId: dup.projectId });
          }
          return sendJson(res, dup ? 201 : 404, dup);
        }
        const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
        if (taskMatch) {
          if (method === 'PATCH') {
            const input = await readJsonBody<UpdateTaskInput>(req);
            const updated = await db.updateTask({ ...input, id: taskMatch[1] });
            broadcastEvent({ type: 'sync', reason: 'tasks:update', projectId: updated?.projectId });
            return sendJson(res, 200, updated);
          }
          if (method === 'DELETE') {
            const deleted = await db.deleteTask(taskMatch[1]);
            broadcastEvent({ type: 'sync', reason: 'tasks:delete' });
            return sendJson(res, 200, { deleted });
          }
        }

        // Project Templates
        if (method === 'GET' && pathname === '/api/templates') {
          return sendJson(res, 200, await db.listTemplates());
        }
        if (method === 'POST' && pathname === '/api/templates') {
          const payload = await readJsonBody<{
            projectId: string;
            name: string;
            description?: string;
          }>(req);
          const created = await db.saveProjectAsTemplate(
            payload.projectId,
            payload.name,
            payload.description
          );
          broadcastEvent({ type: 'sync', reason: 'templates:save' });
          return sendJson(res, created ? 201 : 404, created);
        }
        const templateMatch = pathname.match(/^\/api\/templates\/([^/]+)$/);
        if (method === 'DELETE' && templateMatch) {
          const deleted = await db.deleteTemplate(templateMatch[1]);
          broadcastEvent({ type: 'sync', reason: 'templates:delete' });
          return sendJson(res, 200, { deleted });
        }

        // Team Chat Webhook Proxy (avoids browser CORS blocks)
        if (method === 'POST' && pathname === '/api/integrations/webhook') {
          const payload = await readJsonBody<{
            webhookUrl: string;
            platform: WebhookPlatform;
            title: string;
            text: string;
          }>(req);
          const url = (payload.webhookUrl || '').trim();
          if (!/^https?:\/\//i.test(url)) {
            return sendJson(res, 400, {
              ok: false,
              error: 'Webhook URL ต้องขึ้นต้นด้วย https:// หรือ http://',
            });
          }
          try {
            const body = formatWebhookPayload(payload.platform, payload.title, payload.text);
            const hookRes = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            });
            if (!hookRes.ok) {
              const errText = await hookRes.text().catch(() => '');
              return sendJson(res, 200, {
                ok: false,
                status: hookRes.status,
                error: errText || `HTTP ${hookRes.status}`,
              });
            }
            return sendJson(res, 200, { ok: true, status: hookRes.status });
          } catch (err) {
            return sendJson(res, 200, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        // Documents & Importer
        if (method === 'POST' && pathname === '/api/docs') {
          const input = await readJsonBody<CreateDocInput>(req);
          const created = await db.createDocument(input);
          broadcastEvent({ type: 'sync', reason: 'docs:create', projectId: created.projectId });
          return sendJson(res, 201, created);
        }
        if (method === 'POST' && pathname === '/api/docs/parse') {
          const payload = await readJsonBody<{ fileName: string; bytes: number[] }>(req);
          const parsed = await extractTextFromBuffer(
            payload.fileName,
            new Uint8Array(payload.bytes)
          );
          return sendJson(res, 200, parsed);
        }
        if (method === 'POST' && pathname === '/api/docs/analyze') {
          const payload = await readJsonBody<{
            projectId?: string | null;
            docs: Array<{ title: string; content: string }>;
          }>(req);
          const bundle = payload.projectId ? await db.getProjectBundle(payload.projectId) : null;
          const settings = await db.getSettings();
          const plan = await analyzeDocumentsAndBuildPlan(payload.docs, bundle, settings);
          return sendJson(res, 200, plan);
        }
        if (method === 'POST' && pathname === '/api/docs/apply-plan') {
          const input = await readJsonBody<ApplyDocumentPlanInput>(req);
          const bundle = await db.getProjectBundle(input.projectId);
          if (!bundle) return sendJson(res, 404, { error: 'Project not found' });

          let updatedProfile = false;
          let tasksCreated = 0;
          let summaryDocCreated = false;

          if (input.applyProfile) {
            const patch = input.plan.projectProfilePatch;
            await db.updateProject({
              id: input.projectId,
              description: patch.description || bundle.project.description,
              clientName: patch.clientName || bundle.project.clientName,
              targetGoLive: patch.targetGoLive || bundle.project.targetGoLive,
              techStack: patch.techStack || bundle.project.techStack,
            });
            updatedProfile = true;
          }

          if (input.applyTasks) {
            const selected = new Set(input.selectedTaskIndexes);
            for (let idx = 0; idx < input.plan.suggestedTasks.length; idx++) {
              if (!selected.has(idx)) continue;
              const t = input.plan.suggestedTasks[idx];
              await db.createTask({
                projectId: input.projectId,
                title: t.title,
                description: t.description,
                phase: t.phase,
                priority: t.priority,
                owner: t.owner,
                assignee: t.assignee,
                startDate: t.startDate,
                dueDate: t.dueDate,
                subtasks: t.subtasks,
                tags: t.tags,
              });
              tasksCreated += 1;
            }
          }

          if (input.saveSummaryDoc) {
            const risksMd = input.plan.detectedRisks.map((r) => `- ${r}`).join('\n');
            const tasksMd = input.plan.suggestedTasks
              .map((t, i) => `${i + 1}. **[${t.phase} | ${t.priority}]** ${t.title}`)
              .join('\n');
            const summaryMd = `# แผนวิเคราะห์เอกสาร — ${input.sourceDocTitle || bundle.project.name}

## สรุปสาระสำคัญ
${input.plan.summary}

## ความเสี่ยงและประเด็นที่ควรระวัง
${risksMd || '- ไม่มีประเด็นเร่งด่วน'}

## แผนงานที่สกัดได้ (${input.plan.suggestedTasks.length} รายการ)
${tasksMd || '-'}
`;
            await db.createDocument({
              projectId: input.projectId,
              title: `AI Analysis & Plan — ${input.sourceDocTitle || bundle.project.name}`,
              category: input.plan.detectedCategory,
              status: 'draft',
              content: summaryMd,
              tags: ['AI-Plan', 'Analysis'],
            });
            summaryDocCreated = true;
          }

          const result: ApplyDocumentPlanResult = {
            updatedProfile,
            tasksCreated,
            summaryDocCreated,
          };
          broadcastEvent({ type: 'sync', reason: 'docs:apply-plan', projectId: input.projectId });
          return sendJson(res, 200, result);
        }
        if (method === 'POST' && pathname === '/api/docs/export-html') {
          const payload = await readJsonBody<{
            title: string;
            content: string;
            projectName: string;
          }>(req);
          const bodyHtml = marked.parse(payload.content || '', { async: false }) as string;
          const html = buildPrintableHtml(
            payload.title,
            `Project: ${payload.projectName} · Project Document`,
            bodyHtml
          );
          return sendJson(res, 200, { html });
        }
        const docMatch = pathname.match(/^\/api\/docs\/([^/]+)$/);
        if (docMatch) {
          if (method === 'PATCH') {
            const input = await readJsonBody<UpdateDocInput>(req);
            const updated = await db.updateDocument({ ...input, id: docMatch[1] });
            broadcastEvent({ type: 'sync', reason: 'docs:update', projectId: updated?.projectId });
            return sendJson(res, 200, updated);
          }
          if (method === 'DELETE') {
            const deleted = await db.deleteDocument(docMatch[1]);
            broadcastEvent({ type: 'sync', reason: 'docs:delete' });
            return sendJson(res, 200, { deleted });
          }
        }

        // Project File Vault (Store & Download Real Files)
        const projectFilesMatch = pathname.match(/^\/api\/projects\/([^/]+)\/files$/);
        if (projectFilesMatch) {
          const projectId = projectFilesMatch[1];
          if (method === 'GET') {
            return sendJson(res, 200, await db.listProjectFiles(projectId));
          }
          if (method === 'POST') {
            const body = await readJsonBody<UploadProjectFileInput>(req);
            if (!body.fileName?.trim()) {
              return sendJson(res, 400, { error: 'fileName is required' });
            }
            if (body.contentBase64 && body.contentBase64.length > 4_400_000) {
              return sendJson(res, 413, {
                error: 'ไฟล์มีขนาดใหญ่เกิน 3 MB — แนะนำเก็บไฟล์บน Google Drive / SharePoint แล้ววางลิงก์แทนครับ',
              });
            }
            const created = await db.createProjectFile({
              ...body,
              projectId,
            });
            broadcastEvent({ type: 'sync', reason: 'files:upload', projectId });
            return sendJson(res, 201, created);
          }
        }

        const fileDownloadMatch = pathname.match(/^\/api\/files\/([^/]+)\/download$/);
        if (method === 'GET' && fileDownloadMatch) {
          const record = await db.getProjectFileWithContent(fileDownloadMatch[1]);
          if (!record) return sendJson(res, 404, { error: 'File not found' });
          if (!record.contentBase64 && record.externalUrl) {
            res.writeHead(302, { Location: record.externalUrl });
            res.end();
            return;
          }
          const buf = Buffer.from(record.contentBase64, 'base64');
          const inline = urlObj.searchParams.get('inline') === '1';
          const asciiFallback = record.fileName.replace(/[^\x20-\x7E]/g, '_') || 'download';
          const encodedName = encodeURIComponent(record.fileName);
          res.writeHead(200, {
            'Content-Type': record.mimeType || 'application/octet-stream',
            'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`,
            'Content-Length': buf.length,
            'Cache-Control': 'private, max-age=60',
          });
          res.end(buf);
          return;
        }

        const fileDeleteMatch = pathname.match(/^\/api\/files\/([^/]+)$/);
        if (method === 'DELETE' && fileDeleteMatch) {
          const deleted = await db.deleteProjectFile(fileDeleteMatch[1]);
          broadcastEvent({ type: 'sync', reason: 'files:delete' });
          return sendJson(res, 200, { deleted });
        }

        // Guidelines
        const guidelineMatch = pathname.match(/^\/api\/guidelines\/([^/]+)\/toggle$/);
        if (method === 'POST' && guidelineMatch) {
          const body = await readJsonBody<{ isCompleted: boolean }>(req);
          const updated = await db.toggleGuideline(guidelineMatch[1], Boolean(body.isCompleted));
          broadcastEvent({ type: 'sync', reason: 'guidelines:toggle', projectId: updated?.projectId });
          return sendJson(res, 200, updated);
        }

        // AI Co-Pilot
        if (method === 'POST' && pathname === '/api/ai/ask') {
          const input = await readJsonBody<AiRequestInput>(req);
          const bundle = await db.getProjectBundle(input.projectId);
          if (!bundle) return sendJson(res, 404, { error: 'Project not found' });
          const settings = await db.getSettings();

          const userText =
            input.prompt.trim() ||
            {
              chat: 'ช่วยวิเคราะห์โปรเจ็คนี้หน่อย',
              'next-steps': 'ช่วยแนะนำขั้นตอนถัดไปที่ควรทำทันทีสำหรับโปรเจ็คนี้',
              'draft-doc': `ช่วยร่างเอกสารประเภท ${input.docCategory ?? 'plan'} ให้เหมาะกับโปรเจ็คนี้`,
              roadmap: 'ช่วยวางแนวทาง Roadmap และ Task สำคัญสำหรับโปรเจ็คนี้',
              'risk-audit': 'ช่วยตรวจความเสี่ยงและจุดอ่อนของโปรเจ็คนี้',
              'meeting-to-tasks': 'ช่วยสรุปบันทึกประชุมและแตกเป็น Action Items',
              diagram: 'ช่วยวาดแผนภาพผังการทำงานของโปรเจ็ค (Workflow Diagram)',
            }[input.actionType];

          await db.addAiMessage(input.projectId, 'user', userText, input.actionType);

          try {
            const result = await runAiAssistant(input, bundle, settings);
            const createdMessage = await db.addAiMessage(
              input.projectId,
              'assistant',
              result.reply,
              input.actionType
            );
            return sendJson(res, 200, { ...result, createdMessage });
          } catch (error) {
            const errMsg = error instanceof Error ? error.message : String(error);
            const fallbackReply = `⚠️ ไม่สามารถเชื่อมต่อผู้ให้บริการ AI (${settings.aiProvider}) ได้ในขณะนี้\n\n**รายละเอียด:** \`${errMsg}\`\n\nกรุณาตรวจสอบ API Key, ชื่อโมเดล หรือการเชื่อมต่ออินเทอร์เน็ตในหน้า **ตั้งค่า AI**`;
            const createdMessage = await db.addAiMessage(
              input.projectId,
              'assistant',
              fallbackReply,
              input.actionType
            );
            return sendJson(res, 200, {
              reply: fallbackReply,
              providerUsed: settings.aiProvider,
              modelUsed: 'error-fallback',
              createdMessage,
            });
          }
        }
        const aiClearMatch = pathname.match(/^\/api\/ai\/([^/]+)$/);
        if (method === 'DELETE' && aiClearMatch) {
          return sendJson(res, 200, { cleared: await db.clearAiMessages(aiClearMatch[1]) });
        }

        // Settings (API Keys are always masked on GET and preserved when masked value is sent back)
        if (method === 'GET' && pathname === '/api/settings') {
          return sendJson(res, 200, sanitizeSettingsForClient(await db.getSettings()));
        }
        if (method === 'PUT' && pathname === '/api/settings') {
          const partial = await readJsonBody<Partial<AppSettings>>(req);
          const keys = Object.keys(partial);
          const isLanguageOnly = keys.length === 1 && keys[0] === 'language';
          if (hasUsers && !isLanguageOnly && currentUser?.role !== 'admin') {
            return sendJson(res, 403, { error: 'Admin role required to update AI settings' });
          }
          const sanitizedPartial: Partial<AppSettings> = { ...partial };
          if (isMaskedApiKey(sanitizedPartial.geminiApiKey)) {
            delete sanitizedPartial.geminiApiKey;
          }
          if (isMaskedApiKey(sanitizedPartial.openaiApiKey)) {
            delete sanitizedPartial.openaiApiKey;
          }
          const saved = await db.saveSettings(sanitizedPartial);
          return sendJson(res, 200, sanitizeSettingsForClient(saved));
        }

        // Database Info, Backup & Restore
        if (method === 'GET' && pathname === '/api/db/info') {
          return sendJson(res, 200, { dbPath: db.getPath(), dbEngine });
        }
        if (method === 'GET' && pathname === '/api/db/backup') {
          if (hasUsers && currentUser?.role !== 'admin') {
            return sendJson(res, 403, { error: 'Admin role required to export database backups' });
          }
          if (isTeamAuthDb(db)) {
            const jsonBuf = await db.exportJsonBackupBuffer();
            const fileName = `project-management-${dbEngine}-backup-${new Date().toISOString().slice(0, 10)}.json`;
            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Disposition': `attachment; filename="${fileName}"`,
              'Content-Length': jsonBuf.length,
            });
            res.end(jsonBuf);
            return;
          }
          const bin = Buffer.from(db.exportBinary());
          const fileName = `project-management-backup-${new Date().toISOString().slice(0, 10)}.sqlite`;
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${fileName}"`,
            'Content-Length': bin.length,
          });
          res.end(bin);
          return;
        }
        if (method === 'POST' && pathname === '/api/db/restore') {
          if (isTeamAuthDb(db)) {
            return sendJson(res, 400, {
              error: 'Use Supabase Dashboard / pg_restore to restore PostgreSQL backups',
            });
          }
          const body = await readRawBody(req);
          if (body.length === 0) return sendJson(res, 400, { error: 'Empty SQLite file' });
          db.importBinary(new Uint8Array(body));
          broadcastEvent({ type: 'sync', reason: 'db:restore' });
          return sendJson(res, 200, { restored: true });
        }

        return sendJson(res, 404, { error: `API route not found: ${method} ${pathname}` });
      }

      if (!distDir) {
        return sendJson(res, 404, { error: `Route not found: ${method} ${pathname}` });
      }

      // === Static Frontend Serving (dist/) ===
      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const safePath = path.normalize(path.join(distDir, relPath));
      const fileToServe =
        safePath.startsWith(distDir) && fs.existsSync(safePath) && fs.statSync(safePath).isFile()
          ? safePath
          : path.join(distDir, 'index.html');

      if (!fs.existsSync(fileToServe)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Frontend build not found. Run "npm run build:web" first.');
        return;
      }

      const ext = path.extname(fileToServe).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
      const content = fs.readFileSync(fileToServe);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': content.length,
      });
      res.end(content);
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        const extraCode = (err as { code?: unknown })?.code;
        const extraDeps = (err as { unresolvedDependencies?: unknown })?.unresolvedDependencies;
        const body: Record<string, unknown> = { error: message };
        if (typeof extraCode === 'string') body.code = extraCode;
        if (Array.isArray(extraDeps)) body.unresolvedDependencies = extraDeps;
        sendJson(res, statusCode, body);
      }
    }
  };
}

export async function startWebServer(options?: {
  port?: number;
  host?: string;
  dbPath?: string;
  distDir?: string;
  silent?: boolean;
}): Promise<WebServerHandle> {
  loadDotEnvIfPresent();
  const defaultSqlitePath = options?.dbPath ?? resolveDefaultDbPath();
  const distDir = options?.distDir ?? path.resolve(process.cwd(), 'dist');
  const host = options?.host ?? process.env.HOST ?? '0.0.0.0';
  const port = options?.port ?? Number(process.env.PORT || 3000);

  const pgConnStr = (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SUPABASE_DB_URL ||
    ''
  ).trim();

  const usePostgres = !options?.dbPath && Boolean(pgConnStr) && !pgConnStr.includes('[YOUR-PASSWORD]');

  let db: AnyProjectDb;
  let dbEngine: ServerDbEngine = 'sqlite';

  if (usePostgres) {
    const pgDb = new PostgresProjectDatabase({ connectionString: pgConnStr });
    await pgDb.init();
    db = pgDb;
    dbEngine = 'postgres';
  } else {
    const { VoxPilotDatabase: SqliteCtor } = await import('../electron/db');
    const sqliteDb = new SqliteCtor(defaultSqlitePath);
    await sqliteDb.init();
    db = sqliteDb;
    dbEngine = 'sqlite';
  }

  const sseClients = new Set<ServerResponse>();
  const broadcastEvent = (ev: LiveSyncEvent) => {
    const line = `data: ${JSON.stringify(ev)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(line);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const getLanUrls = (listenPort: number): string[] => {
    const nets = os.networkInterfaces();
    const ips: string[] = [];
    for (const iface of Object.values(nets)) {
      for (const info of iface ?? []) {
        if (info.family === 'IPv4' && !info.internal) {
          ips.push(info.address);
        }
      }
    }
    ips.sort((a, b) => {
      const score = (ip: string) =>
        ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
      return score(a) - score(b);
    });
    return ips.map((ip) => `http://${ip}:${listenPort}`);
  };

  const heartbeatTimer = setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(': ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 25_000);
  heartbeatTimer.unref?.();

  let actualPortRef = port;

  const requestHandler = createApiRequestHandler({
    db,
    dbEngine,
    distDir,
    sseClients,
    broadcastEvent,
    getShareInfo: () => ({
      isWebMode: true,
      localUrl: `http://localhost:${actualPortRef}`,
      networkUrls: getLanUrls(actualPortRef),
      onlineCount: Math.max(1, sseClients.size),
    }),
    isServerless: false,
  });

  const server = http.createServer((req, res) => {
    void requestHandler(req, res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  actualPortRef = actualPort;

  if (!options?.silent) {
    console.log('');
    console.log('=======================================================');
    console.log('  Project Management Web App is running!');
    console.log(`  Local:    http://localhost:${actualPort}`);
    for (const netUrl of getLanUrls(actualPort)) {
      console.log(`  Network:  ${netUrl}`);
    }
    console.log(
      `  Engine:   ${dbEngine === 'postgres' ? 'Supabase PostgreSQL' : 'SQLite'}`
    );
    console.log(`  Database: ${db.getPath()}`);
    console.log('=======================================================');
    console.log('');
  }

  return {
    server,
    db,
    dbEngine,
    port: actualPort,
    close: async () => {
      clearInterval(heartbeatTimer);
      for (const client of sseClients) {
        try {
          client.end();
        } catch {
          // ignore
        }
      }
      sseClients.clear();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      if (isTeamAuthDb(db)) {
        await db.close();
      }
    },
  };
}

// Start server directly when run as CLI entry point (not when imported in tests)
const isDirectMain =
  typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module;

if (isDirectMain) {
  void startWebServer().catch((err) => {
    console.error('[web-server] Failed to start:', err);
    process.exit(1);
  });
}
