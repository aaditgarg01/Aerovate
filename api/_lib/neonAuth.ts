// Verifies the Neon Auth token the browser sends as `Authorization: Bearer <token>`.
// The email is taken from the verified token (never from the request), so a person can only
// ever reach their own certificates. Starts with "_" so Vercel does not expose it as a route.

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface CertUser { email: string; name: string; picture: string }

const BASE_URL = (process.env.NEON_AUTH_BASE_URL || '').replace(/\/+$/, '');
const ALLOWED_DOMAINS = (process.env.ALLOWED_EMAIL_DOMAINS || 'vitstudent.ac.in,vit.ac.in')
  .split(',').map(d => d.trim().toLowerCase()).filter(Boolean);

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
const getJwks = () => (jwks ??= createRemoteJWKSet(new URL(`${BASE_URL}/.well-known/jwks.json`)));

/** Returns the signed-in user, or sends the error response and returns null. */
export async function requireNeonUser(req: VercelRequest, res: VercelResponse): Promise<CertUser | null> {
  const header = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ success: false, error: 'Please sign in with Google.' });
    return null;
  }
  if (!BASE_URL) {
    res.status(500).json({ success: false, error: 'Certificates are not configured yet.' });
    return null;
  }
  try {
    // Neon Auth sets both `iss` and `aud` to the origin of the Auth URL.
    const origin = new URL(BASE_URL).origin;
    const { payload } = await jwtVerify(token, getJwks(), { algorithms: ['EdDSA'], issuer: origin, audience: origin });
    const email = String(payload.email || '').toLowerCase();
    if (!email || payload.emailVerified !== true) {
      res.status(401).json({ success: false, error: 'Your Google email is not verified.' });
      return null;
    }
    if (!ALLOWED_DOMAINS.some(d => email.endsWith(`@${d}`))) {
      res.status(403).json({ success: false, error: `Please sign in with your official VIT email (@${ALLOWED_DOMAINS[0]}).` });
      return null;
    }
    return { email, name: String(payload.name || ''), picture: String(payload.image || '') };
  } catch {
    // Expired or invalid token: the frontend asks the person to sign in again.
    res.status(401).json({ success: false, error: 'Your sign-in has expired. Please sign in again.' });
    return null;
  }
}
