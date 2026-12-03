// GET /api/certificates  (Authorization: Bearer <Neon Auth token>)
//   -> 200 { success, user, certificates: [{ id, event_name, issued_at }] }
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPool, rateLimited } from '../_lib/teamFormation.js';
import { requireNeonUser } from '../_lib/neonAuth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed.' });
  }
  if (rateLimited(req, 'certificates', 60, 60_000)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' });
  }
  const user = await requireNeonUser(req, res);
  if (!user) return;

  try {
    const { rows } = await getPool().query(
      `SELECT id, event_name, issued_at
         FROM certificate
        WHERE LOWER(email) = $1
        ORDER BY issued_at DESC`,
      [user.email],
    );
    return res.status(200).json({ success: true, user, certificates: rows });
  } catch (err) {
    console.error('[certificates] list failed:', (err as Error).message);
    return res.status(500).json({ success: false, error: 'Could not load your certificates.' });
  }
}
