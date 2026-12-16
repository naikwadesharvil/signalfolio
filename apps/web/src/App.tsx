import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CommandPalette,
  DESIGN_TOKENS,
  ToastProvider,
  useToast,
  type CommandItem,
} from '@signalfolio/ui';
import { AppShell } from './components/AppShell.js';
import { AuthModal } from './components/AuthModal.js';
import { LandingPage } from './pages/LandingPage.js';
import { OverviewPage } from './pages/OverviewPage.js';
import { CareerProfilePage } from './pages/CareerProfilePage.js';
import { ImportPage } from './pages/ImportPage.js';
import { AnalyticsPage } from './pages/AnalyticsPage.js';
import { AiStudioPage } from './pages/AiStudioPage.js';
import {
  PortfoliosPage,
  SettingsPage,
} from './pages/SecondaryPages.js';
import type { AuthUser, NavDestination, OverviewPayload } from './types.js';

const LazyEditorPage = lazy(() =>
  import('./pages/EditorPage.js').then((m) => ({ default: m.EditorPage })),
);
const LazyTemplatesPage = lazy(() =>
  import('./pages/TemplatesPage.js').then((m) => ({ default: m.TemplatesPage })),
);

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
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');

  const [activeNav, setActiveNav] = useState<NavDestination>('overview');
  const [editingPortfolioId, setEditingPortfolioId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [aiBadge, setAiBadge] = useState<{ label: string; kind: 'mock' | 'ollama' | 'hosted' }>({
    label: 'Checking AI...',
    kind: 'mock',
  });

  const loadMe = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' });
      const data = (await res.json()) as MePayload;
      setMe(data);
    } catch {
      // keep unauthenticated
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
      fetch('/api/ai/status', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { status?: { active: 'mock' | 'ollama' | 'hosted'; displayLabel: string } } | null) => {
          if (json?.status) {
            setAiBadge({ label: json.status.displayLabel, kind: json.status.active });
          }
        })
        .catch(() => {
          setAiBadge({ label: 'Demo AI (mock)', kind: 'mock' });
        });
    }
  }, [me?.user, loadOverview]);

  async function handleDemoLogin() {
    try {
      const res = await fetch('/api/auth/demo', { method: 'POST', credentials: 'include' });
      if (!res.ok) throw new Error('Demo login failed');
      await loadMe();
      setAuthModalOpen(false);
      pushToast({ title: 'Signed in as Demo account', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Demo login failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setOverview(null);
    setEditingPortfolioId(null);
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
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('overview');
        },
      },
      {
        id: 'nav-portfolios',
        group: 'Go',
        label: 'Portfolios',
        shortcut: 'G P',
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('portfolios');
        },
      },
      {
        id: 'nav-career',
        group: 'Go',
        label: 'Career Profile · Resume Studio',
        shortcut: 'G C',
        keywords: ['resume', 'experience', 'projects', 'skills'],
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('career-profile');
        },
      },
      {
        id: 'nav-import',
        group: 'Go',
        label: 'Import Resume (PDF, DOCX, GitHub)',
        shortcut: 'G I',
        keywords: ['upload', 'pdf', 'docx', 'github', 'review'],
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('import');
        },
      },
      {
        id: 'nav-templates',
        group: 'Go',
        label: '3D Templates gallery',
        shortcut: 'G T',
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('templates');
        },
      },
      {
        id: 'nav-ai-studio',
        group: 'Go',
        label: 'AI Studio · Writing & Portfolio Critic',
        shortcut: 'G U',
        keywords: ['ai', 'critic', 'bullet', 'case study'],
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('ai-studio');
        },
      },
      {
        id: 'nav-analytics',
        group: 'Go',
        label: 'Analytics',
        shortcut: 'G A',
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('analytics');
        },
      },
      {
        id: 'nav-settings',
        group: 'Go',
        label: 'Account & export settings',
        shortcut: 'G S',
        onSelect: () => {
          setEditingPortfolioId(null);
          setActiveNav('settings');
        },
      },
      {
        id: 'act-export-json',
        group: 'Export',
        label: 'Download JSON Resume',
        onSelect: () => {
          window.location.href = '/api/career-profile/export/json';
        },
      },
      {
        id: 'act-export-docx',
        group: 'Export',
        label: 'Download DOCX Resume',
        onSelect: () => {
          window.location.href = '/api/career-profile/export/docx';
        },
      },
      {
        id: 'act-export-pdf',
        group: 'Export',
        label: 'Download ATS PDF Resume',
        onSelect: () => {
          window.location.href = '/api/career-profile/export/pdf';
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
      <>
        <LandingPage
          onOpenAuth={(mode) => {
            setAuthInitialMode(mode);
            setAuthModalOpen(true);
          }}
          onDemoLogin={() => void handleDemoLogin()}
        />
        <AuthModal
          open={authModalOpen}
          initialMode={authInitialMode}
          githubConfigured={Boolean(me?.capabilities.githubOAuthConfigured)}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={async () => {
            await loadMe();
            setAuthModalOpen(false);
            pushToast({ title: 'Welcome to SignalFolio', tone: 'ok' });
          }}
        />
      </>
    );
  }

  return (
    <>
      <AppShell
        user={me.user}
        activeNav={activeNav}
        headerTitle={editingPortfolioId ? 'Portfolio Editor' : undefined}
        aiLabel={aiBadge.label}
        aiKind={aiBadge.kind}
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
              <Suspense
                fallback={
                  <div className="h-[540px] rounded-2xl border border-[var(--border)] bg-[var(--surface-1)] flex items-center justify-center text-xs font-mono-data text-[var(--text-muted)]">
                    Loading portfolio editor...
                  </div>
                }
              >
                <LazyEditorPage
                  portfolioId={editingPortfolioId}
                  careerProfile={overview?.careerProfile?.doc ?? null}
                  onBack={() => setEditingPortfolioId(null)}
                  onUpdated={loadOverview}
                />
              </Suspense>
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
                {activeNav === 'templates' && (
                  <Suspense
                    fallback={
                      <div className="h-[460px] rounded-2xl border border-[var(--border)] bg-[var(--surface-1)] flex items-center justify-center text-xs font-mono-data text-[var(--text-muted)]">
                        Loading 3D Templates studio...
                      </div>
                    }
                  >
                    <LazyTemplatesPage
                      overview={overview}
                      onApplied={loadOverview}
                      onOpenEditor={(id) => setEditingPortfolioId(id)}
                    />
                  </Suspense>
                )}
                {activeNav === 'ai-studio' && (
                  <AiStudioPage overview={overview} onProfileSaved={loadOverview} />
                )}
                {activeNav === 'analytics' && <AnalyticsPage />}
                {activeNav === 'settings' && (
                  <SettingsPage
                    user={me.user}
                    portfolios={overview?.portfolios ?? []}
                    onPlanChanged={() => {
                      void loadMe();
                      void loadOverview();
                    }}
                    onAccountDeleted={() => {
                      setOverview(null);
                      void loadMe();
                    }}
                  />
                )}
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

class GlobalErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  override state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ backgroundColor: DESIGN_TOKENS.bg, color: DESIGN_TOKENS.text }}
        >
          <div className="max-w-md hairline-card rounded-2xl p-6 space-y-3">
            <h1 className="text-lg font-semibold">Unexpected interface error</h1>
            <p className="text-xs text-[var(--text-muted)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg text-xs font-semibold"
              style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
            >
              Reload workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <GlobalErrorBoundary>
      <ToastProvider>
        <WorkspaceApp />
      </ToastProvider>
    </GlobalErrorBoundary>
  );
}
