import { Suspense, lazy, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, CircleAlert, ExternalLink, Sparkles } from 'lucide-react';
import { ErrorState, Skeleton } from '@signalfolio/ui';
import { HealthScorePanel } from '../components/HealthScorePanel.js';
import { ResumeDropZone } from '../components/ResumeDropZone.js';
import type { NavDestination, OverviewPayload } from '../types.js';

const LazyCareerIntelligencePanel = lazy(() =>
  import('../components/CareerIntelligencePanel.js').then((m) => ({
    default: m.CareerIntelligencePanel,
  })),
);

interface OverviewPageProps {
  data: OverviewPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigate: (dest: NavDestination) => void;
  onNewPortfolio: () => void;
  onOpenEditor: (portfolioId: string) => void;
  onQuickFileUpload?: (file: File) => void;
  onQuickTextSubmit?: (text: string) => void;
}

export function OverviewPage({
  data,
  loading,
  error,
  onRetry,
  onNavigate,
  onNewPortfolio,
  onOpenEditor,
  onQuickFileUpload,
  onQuickTextSubmit,
}: OverviewPageProps) {
  const [selectedHealthPortfolioId, setSelectedHealthPortfolioId] = useState<string>('');
  const activeHealthPortfolio =
    data?.portfolios.find((p) => p.id === selectedHealthPortfolioId) ?? data?.portfolios[0];

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <Skeleton className="h-44 w-full rounded-2xl" />
            <Skeleton className="h-36 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Could not load workspace overview"
        message={error ?? 'No workspace data returned.'}
        onRetry={onRetry}
      />
    );
  }

  const profile = data.careerProfile?.doc;
  const isProfileEmpty =
    !profile || (profile.experience.length === 0 && profile.projects.length === 0);

  const primaryCta = isProfileEmpty
    ? {
        label: 'Build Career Profile',
        onClick: () => onNavigate('career-profile'),
      }
    : data.portfolios.some((p) => p.status !== 'published')
      ? {
          label: 'Review & publish portfolio',
          onClick: () => onNavigate('portfolios'),
        }
      : {
          label: 'Create another portfolio',
          onClick: onNewPortfolio,
        };

  return (
    <div className="space-y-6">
      {/* Top Row: Greeting + dynamic primary CTA */}
      <section className="hairline-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="font-mono-data text-xs uppercase tracking-wider text-[var(--signal)]">
            Workspace Overview
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {profile?.basics.name ?? 'Your career'},{' '}
            <span className="font-editorial font-normal text-[var(--signal)]">in sync.</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            One structured Career Profile feeds every 3D scene, Recruiter document, and export.
          </p>
        </div>
        <button
          type="button"
          onClick={primaryCta.onClick}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold shrink-0 transition-transform active:scale-[0.98]"
          style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
        >
          <span>{primaryCta.label}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {isProfileEmpty ? (
        <div className="hairline-card rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <p className="font-mono-data text-[10px] uppercase tracking-wider text-[var(--signal)]">
              Quick Start
            </p>
            <h2 className="text-lg font-semibold mt-1">
              Drop your resume to build your Career Profile &amp; 3D portfolio
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Upload a PDF or DOCX (or paste text) — we extract everything locally, let you review every field, then auto-build your 3D portfolio.
            </p>
          </div>
          {onQuickFileUpload && (
            <ResumeDropZone
              onFileSelected={onQuickFileUpload}
              onTextSubmitted={onQuickTextSubmit}
            />
          )}
          <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-muted)]">Prefer typing everything yourself?</span>
            <button
              type="button"
              onClick={() => onNavigate('career-profile')}
              className="text-[var(--signal)] hover:underline font-medium"
            >
              Or start manually in Career Profile →
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2/3: Portfolios + Completeness gaps */}
          <div className="lg:col-span-2 space-y-6">
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium text-[var(--text)]">Portfolios</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('portfolios')}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--signal)]"
                >
                  Manage all →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {data.portfolios.map((p) => {
                  const visibleSections = p.draftDoc.sections.filter((s) => s.visible).length;
                  return (
                    <div
                      key={p.id}
                      className="hairline-card rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-base truncate">{p.title}</span>
                          <span
                            className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border shrink-0 ${
                              p.status === 'published'
                                ? 'border-[var(--ok)]/40 text-[var(--ok)]'
                                : 'border-[var(--warn)]/40 text-[var(--warn)]'
                            }`}
                          >
                            {p.status === 'has_changes' ? 'DRAFT EDITS' : p.status.toUpperCase()}
                          </span>
                        </div>
                        <div className="font-mono-data text-xs text-[var(--text-muted)] truncate">
                          http://{p.subdomain}.localhost:5173
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-data text-[var(--text-muted)]">
                          <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)] capitalize">
                            {p.draftDoc.templateKey} 3D
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)]">
                            {visibleSections} sections
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)] capitalize">
                            {p.draftDoc.palette}
                          </span>
                        </div>
                        {p.unpublishReason && (
                          <div className="rounded-lg border border-[var(--warn)]/40 bg-[var(--warn)]/10 px-2.5 py-1.5 text-[11px] text-[var(--warn)]">
                            <strong>Moderation note:</strong> {p.unpublishReason}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)] text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenEditor(p.id)}
                          className="px-3 py-1.5 rounded-lg font-semibold transition-transform active:scale-[0.98]"
                          style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                        >
                          Open editor →
                        </button>
                        <div className="flex items-center gap-3 font-mono-data text-[11px]">
                          <a
                            href={`http://${p.subdomain}.localhost:5173/?mode=recruiter`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                          >
                            <span>2D</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <a
                            href={`http://${p.subdomain}.localhost:5173/?mode=immersive`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--cool)] hover:underline"
                          >
                            <span>3D</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Profile Completeness Gaps */}
            <section className="hairline-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-medium">Profile completeness</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Concrete gaps computed deterministically from your Career Profile.
                  </p>
                </div>
                <span className="font-mono-data text-sm text-[var(--signal)]">
                  {data.analysis.completenessPct}%
                </span>
              </div>

              {data.analysis.gaps.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-[var(--ok)] bg-[var(--surface-2)] rounded-lg p-3 border border-[var(--ok)]/20">
                  <Sparkles className="w-4 h-4" />
                  <span>Every core section has concrete evidence and links.</span>
                </div>
              ) : (
                <ul className="space-y-2">
                  {data.analysis.gaps.map((gap) => (
                    <li
                      key={gap.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] px-3 py-2.5 text-xs"
                    >
                      <span className="flex items-center gap-2 text-[var(--text)]">
                        <CircleAlert
                          className={`w-3.5 h-3.5 shrink-0 ${
                            gap.severity === 'warn' ? 'text-[var(--warn)]' : 'text-[var(--cool)]'
                          }`}
                        />
                        <span>{gap.message}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('career-profile')}
                        className="font-mono-data text-[11px] text-[var(--signal)] shrink-0 hover:underline"
                      >
                        Fix →
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {activeHealthPortfolio && (
              <div className="space-y-2">
                {data.portfolios.length > 1 && (
                  <div className="flex items-center justify-end gap-2 text-xs">
                    <span className="text-[var(--text-muted)]">Auditing portfolio:</span>
                    <select
                      aria-label="Select portfolio for health score"
                      value={activeHealthPortfolio.id}
                      onChange={(e) => setSelectedHealthPortfolioId(e.target.value)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs"
                    >
                      {data.portfolios.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.subdomain}.localhost)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <HealthScorePanel
                  portfolioId={activeHealthPortfolio.id}
                  portfolioTitle={activeHealthPortfolio.title}
                  onFixed={onRetry}
                />
              </div>
            )}

            <Suspense fallback={<Skeleton className="h-44 w-full rounded-2xl" />}>
              <LazyCareerIntelligencePanel onNavigate={onNavigate} onFixed={onRetry} />
            </Suspense>
          </div>

          {/* Right 1/3: Ready for recruiters checklist + Career Journal nudge */}
          <div className="space-y-4">
            <aside className="hairline-card rounded-2xl p-5 space-y-4 h-fit">
              <div>
                <h2 className="text-sm font-medium">Ready for recruiters</h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Deterministic quality gates before sharing.
                </p>
              </div>
              <ul className="space-y-3">
                {data.analysis.checklist.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5 text-xs">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        item.passed ? 'text-[var(--ok)]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    <div>
                      <div className={item.passed ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}>
                        {item.label}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">{item.hint}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </aside>

            <aside className="hairline-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                  <BookOpen className="w-4 h-4 text-[var(--signal)]" />
                  30-sec Career Journal
                </span>
                <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                  {profile?.journal.length ?? 0} entries
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Log this month&apos;s shipped impact while metrics are fresh, then promote it into your Experience or Projects in one click.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('career-profile')}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs hover:border-[var(--signal)]"
              >
                <span>Open Career Journal</span>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--signal)]" />
              </button>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
