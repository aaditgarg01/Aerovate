import { useCallback, useEffect, useRef, useState } from 'react';
import { Section } from '../../components/ui/Primitives';
import { Icon } from '../../components/ui/Icon';
import { authClient } from './authClient';
import './certificates.css';

// Same-origin /api on Vercel; set VITE_API_URL to point at another host.
const API = `${(import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? ''}/api/certificates`;

// Only official VIT accounts may view certificates (the server checks this too).
const ALLOWED_EMAIL_DOMAINS = ['vitstudent.ac.in', 'vit.ac.in'];
export const isAllowedEmail = (email: unknown) =>
  typeof email === 'string' && ALLOWED_EMAIL_DOMAINS.some(d => email.toLowerCase().endsWith(`@${d}`));

const SIGNIN_FLAG = 'aerovate-certificates-signin';

const INSTRUCTIONS = [
  'Sign in with the same official VIT Google account you used to register for Aerovate.',
  'Your certificate is linked to your email address, so you can only see and download your own.',
  'Use View Certificate to preview it, or Download Certificate to save the PDF.',
  'If no certificate shows up for your email, check back later or contact the organising team.',
];

interface CertUser { email: string; name: string; picture: string }
interface Cert { id: number; event_name: string; issued_at: string }
type Busy = { id: number; kind: 'view' | 'download' } | null;
interface Preview { open: boolean; src: string | null; title: string }
const CLOSED: Preview = { open: false, src: null, title: '' };

// Neon Auth tokens last ~15 minutes; getSession() hands back a fresh one when the cached one is
// about to expire, so ask for it right before each API call.
async function getAuthHeader(): Promise<Record<string, string> | null> {
  const { data } = await authClient.getSession();
  const token = data?.session?.token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

function GoogleIcon() {
  return <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.9-2.26 5.36-4.78 7.02l7.73 6c4.51-4.18 7.09-10.36 7.09-17.49z" />
    <path fill="#FBBC05" d="M10.53 28.59A14.5 14.5 0 0 1 9.5 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.94 23.94 0 0 0 0 24c0 3.88.93 7.55 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.97 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>;
}

// Round profile picture of the signed-in Google account; falls back to an initial.
function AccountAvatar({ url, label }: { url?: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return <span className="cert-avatar">
    {url && !failed
      ? <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <span>{(label || '?').trim().charAt(0).toUpperCase()}</span>}
  </span>;
}

// Popup that previews a certificate PDF.
function PreviewModal({ open, src, title, onClose }: Preview & { onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open || !src) return null;
  return <div className="cert-modal" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
    <div className="cert-modal-box" onClick={e => e.stopPropagation()}>
      <button type="button" className="cert-modal-close" onClick={onClose} aria-label="Close certificate preview"><Icon name="close" width="16" height="16" /></button>
      <iframe src={src} title={title} />
    </div>
  </div>;
}

export function CertificatesSection() {
  const [user, setUser] = useState<CertUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  const [certs, setCerts] = useState<Cert[] | null>(null); // null = not loaded, [] = none found
  const [isLoadingCerts, setIsLoadingCerts] = useState(false);
  const [certsError, setCertsError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [preview, setPreview] = useState<Preview>(CLOSED);

  // Fetched PDFs kept as in-memory blob URLs so viewing then downloading fetches only once.
  const blobCache = useRef<Record<number, string>>({});
  const clearBlobCache = () => {
    Object.values(blobCache.current).forEach(u => URL.revokeObjectURL(u));
    blobCache.current = {};
  };
  useEffect(() => clearBlobCache, []);

  const resetSignedOut = () => {
    setUser(null); setCerts(null); setCertsError(null); setPreview(CLOSED); clearBlobCache();
  };

  // Pick up an existing Neon Auth session on load. This also runs when Google sends the visitor
  // back to the site after signing in.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await authClient.getSession();
        if (cancelled) return;
        const u = data?.user;
        if (u && !isAllowedEmail(u.email)) {
          setSignInError('Please sign in with your official VIT email address (@vitstudent.ac.in).');
          await authClient.signOut();
        } else if (u) {
          setUser({ email: u.email, name: u.name || '', picture: u.image || '' });
          // Returning from Google: bring the visitor back to this section.
          let returning = false;
          try { returning = sessionStorage.getItem(SIGNIN_FLAG) === '1'; sessionStorage.removeItem(SIGNIN_FLAG); } catch { /* storage unavailable */ }
          if (returning) {
            window.setTimeout(() => document.getElementById('certificates')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
          }
        }
      } catch (err) {
        console.error('[Certificates] Could not read session:', (err as Error)?.message);
      } finally {
        if (!cancelled) setSessionChecked(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Once signed in, ask the server for this person's certificates. The server verifies the Neon
  // Auth token and only returns rows for that email.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setIsLoadingCerts(true);
    setCertsError(null);
    (async () => {
      try {
        const headers = await getAuthHeader();
        if (!headers) throw new Error('No session');
        const res = await fetch(API, { headers });
        let data: { success?: boolean; error?: string; certificates?: Cert[] } | null = null;
        try { data = await res.json(); } catch { /* non-JSON error body */ }
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          setSignInError(data?.error || 'Please sign in again.');
          await authClient.signOut();
          resetSignedOut();
          return;
        }
        if (!res.ok || !data?.success) throw new Error(data?.error || `HTTP ${res.status}`);
        setCerts(data.certificates ?? []);
      } catch (err) {
        if (cancelled) return;
        console.error('[Certificates] Lookup failed:', (err as Error)?.message);
        setCertsError('Could not load your certificates. Please try again.');
        setCerts([]);
      } finally {
        if (!cancelled) setIsLoadingCerts(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setSignInError(null);
    setIsSigningIn(true);
    try {
      try { sessionStorage.setItem(SIGNIN_FLAG, '1'); } catch { /* storage unavailable */ }
      // Redirects to Google, then back to the site with a Neon Auth session.
      const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: `${window.location.origin}/` });
      if (error) throw error;
    } catch (err) {
      console.error('[Certificates] Google sign-in failed:', (err as Error)?.message ?? 'Unknown error');
      setSignInError('Something went wrong while signing in. Please try again.');
      setIsSigningIn(false);
    }
  };

  const signOut = async () => {
    await authClient.signOut();
    resetSignedOut();
  };

  // The PDF is fetched with a fresh token (the server only returns it if the email matches) and
  // turned into a local blob URL.
  const getCertificateUrl = async (cert: Cert): Promise<string> => {
    if (blobCache.current[cert.id]) return blobCache.current[cert.id];
    const headers = await getAuthHeader();
    const expired = async () => {
      await authClient.signOut();
      resetSignedOut();
      setSignInError('Your sign-in has expired. Please sign in again.');
      throw new Error('Not signed in');
    };
    if (!headers) return expired();
    const res = await fetch(`${API}/file?id=${encodeURIComponent(cert.id)}`, { headers });
    if (res.status === 401 || res.status === 403) return expired();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const file = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
    const url = URL.createObjectURL(file);
    blobCache.current[cert.id] = url;
    return url;
  };

  const handleView = async (cert: Cert) => {
    if (busy) return;
    setBusy({ id: cert.id, kind: 'view' });
    setCertsError(null);
    try {
      const url = await getCertificateUrl(cert);
      setPreview({ open: true, src: url, title: `${cert.event_name} Certificate` });
    } catch (err) {
      console.error('[Certificates] Could not open certificate:', (err as Error)?.message ?? 'Unknown error');
      setCertsError('Could not open that certificate. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async (cert: Cert) => {
    if (busy) return;
    setBusy({ id: cert.id, kind: 'download' });
    setCertsError(null);
    try {
      const url = await getCertificateUrl(cert);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cert.event_name} Certificate.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      console.error('[Certificates] Could not download certificate:', (err as Error)?.message ?? 'Unknown error');
      setCertsError('Could not download that certificate. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const closePreview = useCallback(() => setPreview(p => ({ ...p, open: false })), []);

  return <Section id="certificates" number="03" eyebrow="Certificates" title="Claim your certificate." className="certificates-section">
    <p className="section-copy">Took part in Aerovate? Sign in with your VIT Google account to view and download your certificate.</p>
    <div className="cert-card">
      <div className="cert-heading"><Icon name="award" width="20" height="20" /><span>Aerovate - Certificates</span></div>

      <div className="cert-instructions">
        <div className="cert-instructions-title"><Icon name="info" width="16" height="16" /><span>Important Instructions</span></div>
        <ul>{INSTRUCTIONS.map(line => <li key={line}>{line}</li>)}</ul>
      </div>

      {!sessionChecked ? null : !user ? <div className="cert-signin">
        <button type="button" className="cert-google" onClick={handleGoogleSignIn} disabled={isSigningIn} aria-disabled={isSigningIn}>
          <GoogleIcon /><span>{isSigningIn ? 'Redirecting…' : 'Continue with Google'}</span>
        </button>
        {signInError && <p className="cert-error" role="alert">{signInError}</p>}
      </div> : <div className="cert-body">
        <div className="cert-profile">
          <AccountAvatar url={user.picture} label={user.name || user.email} />
          <div className="cert-profile-text">
            <span className="cert-profile-kicker">Signed in as</span>
            {user.name && <span className="cert-profile-name">{user.name}</span>}
            <span className="cert-profile-email">{user.email}</span>
          </div>
          <button type="button" className="cert-btn cert-btn--outline" onClick={signOut}>Sign out<Icon name="logout" width="16" height="16" /></button>
        </div>

        {isLoadingCerts && <p className="cert-note" role="status"><Icon name="loader" className="cert-spin" width="16" height="16" />Looking up your certificates…</p>}
        {certsError && <p className="cert-error" role="alert">{certsError}</p>}
        {!isLoadingCerts && certs && certs.length === 0 && !certsError && <p className="cert-note">
          No certificate found for this email yet. If you took part in Aerovate, please check back later or contact the organising team.
        </p>}

        {!isLoadingCerts && certs && certs.length > 0 && <div className="cert-table">
          {certs.map(c => {
            const viewing = busy?.id === c.id && busy.kind === 'view';
            const downloading = busy?.id === c.id && busy.kind === 'download';
            return <div className="cert-row" key={c.id}>
              <div className="cert-name">{c.event_name}</div>
              <div className="cert-actions">
                <button type="button" className="cert-btn cert-btn--outline" onClick={() => handleView(c)} disabled={!!busy} aria-label={`View ${c.event_name} certificate`}>
                  <Icon name={viewing ? 'loader' : 'eye'} className={viewing ? 'cert-spin' : undefined} width="16" height="16" /><span>{viewing ? 'Opening…' : 'View Certificate'}</span>
                </button>
                <button type="button" className="cert-btn cert-btn--solid" onClick={() => handleDownload(c)} disabled={!!busy} aria-label={`Download ${c.event_name} certificate`}>
                  <Icon name={downloading ? 'loader' : 'download'} className={downloading ? 'cert-spin' : undefined} width="16" height="16" /><span>{downloading ? 'Downloading…' : 'Download Certificate'}</span>
                </button>
              </div>
            </div>;
          })}
        </div>}
      </div>}
    </div>
    <PreviewModal {...preview} onClose={closePreview} />
  </Section>;
}
