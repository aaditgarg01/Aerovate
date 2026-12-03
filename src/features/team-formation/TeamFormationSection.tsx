import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Section } from '../../components/ui/Primitives';
import { Icon } from '../../components/ui/Icon';
import './team-formation.css';

// Backend base URL: same-origin /api on Vercel; set VITE_API_URL to point at another host.
const API = `${(import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? ''}/api/team-formation`;

const TEAM_SIZE_OPTIONS = [1, 2, 3, 4, 5];

const INSTRUCTIONS = [
  'Only the Team Leader fills this form, once, on behalf of the whole team.',
  'Every member (including you) must already be registered for Aerovate before the team is formed.',
  'A Registration Number can belong to only one team: either as leader or as a teammate.',
  'Team Names are unique. Pick a different one if it shows as already taken.',
  'Double-check every Registration Number before submitting; a team cannot be edited afterwards.',
];

// Must be a VIT address: name@vitstudent.ac.in or name@vit.ac.in
export const isEmailValid = (v: string) => /^[^\s@]+@(vitstudent\.ac\.in|vit\.ac\.in)$/i.test(v.trim());
export const isPhoneValid = (v: string) => /^\d{10}$/.test(v.trim());

type Status = 'idle' | 'checking' | 'available' | 'taken' | 'error';

interface ApiResult { ok: boolean; status: number; data: Record<string, unknown> | null }

async function postJson(path: string, payload: unknown): Promise<ApiResult> {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let data: Record<string, unknown> | null = null;
  try { data = await res.json() as Record<string, unknown>; } catch { /* non-JSON error body */ }
  return { ok: res.ok, status: res.status, data };
}

/* ---------- presentational helpers ---------- */

// One table row: label cell | value cell, split by a vertical rule.
function Row({ label, htmlFor, error, children }: { label: string; htmlFor?: string; error?: string | null; children: ReactNode }) {
  return <div className="tf-row">
    <label className="tf-label" id={htmlFor ? `${htmlFor}-label` : undefined} htmlFor={htmlFor}>{label}</label>
    <div className="tf-value">
      {children}
      {error && <p className="tf-error" role="alert">{error}</p>}
    </div>
  </div>;
}

function InlineStatus({ kind, children }: { kind: 'checking' | 'taken' | 'available'; children: ReactNode }) {
  return <span className={`tf-status tf-status--${kind}`} role={kind === 'taken' ? 'alert' : 'status'}>{children}</span>;
}

// Custom dropdown: the chevron flips up while open and the list drops down as a full-width panel.
function SelectDropdown({ id, value, onChange, options, placeholder }: {
  id: string; value: number | ''; onChange: (v: number) => void; options: number[]; placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: Event) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return <div className="tf-select" ref={wrapRef}>
    <button
      id={id}
      type="button"
      className={`tf-input tf-select-trigger${value === '' ? ' is-placeholder' : ''}`}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-labelledby={`${id}-label ${id}`}
      onClick={() => setOpen(o => !o)}
    >
      <span>{value === '' ? placeholder : value}</span>
      <Icon name="chevron" width="16" height="16" className={`tf-chevron${open ? ' is-open' : ''}`} />
    </button>
    {open && <ul className="tf-select-list" role="listbox" aria-labelledby={`${id}-label`}>
      {options.map(opt => <li
        key={opt}
        role="option"
        aria-selected={opt === value}
        className={opt === value ? 'is-selected' : undefined}
        onClick={() => { onChange(opt); setOpen(false); }}
      >{opt}</li>)}
    </ul>}
  </div>;
}

/* ---------- section ---------- */

export function TeamFormationSection() {
  const [teamName, setTeamName] = useState('');
  const [teamSize, setTeamSize] = useState<number | ''>('');
  const [leaderName, setLeaderName] = useState('');
  const [leaderReg, setLeaderReg] = useState('');
  const [leaderEmail, setLeaderEmail] = useState('');
  const [leaderPhone, setLeaderPhone] = useState('');
  const [teammateRegs, setTeammateRegs] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);

  const [submitted, setSubmitted] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Live availability checks against the API (run on blur, not on every keystroke).
  const [teamNameStatus, setTeamNameStatus] = useState<Status>('idle');
  const [leaderRegStatus, setLeaderRegStatus] = useState<Status>('idle');
  const [teammateStatuses, setTeammateStatuses] = useState<Status[]>([]);
  // Sequence counters so a slow, older response can't overwrite a newer one.
  const teamNameSeq = useRef(0);
  const leaderRegSeq = useRef(0);
  const teammateSeq = useRef<number[]>([]);

  const handleTeamSizeChange = (size: number) => {
    setTeamSize(size);
    const count = Math.max(0, size - 1);
    setTeammateRegs(prev => {
      const next = prev.slice(0, count);
      while (next.length < count) next.push('');
      return next;
    });
    setTeammateStatuses(prev => {
      const next = prev.slice(0, count);
      while (next.length < count) next.push('idle');
      return next;
    });
  };

  const handleTeammateChange = (index: number, value: string) => {
    setTeammateRegs(prev => {
      const next = [...prev];
      next[index] = value.toUpperCase();
      return next;
    });
    setTeammateStatuses(prev => {
      if (!prev[index] || prev[index] === 'idle') return prev;
      const next = [...prev];
      next[index] = 'idle';
      return next;
    });
  };

  const setTeammateStatus = (index: number, status: Status) =>
    setTeammateStatuses(prev => {
      const next = [...prev];
      next[index] = status;
      return next;
    });

  /* ----- availability checks ----- */

  const checkTeamName = async () => {
    const name = teamName.trim();
    if (!name) return setTeamNameStatus('idle');
    const seq = ++teamNameSeq.current;
    setTeamNameStatus('checking');
    try {
      const { ok, data } = await postJson('/check-team-name', { name });
      if (seq !== teamNameSeq.current) return;
      setTeamNameStatus(ok ? (data?.exists ? 'taken' : 'available') : 'error');
    } catch {
      if (seq === teamNameSeq.current) setTeamNameStatus('error');
    }
  };

  const checkLeaderReg = async () => {
    const reg = leaderReg.trim();
    if (!reg) return setLeaderRegStatus('idle');
    const seq = ++leaderRegSeq.current;
    setLeaderRegStatus('checking');
    try {
      const { ok, data } = await postJson('/check-reg', { reg });
      if (seq !== leaderRegSeq.current) return;
      setLeaderRegStatus(!ok ? 'error' : data?.taken ? 'taken' : 'available');
    } catch {
      if (seq === leaderRegSeq.current) setLeaderRegStatus('error');
    }
  };

  const checkTeammateReg = async (index: number) => {
    const reg = (teammateRegs[index] || '').trim();
    if (!reg) return setTeammateStatus(index, 'idle');
    const seq = (teammateSeq.current[index] = (teammateSeq.current[index] || 0) + 1);
    setTeammateStatus(index, 'checking');
    try {
      const { ok, data } = await postJson('/check-reg', { reg });
      if (seq !== teammateSeq.current[index]) return;
      setTeammateStatus(index, !ok ? 'error' : data?.taken ? 'taken' : 'available');
    } catch {
      if (seq === teammateSeq.current[index]) setTeammateStatus(index, 'error');
    }
  };

  /* ----- validation ----- */

  const teammateCount = teamSize === '' ? 0 : Math.max(0, teamSize - 1);
  const allRegs = [leaderReg.trim(), ...teammateRegs.map(v => v.trim())].filter(Boolean);
  const hasDuplicateWithinForm = new Set(allRegs).size !== allRegs.length;

  const fieldError = (key: 'teamName' | 'teamSize' | 'leaderName' | 'leaderReg' | 'leaderPhone' | 'confirmed'): string | null => {
    // The submit button is disabled until the form is valid, so the phone error shows live
    // (once the field is touched), not only after a submit click.
    const live = key === 'leaderPhone' && phoneTouched;
    if (!showValidation && !live) return null;
    switch (key) {
      case 'teamName': return teamName.trim() === '' ? 'Please fill this field' : null;
      case 'teamSize': return teamSize === '' ? 'Please select your team size' : null;
      case 'leaderName': return leaderName.trim() === '' ? 'Please fill this field' : null;
      case 'leaderReg': return leaderReg.trim() === '' ? 'Please fill this field' : null;
      case 'leaderPhone':
        if (leaderPhone.trim() === '') return 'Please fill this field';
        return isPhoneValid(leaderPhone) ? null : 'Please enter a valid 10-digit phone number';
      case 'confirmed': return confirmed ? null : 'Please confirm before submitting';
    }
  };
  const teammateError = (i: number) =>
    showValidation && (teammateRegs[i] || '').trim() === '' ? 'Please fill this field' : null;

  const isFormValid =
    teamName.trim() !== '' &&
    teamNameStatus === 'available' &&
    teamSize !== '' &&
    leaderName.trim() !== '' &&
    leaderReg.trim() !== '' &&
    leaderRegStatus === 'available' &&
    isEmailValid(leaderEmail) &&
    isPhoneValid(leaderPhone) &&
    teammateRegs.length === teammateCount &&
    teammateRegs.every(v => v.trim() !== '') &&
    teammateStatuses.length === teammateCount &&
    teammateStatuses.every(s => s === 'available') &&
    !hasDuplicateWithinForm &&
    confirmed;

  /* ----- submit ----- */

  const handleSubmit = async () => {
    if (!isFormValid) return setShowValidation(true);
    if (isSubmitting) return;

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const { ok, data } = await postJson('', {
        teamName: teamName.trim(),
        teamSize,
        leaderName: leaderName.trim(),
        leaderReg: leaderReg.trim(),
        leaderEmail: leaderEmail.trim(),
        leaderPhone: leaderPhone.trim(),
        teammateRegs: teammateRegs.map(v => v.trim()),
        confirmed,
      });

      if (ok) return setSubmitted(true);

      // Server tells us which field collided so the right input gets flagged.
      if (data?.field === 'teamName') setTeamNameStatus('taken');
      if (data?.field === 'reg' && typeof data.reg === 'string') {
        const clash = data.reg.toUpperCase();
        if (clash === leaderReg.trim().toUpperCase()) setLeaderRegStatus('taken');
        const idx = teammateRegs.findIndex(v => v.trim().toUpperCase() === clash);
        if (idx !== -1) setTeammateStatus(idx, 'taken');
      }
      setSubmitError(typeof data?.error === 'string' ? data.error : 'Something went wrong while submitting. Please try again.');
    } catch {
      setSubmitError('Could not reach the server. Check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Registration numbers only show a message when something is wrong; "available" stays silent.
  const regStatusLabel = (s: Status | undefined) =>
    s === 'checking' ? <InlineStatus kind="checking">Checking…</InlineStatus>
    : s === 'taken' ? <InlineStatus kind="taken">Registration Number already part of a team</InlineStatus>
    : s === 'error' ? <InlineStatus kind="taken">Couldn’t verify. Click out and retry</InlineStatus>
    : null;

  return <Section id="team-formation" number="02" eyebrow="Team formation" title="Assemble your crew." className="team-formation-section">
    <p className="section-copy">Form your Aerovate team before launch day. The team leader enters the crew’s details below, once, on behalf of everyone.</p>

    <div className="tf-card">
      <div className="tf-heading"><Icon name="users" width="20" height="20" /><span>Aerovate - Team Formation</span></div>

      <div className="tf-instructions">
        <div className="tf-instructions-title"><Icon name="info" width="16" height="16" /><span>Important Instructions</span></div>
        <ul>{INSTRUCTIONS.map(line => <li key={line}>{line}</li>)}</ul>
      </div>

      <div className="tf-table">
        <Row label="Team Name" htmlFor="tf-team-name" error={fieldError('teamName')}>
          <div className="tf-input-row">
            <input
              id="tf-team-name" type="text" className="tf-input" placeholder="Enter your Team Name"
              value={teamName} maxLength={60} autoComplete="off"
              onChange={e => { setTeamName(e.target.value.toUpperCase()); if (teamNameStatus !== 'idle') setTeamNameStatus('idle'); }}
              onBlur={checkTeamName}
            />
            {teamNameStatus === 'checking' && <InlineStatus kind="checking">Checking...</InlineStatus>}
            {teamNameStatus === 'taken' && <InlineStatus kind="taken">Team Name Already Taken</InlineStatus>}
            {teamNameStatus === 'available' && <InlineStatus kind="available">Team Name Available</InlineStatus>}
            {teamNameStatus === 'error' && <InlineStatus kind="taken">Couldn’t verify. Click out and retry</InlineStatus>}
          </div>
        </Row>

        <Row label="Team Size" htmlFor="tf-team-size" error={fieldError('teamSize')}>
          <SelectDropdown id="tf-team-size" value={teamSize} onChange={handleTeamSizeChange} options={TEAM_SIZE_OPTIONS} placeholder="Select your Team Size" />
        </Row>

        <Row label="Team Leader Name" htmlFor="tf-leader-name" error={fieldError('leaderName')}>
          <input
            id="tf-leader-name" type="text" className="tf-input" placeholder="Enter Team Leader's Name"
            value={leaderName} maxLength={100} autoComplete="off" onChange={e => setLeaderName(e.target.value)}
          />
        </Row>

        <Row label="Team Leader Registration Number" htmlFor="tf-leader-reg" error={fieldError('leaderReg')}>
          <div className="tf-input-row">
            <input
              id="tf-leader-reg" type="text" className="tf-input" placeholder="Enter Team Leader's Registration Number"
              value={leaderReg} maxLength={30} autoComplete="off"
              onChange={e => { setLeaderReg(e.target.value.toUpperCase()); if (leaderRegStatus !== 'idle') setLeaderRegStatus('idle'); }}
              onBlur={checkLeaderReg}
            />
            {regStatusLabel(leaderRegStatus)}
          </div>
        </Row>

        <Row label="Team Leader VIT Email" htmlFor="tf-leader-email">
          <div className="tf-input-row">
            <input
              id="tf-leader-email" type="email" className="tf-input" placeholder="Enter Team Leader's VIT Email"
              value={leaderEmail} maxLength={150} autoComplete="off"
              onChange={e => setLeaderEmail(e.target.value)} onBlur={() => setEmailTouched(true)}
            />
            {(emailTouched || showValidation) && !isEmailValid(leaderEmail) && (
              <InlineStatus kind="taken">Please enter a VIT Domain email</InlineStatus>
            )}
          </div>
        </Row>

        <Row label="Team Leader Contact Number" htmlFor="tf-leader-phone" error={fieldError('leaderPhone')}>
          <input
            id="tf-leader-phone" type="tel" inputMode="numeric" className="tf-input" placeholder="Enter Team Leader's Contact Number"
            value={leaderPhone} autoComplete="off"
            onChange={e => setLeaderPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} onBlur={() => setPhoneTouched(true)}
          />
        </Row>

        {teammateRegs.map((value, index) => (
          <Row key={`teammate-${index}`} label={`Registration Number for Teammate ${index + 2}`} htmlFor={`tf-teammate-${index}`} error={teammateError(index)}>
            <div className="tf-input-row">
              <input
                id={`tf-teammate-${index}`} type="text" className="tf-input" placeholder={`Enter Teammate ${index + 2}'s Registration Number`}
                value={value} maxLength={30} autoComplete="off"
                onChange={e => handleTeammateChange(index, e.target.value)} onBlur={() => checkTeammateReg(index)}
              />
              {regStatusLabel(teammateStatuses[index])}
            </div>
          </Row>
        ))}

        {hasDuplicateWithinForm && (
          <p className="tf-duplicate" role="alert">Each teammate must have a different Registration Number, and it can't match the Team Leader's.</p>
        )}

        <div className="tf-confirm">
          <label className="tf-confirm-label" htmlFor="tf-confirm">
            <input id="tf-confirm" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
            <span>I confirm all listed members have agreed to form this team and already registered for the event.</span>
          </label>
          {fieldError('confirmed') && <p className="tf-error" role="alert">{fieldError('confirmed')}</p>}
        </div>
      </div>

      <div className="tf-footer">
        {submitted ? (
          <span className="tf-success" role="status"><Icon name="checkCircle" width="20" height="20" />Team registered!</span>
        ) : <>
          {submitError && <p className="tf-error tf-submit-error" role="alert">{submitError}</p>}
          <button type="button" className="button button--primary tf-submit" onClick={handleSubmit} disabled={!isFormValid || isSubmitting}>
            <span>{isSubmitting ? 'Submitting' : 'Submit'}</span>
            <Icon name={isSubmitting ? 'loader' : 'check'} width="16" height="16" className={isSubmitting ? 'tf-spin' : undefined} />
          </button>
        </>}
      </div>
    </div>
  </Section>;
}
