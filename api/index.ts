import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiRequestHandler } from '../server/index';
import { PostgresProjectDatabase } from '../server/postgresDb';

type ServerlessHandler = (req: IncomingMessage & { body?: unknown }, res: ServerResponse) => Promise<void>;

let cachedHandlerPromise: Promise<ServerlessHandler> | null = null;

function resolvePostgresConnectionString(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.SUPABASE_DB_URL ||
    ''
  ).trim();
}

async function getOrInitHandler(): Promise<ServerlessHandler | null> {
  const connStr = resolvePostgresConnectionString();
  if (!connStr) return null;

  if (!cachedHandlerPromise) {
    cachedHandlerPromise = (async () => {
      const db = new PostgresProjectDatabase({ connectionString: connStr });
      await db.init();
      return createApiRequestHandler({
        db,
        dbEngine: 'postgres',
        isServerless: true,
      });
    })().catch((err) => {
      cachedHandlerPromise = null;
      throw err;
    });
  }
  return cachedHandlerPromise;
}

/**
 * Vercel Serverless Function catch-all entry point for /api/*
 * Rewritten via vercel.json: /api/(.*) -> /api?__route=$1
 */
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  try {
    // Reconstruct clean /api/<route> URL from vercel.json rewrite query param
    const parsedUrl = new URL(req.url ?? '/api/health', `https://${req.headers.host ?? 'localhost'}`);
    const rewrittenRoute = parsedUrl.searchParams.get('__route');
    if (rewrittenRoute !== null) {
      parsedUrl.searchParams.delete('__route');
      const qs = parsedUrl.searchParams.toString();
      req.url = `/api/${rewrittenRoute.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
    }

    const appHandler = await getOrInitHandler();
    if (!appHandler) {
      const payload = JSON.stringify({
        ok: false,
        unconfigured: true,
        error:
          'DATABASE_URL is not configured yet. Add your Supabase PostgreSQL connection string in Vercel Environment Variables to enable 24/7 Cloud Team Database.',
      });
      res.writeHead(503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload),
      });
      res.end(payload);
      return;
    }

    await appHandler(req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const payload = JSON.stringify({ ok: false, error: message });
    if (!res.headersSent) {
      res.writeHead(500, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload),
      });
      res.end(payload);
    }
  }
}
