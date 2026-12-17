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
import { AuthModal, type AuthModalMode } from './components/AuthModal.js';
import { useChannel } from './lib/realtime.js';
import { NotFound404Page } from './components/NotFound404Page.js';
import { SuspendedScreen } from './components/SuspendedScreen.js';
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
import type { AuthUser, CapabilitiesPayload, NavDestination, OverviewPayload } from './types.js';

const LazyEditorPage = lazy(() =>
  import('./pages/EditorPage.js').then((m) => ({ default: m.EditorPage })),
);
const LazyTemplatesPage = lazy(() =>
  import('./pages/TemplatesPage.js').then((m) => ({ default: m.TemplatesPage })),
);
const LazyAdminPage = lazy(() =>
  import('./pages/AdminPage.js').then((m) => ({ default: m.AdminPage })),
);
const LazyEndorsePage = lazy(() =>
  import('./pages/EndorsePage.js').then((m) => ({ default: m.EndorsePage })),
);
const LazyReviewPage = lazy(() =>
  import('./pages/ReviewPage.js').then((m) => ({ default: m.ReviewPage })),
);

interface MePayload {
  user: AuthUser | null;
  capabilities: CapabilitiesPayload;
}

function WorkspaceApp() {
  const { pushToast } = useToast();
  const [me, setMe] = useState<MePayload | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<AuthModalMode>('login');
  const [initialResetToken, setInitialResetToken] = useState('');
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );

  const [activeNav, setActiveNav] = useState<NavDestination>(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
      ? 'admin'
      : 'overview',
  );
  const [editingPortfolioId, setEditingPortfolioId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [pendingResumeFile, setPendingResumeFile] = useState<File | null>(null);
  const [pendingResumeText, setPendingResumeText] = useState<string | null>(null);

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

  const navigateTo = useCallback((dest: NavDestination) => {
    setEditingPortfolioId(null);
    setActiveNav(dest);
    if (typeof window !== 'undefined') {
      const targetPath = dest === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
        setPathname(targetPath);
      }
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  useEffect(() => {
    function onPopState() {
      const nextPath = window.location.pathname;
      setPathname(nextPath);
      if (nextPath.startsWith('/admin')) {
        setEditingPortfolioId(null);
        setActiveNav('admin');
      } else if (activeNav === 'admin') {
        setActiveNav('overview');
      }
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeNav]);

  // Handle local auth stub links (?reset_token=..., ?confirm_email_token=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const resetTok = params.get('reset_token');
    const confirmTok = params.get('confirm_email_token');
    if (resetTok) {
      setInitialResetToken(resetTok);
      setAuthInitialMode('reset');
      setAuthModalOpen(true);
      params.delete('reset_token');
      const clean = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${clean ? `?${clean}` : ''}`);
    } else if (confirmTok) {
      params.delete('confirm_email_token');
      const clean = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${clean ? `?${clean}` : ''}`);
      fetch('/api/auth/confirm-email-stub', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ token: confirmTok }),
      })
        .then(async (res) => {
          if (res.ok) {
            pushToast({ title: 'Email confirmation completed', tone: 'ok' });
            await loadMe();
          }
        })
        .catch(() => {});
    }
  }, [loadMe, pushToast]);

  useEffect(() => {
    if (me?.user && me.user.status === 'active') {
      void loadOverview();
      fetch('/api/ai/status', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { status?: { active: 'mock' | 'ollama' | 'hosted'; displayLabel: string } } | null) => {
          if (json?.status) {
            setAiBadge({ label: json.status.displayLabel, kind: json.status.active });
          }
        })
        .catch(() => {
          setAiBadge({ label: 'Offline AI Fallback', kind: 'mock' });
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
        onSelect: () => navigateTo('overview'),
      },
      {
        id: 'nav-portfolios',
        group: 'Go',
        label: 'Portfolios',
        shortcut: 'G P',
        onSelect: () => navigateTo('portfolios'),
      },
      {
        id: 'nav-career',
        group: 'Go',
        label: 'Career Profile · Resume Studio',
        shortcut: 'G C',
        keywords: ['resume', 'experience', 'projects', 'skills'],
        onSelect: () => navigateTo('career-profile'),
      },
      {
        id: 'nav-import',
        group: 'Go',
        label: 'Import Resume (PDF, DOCX, GitHub)',
        shortcut: 'G I',
        keywords: ['upload', 'pdf', 'docx', 'github', 'review'],
        onSelect: () => navigateTo('import'),
      },
      {
        id: 'nav-templates',
        group: 'Go',
        label: '3D Templates gallery',
        shortcut: 'G T',
        onSelect: () => navigateTo('templates'),
      },
      {
        id: 'nav-ai-studio',
        group: 'Go',
        label: 'AI Studio · Writing & Portfolio Critic',
        shortcut: 'G U',
        keywords: ['ai', 'critic', 'bullet', 'case study'],
        onSelect: () => navigateTo('ai-studio'),
      },
      {
        id: 'nav-analytics',
        group: 'Go',
        label: 'Analytics',
        shortcut: 'G A',
        onSelect: () => navigateTo('analytics'),
      },
      {
        id: 'nav-settings',
        group: 'Go',
        label: 'Account & export settings',
        shortcut: 'G S',
        onSelect: () => {
          navigateTo('settings');
        },
      },
      ...(me?.user?.role === 'admin'
        ? [
            {
              id: 'nav-admin',
              group: 'Workspace',
              label: 'Admin Console',
              shortcut: 'G X',
              onSelect: () => {
                navigateTo('admin');
              },
            },
          ]
        : []),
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
    [me?.user?.role, navigateTo],
  );

  // Resume wizard across page refresh / tab reopen or handoff after sign-in
  useEffect(() => {
    if (!me?.user || me.user.status !== 'active') return;
    if (pathname.startsWith('/admin')) return;
    if (pendingResumeFile || pendingResumeText) {
      setActiveNav('import');
      return;
    }
    try {
      if (localStorage.getItem('sf_resume_wizard_checkpoint_v1')) {
        setActiveNav('import');
      }
    } catch {
      // ignore storage access issues
    }
  }, [me?.user, pathname, pendingResumeFile, pendingResumeText]);

  useChannel(
    me?.user?.id ? [`user:${me.user.id}`] : [],
    (env) => {
      if (env.type !== 'analytics.tick') return;
      const openedLabel = env.data['shareLinkOpened'];
      if (typeof openedLabel === 'string' && openedLabel.length > 0) {
        const portTitle = String(env.data['portfolioTitle'] ?? 'Portfolio');
        pushToast({
          title: `Share link opened: ${openedLabel}`,
          description: `${portTitle} (${String(env.data['deviceClass'] ?? 'desktop')})`,
          tone: 'info',
        });
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification(`SignalFolio: ${openedLabel} opened`, {
              body: `${portTitle} viewed on ${String(env.data['deviceClass'] ?? 'desktop')}`,
            });
          } catch {
            // ignore notification errors
          }
        }
      }
    },
    Boolean(me?.user?.id),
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

  const isAdminPath = pathname.startsWith('/admin');

  if (pathname.startsWith('/endorse/')) {
    const endorseToken = pathname.slice('/endorse/'.length).split('/')[0] ?? '';
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#050506]" />}>
        <LazyEndorsePage token={endorseToken} />
      </Suspense>
    );
  }

  if (pathname.startsWith('/review/')) {
    const reviewToken = pathname.slice('/review/'.length).split('/')[0] ?? '';
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#050506]" />}>
        <LazyReviewPage token={reviewToken} />
      </Suspense>
    );
  }

  if (isAdminPath && me?.user?.role !== 'admin') {
    return <NotFound404Page onGoHome={() => navigateTo('overview')} />;
  }

  if (me?.user?.status === 'suspended') {
    return <SuspendedScreen user={me.user} onLogout={handleLogout} />;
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
          demoLoginEnabled={me?.capabilities.demoLoginEnabled ?? true}
          onQuickFileUpload={(file) => {
            setPendingResumeFile(file);
            setPendingResumeText(null);
            setAuthInitialMode('register');
            setAuthModalOpen(true);
            pushToast({
              title: `Ready to import "${file.name}"`,
              description: 'Create a free account (or pick Demo) to continue.',
              tone: 'info',
            });
          }}
          onQuickTextSubmit={(text) => {
            setPendingResumeText(text);
            setPendingResumeFile(null);
            setAuthInitialMode('register');
            setAuthModalOpen(true);
            pushToast({
              title: 'Resume text staged',
              description: 'Create a free account (or pick Demo) to parse and build.',
              tone: 'info',
            });
          }}
        />
        <AuthModal
          open={authModalOpen}
          initialMode={authInitialMode}
          initialResetToken={initialResetToken}
          githubConfigured={Boolean(me?.capabilities.githubOAuthConfigured)}
          demoLoginEnabled={me?.capabilities.demoLoginEnabled ?? true}
          signupsEnabled={me?.capabilities.featureSwitches?.signupsEnabled ?? true}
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
        onNavigate={navigateTo}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onNewPortfolio={() => navigateTo('import')}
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
                  userId={me.user.id}
                  careerProfile={overview?.careerProfile?.doc ?? null}
                  careerProfileRevision={overview?.careerProfile?.revision}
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
                    onNewPortfolio={() => navigateTo('import')}
                    onOpenEditor={(id) => setEditingPortfolioId(id)}
                    onQuickFileUpload={(file) => {
                      setPendingResumeFile(file);
                      setPendingResumeText(null);
                      navigateTo('import');
                    }}
                    onQuickTextSubmit={(text) => {
                      setPendingResumeText(text);
                      setPendingResumeFile(null);
                      navigateTo('import');
                    }}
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
                  <CareerProfilePage userId={me.user.id} onProfileSaved={loadOverview} />
                )}
                {activeNav === 'import' && (
                  <ImportPage
                    userId={me.user.id}
                    pendingFile={pendingResumeFile}
                    pendingText={pendingResumeText}
                    onConsumedPending={() => {
                      setPendingResumeFile(null);
                      setPendingResumeText(null);
                    }}
                    onConfirmed={() => {
                      void loadOverview();
                      setActiveNav('career-profile');
                    }}
                    onPortfolioBuilt={(portfolioId) => {
                      void loadOverview();
                      setEditingPortfolioId(portfolioId);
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
                {activeNav === 'analytics' && <AnalyticsPage userId={me.user.id} />}
                {activeNav === 'admin' && me.user.role === 'admin' && (
                  <Suspense
                    fallback={
                      <div className="h-[460px] rounded-2xl border border-[var(--border)] bg-[var(--surface-1)] flex items-center justify-center text-xs font-mono-data text-[var(--text-muted)]">
                        Loading workspace...
                      </div>
                    }
                  >
                    <LazyAdminPage />
                  </Suspense>
                )}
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
