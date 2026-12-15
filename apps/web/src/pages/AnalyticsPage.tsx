import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Eye, Link2, ShieldCheck, Users } from 'lucide-react';
import { EmptyState, ErrorState, Skeleton } from '@signalfolio/ui';

interface AnalyticsPayload {
  portfolios: Array<{ id: string; title: string; subdomain: string }>;
  totals: { views: number; approxUniques: number };
  daily: Array<{ date: string; views: number; approxUniques: number }>;
  referrers: Record<string, number>;
  linkViews: Record<string, number>;
  sectionViews: Record<string, number>;
}

function BreakdownBars({
  title,
  data,
  accentColor,
}: {
  title: string;
  data: Record<string, number>;
  accentColor: string;
}) {
  const entries = Object.entries(data)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const max = Math.max(1, ...entries.map(([, v]) => v));

  return (
    <div className="hairline-card rounded-2xl p-5 space-y-3">
      <h2 className="text-sm font-medium">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">No events recorded yet.</p>
      ) : (
        <ul className="space-y-2.5 text-xs">
          {entries.map(([label, count]) => (
            <li key={label} className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="truncate">{label}</span>
                <span className="font-mono-data text-[var(--text-muted)]">{count}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(4, Math.round((count / max) * 100))}%`,
                    backgroundColor: accentColor,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [selectedPortId, setSelectedPortId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (portId: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = portId ? `?portfolioId=${encodeURIComponent(portId)}` : '';
      const res = await fetch(`/api/analytics${qs}`, { credentials: 'include' });
      if (!res.ok) throw new Error(`Failed to load analytics (${res.status})`);
      const json = (await res.json()) as AnalyticsPayload;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(selectedPortId);
  }, [loadAnalytics, selectedPortId]);

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Analytics unavailable"
        message={error ?? 'No analytics data returned.'}
        onRetry={() => void loadAnalytics(selectedPortId)}
      />
    );
  }

  const maxDailyViews = Math.max(1, ...data.daily.map((d) => d.views));

  return (
    <div className="space-y-6">
      <div className="hairline-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 font-mono-data text-[11px] text-[var(--ok)]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>COOKIE-FREE · DAILY HASHED VISITORS ONLY</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight mt-1">Portfolio Analytics</h1>
        </div>
        <select
          aria-label="Filter analytics by portfolio"
          value={selectedPortId}
          onChange={(e) => setSelectedPortId(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs"
        >
          <option value="">All portfolios</option>
          {data.portfolios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title} ({p.subdomain}.localhost)
            </option>
          ))}
        </select>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="hairline-card rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Total Views</div>
            <div className="text-2xl font-mono-data font-semibold mt-1">{data.totals.views}</div>
          </div>
          <Eye className="w-5 h-5 text-[var(--signal)]" />
        </div>
        <div className="hairline-card rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Approx. Unique Visitors</div>
            <div className="text-2xl font-mono-data font-semibold mt-1">
              {data.totals.approxUniques}
            </div>
          </div>
          <Users className="w-5 h-5 text-[var(--cool)]" />
        </div>
        <div className="hairline-card rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Active Share Sources</div>
            <div className="text-2xl font-mono-data font-semibold mt-1">
              {Object.keys(data.linkViews).length}
            </div>
          </div>
          <Link2 className="w-5 h-5 text-[var(--ok)]" />
        </div>
      </div>

      {data.daily.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="w-5 h-5" />}
          title="No traffic recorded yet"
          description="Publish your portfolio or share an application link. Daily view counts, referrers, and section engagement appear here automatically."
        />
      ) : (
        <>
          {/* SVG Daily Views & Uniques Chart */}
          <div className="hairline-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">Daily Views &amp; Unique Visitors</h2>
              <div className="flex items-center gap-4 text-[11px] font-mono-data">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[var(--signal)]" />
                  Views
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[var(--cool)]" />
                  Approx. Uniques
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${Math.max(480, data.daily.length * 76)} 190`}
                className="w-full h-48"
                role="img"
                aria-label="Daily views and unique visitors bar chart"
              >
                {data.daily.map((day, idx) => {
                  const x = 20 + idx * 72;
                  const viewH = Math.max(4, Math.round((day.views / maxDailyViews) * 120));
                  const uniqH = Math.max(4, Math.round((day.approxUniques / maxDailyViews) * 120));
                  return (
                    <g key={day.date}>
                      <rect
                        x={x}
                        y={144 - viewH}
                        width={22}
                        height={viewH}
                        rx={4}
                        fill="#C6F24E"
                      />
                      <rect
                        x={x + 26}
                        y={144 - uniqH}
                        width={22}
                        height={uniqH}
                        rx={4}
                        fill="#7C9CFF"
                      />
                      <text
                        x={x + 24}
                        y={166}
                        textAnchor="middle"
                        fill="#8A93A6"
                        fontSize="10"
                        fontFamily="ui-monospace, monospace"
                      >
                        {day.date.slice(5)}
                      </text>
                      <text
                        x={x + 11}
                        y={138 - viewH}
                        textAnchor="middle"
                        fill="#E8EAF0"
                        fontSize="10"
                        fontFamily="ui-monospace, monospace"
                      >
                        {day.views}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <BreakdownBars
              title="Per-Application Link Views"
              data={data.linkViews}
              accentColor="var(--signal)"
            />
            <BreakdownBars
              title="Top Referrers"
              data={data.referrers}
              accentColor="var(--cool)"
            />
            <BreakdownBars
              title="Section Engagement"
              data={data.sectionViews}
              accentColor="var(--ok)"
            />
          </div>
        </>
      )}
    </div>
  );
}
