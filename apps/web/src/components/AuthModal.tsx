import { useEffect, useState } from 'react';
import { DESIGN_TOKENS } from '@signalfolio/ui';
import { X } from 'lucide-react';

export type AuthModalMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  initialResetToken?: string;
  githubConfigured: boolean;
  demoLoginEnabled?: boolean;
  signupsEnabled?: boolean;
  onClose: () => void;
  onAuthenticated: () => Promise<void>;
}

const INTAKE_ROLES = [
  { id: 'developer', label: 'Developer' },
  { id: 'student', label: 'Student' },
  { id: 'designer', label: 'Designer' },
  { id: 'job_seeker', label: 'Job seeker' },
] as const;

export function AuthModal({
  open,
  initialMode = 'login',
  initialResetToken = '',
  githubConfigured,
  demoLoginEnabled = true,
  signupsEnabled = true,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState('');
  const [intakeRole, setIntakeRole] = useState<'developer' | 'student' | 'designer' | 'job_seeker'>(
    'developer',
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setStatusMsg(null);
      setInfoMsg(null);
      setDevResetUrl(null);
      if (initialResetToken) {
        setResetToken(initialResetToken);
      }
    }
  }, [open, initialMode, initialResetToken]);

  if (!open) return null;

  async function handleDemoLogin() {
    setSubmitting(true);
    setStatusMsg(null);
    setInfoMsg(null);
    try {
      const res = await fetch('/api/auth/demo', { method: 'POST', credentials: 'include' });
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Demo login failed');
      await onAuthenticated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    setInfoMsg(null);
    setDevResetUrl(null);
    try {
      if (mode === 'forgot') {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email }),
        });
        const json = (await res.json()) as {
          message?: string;
          error?: string;
          devResetUrl?: string;
        };
        if (!res.ok) throw new Error(json.message ?? json.error ?? 'Reset request failed');
        setInfoMsg(
          json.message ??
            'Local reset link printed to the server dev console.',
        );
        if (json.devResetUrl) setDevResetUrl(json.devResetUrl);
        return;
      }

      if (mode === 'reset') {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        const json = (await res.json()) as { message?: string; error?: string };
        if (!res.ok) throw new Error(json.message ?? json.error ?? 'Password reset failed');
        setInfoMsg('Password updated. Sign in with your new password.');
        setNewPassword('');
        setMode('login');
        return;
      }

      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login' ? { email, password } : { email, password, name, intakeRole };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        if (json.error === 'account_suspended') {
          throw new Error(`Your account is suspended. ${json.message ?? ''}`.trim());
        }
        throw new Error(json.message ?? json.error ?? 'Authentication failed');
      }
      await onAuthenticated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to SignalFolio"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md floating-glass rounded-2xl p-7 space-y-5 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <X className="w-4 h-4" />
        </button>

        <div>
          <div className="flex items-center gap-2 mb-2">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: DESIGN_TOKENS.signal }}
            />
            <span className="font-mono-data text-xs uppercase tracking-widest text-[var(--text-muted)]">
              SignalFolio
            </span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {mode === 'login' && 'Welcome back.'}
            {mode === 'register' && 'Build your portfolio.'}
            {mode === 'forgot' && 'Reset your password.'}
            {mode === 'reset' && 'Choose a new password.'}
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            No card. Raw resume files deleted after import review.
          </p>
        </div>

        {demoLoginEnabled && (mode === 'login' || mode === 'register') && (
          <>
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-60"
              style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
            >
              Continue with Demo account
            </button>

            <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <span className="h-px flex-1 bg-[var(--border)]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[var(--border)]" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && !signupsEnabled && (
            <p className="text-xs text-[var(--warn)] border border-[var(--warn)]/40 rounded-lg p-2.5">
              New account registration is currently paused by an administrator.
            </p>
          )}

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">
                  I am building as a…
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {INTAKE_ROLES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setIntakeRole(r.id)}
                      className={`py-1.5 px-2.5 rounded-lg border text-xs ${
                        intakeRole === r.id
                          ? 'border-[var(--signal)] bg-[var(--surface-2)] text-[var(--signal)]'
                          : 'border-[var(--border)] text-[var(--text-muted)]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Full name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Vance"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                />
              </div>
            </>
          )}

          {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
              />
            </div>
          )}

          {(mode === 'login' || mode === 'register') && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-[var(--text-muted)]">Password</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusMsg(null);
                      setInfoMsg(null);
                      setMode('forgot');
                    }}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--signal)]"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
              />
            </div>
          )}

          {mode === 'reset' && (
            <>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Reset token</label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste token from dev reset URL"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-mono-data focus:outline-none focus:border-[var(--signal)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">New password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                />
              </div>
            </>
          )}

          {statusMsg && (
            <p className="text-xs text-[var(--danger)]" role="alert">
              {statusMsg}
            </p>
          )}
          {infoMsg && (
            <div className="rounded-lg border border-[var(--signal)]/40 bg-[var(--surface-2)] p-2.5 text-xs space-y-1.5" role="status">
              <p className="text-[var(--text)]">{infoMsg}</p>
              {devResetUrl && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const tok = new URL(devResetUrl).searchParams.get('reset_token') ?? '';
                      setResetToken(tok);
                      setMode('reset');
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-[11px] font-mono-data text-[var(--signal)] underline"
                >
                  Continue with local dev console reset token →
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (mode === 'register' && !signupsEnabled)}
            className="w-full py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-sm font-medium hover:border-[var(--signal)] transition-colors disabled:opacity-50"
          >
            {mode === 'login' && 'Sign in with email'}
            {mode === 'register' && 'Create free account'}
            {mode === 'forgot' && 'Generate local reset link'}
            {mode === 'reset' && 'Set new password'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          {mode === 'login' || mode === 'register' ? (
            <button
              type="button"
              onClick={() => {
                setStatusMsg(null);
                setInfoMsg(null);
                setMode(mode === 'login' ? 'register' : 'login');
              }}
              className="hover:text-[var(--text)] underline-offset-4 hover:underline"
            >
              {mode === 'login' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setStatusMsg(null);
                setInfoMsg(null);
                setMode('login');
              }}
              className="hover:text-[var(--text)] underline-offset-4 hover:underline"
            >
              ← Back to sign in
            </button>
          )}
          <span>GitHub: {githubConfigured ? 'Connected' : 'Sample preview'}</span>
        </div>
      </div>
    </div>
  );
}
