// POST /api/team-formation/check-team-name  { name }  ->  { exists }
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPool, postOnly, rateLimited, readBody, str } from '../_lib/teamFormation.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (postOnly(req, res)) return;
  if (rateLimited(req, 'check-team-name', 60, 60_000)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' });
  }
  const name = str(readBody(req).name);
  if (!name) return res.json({ exists: false });
  try {
    const { rowCount } = await getPool().query(
      'SELECT 1 FROM team_formation WHERE UPPER(team_name) = UPPER($1) LIMIT 1',
      [name],
    );
    return res.json({ exists: (rowCount ?? 0) > 0 });
  } catch (err) {
    console.error('[team-formation] check-team-name failed:', (err as Error).message);
    return res.status(500).json({ error: 'Check failed' });
  }
}
