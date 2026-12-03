import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TeamFormationSection, isEmailValid } from '../features/team-formation/TeamFormationSection';

type Reply = { ok?: boolean; body: unknown };

/** Routes the form's three API calls to canned replies. */
function mockApi(routes: Record<string, (payload: Record<string, unknown>) => Reply>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/team-formation/, '');
    const payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const reply = routes[path](payload);
    return { ok: reply.ok ?? true, status: reply.ok === false ? 409 : 200, json: async () => reply.body } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

const submit = () => screen.getByRole('button', { name: /Submit/ });

describe('Team Formation section', () => {
  it('only accepts VIT domain emails', () => {
    expect(isEmailValid('a.b2024@vitstudent.ac.in')).toBe(true);
    expect(isEmailValid('Prof@VIT.ac.in')).toBe(true);
    expect(isEmailValid('a@gmail.com')).toBe(false);
    expect(isEmailValid('a@vit.ac.in.evil.com')).toBe(false);
    expect(isEmailValid('a@mail.vit.ac.in')).toBe(false);
  });

  it('sits in its own section with a heading and starts with Submit disabled', () => {
    render(<TeamFormationSection />);
    expect(document.getElementById('team-formation')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Assemble your crew.' })).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it('shows team-name status on the right, flags taken registration numbers, and stays silent when a number is free', async () => {
    const user = userEvent.setup();
    mockApi({
      '/check-team-name': () => ({ body: { exists: false } }),
      '/check-reg': (p) => ({ body: { taken: p.reg === 'TAKEN1' } }),
    });
    render(<TeamFormationSection />);

    await user.type(screen.getByLabelText('Team Name'), 'skyline');
    await user.tab();
    expect(await screen.findByText('Team Name Available')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Team Leader Registration Number'), 'taken1');
    await user.tab();
    expect(await screen.findByText('Registration Number already part of a team')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Team Leader Registration Number'));
    await user.type(screen.getByLabelText('Team Leader Registration Number'), '24ABC0001');
    await user.tab();
    await waitFor(() => expect(screen.queryByText('Registration Number already part of a team')).not.toBeInTheDocument());
    expect(screen.queryByText(/Registration Number Available/i)).not.toBeInTheDocument();
  });

  it('shows the VIT domain message beside the email field', async () => {
    const user = userEvent.setup();
    render(<TeamFormationSection />);
    const email = screen.getByLabelText('Team Leader VIT Email');
    await user.type(email, 'me@gmail.com');
    await user.tab();
    expect(screen.getByText('Please enter a VIT Domain email')).toBeInTheDocument();
    await user.clear(email);
    await user.type(email, 'me@vitstudent.ac.in');
    expect(screen.queryByText('Please enter a VIT Domain email')).not.toBeInTheDocument();
  });

  it('enables Submit only when every check passes, then posts the form', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({
      '/check-team-name': () => ({ body: { exists: false } }),
      '/check-reg': () => ({ body: { taken: false } }),
      '': () => ({ body: { success: true, id: 7 } }),
    });
    render(<TeamFormationSection />);

    await user.click(screen.getByRole('button', { name: /Team Size/ }));
    const list = screen.getByRole('listbox');
    expect(within(list).getAllByRole('option').map(o => o.textContent)).toEqual(['1', '2', '3', '4', '5']);
    await user.click(within(list).getByRole('option', { name: '2' }));

    await user.type(screen.getByLabelText('Team Name'), 'skyline');
    await user.type(screen.getByLabelText('Team Leader Name'), 'Asha');
    await user.type(screen.getByLabelText('Team Leader Registration Number'), '24abc0001');
    await user.type(screen.getByLabelText('Team Leader VIT Email'), 'asha@vitstudent.ac.in');
    await user.type(screen.getByLabelText('Team Leader Contact Number'), '9876543210');
    await user.type(screen.getByLabelText('Registration Number for Teammate 2'), '24abc0002');
    // The teammate's number has not been checked yet (that happens when the field loses focus).
    expect(submit()).toBeDisabled();

    // Clicking the checkbox blurs the field, which runs the check; now everything is valid.
    await user.click(screen.getByLabelText(/I confirm all listed members/));
    await waitFor(() => expect(submit()).toBeEnabled());

    await user.click(submit());
    expect(await screen.findByText('Team registered!')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/api/team-formation'))!;
    expect(JSON.parse(String(call[1]?.body))).toMatchObject({
      teamName: 'SKYLINE', teamSize: 2, leaderReg: '24ABC0001', teammateRegs: ['24ABC0002'], confirmed: true,
    });
  });

  it('keeps Submit disabled when a team name is taken', async () => {
    const user = userEvent.setup();
    mockApi({ '/check-team-name': () => ({ body: { exists: true } }), '/check-reg': () => ({ body: { taken: false } }) });
    render(<TeamFormationSection />);
    await user.type(screen.getByLabelText('Team Name'), 'skyline');
    await user.tab();
    expect(await screen.findByText('Team Name Already Taken')).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });
});
