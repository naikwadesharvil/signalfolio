import { useCallback, useEffect, useState } from 'react';
import { DESIGN_TOKENS, EmptyState, ErrorState, Skeleton, useToast } from '@signalfolio/ui';
import {
  Activity,
  AlertTriangle,
  Cpu,
  ExternalLink,
  Eye,
  FileWarning,
  FolderKanban,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';

type AdminTab = 'overview' | 'users' | 'portfolios' | 'reports' | 'system' | 'audit';

interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalPortfolios: number;
    publishedPortfolios: number;
    openReports: number;
    totalAiRuns: number;
    estimatedAiCostUsd: number;
  };
  timeseries: Array<{ date: string; signups: number; aiRuns: number }>;
  topErrors: Array<{ kind: string; count: number; lastSeen: string }>;
}

interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  handle: string;
  plan: string;
  role: string;
  status: string;
  suspensionReason: string | null;
  emailConfirmed: boolean;
  isDemo: boolean;
  createdAt: string;
  portfolioCount: number;
  publishedCount: number;
  aiRunCount: number;
}

interface AdminPortfolioRow {
  id: string;
  title: string;
  subdomain: string;
  templateKey: string;
  status: string;
  unpublishReason: string | null;
  unpublishedByAdminAt: string | null;
  updatedAt: string;
  ownerId: string;
  ownerName: string;
  ownerHandle: string;
  ownerStatus: string;
}

interface AdminReportRow {
  id: string;
  portfolioId: string;
  portfolioTitle: string;
  subdomain: string;
  portfolioStatus: string;
  ownerHandle: string;
  ownerStatus: string;
  reason: string;
  details: string;
  status: string;
  resolutionNote: string;
  resolvedAt: string | null;
  createdAt: string;
}

interface AdminSystemData {
  aiProvider: {
    active: string;
    displayLabel: string;
    ollamaReachable: boolean;
    ollamaModel: string;
    ollamaUrl: string;
    hostedEnabled: boolean;
  };
  featureSwitches: {
    signupsEnabled: boolean;
    aiEnabled: boolean;
    enabledTemplates: {
      constellation: boolean;
      path: boolean;
      gallery: boolean;
    };
  };
  quotaOverrides: {
    freeMonthlyCalls: number;
    proMonthlyCalls: number;
  };
  recentRuns: Array<{
    id: string;
    kind: string;
    provider: string;
    model: string;
    costMicros: number;
    createdAt: string;
  }>;
  recentFailures: Array<{
    id: string;
    action: string;
    target: string;
    at: string;
    meta: Record<string, unknown>;
  }>;
  queueStatus: {
    mode: string;
    healthy: boolean;
    pendingJobs: number;
  };
}

interface AuditLogRow {
  id: string;
  actorEmail: string;
  actorName: string;
  action: string;
  target: string;
  at: string;
  meta: Record<string, unknown>;
}

interface PrivateInspectionPayload {
  reportId: string;
  warning: string;
  portfolio: {
    id: string;
    title: string;
    subdomain: string;
    status: string;
    draftDoc: unknown;
  };
  careerProfile: unknown;
}

const TABS: Array<{ id: AdminTab; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'portfolios', label: 'Portfolios', icon: FolderKanban },
  { id: 'reports', label: 'Reports', icon: FileWarning },
  { id: 'system', label: 'AI & System', icon: Cpu },
  { id: 'audit', label: 'Audit Log', icon: ScrollText },
];

export function AdminPage() {
  const { pushToast } = useToast();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [selectedUser, setSelectedUser] = useState<AdminUserRow | null>(null);
  const [userQuery, setUserQuery] = useState('');
  const [userPlanFilter, setUserPlanFilter] = useState('all');
  const [userStatusFilter, setUserStatusFilter] = useState('all');

  const [portfoliosList, setPortfoliosList] = useState<AdminPortfolioRow[]>([]);
  const [portStatusFilter, setPortStatusFilter] = useState('all');
  const [portQuery, setPortQuery] = useState('');

  const [reportsList, setReportsList] = useState<AdminReportRow[]>([]);
  const [reportStatusFilter, setReportStatusFilter] = useState('all');
  const [privateInspection, setPrivateInspection] = useState<PrivateInspectionPayload | null>(null);

  const [systemData, setSystemData] = useState<AdminSystemData | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditQuery, setAuditQuery] = useState('');

  // Modal states for moderation reasons
  const [suspendTarget, setSuspendTarget] = useState<AdminUserRow | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [unpublishTarget, setUnpublishTarget] = useState<AdminPortfolioRow | null>(null);
  const [unpublishReason, setUnpublishReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadTabData = useCallback(async (activeTab: AdminTab) => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'overview') {
        const res = await fetch('/api/admin/overview', { credentials: 'include' });
        if (!res.ok) throw new Error(`Admin overview failed (${res.status})`);
        setOverview((await res.json()) as AdminOverviewData);
      } else if (activeTab === 'users') {
        const qs = new URLSearchParams({
          q: userQuery,
          plan: userPlanFilter,
          status: userStatusFilter,
        });
        const res = await fetch(`/api/admin/users?${qs.toString()}`, { credentials: 'include' });
        if (!res.ok) throw new Error(`Admin users failed (${res.status})`);
        const data = (await res.json()) as { users: AdminUserRow[] };
        setUsersList(data.users);
        setSelectedUser((prev) => data.users.find((u) => u.id === prev?.id) ?? data.users[0] ?? null);
      } else if (activeTab === 'portfolios') {
        const qs = new URLSearchParams({ status: portStatusFilter, q: portQuery });
        const res = await fetch(`/api/admin/portfolios?${qs.toString()}`, {
          credentials: 'include',
        });
        if (!res.ok) throw new Error(`Admin portfolios failed (${res.status})`);
        const data = (await res.json()) as { portfolios: AdminPortfolioRow[] };
        setPortfoliosList(data.portfolios);
      } else if (activeTab === 'reports') {
        const qs = new URLSearchParams({ status: reportStatusFilter });
        const res = await fetch(`/api/admin/reports?${qs.toString()}`, { credentials: 'include' });
        if (!res.ok) throw new Error(`Admin reports failed (${res.status})`);
        const data = (await res.json()) as { reports: AdminReportRow[] };
        setReportsList(data.reports);
      } else if (activeTab === 'system') {
        const res = await fetch('/api/admin/system', { credentials: 'include' });
        if (!res.ok) throw new Error(`Admin system failed (${res.status})`);
        setSystemData((await res.json()) as AdminSystemData);
      } else if (activeTab === 'audit') {
        const qs = new URLSearchParams({ q: auditQuery });
        const res = await fetch(`/api/admin/audit-log?${qs.toString()}`, {
          credentials: 'include',
        });
        if (!res.ok) throw new Error(`Audit log failed (${res.status})`);
        const data = (await res.json()) as { logs: AuditLogRow[] };
        setAuditLogs(data.logs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin view');
    } finally {
      setLoading(false);
    }
  }, [
    userQuery,
    userPlanFilter,
    userStatusFilter,
    portStatusFilter,
    portQuery,
    reportStatusFilter,
    auditQuery,
  ]);

  useEffect(() => {
    void loadTabData(tab);
  }, [tab, loadTabData]);

  async function handleSuspendConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!suspendTarget) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${suspendTarget.id}/suspend`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reason: suspendReason }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Suspend failed');
      pushToast({ title: 'User suspended and portfolios unpublished', tone: 'warn' });
      setSuspendTarget(null);
      setSuspendReason('');
      await loadTabData('users');
    } catch (err) {
      pushToast({
        title: 'Suspend failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReactivateUser(userId: string) {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/reactivate`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Reactivate failed');
      pushToast({ title: 'User access restored (portfolios remain draft)', tone: 'ok' });
      await loadTabData('users');
    } catch (err) {
      pushToast({
        title: 'Reactivate failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleChangePlan(userId: string, nextPlan: 'free' | 'pro') {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/plan`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ plan: nextPlan }),
      });
      if (!res.ok) throw new Error('Plan update failed');
      pushToast({ title: `Plan changed to ${nextPlan.toUpperCase()}`, tone: 'ok' });
      await loadTabData('users');
    } catch (err) {
      pushToast({
        title: 'Plan update failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUnpublishConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!unpublishTarget) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/portfolios/${unpublishTarget.id}/unpublish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reason: unpublishReason }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Unpublish failed');
      pushToast({ title: 'Portfolio unpublished & reason logged', tone: 'warn' });
      setUnpublishTarget(null);
      setUnpublishReason('');
      await loadTabData('portfolios');
    } catch (err) {
      pushToast({
        title: 'Unpublish failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleOpenPrivate(reportId: string) {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}/open-private`, {
        method: 'POST',
        credentials: 'include',
      });
      const json = (await res.json()) as PrivateInspectionPayload & { message?: string };
      if (!res.ok) throw new Error(json.message ?? 'Could not open private content');
      setPrivateInspection({
        reportId,
        warning: json.warning,
        portfolio: json.portfolio,
        careerProfile: json.careerProfile,
      });
      pushToast({ title: 'Private content opened (audit logged)', tone: 'warn' });
    } catch (err) {
      pushToast({
        title: 'Inspection failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResolveReport(
    reportId: string,
    action: 'dismissed' | 'actioned',
    unpublish: boolean,
  ) {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action,
          unpublish,
          note: unpublish
            ? 'Unpublished via moderation report queue'
            : action === 'dismissed'
              ? 'Reviewed and dismissed'
              : 'Moderation action recorded',
        }),
      });
      if (!res.ok) throw new Error('Failed to resolve report');
      pushToast({ title: `Report marked ${action}`, tone: 'ok' });
      setPrivateInspection(null);
      await loadTabData('reports');
    } catch (err) {
      pushToast({
        title: 'Resolve failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveSystem(next: AdminSystemData) {
    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/system', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          featureSwitches: next.featureSwitches,
          quotaOverrides: next.quotaOverrides,
        }),
      });
      if (!res.ok) throw new Error('System update failed');
      pushToast({ title: 'System settings saved & logged', tone: 'ok' });
      await loadTabData('system');
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setActionBusy(false);
    }
  }

  const maxBar = overview
    ? Math.max(1, ...overview.timeseries.map((d) => Math.max(d.signups, d.aiRuns)))
    : 1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="hairline-card rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 font-mono-data text-xs uppercase tracking-wider text-[var(--signal)]">
            <ShieldCheck className="w-4 h-4" />
            <span>Platform Administration · Privacy Guard Active</span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Operations &amp; Moderation</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Role-restricted workspace. No impersonation. Every administrative action writes to the immutable audit log.
          </p>
        </div>

        <nav className="flex flex-wrap gap-1.5" aria-label="Admin sections">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                  active
                    ? 'border-[var(--signal)] bg-[var(--surface-2)] text-[var(--signal)]'
                    : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      )}

      {!loading && error && (
        <ErrorState
          title="Could not load Admin Console"
          message={error}
          onRetry={() => void loadTabData(tab)}
        />
      )}

      {/* TAB 1: OVERVIEW */}
      {!loading && !error && tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="hairline-card rounded-2xl p-5 space-y-1">
              <div className="font-mono-data text-[10px] uppercase text-[var(--text-muted)]">
                Registered Users
              </div>
              <div className="text-3xl font-semibold tracking-tight">{overview.kpis.totalUsers}</div>
              <div className="text-xs text-[var(--text-muted)]">
                {overview.kpis.activeUsers} active · {overview.kpis.suspendedUsers} suspended
              </div>
            </div>
            <div className="hairline-card rounded-2xl p-5 space-y-1">
              <div className="font-mono-data text-[10px] uppercase text-[var(--text-muted)]">
                Published Portfolios
              </div>
              <div className="text-3xl font-semibold tracking-tight text-[var(--signal)]">
                {overview.kpis.publishedPortfolios}
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                of {overview.kpis.totalPortfolios} total portfolios
              </div>
            </div>
            <div className="hairline-card rounded-2xl p-5 space-y-1">
              <div className="font-mono-data text-[10px] uppercase text-[var(--text-muted)]">
                AI Runs &amp; Est. Cost
              </div>
              <div className="text-3xl font-semibold tracking-tight">{overview.kpis.totalAiRuns}</div>
              <div className="text-xs font-mono-data text-[var(--cool)]">
                ${overview.kpis.estimatedAiCostUsd.toFixed(4)} est. local/mock value
              </div>
            </div>
            <div className="hairline-card rounded-2xl p-5 space-y-1">
              <div className="font-mono-data text-[10px] uppercase text-[var(--text-muted)]">
                Open Moderation Reports
              </div>
              <div
                className={`text-3xl font-semibold tracking-tight ${
                  overview.kpis.openReports > 0 ? 'text-[var(--warn)]' : 'text-[var(--ok)]'
                }`}
              >
                {overview.kpis.openReports}
              </div>
              <button
                type="button"
                onClick={() => setTab('reports')}
                className="text-xs text-[var(--signal)] hover:underline"
              >
                Review queue →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 hairline-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium">Signups &amp; AI Activity (7 days)</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Lime bars indicate signups; cool indigo bars indicate AI runs.
                  </p>
                </div>
              </div>
              <svg
                viewBox="0 0 560 180"
                className="w-full h-44"
                role="img"
                aria-label="7-day signups and AI runs chart"
              >
                {overview.timeseries.map((d, idx) => {
                  const x = idx * 76 + 24;
                  const sH = Math.round((d.signups / maxBar) * 120);
                  const aH = Math.round((d.aiRuns / maxBar) * 120);
                  return (
                    <g key={d.date}>
                      <rect
                        x={x}
                        y={140 - sH}
                        width={18}
                        height={Math.max(4, sH)}
                        rx={4}
                        fill={DESIGN_TOKENS.signal}
                      />
                      <rect
                        x={x + 22}
                        y={140 - aH}
                        width={18}
                        height={Math.max(4, aH)}
                        rx={4}
                        fill="#7C9CFF"
                      />
                      <text
                        x={x + 20}
                        y={162}
                        textAnchor="middle"
                        fill="#8A93A6"
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {d.date.slice(5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="hairline-card rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-medium">Top Error Types</h2>
              {overview.topErrors.length === 0 ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-4 text-xs text-[var(--text-muted)]">
                  No recorded system errors in the recent window.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {overview.topErrors.map((err) => (
                    <li
                      key={err.kind}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs flex items-center justify-between"
                    >
                      <span className="font-mono-data">{err.kind}</span>
                      <span className="font-mono-data text-[var(--warn)]">{err.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USERS */}
      {!loading && !error && tab === 'users' && (
        <div className="space-y-4">
          <div className="hairline-card rounded-2xl p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search email, name, or handle..."
                aria-label="Search users"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
              />
            </div>
            <select
              aria-label="Filter users by plan"
              value={userPlanFilter}
              onChange={(e) => setUserPlanFilter(e.target.value)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs"
            >
              <option value="all">All plans</option>
              <option value="free">Free</option>
              <option value="pro">Pro</option>
            </select>
            <select
              aria-label="Filter users by status"
              value={userStatusFilter}
              onChange={(e) => setUserStatusFilter(e.target.value)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          {usersList.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No matching users"
              description="Adjust your search or status filter to see accounts."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 hairline-card rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border)] text-[var(--text-muted)] font-mono-data uppercase text-[10px]">
                    <tr>
                      <th className="p-3.5">Account</th>
                      <th className="p-3.5">Role / Plan</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Counts</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {usersList.map((u) => (
                      <tr
                        key={u.id}
                        onClick={() => setSelectedUser(u)}
                        className={`cursor-pointer hover:bg-[var(--surface-2)]/50 ${
                          selectedUser?.id === u.id ? 'bg-[var(--surface-2)]/70' : ''
                        }`}
                      >
                        <td className="p-3.5">
                          <div className="font-medium text-[var(--text)]">{u.name}</div>
                          <div className="font-mono-data text-[11px] text-[var(--text-muted)]">
                            {u.email}
                          </div>
                        </td>
                        <td className="p-3.5 font-mono-data uppercase">
                          <span>{u.role}</span> · <span className="text-[var(--cool)]">{u.plan}</span>
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border ${
                              u.status === 'suspended'
                                ? 'border-[var(--danger)]/40 text-[var(--danger)]'
                                : 'border-[var(--ok)]/40 text-[var(--ok)]'
                            }`}
                          >
                            {u.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono-data text-[var(--text-muted)]">
                          {u.portfolioCount} sites · {u.aiRunCount} AI
                        </td>
                        <td
                          className="p-3.5 text-right space-x-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              void handleChangePlan(u.id, u.plan === 'pro' ? 'free' : 'pro')
                            }
                            className="px-2 py-1 rounded border border-[var(--border)] hover:border-[var(--signal)] text-[11px]"
                          >
                            Set {u.plan === 'pro' ? 'Free' : 'Pro'}
                          </button>
                          {u.status === 'active' ? (
                            <button
                              type="button"
                              disabled={actionBusy || u.role === 'admin'}
                              onClick={() => {
                                setSuspendTarget(u);
                                setSuspendReason('');
                              }}
                              className="px-2 py-1 rounded border border-[var(--danger)]/40 text-[var(--danger)] hover:bg-[var(--danger)]/10 text-[11px] disabled:opacity-40"
                            >
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleReactivateUser(u.id)}
                              className="px-2 py-1 rounded border border-[var(--ok)]/40 text-[var(--ok)] hover:bg-[var(--ok)]/10 text-[11px]"
                            >
                              Reactivate
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="hairline-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium">User Metadata Detail</h2>
                  <span className="font-mono-data text-[10px] text-[var(--ok)]">METADATA ONLY</span>
                </div>
                {selectedUser ? (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1.5">
                      <div className="text-[var(--text-muted)]">Handle</div>
                      <div className="font-mono-data">@{selectedUser.handle}</div>
                      <div className="text-[var(--text-muted)] pt-1">Signed up</div>
                      <div className="font-mono-data">
                        {new Date(selectedUser.createdAt).toLocaleDateString()}
                      </div>
                      <div className="text-[var(--text-muted)] pt-1">Counts</div>
                      <div className="font-mono-data">
                        {selectedUser.publishedCount} published / {selectedUser.portfolioCount} total ·{' '}
                        {selectedUser.aiRunCount} AI runs
                      </div>
                      <div className="text-[var(--text-muted)] pt-1">Email stub status</div>
                      <div className="font-mono-data">
                        {selectedUser.emailConfirmed
                          ? 'Confirmed (local stub)'
                          : 'Not confirmed (stub)'}
                      </div>
                    </div>
                    {selectedUser.suspensionReason && (
                      <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-xs">
                        <strong>Suspension reason:</strong> {selectedUser.suspensionReason}
                      </div>
                    )}
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Privacy guard: Resumes, Career Profiles, and private drafts are excluded from admin user lookup. User impersonation is disabled by design.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">Select an account to inspect metadata.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PORTFOLIOS */}
      {!loading && !error && tab === 'portfolios' && (
        <div className="space-y-4">
          <div className="hairline-card rounded-2xl p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={portQuery}
                onChange={(e) => setPortQuery(e.target.value)}
                placeholder="Search title, subdomain, or owner email..."
                aria-label="Search portfolios"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
              />
            </div>
            <select
              aria-label="Filter portfolios by status"
              value={portStatusFilter}
              onChange={(e) => setPortStatusFilter(e.target.value)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs"
            >
              <option value="all">All statuses</option>
              <option value="published">Published</option>
              <option value="has_changes">Has draft edits</option>
              <option value="draft">Draft</option>
            </select>
          </div>

          {portfoliosList.length === 0 ? (
            <EmptyState
              icon={<FolderKanban className="w-5 h-5" />}
              title="No matching portfolios"
              description="Try clearing your search or status filter."
            />
          ) : (
            <div className="hairline-card rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] text-[var(--text-muted)] font-mono-data uppercase text-[10px]">
                  <tr>
                    <th className="p-3.5">Portfolio</th>
                    <th className="p-3.5">Owner</th>
                    <th className="p-3.5">Scene</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {portfoliosList.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3.5">
                        <div className="font-medium text-[var(--text)]">{p.title}</div>
                        <div className="font-mono-data text-[11px] text-[var(--text-muted)]">
                          /{p.subdomain}
                        </div>
                        {p.unpublishReason && (
                          <div className="mt-1 text-[11px] text-[var(--warn)]">
                            Note: {p.unpublishReason}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 font-mono-data">
                        @{p.ownerHandle} ({p.ownerStatus})
                      </td>
                      <td className="p-3.5 font-mono-data capitalize">{p.templateKey}</td>
                      <td className="p-3.5">
                        <span
                          className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border ${
                            p.status === 'published' || p.status === 'has_changes'
                              ? 'border-[var(--ok)]/40 text-[var(--ok)]'
                              : 'border-[var(--border)] text-[var(--text-muted)]'
                          }`}
                        >
                          {p.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-3.5 text-right space-x-2">
                        {(p.status === 'published' || p.status === 'has_changes') && (
                          <>
                            <a
                              href={`/p/${p.subdomain}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--cool)] text-[11px]"
                            >
                              <span>Public page</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setUnpublishTarget(p);
                                setUnpublishReason('');
                              }}
                              className="px-2.5 py-1 rounded border border-[var(--danger)]/40 text-[var(--danger)] hover:bg-[var(--danger)]/10 text-[11px]"
                            >
                              Unpublish
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: REPORTS */}
      {!loading && !error && tab === 'reports' && (
        <div className="space-y-4">
          <div className="hairline-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-muted)]">
              Moderators view public snapshots by default. Inspecting private content logs an audit event with a warning.
            </p>
            <select
              aria-label="Filter reports by status"
              value={reportStatusFilter}
              onChange={(e) => setReportStatusFilter(e.target.value)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs"
            >
              <option value="all">All reports</option>
              <option value="open">Open</option>
              <option value="dismissed">Dismissed</option>
              <option value="actioned">Actioned</option>
            </select>
          </div>

          {privateInspection && (
            <div
              role="alert"
              className="hairline-card rounded-2xl p-5 border border-[var(--warn)]/60 bg-[var(--warn)]/10 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--warn)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{privateInspection.warning}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPrivateInspection(null)}
                  className="text-xs underline text-[var(--text-muted)]"
                >
                  Close private view
                </button>
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg bg-[var(--bg)] p-3 text-[11px] font-mono-data text-[var(--text)] border border-[var(--border)]">
                {JSON.stringify(
                  {
                    portfolioTitle: privateInspection.portfolio.title,
                    draftDoc: privateInspection.portfolio.draftDoc,
                    careerProfile: privateInspection.careerProfile,
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          )}

          {reportsList.length === 0 ? (
            <EmptyState
              icon={<FileWarning className="w-5 h-5" />}
              title="No reports in this queue"
              description="Public portfolios submitted via 'Report this portfolio' appear here."
            />
          ) : (
            <div className="space-y-3">
              {reportsList.map((r) => (
                <div key={r.id} className="hairline-card rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-data text-[10px] px-2 py-0.5 rounded-full border border-[var(--signal)]/40 text-[var(--signal)] uppercase">
                        {r.reason}
                      </span>
                      <span
                        className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border uppercase ${
                          r.status === 'open'
                            ? 'border-[var(--warn)]/40 text-[var(--warn)]'
                            : 'border-[var(--border)] text-[var(--text-muted)]'
                        }`}
                      >
                        {r.status}
                      </span>
                      <span className="text-sm font-medium">{r.portfolioTitle}</span>
                      <span className="font-mono-data text-xs text-[var(--text-muted)]">
                        /{r.subdomain} · @{r.ownerHandle}
                      </span>
                    </div>
                    {r.details && <p className="text-xs text-[var(--text-muted)]">{r.details}</p>}
                    {r.resolutionNote && (
                      <p className="text-[11px] font-mono-data text-[var(--text-muted)]">
                        Resolution: {r.resolutionNote}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {r.subdomain && (
                      <a
                        href={`/p/${r.subdomain}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs hover:border-[var(--cool)]"
                      >
                        <span>View public page</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleOpenPrivate(r.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--warn)]/40 text-xs text-[var(--warn)] hover:bg-[var(--warn)]/10"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Open private content</span>
                    </button>
                    {r.status === 'open' && (
                      <>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleResolveReport(r.id, 'dismissed', false)}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs hover:border-[var(--signal)]"
                        >
                          Dismiss
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleResolveReport(r.id, 'actioned', true)}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--danger)] text-[#080A0E] text-xs font-semibold"
                        >
                          Action &amp; unpublish
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: AI & SYSTEM */}
      {!loading && !error && tab === 'system' && systemData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="hairline-card rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-medium">AI Provider &amp; Queue Health</h2>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Active AI Provider</span>
                <span className="font-mono-data text-[var(--signal)]">
                  {systemData.aiProvider.displayLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Local Ollama</span>
                <span className="font-mono-data">
                  {systemData.aiProvider.ollamaReachable
                    ? `Reachable (${systemData.aiProvider.ollamaModel})`
                    : 'Offline (Mock fallback active)'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Job Queue Status</span>
                <span className="font-mono-data text-[var(--ok)]">
                  {systemData.queueStatus.mode} · {systemData.queueStatus.pendingJobs} pending
                </span>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h3 className="text-xs font-mono-data uppercase text-[var(--text-muted)]">
                Monthly AI Quotas
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-[var(--text-muted)]">
                  Free tier calls/month
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={systemData.quotaOverrides.freeMonthlyCalls}
                    onChange={(e) =>
                      setSystemData({
                        ...systemData,
                        quotaOverrides: {
                          ...systemData.quotaOverrides,
                          freeMonthlyCalls: Number(e.target.value),
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--text)]"
                  />
                </label>
                <label className="block text-xs text-[var(--text-muted)]">
                  Pro tier calls/month
                  <input
                    type="number"
                    min={0}
                    max={500000}
                    value={systemData.quotaOverrides.proMonthlyCalls}
                    onChange={(e) =>
                      setSystemData({
                        ...systemData,
                        quotaOverrides: {
                          ...systemData.quotaOverrides,
                          proMonthlyCalls: Number(e.target.value),
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--text)]"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="hairline-card rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-medium">Feature Switches</h2>
            <div className="space-y-2.5 text-xs">
              <label className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 cursor-pointer">
                <span>Allow new user signups</span>
                <input
                  type="checkbox"
                  checked={systemData.featureSwitches.signupsEnabled}
                  onChange={(e) =>
                    setSystemData({
                      ...systemData,
                      featureSwitches: {
                        ...systemData.featureSwitches,
                        signupsEnabled: e.target.checked,
                      },
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 cursor-pointer">
                <span>Enable AI Studio &amp; Job Tailoring</span>
                <input
                  type="checkbox"
                  checked={systemData.featureSwitches.aiEnabled}
                  onChange={(e) =>
                    setSystemData({
                      ...systemData,
                      featureSwitches: {
                        ...systemData.featureSwitches,
                        aiEnabled: e.target.checked,
                      },
                    })
                  }
                />
              </label>
              {(['constellation', 'path', 'gallery'] as const).map((tplKey) => (
                <label
                  key={tplKey}
                  className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 cursor-pointer capitalize"
                >
                  <span>3D Template: {tplKey}</span>
                  <input
                    type="checkbox"
                    checked={systemData.featureSwitches.enabledTemplates[tplKey]}
                    onChange={(e) =>
                      setSystemData({
                        ...systemData,
                        featureSwitches: {
                          ...systemData.featureSwitches,
                          enabledTemplates: {
                            ...systemData.featureSwitches.enabledTemplates,
                            [tplKey]: e.target.checked,
                          },
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleSaveSystem(systemData)}
              className="px-4 py-2 rounded-lg text-xs font-semibold"
              style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
            >
              {actionBusy ? 'Saving...' : 'Save system configuration'}
            </button>
          </div>

          <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="hairline-card rounded-2xl p-6 space-y-3">
              <h2 className="text-sm font-medium">Recent System Failures</h2>
              {systemData.recentFailures.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Zero recent error or failure events recorded in audit log.
                </p>
              ) : (
                <ul className="space-y-2 text-xs font-mono-data">
                  {systemData.recentFailures.map((f) => (
                    <li
                      key={f.id}
                      className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-[var(--danger)]">{f.action}</span>
                      <span className="text-[var(--text-muted)]">
                        {new Date(f.at).toLocaleTimeString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="hairline-card rounded-2xl p-6 space-y-3">
              <h2 className="text-sm font-medium">Latest AI Runs (Metadata Only)</h2>
              {systemData.recentRuns.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No AI runs logged yet.</p>
              ) : (
                <ul className="space-y-2 text-xs font-mono-data">
                  {systemData.recentRuns.slice(0, 5).map((run) => (
                    <li
                      key={run.id}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span>{run.kind}</span>
                      <span className="text-[var(--text-muted)]">
                        {run.provider}/{run.model} · ${(run.costMicros / 1_000_000).toFixed(4)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: AUDIT LOG */}
      {!loading && !error && tab === 'audit' && (
        <div className="space-y-4">
          <div className="hairline-card rounded-2xl p-4">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Filter audit log by action, actor email, target, or metadata..."
                aria-label="Search audit log"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
              />
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <EmptyState
              icon={<ScrollText className="w-5 h-5" />}
              title="No matching audit events"
              description="Try another filter query."
            />
          ) : (
            <div className="hairline-card rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] text-[var(--text-muted)] font-mono-data uppercase text-[10px]">
                  <tr>
                    <th className="p-3.5">Timestamp</th>
                    <th className="p-3.5">Actor</th>
                    <th className="p-3.5">Action</th>
                    <th className="p-3.5">Target</th>
                    <th className="p-3.5">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono-data text-[11px]">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="p-3.5 whitespace-nowrap text-[var(--text-muted)]">
                        {new Date(l.at).toLocaleString()}
                      </td>
                      <td className="p-3.5">{l.actorEmail}</td>
                      <td className="p-3.5 text-[var(--signal)]">{l.action}</td>
                      <td className="p-3.5 text-[var(--text-muted)]">{l.target}</td>
                      <td className="p-3.5 text-[var(--text-muted)] max-w-xs truncate">
                        {JSON.stringify(l.meta)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Suspend Reason Modal */}
      {suspendTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Suspend user account"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
        >
          <form
            onSubmit={handleSuspendConfirm}
            className="w-full max-w-md floating-glass rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs font-mono-data text-[var(--danger)] uppercase">
              <ShieldAlert className="w-4 h-4" />
              <span>Suspend User</span>
            </div>
            <h2 className="text-lg font-semibold">Suspend {suspendTarget.email}?</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Suspending revokes sessions, blocks sign-in and AI usage, and unpublishes all active portfolios.
            </p>
            <label className="block text-xs text-[var(--text-muted)]">
              Required reason (stored in audit log &amp; shown to user)
              <textarea
                required
                minLength={3}
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="State policy or abuse reason..."
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5 text-xs text-[var(--text)]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--danger)] text-[#080A0E] text-xs font-semibold"
              >
                {actionBusy ? 'Suspending...' : 'Confirm suspension'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unpublish Reason Modal */}
      {unpublishTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unpublish portfolio"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
        >
          <form
            onSubmit={handleUnpublishConfirm}
            className="w-full max-w-md floating-glass rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-lg font-semibold">Unpublish “{unpublishTarget.title}”?</h2>
            <p className="text-xs text-[var(--text-muted)]">
              The owner will see this required reason on their portfolio card and in the audit log.
            </p>
            <label className="block text-xs text-[var(--text-muted)]">
              Required moderation reason
              <textarea
                required
                minLength={3}
                rows={3}
                value={unpublishReason}
                onChange={(e) => setUnpublishReason(e.target.value)}
                placeholder="State moderation reason..."
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5 text-xs text-[var(--text)]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnpublishTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--danger)] text-[#080A0E] text-xs font-semibold"
              >
                {actionBusy ? 'Unpublishing...' : 'Confirm unpublish'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
