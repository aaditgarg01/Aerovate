import { describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('./_lib/teamFormation.js', async importOriginal => {
  const actual = await importOriginal<typeof import('./_lib/teamFormation.js')>();
  return { ...actual, getPool: () => ({ query, connect: vi.fn() }) };
});

const list = (await import('./certificates/index.js')).default;
const file = (await import('./certificates/file.js')).default;

function call(handler: (q: VercelRequest, s: VercelResponse) => unknown, opts: { method?: string; authorization?: string; url?: string; ip?: string } = {}) {
  const out: { status: number; json: unknown } = { status: 200, json: undefined };
  const res = {
    setHeader: vi.fn(),
    status(code: number) { out.status = code; return res; },
    json(payload: unknown) { out.json = payload; return res; },
  } as unknown as VercelResponse;
  const req = {
    method: opts.method ?? 'GET', url: opts.url ?? '/api/certificates',
    headers: { 'x-forwarded-for': opts.ip ?? '2.2.2.2', ...(opts.authorization ? { authorization: opts.authorization } : {}) },
    socket: {},
  } as unknown as VercelRequest;
  return Promise.resolve(handler(req, res)).then(() => out);
}

describe('Certificates API', () => {
  it('only accepts GET', async () => {
    expect((await call(list, { method: 'POST', ip: '3.3.3.1' })).status).toBe(405);
    expect((await call(file, { method: 'POST', ip: '3.3.3.2' })).status).toBe(405);
  });

  it('requires a sign-in token and never touches the database without one', async () => {
    expect((await call(list, { ip: '3.3.3.3' })).status).toBe(401);
    expect((await call(file, { url: '/api/certificates/file?id=1', ip: '3.3.3.4' })).status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it('reports a clear error when Neon Auth is not configured', async () => {
    const out = await call(list, { authorization: 'Bearer abc', ip: '3.3.3.5' });
    expect(out.status).toBe(500);
    expect(query).not.toHaveBeenCalled();
  });
});
