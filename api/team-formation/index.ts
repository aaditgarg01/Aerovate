// POST /api/team-formation  { ...form }  ->  201 { success, id }
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPool, parseInput, postOnly, rateLimited, readBody, validate } from '../_lib/teamFormation.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (postOnly(req, res)) return;
  if (rateLimited(req, 'submit', 10, 60_000)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please slow down.' });
  }

  const input = parseInput(readBody(req));
  const problem = validate(input);
  if (problem) return res.status(400).json({ success: false, error: problem });

  // A real transaction on one pooled connection: the team row is saved completely, or not at all.
  let client;
  try {
    client = await getPool().connect();
  } catch (err) {
    console.error('[team-formation] connect failed:', (err as Error).message);
    return res.status(500).json({ success: false, error: 'Something went wrong while submitting. Please try again.' });
  }

  try {
    await client.query('BEGIN');
    // Serialise submissions so two teams can't claim the same registration number at the same
    // moment (released automatically on COMMIT/ROLLBACK).
    await client.query("SELECT pg_advisory_xact_lock(hashtext('team_formation_submit'))");

    const all = [input.leaderReg, ...input.teammates];
    const clash = await client.query<{ reg: string }>(
      `SELECT r AS reg FROM unnest($1::text[]) AS r
       WHERE EXISTS (
         SELECT 1 FROM team_formation
         WHERE leader_reg_number = r OR r = ANY(teammate_reg_numbers)
       ) LIMIT 1`,
      [all],
    );
    if (clash.rows.length) {
      await client.query('ROLLBACK');
      const reg = clash.rows[0].reg;
      return res.status(409).json({
        success: false, field: 'reg', reg,
        error: `Registration Number ${reg} is already part of a team.`,
      });
    }

    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO team_formation
         (team_name, team_size, leader_name, leader_reg_number, leader_email,
          leader_phone, teammate_reg_numbers, confirmed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        input.teamName, input.teamSize, input.leaderName, input.leaderReg,
        input.leaderEmail, input.leaderPhone, input.teammates, input.confirmed,
      ],
    );

    await client.query('COMMIT');
    return res.status(201).json({ success: true, id: rows[0].id });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});

    const e = err as { code?: string; constraint?: string; message?: string };
    if (e.code === '23505') {
      // Unique violation: say which field tripped it so the form can flag it.
      if (e.constraint === 'team_formation_team_name_key') {
        return res.status(409).json({
          success: false, field: 'teamName',
          error: 'This Team Name is already taken. Please choose a different one.',
        });
      }
      if (e.constraint === 'team_formation_leader_reg_key') {
        return res.status(409).json({
          success: false, field: 'reg', reg: input.leaderReg,
          error: `Registration Number ${input.leaderReg} is already part of a team.`,
        });
      }
      return res.status(409).json({
        success: false,
        error: 'This entry already exists. Please double-check your Team Name and Registration Numbers.',
      });
    }

    console.error('[team-formation] submit failed:', e.message);
    return res.status(500).json({ success: false, error: 'Something went wrong while submitting. Please try again.' });
  } finally {
    client.release();
  }
}
