import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import {
  computeNextStepRecommendations,
  computeProjectAlerts,
  computeProjectStats,
} from '../shared/advisor';
import {
  applyTaskUpdateWithRules,
  DEFAULT_AUTOMATION_RULES,
  DependencyBlockedError,
  getUnresolvedDependencies,
} from '../shared/automation';
import { getBlueprintForCategory, getDocumentTemplate } from '../shared/templates';
import type {
  AiActionType,
  AiMessage,
  AppSettings,
  ApprovalStatus,
  AutomationRule,
  CreateDocInput,
  CreateProjectInput,
  CreateTaskInput,
  CrossProjectTask,
  CustomFieldDefinition,
  DocCategory,
  DocStatus,
  DocumentItem,
  GuidelineItem,
  PhaseDefinition,
  Project,
  ProjectCategory,
  ProjectDetailBundle,
  ProjectFileItem,
  ProjectPhase,
  ProjectStatus,
  ProjectTemplate,
  ProjectWithStats,
  SubTask,
  Task,
  TaskActivity,
  TaskAttachment,
  TaskComment,
  TaskPriority,
  TaskStatus,
  TeamMember,
  UpdateDocInput,
  UpdateProjectInput,
  UpdateTaskInput,
  UploadProjectFileInput,
  WebhookPlatform,
} from '../shared/types';

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function parseSubTasks(raw: unknown): SubTask[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.title === 'string' && item.title.trim())
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `sub_${idx}_${Date.now()}`,
        title: String(item.title).trim(),
        owner: typeof item.owner === 'string' ? item.owner.trim() : '',
        isCompleted: Boolean(item.isCompleted),
      }));
  } catch {
    return [];
  }
}

function parseCustomPhases(raw: unknown): PhaseDefinition[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.label === 'string')
      .map((item) => ({
        id: String(item.id).trim(),
        label: String(item.label).trim(),
        shortLabel: String(item.shortLabel ?? item.label).trim(),
        description: String(item.description ?? '').trim(),
        isCustom: true,
      }))
      .filter((item) => item.id && item.label);
  } catch {
    return [];
  }
}

function parseTeamMembers(raw: unknown): TeamMember[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.name === 'string' && item.name.trim())
      .map((item, idx) => ({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `mem_${idx}_${Date.now()}`,
        name: String(item.name).trim(),
        role: typeof item.role === 'string' ? item.role.trim() : '',
        contact: typeof item.contact === 'string' ? item.contact.trim() : '',
        color:
          typeof item.color === 'string' && item.color.trim()
            ? item.color.trim()
            : '#4F81FF',
      }));
  } catch {
    return [];
  }
}

function parseCustomFieldDefs(raw: unknown): CustomFieldDefinition[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      .map((item) => ({
        id: String(item.id).trim(),
        name: String(item.name).trim(),
        type: (item.type === 'number' || item.type === 'select' ? item.type : 'text') as
          | 'text'
          | 'number'
          | 'select',
        unit: typeof item.unit === 'string' ? item.unit.trim() : undefined,
        options: Array.isArray(item.options) ? item.options.map(String) : undefined,
      }))
      .filter((item) => item.id && item.name);
  } catch {
    return [];
  }
}

function parseAutomationRules(raw: unknown): AutomationRule[] {
  if (typeof raw !== 'string') return DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
    return parsed.filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string');
  } catch {
    return DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
  }
}

function parseTaskComments(raw: unknown): TaskComment[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => c && typeof c.text === 'string')
      .map((c, idx) => ({
        id: typeof c.id === 'string' ? c.id : `cmt_${idx}_${Date.now()}`,
        author: typeof c.author === 'string' && c.author.trim() ? c.author.trim() : 'Team',
        text: String(c.text),
        mentions: Array.isArray(c.mentions) ? c.mentions.map(String) : [],
        createdAt: typeof c.createdAt === 'string' ? c.createdAt : nowIso(),
      }));
  } catch {
    return [];
  }
}

function parseTaskActivities(raw: unknown): TaskActivity[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((a) => a && typeof a.action === 'string')
      .map((a, idx) => ({
        id: typeof a.id === 'string' ? a.id : `act_${idx}_${Date.now()}`,
        actor: typeof a.actor === 'string' ? a.actor : 'Team',
        action: String(a.action),
        detail: typeof a.detail === 'string' ? a.detail : undefined,
        createdAt: typeof a.createdAt === 'string' ? a.createdAt : nowIso(),
      }));
  } catch {
    return [];
  }
}

function parseCustomFieldValues(raw: unknown): Record<string, string> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  } catch {
    return {};
  }
}

function parseTaskAttachments(raw: unknown): TaskAttachment[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((a) => a && typeof a.name === 'string' && typeof a.url === 'string')
      .map((a, idx) => ({
        id: typeof a.id === 'string' ? a.id : `att_${idx}_${Date.now()}`,
        name: String(a.name),
        kind: a.kind === 'file' ? 'file' : 'link',
        url: String(a.url),
        mimeType: typeof a.mimeType === 'string' ? a.mimeType : undefined,
        sizeBytes: typeof a.sizeBytes === 'number' ? a.sizeBytes : undefined,
        addedBy: typeof a.addedBy === 'string' ? a.addedBy : undefined,
        createdAt: typeof a.createdAt === 'string' ? a.createdAt : nowIso(),
      }));
  } catch {
    return [];
  }
}

const DEFAULT_SETTINGS: AppSettings = {
  language: 'th',
  aiProvider: 'demo',
  geminiApiKey: '',
  geminiModel: 'gemini-4-neon',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  openaiBaseUrl: 'https://api.openai.com/v1',
};

export class VoxPilotDatabase {
  private sql: SqlJsStatic | null = null;
  private db: Database | null = null;
  private dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  getPath(): string {
    return this.dbPath;
  }

  async init(): Promise<void> {
    const wasmPath = this.resolveWasmPath();
    this.sql = await initSqlJs({
      locateFile: () => wasmPath,
    });

    if (fs.existsSync(this.dbPath)) {
      const fileBytes = fs.readFileSync(this.dbPath);
      this.db = new this.sql.Database(fileBytes);
    } else {
      this.db = new this.sql.Database();
    }

    this.createSchema();
    this.persist();
  }

  private resolveWasmPath(): string {
    const candidates = [
      path.resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'),
      path.resolve(__dirname, '../node_modules/sql.js/dist/sql-wasm.wasm'),
      path.resolve(__dirname, '../../node_modules/sql.js/dist/sql-wasm.wasm'),
    ];
    if (process.resourcesPath) {
      candidates.unshift(
        path.join(process.resourcesPath, 'app.asar.unpacked/node_modules/sql.js/dist/sql-wasm.wasm'),
        path.join(process.resourcesPath, 'sql-wasm.wasm')
      );
    }
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return 'sql-wasm.wasm';
  }

  private requireDb(): Database {
    if (!this.db) {
      throw new Error('Database not initialized');
    }
    return this.db;
  }

  private persist(): void {
    const db = this.requireDb();
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });
    const data = db.export();
    const tempPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tempPath, Buffer.from(data));
    fs.renameSync(tempPath, this.dbPath);
  }

  private queryAll<T extends Record<string, unknown>>(
    sql: string,
    params: Array<string | number | null> = []
  ): T[] {
    const db = this.requireDb();
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    stmt.free();
    return rows;
  }

  private run(sql: string, params: Array<string | number | null> = []): void {
    const db = this.requireDb();
    db.run(sql, params);
  }

  private createSchema(): void {
    const db = this.requireDb();
    db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        category TEXT NOT NULL,
        phase TEXT NOT NULL,
        status TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        client_name TEXT NOT NULL DEFAULT '',
        target_go_live TEXT NOT NULL DEFAULT '',
        tech_stack TEXT NOT NULL DEFAULT '',
        sip_carrier TEXT NOT NULL DEFAULT '',
        ai_voice_provider TEXT NOT NULL DEFAULT '',
        sms_gateway TEXT NOT NULL DEFAULT '',
        custom_phases_json TEXT NOT NULL DEFAULT '[]',
        custom_categories_json TEXT NOT NULL DEFAULT '[]',
        team_members_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        phase TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT NOT NULL,
        owner TEXT NOT NULL DEFAULT '',
        assignee TEXT NOT NULL DEFAULT '',
        start_date TEXT NOT NULL DEFAULT '',
        due_date TEXT NOT NULL DEFAULT '',
        subtasks_json TEXT NOT NULL DEFAULT '[]',
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        status TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS guidelines (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        phase TEXT NOT NULL,
        group_name TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        why_it_matters TEXT NOT NULL,
        is_completed INTEGER NOT NULL DEFAULT 0,
        priority TEXT NOT NULL DEFAULT 'high',
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ai_messages (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        action_type TEXT NOT NULL DEFAULT 'chat',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'general',
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_files (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        category TEXT NOT NULL DEFAULT 'other',
        note TEXT NOT NULL DEFAULT '',
        uploaded_by TEXT NOT NULL DEFAULT '',
        external_url TEXT NOT NULL DEFAULT '',
        content_base64 TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );
    `);

    // Migrate existing databases cleanly
    const taskColumns = this.queryAll<{ name: string }>('PRAGMA table_info(tasks)');
    if (!taskColumns.some((col) => col.name === 'start_date')) {
      db.run("ALTER TABLE tasks ADD COLUMN start_date TEXT NOT NULL DEFAULT ''");
    }
    if (!taskColumns.some((col) => col.name === 'owner')) {
      db.run("ALTER TABLE tasks ADD COLUMN owner TEXT NOT NULL DEFAULT ''");
    }
    if (!taskColumns.some((col) => col.name === 'subtasks_json')) {
      db.run("ALTER TABLE tasks ADD COLUMN subtasks_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!taskColumns.some((col) => col.name === 'is_milestone')) {
      db.run('ALTER TABLE tasks ADD COLUMN is_milestone INTEGER NOT NULL DEFAULT 0');
    }
    if (!taskColumns.some((col) => col.name === 'depends_on_json')) {
      db.run("ALTER TABLE tasks ADD COLUMN depends_on_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!taskColumns.some((col) => col.name === 'sort_order')) {
      db.run('ALTER TABLE tasks ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0');
    }
    if (!taskColumns.some((col) => col.name === 'comments_json')) {
      db.run("ALTER TABLE tasks ADD COLUMN comments_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!taskColumns.some((col) => col.name === 'activities_json')) {
      db.run("ALTER TABLE tasks ADD COLUMN activities_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!taskColumns.some((col) => col.name === 'custom_fields_json')) {
      db.run("ALTER TABLE tasks ADD COLUMN custom_fields_json TEXT NOT NULL DEFAULT '{}'");
    }
    if (!taskColumns.some((col) => col.name === 'approval_status')) {
      db.run("ALTER TABLE tasks ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'none'");
    }
    if (!taskColumns.some((col) => col.name === 'approval_by')) {
      db.run("ALTER TABLE tasks ADD COLUMN approval_by TEXT NOT NULL DEFAULT ''");
    }
    if (!taskColumns.some((col) => col.name === 'approval_at')) {
      db.run("ALTER TABLE tasks ADD COLUMN approval_at TEXT NOT NULL DEFAULT ''");
    }
    if (!taskColumns.some((col) => col.name === 'approval_note')) {
      db.run("ALTER TABLE tasks ADD COLUMN approval_note TEXT NOT NULL DEFAULT ''");
    }
    if (!taskColumns.some((col) => col.name === 'attachments_json')) {
      db.run("ALTER TABLE tasks ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!taskColumns.some((col) => col.name === 'estimated_hours')) {
      db.run('ALTER TABLE tasks ADD COLUMN estimated_hours REAL NOT NULL DEFAULT 0');
    }
    if (!taskColumns.some((col) => col.name === 'logged_minutes')) {
      db.run('ALTER TABLE tasks ADD COLUMN logged_minutes INTEGER NOT NULL DEFAULT 0');
    }
    if (!taskColumns.some((col) => col.name === 'timer_started_at')) {
      db.run("ALTER TABLE tasks ADD COLUMN timer_started_at TEXT NOT NULL DEFAULT ''");
    }
    const projectColumns = this.queryAll<{ name: string }>('PRAGMA table_info(projects)');
    if (!projectColumns.some((col) => col.name === 'custom_phases_json')) {
      db.run("ALTER TABLE projects ADD COLUMN custom_phases_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!projectColumns.some((col) => col.name === 'custom_categories_json')) {
      db.run("ALTER TABLE projects ADD COLUMN custom_categories_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!projectColumns.some((col) => col.name === 'team_members_json')) {
      db.run("ALTER TABLE projects ADD COLUMN team_members_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!projectColumns.some((col) => col.name === 'custom_fields_json')) {
      db.run("ALTER TABLE projects ADD COLUMN custom_fields_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!projectColumns.some((col) => col.name === 'automation_rules_json')) {
      db.run("ALTER TABLE projects ADD COLUMN automation_rules_json TEXT NOT NULL DEFAULT ''");
    }
    if (!projectColumns.some((col) => col.name === 'webhook_url')) {
      db.run("ALTER TABLE projects ADD COLUMN webhook_url TEXT NOT NULL DEFAULT ''");
    }
    if (!projectColumns.some((col) => col.name === 'webhook_platform')) {
      db.run("ALTER TABLE projects ADD COLUMN webhook_platform TEXT NOT NULL DEFAULT 'teams'");
    }
    // Migrate legacy 'blocked' status to 'hold'
    db.run("UPDATE tasks SET status = 'hold' WHERE status = 'blocked'");
  }

  private mapProjectRow(row: Record<string, unknown>): Project {
    return {
      id: String(row.id),
      name: String(row.name),
      code: String(row.code),
      category: String(row.category) as ProjectCategory,
      phase: String(row.phase) as ProjectPhase,
      status: String(row.status) as ProjectStatus,
      description: String(row.description ?? ''),
      clientName: String(row.client_name ?? ''),
      targetGoLive: String(row.target_go_live ?? ''),
      techStack: String(row.tech_stack ?? ''),
      customPhases: parseCustomPhases(row.custom_phases_json),
      customCategories: parseJsonArray(row.custom_categories_json),
      customFields: parseCustomFieldDefs(row.custom_fields_json),
      automationRules:
        typeof row.automation_rules_json === 'string' && row.automation_rules_json.trim()
          ? parseAutomationRules(row.automation_rules_json)
          : DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r })),
      webhookUrl: String(row.webhook_url ?? ''),
      webhookPlatform: (String(row.webhook_platform ?? 'teams') || 'teams') as WebhookPlatform,
      teamMembers: parseTeamMembers(row.team_members_json),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapTaskRow(row: Record<string, unknown>): Task {
    const rawStatus = String(row.status ?? 'todo');
    const normalizedStatus: TaskStatus =
      rawStatus === 'blocked' ? 'hold' : (rawStatus as TaskStatus);
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      title: String(row.title),
      description: String(row.description ?? ''),
      phase: String(row.phase) as ProjectPhase,
      status: normalizedStatus,
      priority: String(row.priority) as TaskPriority,
      owner: String(row.owner ?? ''),
      assignee: String(row.assignee ?? ''),
      startDate: String(row.start_date ?? ''),
      dueDate: String(row.due_date ?? ''),
      subtasks: parseSubTasks(row.subtasks_json),
      tags: parseJsonArray(row.tags_json),
      isMilestone: Boolean(row.is_milestone),
      dependsOn: parseJsonArray(row.depends_on_json),
      sortOrder: Number(row.sort_order ?? 0),
      comments: parseTaskComments(row.comments_json),
      activities: parseTaskActivities(row.activities_json),
      customFields: parseCustomFieldValues(row.custom_fields_json),
      approvalStatus: (String(row.approval_status ?? 'none') || 'none') as ApprovalStatus,
      approvalBy: String(row.approval_by ?? ''),
      approvalAt: String(row.approval_at ?? ''),
      approvalNote: String(row.approval_note ?? ''),
      attachments: parseTaskAttachments(row.attachments_json),
      estimatedHours: Number(row.estimated_hours ?? 0),
      loggedMinutes: Number(row.logged_minutes ?? 0),
      timerStartedAt: String(row.timer_started_at ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapDocRow(row: Record<string, unknown>): DocumentItem {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      title: String(row.title),
      category: String(row.category) as DocCategory,
      status: String(row.status) as DocStatus,
      content: String(row.content ?? ''),
      tags: parseJsonArray(row.tags_json),
      version: Number(row.version ?? 1),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapGuidelineRow(row: Record<string, unknown>): GuidelineItem {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      phase: String(row.phase) as ProjectPhase,
      groupName: String(row.group_name),
      title: String(row.title),
      description: String(row.description),
      whyItMatters: String(row.why_it_matters),
      isCompleted: Number(row.is_completed) === 1,
      priority: String(row.priority) as TaskPriority,
    };
  }

  private mapAiMessageRow(row: Record<string, unknown>): AiMessage {
    return {
      id: String(row.id),
      projectId: String(row.project_id),
      role: String(row.role) as 'user' | 'assistant',
      content: String(row.content),
      actionType: String(row.action_type ?? 'chat') as AiActionType,
      createdAt: String(row.created_at),
    };
  }

  listProjects(): ProjectWithStats[] {
    const rows = this.queryAll('SELECT * FROM projects ORDER BY updated_at DESC');
    return rows.map((row) => {
      const project = this.mapProjectRow(row);
      const tasks = this.listTasks(project.id);
      const docs = this.listDocuments(project.id);
      const guidelines = this.listGuidelines(project.id);
      return {
        ...project,
        stats: computeProjectStats(tasks, docs, guidelines),
      };
    });
  }

  getProject(projectId: string): Project | null {
    const rows = this.queryAll('SELECT * FROM projects WHERE id = ?', [projectId]);
    return rows.length > 0 ? this.mapProjectRow(rows[0]) : null;
  }

  getProjectBundle(projectId: string): ProjectDetailBundle | null {
    const project = this.getProject(projectId);
    if (!project) return null;
    const tasks = this.listTasks(projectId);
    const documents = this.listDocuments(projectId);
    const guidelines = this.listGuidelines(projectId);
    const aiMessages = this.listAiMessages(projectId);
    const stats = computeProjectStats(tasks, documents, guidelines);
    const recommendations = computeNextStepRecommendations(
      project,
      tasks,
      documents,
      guidelines
    );
    const alerts = computeProjectAlerts(project, tasks);
    return {
      project: { ...project, stats },
      tasks,
      documents,
      guidelines,
      recommendations,
      alerts,
      aiMessages,
    };
  }

  createProject(input: CreateProjectInput): ProjectDetailBundle {
    const id = makeId('prj');
    const now = nowIso();
    const savedTemplate = input.templateId
      ? this.listTemplates().find((tpl) => tpl.id === input.templateId)
      : undefined;

    const initialPhases: PhaseDefinition[] = (
      savedTemplate && (!input.customPhases || input.customPhases.length === 0)
        ? savedTemplate.customPhases
        : input.customPhases ?? []
    )
      .filter((p) => p && p.id && p.label)
      .map((p) => ({ ...p, isCustom: true }));
    const initialFields =
      input.customFields ?? savedTemplate?.customFields ?? [];
    const initialRules =
      input.automationRules ??
      savedTemplate?.automationRules ??
      DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
    const initialPhaseId: ProjectPhase = initialPhases[0]?.id ?? '';

    this.run(
      `INSERT INTO projects (
        id, name, code, category, phase, status, description, client_name,
        target_go_live, tech_stack, sip_carrier, ai_voice_provider, sms_gateway,
        custom_phases_json, custom_fields_json, automation_rules_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, '', '', '', ?, ?, ?, ?, ?)`,
      [
        id,
        (input.name ?? '').trim(),
        ((input.code ?? '').trim() || 'PRJ-001').toUpperCase(),
        input.category || savedTemplate?.category || 'general',
        initialPhaseId,
        (input.description ?? '').trim(),
        (input.clientName ?? '').trim(),
        (input.targetGoLive ?? '').trim(),
        (input.techStack ?? '').trim(),
        JSON.stringify(initialPhases),
        JSON.stringify(initialFields),
        JSON.stringify(initialRules),
        now,
        now,
      ]
    );

    if (savedTemplate) {
      savedTemplate.tasks.forEach((t, idx) => {
        this.run(
          `INSERT INTO tasks (
            id, project_id, title, description, phase, status, priority, owner, assignee, start_date, due_date,
            subtasks_json, tags_json, is_milestone, depends_on_json, sort_order, comments_json, activities_json, custom_fields_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'todo', ?, '', '', '', '', ?, ?, ?, '[]', ?, '[]', '[]', ?, ?, ?)`,
          [
            makeId('tsk'),
            id,
            t.title,
            t.description,
            t.phase || initialPhaseId,
            t.priority,
            JSON.stringify((t.subtasks ?? []).map((st) => ({ ...st, isCompleted: false }))),
            JSON.stringify(t.tags ?? []),
            t.isMilestone ? 1 : 0,
            idx,
            JSON.stringify(t.customFields ?? {}),
            now,
            now,
          ]
        );
      });
    } else if (input.applyTemplate) {
      const blueprint = getBlueprintForCategory(input.category);
      for (const task of blueprint.tasks) {
        this.run(
          `INSERT INTO tasks (
            id, project_id, title, description, phase, status, priority, owner, assignee, start_date, due_date, subtasks_json, tags_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'todo', ?, '', '', '', '', '[]', ?, ?, ?)`,
          [
            makeId('tsk'),
            id,
            task.title,
            task.description,
            initialPhaseId,
            task.priority,
            JSON.stringify(task.tags),
            now,
            now,
          ]
        );
      }

      for (const guide of blueprint.guidelines) {
        this.run(
          `INSERT INTO guidelines (
            id, project_id, phase, group_name, title, description, why_it_matters, is_completed, priority
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [
            makeId('gdl'),
            id,
            initialPhaseId,
            guide.groupName,
            guide.title,
            guide.description,
            guide.whyItMatters,
            guide.priority,
          ]
        );
      }

      for (const docCat of blueprint.initialDocCategories) {
        const tpl = getDocumentTemplate(docCat, input.name.trim());
        this.run(
          `INSERT INTO documents (
            id, project_id, title, category, status, content, tags_json, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'draft', ?, ?, 1, ?, ?)`,
          [
            makeId('doc'),
            id,
            tpl.title,
            docCat,
            tpl.content,
            JSON.stringify(tpl.tags),
            now,
            now,
          ]
        );
      }
    }

    this.persist();
    return this.getProjectBundle(id)!;
  }

  updateProject(input: UpdateProjectInput): ProjectWithStats | null {
    const existing = this.getProject(input.id);
    if (!existing) return null;
    const now = nowIso();
    const nextCustomPhases = input.customPhases ?? existing.customPhases;
    const nextCustomCategories =
      input.customCategories !== undefined
        ? Array.from(
            new Set(input.customCategories.map((c) => String(c).trim()).filter(Boolean))
          )
        : existing.customCategories ?? [];
    const nextCustomFields = input.customFields ?? existing.customFields ?? [];
    const nextAutomationRules =
      input.automationRules ??
      existing.automationRules ??
      DEFAULT_AUTOMATION_RULES.map((r) => ({ ...r }));
    const nextTeamMembers = input.teamMembers ?? existing.teamMembers;

    // If any custom phase was deleted, safely move affected tasks to unassigned ('')
    // and move project.phase to the first remaining custom phase (or '')
    let nextProjectPhase = input.phase ?? existing.phase;
    if (input.customPhases !== undefined) {
      const nextIds = new Set(nextCustomPhases.map((p) => p.id));
      const removedIds = existing.customPhases
        .map((p) => p.id)
        .filter((pid) => !nextIds.has(pid));
      for (const removedId of removedIds) {
        this.run(
          "UPDATE tasks SET phase = '', updated_at = ? WHERE project_id = ? AND phase = ?",
          [now, input.id, removedId]
        );
        if (nextProjectPhase === removedId) {
          nextProjectPhase = nextCustomPhases[0]?.id ?? '';
        }
      }
      if (!nextProjectPhase && nextCustomPhases.length > 0 && input.phase === undefined) {
        nextProjectPhase = nextCustomPhases[0].id;
      }
    }

    this.run(
      `UPDATE projects SET
        name = ?, code = ?, category = ?, phase = ?, status = ?, description = ?,
        client_name = ?, target_go_live = ?, tech_stack = ?, custom_phases_json = ?, custom_categories_json = ?,
        custom_fields_json = ?, automation_rules_json = ?, webhook_url = ?, webhook_platform = ?, team_members_json = ?, updated_at = ?
      WHERE id = ?`,
      [
        input.name ?? existing.name,
        input.code ?? existing.code,
        input.category ?? existing.category,
        nextProjectPhase,
        input.status ?? existing.status,
        input.description ?? existing.description,
        input.clientName ?? existing.clientName,
        input.targetGoLive ?? existing.targetGoLive,
        input.techStack ?? existing.techStack,
        JSON.stringify(nextCustomPhases),
        JSON.stringify(nextCustomCategories),
        JSON.stringify(nextCustomFields),
        JSON.stringify(nextAutomationRules),
        input.webhookUrl !== undefined ? input.webhookUrl.trim() : (existing.webhookUrl ?? ''),
        input.webhookPlatform ?? existing.webhookPlatform ?? 'teams',
        JSON.stringify(nextTeamMembers),
        now,
        input.id,
      ]
    );
    this.persist();
    const updated = this.getProject(input.id)!;
    return {
      ...updated,
      stats: computeProjectStats(
        this.listTasks(input.id),
        this.listDocuments(input.id),
        this.listGuidelines(input.id)
      ),
    };
  }

  deleteProject(projectId: string): boolean {
    this.run('DELETE FROM projects WHERE id = ?', [projectId]);
    this.persist();
    return true;
  }

  listTasks(projectId: string): Task[] {
    const rows = this.queryAll(
      'SELECT * FROM tasks WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC',
      [projectId]
    );
    return rows.map((r) => this.mapTaskRow(r));
  }

  listAllTasks(): CrossProjectTask[] {
    const projects = this.queryAll('SELECT * FROM projects').map((r) => this.mapProjectRow(r));
    const projectMap = new Map(projects.map((p) => [p.id, p]));
    const rows = this.queryAll(
      'SELECT * FROM tasks ORDER BY CASE WHEN due_date = \'\' THEN 1 ELSE 0 END, due_date ASC, sort_order ASC, created_at ASC'
    );
    return rows
      .map((r) => this.mapTaskRow(r))
      .map((t) => {
        const prj = projectMap.get(t.projectId);
        return {
          ...t,
          projectName: prj?.name ?? 'Unknown Project',
          projectCode: prj?.code ?? '',
          projectPhases: prj?.customPhases ?? [],
        };
      });
  }

  createTask(input: CreateTaskInput): Task {
    if ((input.status ?? 'todo') === 'done' && (input.dependsOn?.length ?? 0) > 0) {
      const ids = Array.from(new Set(input.dependsOn!.filter(Boolean)));
      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        const depRows = this.queryAll<{ id: string; title: string; status: string }>(
          `SELECT id, title, status FROM tasks WHERE id IN (${placeholders})`,
          ids
        );
        const unresolved = getUnresolvedDependencies(
          ids,
          depRows.map((d) => ({
            id: String(d.id),
            title: String(d.title),
            status: String(d.status) as Task['status'],
          }))
        );
        if (unresolved.length > 0) {
          throw new DependencyBlockedError(unresolved);
        }
      }
    }
    const id = makeId('tsk');
    const now = nowIso();
    const existingCount = this.queryAll<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM tasks WHERE project_id = ?',
      [input.projectId]
    )[0]?.cnt ?? 0;
    const initialActivities: TaskActivity[] = [
      {
        id: makeId('act'),
        actor: 'Team',
        action: 'created',
        detail: input.title.trim(),
        createdAt: now,
      },
    ];
    this.run(
      `INSERT INTO tasks (
        id, project_id, title, description, phase, status, priority, owner, assignee, start_date, due_date,
        subtasks_json, tags_json, is_milestone, depends_on_json, sort_order, comments_json, activities_json, custom_fields_json,
        approval_status, approval_by, approval_at, approval_note, attachments_json, estimated_hours, logged_minutes, timer_started_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, '', '', '', ?, ?, ?, '', ?, ?)`,
      [
        id,
        input.projectId,
        input.title.trim(),
        (input.description ?? '').trim(),
        input.phase,
        input.status ?? 'todo',
        input.priority ?? 'medium',
        (input.owner ?? '').trim(),
        (input.assignee ?? '').trim(),
        (input.startDate ?? '').trim(),
        (input.dueDate ?? '').trim(),
        JSON.stringify(input.subtasks ?? []),
        JSON.stringify(input.tags ?? []),
        input.isMilestone ? 1 : 0,
        JSON.stringify(input.dependsOn ?? []),
        input.sortOrder ?? existingCount,
        JSON.stringify(initialActivities),
        JSON.stringify(input.customFields ?? {}),
        input.approvalStatus ?? 'none',
        JSON.stringify(input.attachments ?? []),
        Number(input.estimatedHours ?? 0),
        Math.max(0, Math.round(Number(input.loggedMinutes ?? 0))),
        now,
        now,
      ]
    );
    this.touchProject(input.projectId);
    this.persist();
    const rows = this.queryAll('SELECT * FROM tasks WHERE id = ?', [id]);
    return this.mapTaskRow(rows[0]);
  }

  updateTask(input: UpdateTaskInput): Task | null {
    const rows = this.queryAll('SELECT * FROM tasks WHERE id = ?', [input.id]);
    if (rows.length === 0) return null;
    const existing = this.mapTaskRow(rows[0]);
    const project = this.getProject(existing.projectId);
    const rules = project?.automationRules ?? [];
    const candidateDeps = (
      input.dependsOn !== undefined ? input.dependsOn : existing.dependsOn ?? []
    ).filter((d) => d && d !== existing.id);
    const hasAutoCompleteRule =
      existing.status !== 'done' &&
      input.subtasks !== undefined &&
      input.status === undefined &&
      rules.some(
        (r) =>
          r.enabled &&
          r.trigger === 'all_subtasks_done' &&
          r.action === 'mark_task_done'
      );
    let blockAutoComplete = false;
    if (candidateDeps.length > 0 && (input.status === 'done' || hasAutoCompleteRule)) {
      const uniqueIds = Array.from(new Set(candidateDeps));
      const placeholders = uniqueIds.map(() => '?').join(',');
      const depRows = this.queryAll<{ id: string; title: string; status: string }>(
        `SELECT id, title, status FROM tasks WHERE id IN (${placeholders})`,
        uniqueIds
      );
      const unresolved = getUnresolvedDependencies(
        uniqueIds,
        depRows.map((d) => ({
          id: String(d.id),
          title: String(d.title),
          status: String(d.status) as Task['status'],
        })),
        existing.id
      );
      if (unresolved.length > 0) {
        if (input.status === 'done') {
          throw new DependencyBlockedError(unresolved);
        }
        blockAutoComplete = true;
      }
    }

    const now = nowIso();
    const { next } = applyTaskUpdateWithRules(existing, input, rules, now, {
      blockAutoComplete,
    });
    this.run(
      `UPDATE tasks SET
        title = ?, description = ?, phase = ?, status = ?, priority = ?,
        owner = ?, assignee = ?, start_date = ?, due_date = ?, subtasks_json = ?, tags_json = ?,
        is_milestone = ?, depends_on_json = ?, sort_order = ?, comments_json = ?, activities_json = ?, custom_fields_json = ?,
        approval_status = ?, approval_by = ?, approval_at = ?, approval_note = ?,
        attachments_json = ?, estimated_hours = ?, logged_minutes = ?, timer_started_at = ?, updated_at = ?
      WHERE id = ?`,
      [
        next.title,
        next.description,
        next.phase,
        next.status,
        next.priority,
        next.owner,
        next.assignee,
        next.startDate,
        next.dueDate,
        JSON.stringify(next.subtasks),
        JSON.stringify(next.tags),
        next.isMilestone ? 1 : 0,
        JSON.stringify(next.dependsOn ?? []),
        next.sortOrder ?? 0,
        JSON.stringify(next.comments ?? []),
        JSON.stringify(next.activities ?? []),
        JSON.stringify(next.customFields ?? {}),
        next.approvalStatus ?? 'none',
        next.approvalBy ?? '',
        next.approvalAt ?? '',
        next.approvalNote ?? '',
        JSON.stringify(next.attachments ?? []),
        Number(next.estimatedHours ?? 0),
        Math.max(0, Math.round(Number(next.loggedMinutes ?? 0))),
        next.timerStartedAt ?? '',
        now,
        input.id,
      ]
    );
    this.touchProject(existing.projectId);
    this.persist();
    const updatedRows = this.queryAll('SELECT * FROM tasks WHERE id = ?', [input.id]);
    return this.mapTaskRow(updatedRows[0]);
  }

  duplicateTask(taskId: string): Task | null {
    const rows = this.queryAll('SELECT * FROM tasks WHERE id = ?', [taskId]);
    if (rows.length === 0) return null;
    const src = this.mapTaskRow(rows[0]);
    return this.createTask({
      projectId: src.projectId,
      title: `${src.title} (Copy)`,
      description: src.description,
      phase: src.phase,
      status: 'todo',
      priority: src.priority,
      owner: src.owner,
      assignee: src.assignee,
      startDate: src.startDate,
      dueDate: src.dueDate,
      subtasks: (src.subtasks ?? []).map((st) => ({
        ...st,
        id: makeId('sub'),
        isCompleted: false,
      })),
      tags: [...src.tags],
      isMilestone: src.isMilestone,
      dependsOn: [...(src.dependsOn ?? [])],
      sortOrder: (src.sortOrder ?? 0) + 1,
      customFields: { ...(src.customFields ?? {}) },
    });
  }

  listTemplates(): ProjectTemplate[] {
    const rows = this.queryAll(
      'SELECT * FROM project_templates ORDER BY created_at DESC'
    );
    return rows.map((r) => {
      let payload: Partial<ProjectTemplate> = {};
      try {
        payload = JSON.parse(String(r.payload_json ?? '{}'));
      } catch {
        payload = {};
      }
      return {
        id: String(r.id),
        name: String(r.name),
        description: String(r.description ?? ''),
        category: String(r.category ?? 'general') as ProjectCategory,
        customPhases: Array.isArray(payload.customPhases) ? payload.customPhases : [],
        customFields: Array.isArray(payload.customFields) ? payload.customFields : [],
        automationRules: Array.isArray(payload.automationRules) ? payload.automationRules : [],
        tasks: Array.isArray(payload.tasks) ? payload.tasks : [],
        createdAt: String(r.created_at),
      };
    });
  }

  saveProjectAsTemplate(
    projectId: string,
    name: string,
    description = ''
  ): ProjectTemplate | null {
    const bundle = this.getProjectBundle(projectId);
    if (!bundle) return null;
    const id = makeId('tpl');
    const now = nowIso();
    const payload = {
      customPhases: bundle.project.customPhases,
      customFields: bundle.project.customFields ?? [],
      automationRules: bundle.project.automationRules ?? [],
      tasks: bundle.tasks.map((t) => ({
        title: t.title,
        description: t.description,
        phase: t.phase,
        priority: t.priority,
        isMilestone: Boolean(t.isMilestone),
        subtasks: (t.subtasks ?? []).map((st) => ({ ...st, isCompleted: false })),
        tags: [...t.tags],
        customFields: { ...(t.customFields ?? {}) },
      })),
    };
    this.run(
      `INSERT INTO project_templates (id, name, description, category, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        id,
        name.trim() || `${bundle.project.name} Template`,
        description.trim() || bundle.project.description,
        bundle.project.category,
        JSON.stringify(payload),
        now,
      ]
    );
    this.persist();
    return this.listTemplates().find((tpl) => tpl.id === id) ?? null;
  }

  deleteTemplate(templateId: string): boolean {
    this.run('DELETE FROM project_templates WHERE id = ?', [templateId]);
    this.persist();
    return true;
  }

  deleteTask(taskId: string): boolean {
    const rows = this.queryAll('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    this.run('DELETE FROM tasks WHERE id = ?', [taskId]);
    if (rows.length > 0) this.touchProject(String(rows[0].project_id));
    this.persist();
    return true;
  }

  listDocuments(projectId: string): DocumentItem[] {
    const rows = this.queryAll(
      'SELECT * FROM documents WHERE project_id = ? ORDER BY updated_at DESC',
      [projectId]
    );
    return rows.map((r) => this.mapDocRow(r));
  }

  createDocument(input: CreateDocInput): DocumentItem {
    const id = makeId('doc');
    const now = nowIso();
    this.run(
      `INSERT INTO documents (
        id, project_id, title, category, status, content, tags_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        input.projectId,
        input.title.trim(),
        input.category,
        input.status ?? 'draft',
        input.content,
        JSON.stringify(input.tags ?? []),
        now,
        now,
      ]
    );
    this.touchProject(input.projectId);
    this.persist();
    const rows = this.queryAll('SELECT * FROM documents WHERE id = ?', [id]);
    return this.mapDocRow(rows[0]);
  }

  updateDocument(input: UpdateDocInput): DocumentItem | null {
    const rows = this.queryAll('SELECT * FROM documents WHERE id = ?', [input.id]);
    if (rows.length === 0) return null;
    const existing = this.mapDocRow(rows[0]);
    const now = nowIso();
    const nextVersion =
      input.content !== undefined && input.content !== existing.content
        ? existing.version + 1
        : existing.version;
    this.run(
      `UPDATE documents SET
        title = ?, category = ?, status = ?, content = ?, tags_json = ?, version = ?, updated_at = ?
      WHERE id = ?`,
      [
        input.title ?? existing.title,
        input.category ?? existing.category,
        input.status ?? existing.status,
        input.content ?? existing.content,
        JSON.stringify(input.tags ?? existing.tags),
        nextVersion,
        now,
        input.id,
      ]
    );
    this.touchProject(existing.projectId);
    this.persist();
    const updatedRows = this.queryAll('SELECT * FROM documents WHERE id = ?', [input.id]);
    return this.mapDocRow(updatedRows[0]);
  }

  deleteDocument(docId: string): boolean {
    const rows = this.queryAll('SELECT project_id FROM documents WHERE id = ?', [docId]);
    this.run('DELETE FROM documents WHERE id = ?', [docId]);
    if (rows.length > 0) this.touchProject(String(rows[0].project_id));
    this.persist();
    return true;
  }

  listGuidelines(projectId: string): GuidelineItem[] {
    const rows = this.queryAll(
      'SELECT * FROM guidelines WHERE project_id = ? ORDER BY rowid ASC',
      [projectId]
    );
    return rows.map((r) => this.mapGuidelineRow(r));
  }

  toggleGuideline(guidelineId: string, isCompleted: boolean): GuidelineItem | null {
    const rows = this.queryAll('SELECT * FROM guidelines WHERE id = ?', [guidelineId]);
    if (rows.length === 0) return null;
    const existing = this.mapGuidelineRow(rows[0]);
    this.run('UPDATE guidelines SET is_completed = ? WHERE id = ?', [
      isCompleted ? 1 : 0,
      guidelineId,
    ]);
    this.touchProject(existing.projectId);
    this.persist();
    return { ...existing, isCompleted };
  }

  listAiMessages(projectId: string): AiMessage[] {
    const rows = this.queryAll(
      'SELECT * FROM ai_messages WHERE project_id = ? ORDER BY created_at ASC',
      [projectId]
    );
    return rows.map((r) => this.mapAiMessageRow(r));
  }

  addAiMessage(
    projectId: string,
    role: 'user' | 'assistant',
    content: string,
    actionType: AiActionType
  ): AiMessage {
    const id = makeId('msg');
    const now = nowIso();
    this.run(
      `INSERT INTO ai_messages (id, project_id, role, content, action_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, projectId, role, content, actionType, now]
    );
    this.persist();
    return { id, projectId, role, content, actionType, createdAt: now };
  }

  clearAiMessages(projectId: string): boolean {
    this.run('DELETE FROM ai_messages WHERE project_id = ?', [projectId]);
    this.persist();
    return true;
  }

  getSettings(): AppSettings {
    const rows = this.queryAll<{ key: string; value: string }>('SELECT key, value FROM settings');
    const map = new Map<string, string>(rows.map((r) => [String(r.key), String(r.value)]));
    const rawLang = map.get('language');
    return {
      language: rawLang === 'en' ? 'en' : 'th',
      aiProvider: (map.get('aiProvider') as AppSettings['aiProvider']) || DEFAULT_SETTINGS.aiProvider,
      geminiApiKey: map.get('geminiApiKey') ?? DEFAULT_SETTINGS.geminiApiKey,
      geminiModel: map.get('geminiModel') || DEFAULT_SETTINGS.geminiModel,
      openaiApiKey: map.get('openaiApiKey') ?? DEFAULT_SETTINGS.openaiApiKey,
      openaiModel: map.get('openaiModel') || DEFAULT_SETTINGS.openaiModel,
      openaiBaseUrl: map.get('openaiBaseUrl') || DEFAULT_SETTINGS.openaiBaseUrl,
    };
  }

  saveSettings(partial: Partial<AppSettings>): AppSettings {
    const merged: AppSettings = { ...this.getSettings(), ...partial };
    for (const [key, value] of Object.entries(merged)) {
      this.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, String(value ?? '')]
      );
    }
    this.persist();
    return merged;
  }

  exportBinary(): Uint8Array {
    return this.requireDb().export();
  }

  importBinary(bytes: Uint8Array): void {
    if (!this.sql) throw new Error('SQL.js not initialized');
    const nextDb = new this.sql.Database(bytes);
    // Validate tables exist
    nextDb.exec('SELECT count(*) FROM projects');
    this.db?.close();
    this.db = nextDb;
    this.createSchema();
    this.persist();
  }

  listProjectFiles(projectId: string): ProjectFileItem[] {
    const rows = this.queryAll(
      `SELECT id, project_id, file_name, mime_type, size_bytes, category, note, uploaded_by, external_url, created_at
       FROM project_files WHERE project_id = ? ORDER BY created_at DESC`,
      [projectId]
    );
    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.project_id),
      fileName: String(r.file_name),
      mimeType: String(r.mime_type || 'application/octet-stream'),
      sizeBytes: Number(r.size_bytes ?? 0),
      category: String(r.category || 'other'),
      note: String(r.note ?? ''),
      uploadedBy: String(r.uploaded_by ?? ''),
      externalUrl: String(r.external_url ?? ''),
      createdAt: String(r.created_at),
    }));
  }

  createProjectFile(input: UploadProjectFileInput): ProjectFileItem {
    const id = makeId('fil');
    const now = nowIso();
    const contentBase64 = (input.contentBase64 ?? '').trim();
    const sizeBytes =
      input.sizeBytes !== undefined
        ? Number(input.sizeBytes)
        : contentBase64
        ? Buffer.from(contentBase64, 'base64').length
        : 0;
    this.run(
      `INSERT INTO project_files (
         id, project_id, file_name, mime_type, size_bytes, category, note, uploaded_by, external_url, content_base64, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.projectId,
        input.fileName.trim(),
        (input.mimeType || 'application/octet-stream').trim(),
        sizeBytes,
        (input.category || 'other').trim(),
        (input.note || '').trim(),
        (input.uploadedBy || '').trim(),
        (input.externalUrl || '').trim(),
        contentBase64,
        now,
      ]
    );
    this.touchProject(input.projectId);
    this.persist();
    return this.listProjectFiles(input.projectId).find((f) => f.id === id)!;
  }

  getProjectFileWithContent(
    fileId: string
  ): (ProjectFileItem & { contentBase64: string }) | null {
    const rows = this.queryAll('SELECT * FROM project_files WHERE id = ?', [fileId]);
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: String(r.id),
      projectId: String(r.project_id),
      fileName: String(r.file_name),
      mimeType: String(r.mime_type || 'application/octet-stream'),
      sizeBytes: Number(r.size_bytes ?? 0),
      category: String(r.category || 'other'),
      note: String(r.note ?? ''),
      uploadedBy: String(r.uploaded_by ?? ''),
      externalUrl: String(r.external_url ?? ''),
      createdAt: String(r.created_at),
      contentBase64: String(r.content_base64 ?? ''),
    };
  }

  deleteProjectFile(fileId: string): boolean {
    const rows = this.queryAll('SELECT project_id FROM project_files WHERE id = ?', [fileId]);
    this.run('DELETE FROM project_files WHERE id = ?', [fileId]);
    if (rows.length > 0) this.touchProject(String(rows[0].project_id));
    this.persist();
    return true;
  }

  private touchProject(projectId: string): void {
    this.run('UPDATE projects SET updated_at = ? WHERE id = ?', [nowIso(), projectId]);
  }
}
