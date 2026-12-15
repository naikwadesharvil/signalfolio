import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CommandPalette,
  DESIGN_TOKENS,
  ToastProvider,
  useToast,
  type CommandItem,
} from '@signalfolio/ui';
import { AppShell } from './components/AppShell.js';
import { OverviewPage } from './pages/OverviewPage.js';
import { CareerProfilePage } from './pages/CareerProfilePage.js';
import { ImportPage } from './pages/ImportPage.js';
import { EditorPage } from './pages/EditorPage.js';
import {
  AnalyticsPage,
  PortfoliosPage,
  SettingsPage,
  TemplatesPage,
} from './pages/SecondaryPages.js';
import type { AuthUser, NavDestination, OverviewPayload } from './types.js';

interface MePayload {
  user: AuthUser | null;
  capabilities: {
    githubOAuthConfigured: boolean;
  };
}

function WorkspaceApp() {
  const { pushToast } = useToast();
  const [me, setMe] = useState<MePayload | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeNav, setActiveNav] = useState<NavDestination>('overview');
  const [editingPortfolioId, setEditingPortfolioId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Auth form state
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' });
      const data = (await res.json()) as MePayload;
      setMe(data);
    } catch {
      setStatusMsg('Could not reach API server.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const res = await fetch('/api/overview', { credentials: 'include' });
      if (!res.ok) throw new Error(`Failed to load overview (${res.status})`);
      const data = (await res.json()) as OverviewPayload;
      setOverview(data);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to load overview');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (me?.user) {
      void loadOverview();
    }
  }, [me?.user, loadOverview]);

  async function handleDemoLogin() {
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/demo', { method: 'POST', credentials: 'include' });
      if (!res.ok) throw new Error('Demo login failed');
      await loadMe();
      pushToast({ title: 'Signed in as Demo account', tone: 'ok' });
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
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
      pushToast({
        title: mode === 'login' ? 'Signed in' : 'Account created',
        tone: 'ok',
      });
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setOverview(null);
    await loadMe();
    pushToast({ title: 'Signed out', tone: 'info' });
  }

  const commandItems = useMemo<CommandItem[]>(
    () => [
      {
        id: 'nav-overview',
        group: 'Go',
        label: 'Overview dashboard',
        shortcut: 'G O',
        onSelect: () => setActiveNav('overview'),
      },
      {
        id: 'nav-portfolios',
        group: 'Go',
        label: 'Portfolios',
        shortcut: 'G P',
        onSelect: () => setActiveNav('portfolios'),
      },
      {
        id: 'nav-career',
        group: 'Go',
        label: 'Career Profile · Resume Studio',
        shortcut: 'G C',
        keywords: ['resume', 'experience', 'projects', 'skills'],
        onSelect: () => setActiveNav('career-profile'),
      },
      {
        id: 'nav-import',
        group: 'Go',
        label: 'Import Resume (PDF, DOCX, GitHub)',
        shortcut: 'G I',
        keywords: ['upload', 'pdf', 'docx', 'github', 'review'],
        onSelect: () => setActiveNav('import'),
      },
      {
        id: 'nav-templates',
        group: 'Go',
        label: '3D Templates gallery',
        shortcut: 'G T',
        onSelect: () => setActiveNav('templates'),
      },
      {
        id: 'nav-analytics',
        group: 'Go',
        label: 'Analytics',
        shortcut: 'G A',
        onSelect: () => setActiveNav('analytics'),
      },
      {
        id: 'nav-settings',
        group: 'Go',
        label: 'Account & export settings',
        shortcut: 'G S',
        onSelect: () => setActiveNav('settings'),
      },
      {
        id: 'act-export-json',
        group: 'Export',
        label: 'Download JSON Resume',
        onSelect: () => {
          window.location.href = '/api/career-profile/export/json';
        },
      },
    ],
    [],
  );

  if (authLoading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: DESIGN_TOKENS.bg, color: DESIGN_TOKENS.text }}
      >
        <div className="w-8 h-8 rounded-full border-2 border-[var(--border)] border-t-[var(--signal)] animate-spin" />
      </div>
    );
  }

  if (!me?.user) {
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
              Obsidian & Signal
            </span>
          </div>

          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">
                Your career,{' '}
                <span className="font-editorial font-normal text-[var(--signal)]">rendered.</span>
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

            <form onSubmit={handleAuthSubmit} className="space-y-3">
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
              <span>GitHub: {me?.capabilities.githubOAuthConfigured ? 'Ready' : 'Mock mode'}</span>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <>
      <AppShell
        user={me.user}
        activeNav={activeNav}
        onNavigate={(dest) => {
          setEditingPortfolioId(null);
          setActiveNav(dest);
        }}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onNewPortfolio={() => {
          setEditingPortfolioId(null);
          setActiveNav('portfolios');
        }}
        onLogout={handleLogout}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={editingPortfolioId ? `editor-${editingPortfolioId}` : activeNav}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            {editingPortfolioId ? (
              <EditorPage
                portfolioId={editingPortfolioId}
                careerProfile={overview?.careerProfile?.doc ?? null}
                onBack={() => setEditingPortfolioId(null)}
                onUpdated={loadOverview}
              />
            ) : (
              <>
                {activeNav === 'overview' && (
                  <OverviewPage
                    data={overview}
                    loading={overviewLoading}
                    error={overviewError}
                    onRetry={loadOverview}
                    onNavigate={setActiveNav}
                    onNewPortfolio={() => setActiveNav('portfolios')}
                    onOpenEditor={(id) => setEditingPortfolioId(id)}
                  />
                )}
                {activeNav === 'portfolios' && (
                  <PortfoliosPage
                    data={overview}
                    onCreated={loadOverview}
                    onNavigate={setActiveNav}
                    onOpenEditor={(id) => setEditingPortfolioId(id)}
                  />
                )}
                {activeNav === 'career-profile' && (
                  <CareerProfilePage onProfileSaved={loadOverview} />
                )}
                {activeNav === 'import' && (
                  <ImportPage
                    onConfirmed={() => {
                      void loadOverview();
                      setActiveNav('career-profile');
                    }}
                    onGoManual={() => setActiveNav('career-profile')}
                  />
                )}
                {activeNav === 'templates' && <TemplatesPage />}
                {activeNav === 'analytics' && <AnalyticsPage />}
                {activeNav === 'settings' && <SettingsPage user={me.user} />}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </AppShell>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={commandItems}
      />
    </>
  );
}

export function App() {
  return (
    <ToastProvider>
      <WorkspaceApp />
    </ToastProvider>
  );
}
