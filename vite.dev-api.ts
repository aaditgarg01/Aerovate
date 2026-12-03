// Dev-only: serves the Vercel-style functions in /api while running `npm run dev`,
// so Team Formation works locally without the Vercel CLI. It is not used in production
// builds, where Vercel runs the same files as serverless functions.

import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadEnv, type Plugin } from 'vite';

type Handler = (req: unknown, res: unknown) => unknown;

/** Finds the function file for a URL path: /api/a/b -> api/a/b.ts or api/a/b/index.ts */
function resolveHandlerFile(root: string, pathname: string): string | null {
  const clean = pathname.replace(/\/+$/, '');
  if (!clean.startsWith('/api/') || clean.includes('..') || clean.split('/').some(part => part.startsWith('_'))) return null;
  for (const candidate of [`${clean}.ts`, `${clean}/index.ts`]) {
    const file = path.join(root, candidate);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise(resolve => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

export function devApi(): Plugin {
  return {
    name: 'aerovate-dev-api',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root;
      // Make the database settings from .env visible to the functions (server side only).
      const env = loadEnv(server.config.mode, root, '');
      for (const key of ['DATABASE_URL', 'DATABASE_URL_POOLED', 'NEON_AUTH_BASE_URL', 'ALLOWED_EMAIL_DOMAINS', 'AWS_ENDPOINT_URL_S3', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'S3_BUCKET']) {
        if (env[key] && !process.env[key]) process.env[key] = env[key];
      }

      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0];
        if (!pathname.startsWith('/api/')) return next();
        const file = resolveHandlerFile(root, pathname);
        if (!file) return next();

        const out = res as ServerResponse & { status?: (code: number) => unknown; json?: (body: unknown) => unknown };
        out.status = (code: number) => { out.statusCode = code; return out; };
        out.json = (body: unknown) => {
          out.setHeader('Content-Type', 'application/json');
          out.end(JSON.stringify(body));
          return out;
        };
        try {
          (req as IncomingMessage & { body?: unknown }).body = await readJson(req);
          const mod = await server.ssrLoadModule(file) as { default?: Handler };
          if (typeof mod.default !== 'function') return next();
          await mod.default(req, out);
        } catch (err) {
          server.config.logger.error(`[dev-api] ${pathname} failed: ${(err as Error).message}`);
          if (!out.headersSent) { out.statusCode = 500; out.setHeader('Content-Type', 'application/json'); out.end(JSON.stringify({ error: 'Server error' })); }
        }
      });
    },
  };
}