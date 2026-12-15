import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Wand2,
  XCircle,
} from 'lucide-react';
import { useToast } from '@signalfolio/ui';

export interface HealthCheckResult {
  id:
    | 'contact-method'
    | 'valid-links'
    | 'media-alt-text'
    | 'page-weight'
    | 'strong-verbs'
    | 'quantified-metrics'
    | 'seo-metadata';
  category: 'Accessibility' | 'Performance' | 'Links' | 'Impact' | 'SEO';
  label: string;
  status: 'pass' | 'warn' | 'fail';
  pointsEarned: number;
  pointsMax: number;
  detail: string;
  fixable: boolean;
  fixLabel?: string;
}

export interface PortfolioHealthReport {
  score: number;
  grade: 'Strong' | 'Good' | 'Needs work';
  estimatedHtmlBytes: number;
  estimatedHtmlKb: number;
  passCount: number;
  totalChecks: number;
  checks: HealthCheckResult[];
}

interface HealthScorePanelProps {
  portfolioId: string;
  portfolioTitle?: string;
  onFixed?: () => void;
  compact?: boolean;
}

export function HealthScorePanel({
  portfolioId,
  portfolioTitle,
  onFixed,
  compact = false,
}: HealthScorePanelProps) {
  const { pushToast } = useToast();
  const [health, setHealth] = useState<PortfolioHealthReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fixingId, setFixingId] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    if (!portfolioId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/portfolios/${portfolioId}/health`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(`Health check failed (${res.status})`);
      }
      const data = (await res.json()) as { health: PortfolioHealthReport };
      setHealth(data.health);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate portfolio health');
    } finally {
      setLoading(false);
    }
  }, [portfolioId]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  async function handleFix(check: HealthCheckResult) {
    setFixingId(check.id);
    try {
      const res = await fetch(`/api/portfolios/${portfolioId}/health/fix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ fixId: check.id }),
      });
      const json = (await res.json()) as {
        health?: PortfolioHealthReport;
        summary?: string;
        error?: string;
      };
      if (!res.ok || !json.health) {
        throw new Error(json.error ?? 'Could not apply health fix');
      }
      setHealth(json.health);
      pushToast({
        title: `Fixed: ${check.label}`,
        description: json.summary ?? 'Updated portfolio and career profile.',
        tone: 'ok',
      });
      onFixed?.();
    } catch (err) {
      pushToast({
        title: 'Health fix failed',
        description: err instanceof Error ? err.message : 'Try editing manually.',
        tone: 'danger',
      });
    } finally {
      setFixingId(null);
    }
  }

  const scoreTone =
    !health
      ? 'text-[var(--text-muted)] border-[var(--border)]'
      : health.score >= 85
        ? 'text-[var(--ok)] border-[var(--ok)]/40 bg-[var(--ok)]/10'
        : health.score >= 65
          ? 'text-[var(--warn)] border-[var(--warn)]/40 bg-[var(--warn)]/10'
          : 'text-[var(--danger)] border-[var(--danger)]/40 bg-[var(--danger)]/10';

  return (
    <section
      className="hairline-card rounded-2xl p-5 space-y-4"
      aria-label="Portfolio Health Score"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--signal)]" />
            <h2 className="text-sm font-medium">
              Portfolio Health Score{portfolioTitle ? ` · ${portfolioTitle}` : ''}
            </h2>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Deterministic checks for links, alt text, Recruiter page weight, action verbs, metrics, and SEO.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {health && (
            <div
              data-testid="health-score-badge"
              className={`font-mono-data text-xs px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${scoreTone}`}
            >
              <span className="font-semibold text-sm">{health.score}</span>
              <span>/ 100 · {health.grade}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={loading}
            aria-label="Re-run health checks"
            className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading && !health ? (
        <div className="py-6 flex items-center justify-center text-xs text-[var(--text-muted)] gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--signal)]" />
          <span>Running deterministic portfolio health audit…</span>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--surface-2)] p-3 text-xs text-[var(--danger)]">
          {error}
        </div>
      ) : health ? (
        <>
          <div className="flex items-center justify-between text-[11px] font-mono-data text-[var(--text-muted)] px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)]">
            <span>
              {health.passCount} / {health.totalChecks} checks passing
            </span>
            <span>Static HTML: {health.estimatedHtmlKb} KB gz / 25.0 KB budget</span>
          </div>

          <ul className={`space-y-2 ${compact ? 'max-h-[340px] overflow-y-auto pr-1' : ''}`}>
            {health.checks.map((check) => {
              const Icon =
                check.status === 'pass'
                  ? CheckCircle2
                  : check.status === 'warn'
                    ? AlertTriangle
                    : XCircle;
              const iconTone =
                check.status === 'pass'
                  ? 'text-[var(--ok)]'
                  : check.status === 'warn'
                    ? 'text-[var(--warn)]'
                    : 'text-[var(--danger)]';

              return (
                <li
                  key={check.id}
                  data-testid={`health-check-${check.id}`}
                  className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconTone}`} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-[var(--text)]">
                          {check.label}
                        </span>
                        <span className="font-mono-data text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-1)] border border-[var(--border)] text-[var(--text-muted)]">
                          {check.category} · {check.pointsEarned}/{check.pointsMax}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5 break-words">
                        {check.detail}
                      </p>
                    </div>
                  </div>

                  {check.fixable && check.status !== 'pass' && (
                    <button
                      type="button"
                      disabled={fixingId === check.id}
                      onClick={() => void handleFix(check)}
                      data-testid={`health-fix-${check.id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition-transform active:scale-[0.98] disabled:opacity-50"
                      style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                    >
                      {fixingId === check.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Wand2 className="w-3 h-3" />
                      )}
                      <span>{check.fixLabel ?? 'Fix automatically'}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}
