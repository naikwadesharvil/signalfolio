import { useCallback, useEffect, useState } from 'react';
import { DESIGN_TOKENS } from '@signalfolio/ui';

interface AuthUser {
  id: string;
  email: string;
  name: string;
  handle: string;
  plan: string;
  intakeRole: string;
  isDemo: boolean;
}

interface MePayload {
  user: AuthUser | null;
  capabilities: {
    githubOAuthConfigured: boolean;
  };
}

export function App() {
  const [me, setMe] = useState<MePayload | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' });
      const data = (await res.json()) as MePayload;
      setMe(data);
    } catch {
      setStatusMsg('Could not reach API server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  async function handleDemoLogin() {
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/demo', { method: 'POST', credentials: 'include' });
      if (!res.ok) throw new Error('Demo login failed');
      await loadMe();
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
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { email, password, name, intakeRole: 'developer' };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.message ?? json.error ?? 'Authentication failed');
      }
      await loadMe();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    await loadMe();
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ backgroundColor: DESIGN_TOKENS.bg, color: DESIGN_TOKENS.text }}
    >
      <main className="w-full max-w-md hairline-card rounded-2xl p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: DESIGN_TOKENS.signal }}
            />
            <span className="font-mono-data text-xs uppercase tracking-widest text-[var(--text-muted)]">
              SignalFolio
            </span>
          </div>
          <span className="font-mono-data text-xs px-2 py-0.5 rounded border border-[var(--border)] text-[var(--text-muted)]">
            Phase A1
          </span>
        </div>

        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-7 w-2/3 rounded bg-[var(--surface-2)]" />
            <div className="h-10 w-full rounded bg-[var(--surface-2)]" />
            <div className="h-10 w-full rounded bg-[var(--surface-2)]" />
          </div>
        ) : me?.user ? (
          <div className="space-y-5">
            <div>
              <p className="text-xs font-mono-data text-[var(--signal)] uppercase tracking-wider">
                Authenticated Session
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">{me.user.name}</h1>
              <p className="text-sm text-[var(--text-muted)]">{me.user.email}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono-data">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
                <div className="text-[var(--text-muted)]">Handle</div>
                <div className="mt-1 text-[var(--text)]">@{me.user.handle}</div>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
                <div className="text-[var(--text-muted)]">Plan</div>
                <div className="mt-1 text-[var(--text)] uppercase">{me.user.plan}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 rounded-lg border border-[var(--border-strong)] text-sm font-medium hover:bg-[var(--surface-2)] transition-colors"
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">
                Your career, <span className="font-editorial font-normal text-[var(--signal)]">rendered.</span>
              </h1>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Sign in with email or launch the pre-seeded demo workspace.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-60"
              style={{
                backgroundColor: DESIGN_TOKENS.signal,
                color: DESIGN_TOKENS.signalInk,
              }}
            >
              Continue with Demo account
            </button>

            <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <span className="h-px flex-1 bg-[var(--border)]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[var(--border)]" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === 'register' && (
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
              )}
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
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Password</label>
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
              {statusMsg && (
                <p className="text-xs text-[var(--danger)]" role="alert">
                  {statusMsg}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-sm font-medium hover:border-[var(--signal)] transition-colors"
              >
                {mode === 'login' ? 'Sign in with email' : 'Create free account'}
              </button>
            </form>

            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <button
                type="button"
                onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
                className="hover:text-[var(--text)] underline-offset-4 hover:underline"
              >
                {mode === 'login' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
              </button>
              <span title="GitHub OAuth activates when GITHUB_CLIENT_ID is set">
                GitHub: {me?.capabilities.githubOAuthConfigured ? 'Ready' : 'Mock mode'}
              </span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
