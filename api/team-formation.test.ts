import { describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('./_lib/teamFormation.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./_lib/teamFormation.js')>();
  return { ...actual, getPool: () => ({ query, connect: vi.fn() }) };
});

const { parseInput, validate } = await import('./_lib/teamFormation.js');
const checkReg = (await import('./team-formation/check-reg.js')).default;
const checkTeamName = (await import('./team-formation/check-team-name.js')).default;

function call(handler: (q: VercelRequest, s: VercelResponse) => unknown, body: unknown, method = 'POST', ip = '1.1.1.1') {
  const out: { status: number; json: unknown } = { status: 200, json: undefined };
  const res = {
    setHeader: vi.fn(),
    status(code: number) { out.status = code; return res; },
    json(payload: unknown) { out.json = payload; return res; },
  } as unknown as VercelResponse;
  const req = { method, body, headers: { 'x-forwarded-for': ip }, socket: {} } as unknown as VercelRequest;
  return Promise.resolve(handler(req, res)).then(() => out);
}

const good = {
  teamName: 'skyline', teamSize: 2, leaderName: 'Asha', leaderReg: '24abc0001',
  leaderEmail: 'asha@vitstudent.ac.in', leaderPhone: '9876543210', teammateRegs: ['24abc0002'], confirmed: true,
};

describe('Team Formation API', () => {
  it('accepts a valid payload and normalises names and registration numbers', () => {
    const input = parseInput(good);
    expect(validate(input)).toBeNull();
    expect(input.teamName).toBe('SKYLINE');
    expect(input.leaderReg).toBe('24ABC0001');
  });

  it('rejects non-VIT emails, bad phones, duplicates and a missing confirmation', () => {
    expect(validate(parseInput({ ...good, leaderEmail: 'a@gmail.com' }))).toBe('Please enter a VIT Domain email.');
    expect(validate(parseInput({ ...good, leaderEmail: 'a@vit.ac.in' }))).toBeNull();
    expect(validate(parseInput({ ...good, leaderPhone: '12345' }))).toMatch(/10-digit/);
    expect(validate(parseInput({ ...good, teammateRegs: ['24ABC0001'] }))).toMatch(/different Registration Number/);
    expect(validate(parseInput({ ...good, teamSize: 3 }))).toMatch(/Teammate count/);
    expect(validate(parseInput({ ...good, confirmed: false }))).toMatch(/confirm/);
  });

  it('check-reg reports taken only as a boolean', async () => {
    query.mockResolvedValueOnce({ rowCount: 1 });
    expect(await call(checkReg, { reg: ' 24abc0001 ' })).toEqual({ status: 200, json: { taken: true } });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('ANY(teammate_reg_numbers)'), ['24ABC0001']);
    query.mockResolvedValueOnce({ rowCount: 0 });
    expect((await call(checkReg, { reg: '24ABC0009' })).json).toEqual({ taken: false });
  });

  it('check-team-name matches case-insensitively and rejects other methods', async () => {
    query.mockResolvedValueOnce({ rowCount: 1 });
    expect((await call(checkTeamName, { name: 'skyline' })).json).toEqual({ exists: true });
    expect((await call(checkTeamName, {}, 'GET')).status).toBe(405);
  });

  it('rate limits a single caller', async () => {
    query.mockResolvedValue({ rowCount: 0 });
    let last = 200;
    for (let i = 0; i < 70; i++) last = (await call(checkTeamName, { name: 'x' }, 'POST', '9.9.9.9')).status;
    expect(last).toBe(429);
  });
});
