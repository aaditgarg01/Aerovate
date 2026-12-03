// POST /api/team-formation/check-reg  { reg }  ->  { taken }
// "Taken" means the number is already a leader or a teammate in any team.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPool, normReg, postOnly, rateLimited, readBody } from '../_lib/teamFormation.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (postOnly(req, res)) return;
  if (rateLimited(req, 'check-reg', 120, 60_000)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' });
  }
  const reg = normReg(readBody(req).reg);
  if (!reg) return res.json({ taken: false });
  try {
    const { rowCount } = await getPool().query(
      'SELECT 1 FROM team_formation WHERE leader_reg_number = $1 OR $1 = ANY(teammate_reg_numbers) LIMIT 1',
      [reg],
    );
    return res.json({ taken: (rowCount ?? 0) > 0 });
  } catch (err) {
    console.error('[team-formation] check-reg failed:', (err as Error).message);
    return res.status(500).json({ error: 'Check failed' });
  }
}
