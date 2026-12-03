// Shared pieces for the Team Formation API routes (api/team-formation/*).
// The folder name starts with "_" so Vercel does not expose it as a route.
//
// The browser never talks to Neon directly: it calls these routes, and the routes talk to
// Postgres with DATABASE_URL_POOLED (falling back to DATABASE_URL). The availability checks
// return only a boolean, so nobody can read other teams' emails or phone numbers.

import type { VercelRequest, VercelResponse } from '@vercel/node';
import pg from 'pg';

export const MAX_TEAM_SIZE = 5;
// Only VIT addresses are accepted: name@vitstudent.ac.in or name@vit.ac.in.
export const EMAIL_RE = /^[^\s@]+@(vitstudent\.ac\.in|vit\.ac\.in)$/i;
export const PHONE_RE = /^\d{10}$/;

export const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
export const normReg = (v: unknown): string => str(v).toUpperCase();

// ---- database -----------------------------------------------------------------------------

let pool: pg.Pool | undefined;

/** One small pool per server instance, created on first use. */
export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    pool = new pg.Pool({ connectionString, max: 3, idleTimeoutMillis: 10_000 });
  }
  return pool;
}

// ---- rate limiting ------------------------------------------------------------------------

// Small per-IP limiter so the public endpoints can't be hammered. It lives in memory, so on
// serverless it is per warm instance: a speed bump, not a hard guarantee.
const hits = new Map<string, { count: number; reset: number }>();

export function rateLimited(req: VercelRequest, route: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  const forwarded = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
  const key = `${ip}:${route}`;
  const entry = hits.get(key);
  if (!entry || now > entry.reset) {
    hits.set(key, { count: 1, reset: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

// ---- request helpers ----------------------------------------------------------------------

/** Returns the parsed JSON body whether or not the platform already parsed it. */
export function readBody(req: VercelRequest): Record<string, unknown> {
  const b = req.body as unknown;
  if (b && typeof b === 'object') return b as Record<string, unknown>;
  if (typeof b === 'string') {
    try {
      const parsed: unknown = JSON.parse(b);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

/** Answers 405 for anything but POST. Returns true when it has already responded. */
export function postOnly(req: VercelRequest, res: VercelResponse): boolean {
  if (req.method === 'POST') return false;
  res.setHeader('Allow', 'POST');
  res.status(405).json({ success: false, error: 'Method not allowed' });
  return true;
}

// ---- validation ---------------------------------------------------------------------------

export interface TeamInput {
  teamName: string;
  teamSize: number;
  leaderName: string;
  leaderReg: string;
  leaderEmail: string;
  leaderPhone: string;
  teammates: string[];
  confirmed: boolean;
}

export function parseInput(body: Record<string, unknown>): TeamInput {
  const size = body.teamSize;
  return {
    teamName: str(body.teamName).toUpperCase(),
    teamSize: typeof size === 'number' && Number.isInteger(size) ? size : parseInt(String(size), 10),
    leaderName: str(body.leaderName),
    leaderReg: normReg(body.leaderReg),
    leaderEmail: str(body.leaderEmail),
    leaderPhone: str(body.leaderPhone),
    teammates: Array.isArray(body.teammateRegs) ? body.teammateRegs.map(normReg) : [],
    confirmed: body.confirmed === true,
  };
}

/** Returns an error string, or null when the payload is valid. */
export function validate(b: TeamInput): string | null {
  if (!b.teamName) return 'Team Name is required.';
  if (b.teamName.length > 60) return 'Team Name is too long.';
  if (!Number.isInteger(b.teamSize) || b.teamSize < 1 || b.teamSize > MAX_TEAM_SIZE) {
    return `Team Size must be between 1 and ${MAX_TEAM_SIZE}.`;
  }
  if (!b.leaderName || b.leaderName.length > 100) return 'Team Leader Name is required.';
  if (!b.leaderReg || b.leaderReg.length > 30) return 'Team Leader Registration Number is required.';
  if (!EMAIL_RE.test(b.leaderEmail) || b.leaderEmail.length > 150) return 'Please enter a VIT Domain email.';
  if (!PHONE_RE.test(b.leaderPhone)) return 'Please enter a valid 10-digit phone number.';
  if (b.teammates.length !== b.teamSize - 1) return 'Teammate count does not match the Team Size.';
  if (b.teammates.some((r) => !r || r.length > 30)) return 'Every teammate needs a Registration Number.';
  const all = [b.leaderReg, ...b.teammates];
  if (new Set(all).size !== all.length) {
    return "Each teammate must have a different Registration Number, and it can't match the Team Leader's.";
  }
  if (b.confirmed !== true) return 'Please confirm before submitting.';
  return null;
}
