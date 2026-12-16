import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FolderGit2,
  Loader2,
  MessageSquarePlus,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Wand2,
} from 'lucide-react';
import { ErrorState, Skeleton, useToast } from '@signalfolio/ui';
import type { OverviewPayload } from '../types.js';

interface AiStatusPayload {
  status: {
    active: 'mock' | 'ollama' | 'hosted';
    activeModel?: string;
    displayLabel?: string;
    ollamaReachable: boolean;
    ollamaUrl: string;
    ollamaModel?: string;
    hostedEnabled: boolean;
  };
  adapters: Array<{
    id: string;
    label: string;
    state: string;
    detail: string;
  }>;
  quota: {
    limit: number;
    used: number;
    remaining: number;
    totalCostMicros: number;
  };
  recentRuns: Array<{
    id: string;
    kind: string;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    costMicros: number;
    accepted: boolean;
    createdAt: string;
  }>;
}

type StudioTab = 'improve' | 'questions' | 'case-study' | 'critic';

export function AiStudioPage({
  overview,
  onProfileSaved,
}: {
  overview: OverviewPayload | null;
  onProfileSaved: () => void;
}) {
  const { pushToast } = useToast();
  const [statusData, setStatusData] = useState<AiStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('improve');

  const profile = overview?.careerProfile?.doc ?? null;
  const portfolios = overview?.portfolios ?? [];

  // 1. Bullet Improver state
  const [bulletInput, setBulletInput] = useState(
    profile?.experience[0]?.highlights[0]?.text ??
      'worked on telemetry ingestion service cutting p95 latency by 35%',
  );
  const [bulletContext, setBulletContext] = useState(
    profile?.experience[0]?.company ?? 'Northwind Telemetry backend service',
  );
  const [improveResult, setImproveResult] = useState<{
    runId: string;
    before: string;
    after: string;
    sourceSpan: string;
    status: string;
  } | null>(null);
  const [improveBusy, setImproveBusy] = useState(false);

  // 2. Ask 3 Questions state
  const [qaProject, setQaProject] = useState(profile?.projects[0]?.name ?? 'TraceLite');
  const [qaGoal, setQaGoal] = useState('Eliminate multi-megabyte trace viewers for local debugging.');
  const [qaRole, setQaRole] = useState('Designed streaming flamegraph encoder in TypeScript.');
  const [qaOutcome, setQaOutcome] = useState('Under 18 KB single-file output used across 14 services.');
  const [qaDraft, setQaDraft] = useState<{
    runId: string;
    tagline: string;
    description: string;
    outcome: string;
    sourceSpan: string;
    status: string;
  } | null>(null);
  const [qaBusy, setQaBusy] = useState(false);

  // 3. Repo to Case Study state
  const [repoName, setRepoName] = useState(profile?.projects[0]?.name ?? 'TraceLite');
  const [repoUrl, setRepoUrl] = useState(
    profile?.projects[0]?.repoUrl ?? 'https://github.com/jordan-vance-synth/tracelite',
  );
  const [repoDesc, setRepoDesc] = useState(
    profile?.projects[0]?.description ??
      'Zero-dependency OpenTelemetry request tracer exporting compact HTML flamegraphs.',
  );
  const [repoStack, setRepoStack] = useState(
    profile?.projects[0]?.techStack.join(', ') || 'TypeScript, PostgreSQL, Vite',
  );
  const [repoNotes, setRepoNotes] = useState(
    'Exports self-contained 18 KB HTML traces with zero runtime network dependencies.',
  );
  const [caseResult, setCaseResult] = useState<{
    runId: string;
    title: string;
    summary: string;
    highlights: Array<{ text: string; sourceSpan: string; status: string }>;
  } | null>(null);
  const [caseBusy, setCaseBusy] = useState(false);

  // 4. Portfolio Critic state
  const [criticPortId, setCriticPortId] = useState(portfolios[0]?.id ?? '');
  const [criticResult, setCriticResult] = useState<{
    runId: string;
    score: number;
    grade: string;
    aiSummary: string;
    items: Array<{
      id: string;
      severity: 'info' | 'warn';
      kind: 'deterministic' | 'ai-opinion';
      title: string;
      suggestion: string;
    }>;
  } | null>(null);
  const [criticBusy, setCriticBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/status', { credentials: 'include' });
      if (!res.ok) throw new Error(`AI status failed (${res.status})`);
      const data = (await res.json()) as AiStatusPayload;
      setStatusData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI Studio');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleRunImprove() {
    setImproveBusy(true);
    try {
      const res = await fetch('/api/ai/improve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ text: bulletInput, sourceContext: bulletContext }),
      });
      const json = (await res.json()) as {
        runId?: string;
        result?: {
          before: string;
          after: string;
          sourceSpan: string;
          status: string;
          usage?: { fallbackUsed?: boolean; provider?: string };
        };
        message?: string;
      };
      if (!res.ok || !json.result || !json.runId) {
        throw new Error(json.message ?? 'Could not refine bullet');
      }
      setImproveResult({ runId: json.runId, ...json.result });
      if (json.result.usage?.fallbackUsed) {
        pushToast({
          title: 'Used offline AI fallback',
          description: 'Local Ollama request timed out or returned invalid schema; grounded fallback used.',
          tone: 'warn',
        });
      }
      await loadStatus();
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'TimeoutError'
          ? 'Local AI timed out after 25s. Try shortening the input or retrying.'
          : err instanceof Error
            ? err.message
            : 'Error';
      pushToast({
        title: 'Bullet improver failed',
        description: msg,
        tone: 'danger',
      });
    } finally {
      setImproveBusy(false);
    }
  }

  async function handleAcceptImproveIntoProfile() {
    if (!improveResult || !profile) return;
    try {
      await fetch('/api/ai/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ runId: improveResult.runId }),
      });
      if (profile.experience[0]) {
        const nextDoc = structuredClone(profile);
        nextDoc.experience[0]!.highlights.unshift({
          id: `hl-ai-${Date.now()}`,
          text: improveResult.after,
          provenance: [
            {
              source: 'ai-accepted',
              span: improveResult.sourceSpan,
              acceptedAt: new Date().toISOString(),
              confirmed: true,
            },
          ],
        });
        await fetch('/api/career-profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ doc: nextDoc, source: 'ai-accepted' }),
        });
        onProfileSaved();
      }
      await loadStatus();
      pushToast({
        title: 'Accepted grounded bullet into Career Profile',
        tone: 'ok',
      });
    } catch {
      pushToast({ title: 'Could not save accepted bullet', tone: 'danger' });
    }
  }

  async function handleRunQuestions() {
    setQaBusy(true);
    try {
      const res = await fetch('/api/ai/ask-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          projectName: qaProject,
          answers: { goal: qaGoal, role: qaRole, outcome: qaOutcome },
        }),
      });
      const json = (await res.json()) as {
        runId?: string;
        draft?: { tagline: string; description: string; outcome: string; sourceSpan: string; status: string };
        message?: string;
      };
      if (!res.ok || !json.draft || !json.runId) {
        throw new Error(json.message ?? 'Could not generate grounded copy');
      }
      setQaDraft({ runId: json.runId, ...json.draft });
      await loadStatus();
    } catch (err) {
      pushToast({
        title: 'Gap filler failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setQaBusy(false);
    }
  }

  async function handleRunCaseStudy() {
    setCaseBusy(true);
    try {
      const res = await fetch('/api/ai/case-study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          name: repoName,
          description: repoDesc,
          repoUrl: repoUrl || undefined,
          techStack: repoStack
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          highlights: repoNotes
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = (await res.json()) as {
        runId?: string;
        caseStudy?: {
          title: string;
          summary: string;
          highlights: Array<{ text: string; sourceSpan: string; status: string }>;
        };
        message?: string;
      };
      if (!res.ok || !json.caseStudy || !json.runId) {
        throw new Error(json.message ?? 'Could not draft case study');
      }
      setCaseResult({ runId: json.runId, ...json.caseStudy });
      await loadStatus();
    } catch (err) {
      pushToast({
        title: 'Case study generation failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setCaseBusy(false);
    }
  }

  async function handleRunCritic() {
    const portId = criticPortId || portfolios[0]?.id;
    if (!portId) return;
    setCriticBusy(true);
    try {
      const res = await fetch('/api/ai/critic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ portfolioId: portId }),
      });
      const json = (await res.json()) as {
        runId?: string;
        critique?: {
          score: number;
          grade: string;
          aiSummary: string;
          items: Array<{
            id: string;
            severity: 'info' | 'warn';
            kind: 'deterministic' | 'ai-opinion';
            title: string;
            suggestion: string;
          }>;
        };
        message?: string;
      };
      if (!res.ok || !json.critique || !json.runId) {
        throw new Error(json.message ?? 'Could not run portfolio critic');
      }
      setCriticResult({ runId: json.runId, ...json.critique });
      await loadStatus();
    } catch (err) {
      pushToast({
        title: 'Portfolio critic failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setCriticBusy(false);
    }
  }

  if (loading && !statusData) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !statusData) {
    return (
      <ErrorState
        title="AI Studio unavailable"
        message={error ?? 'Could not load AI provider status.'}
        onRetry={loadStatus}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Quota + Adapter Cards */}
      <div className="hairline-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono-data text-xs uppercase tracking-wider text-[var(--signal)]">
              Evidence-Bound AI Studio
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              Writing tools with <span className="font-editorial font-normal text-[var(--signal)]">zero fabrication.</span>
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Every suggestion cites your supplied text, flags ungrounded claims, and logs token &amp; cost telemetry without storing raw prompts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div
              data-testid="ai-studio-active-provider"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-mono-data ${
                statusData.status.active === 'ollama'
                  ? 'border-[var(--ok)]/40 bg-[var(--surface-2)] text-[var(--ok)]'
                  : 'border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--text-muted)]'
              }`}
            >
              <div className="text-[10px] uppercase opacity-75">Active Provider</div>
              <div className="mt-0.5 font-semibold">
                {statusData.status.displayLabel ??
                  (statusData.status.active === 'ollama'
                    ? `Local AI: ${statusData.status.ollamaModel ?? 'llama3.2'}`
                    : 'Offline Fallback AI')}
              </div>
            </div>
            <div
              data-testid="ai-quota-pill"
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] px-4 py-2.5 text-xs font-mono-data"
            >
              <div className="text-[var(--text-muted)]">Monthly Quota</div>
              <div className="mt-0.5 text-sm font-semibold text-[var(--signal)]">
                {statusData.quota.used} / {statusData.quota.limit} calls
              </div>
              <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                Cost logged: ${(statusData.quota.totalCostMicros / 1_000_000).toFixed(4)}
              </div>
            </div>
          </div>
        </div>

        {/* Adapters row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {statusData.adapters.map((adapter) => (
            <div
              key={adapter.id}
              data-testid={`ai-adapter-${adapter.id}`}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium inline-flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[var(--signal)]" />
                  {adapter.label}
                </span>
                <span
                  className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border ${
                    adapter.state === 'active'
                      ? 'border-[var(--ok)]/40 text-[var(--ok)]'
                      : adapter.state === 'disabled' || adapter.state === 'offline'
                        ? 'border-[var(--border)] text-[var(--text-muted)]'
                        : 'border-[var(--cool)]/40 text-[var(--cool)]'
                  }`}
                >
                  {adapter.state.toUpperCase()}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{adapter.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Studio Tool Tabs + Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 hairline-card rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3 text-xs">
            {(
              [
                ['improve', 'Bullet Improver', Wand2],
                ['questions', 'Ask me 3 questions', MessageSquarePlus],
                ['case-study', 'Repo → Case Study', FolderGit2],
                ['critic', 'Portfolio Critic', Stethoscope],
              ] as Array<[StudioTab, string, typeof Wand2]>
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                data-testid={`ai-tab-${id}`}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition-colors ${
                  activeTab === id
                    ? 'border-[var(--signal)] bg-[var(--surface-2)] text-[var(--signal)] font-medium'
                    : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {activeTab === 'improve' && (
            <div className="space-y-4 text-xs">
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Original bullet point</span>
                <textarea
                  rows={2}
                  value={bulletInput}
                  onChange={(e) => setBulletInput(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Grounded role / project context</span>
                <input
                  type="text"
                  value={bulletContext}
                  onChange={(e) => setBulletContext(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <button
                type="button"
                disabled={improveBusy || !bulletInput.trim()}
                onClick={() => void handleRunImprove()}
                data-testid="ai-run-improve"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                {improveBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Refine bullet
              </button>

              {improveResult && (
                <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-data text-[10px] uppercase text-[var(--signal)]">
                      Grounded Rewrite Diff
                    </span>
                    <span
                      className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border ${
                        improveResult.status === 'supported'
                          ? 'border-[var(--ok)]/40 text-[var(--ok)]'
                          : 'border-[var(--warn)]/40 text-[var(--warn)]'
                      }`}
                    >
                      {improveResult.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="space-y-1.5 font-mono-data text-[11px]">
                    <div className="rounded bg-[var(--danger)]/10 border border-[var(--danger)]/30 p-2 text-[var(--danger)]">
                      − {improveResult.before}
                    </div>
                    <div className="rounded bg-[var(--ok)]/10 border border-[var(--ok)]/30 p-2 text-[var(--ok)]">
                      + {improveResult.after}
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Source span: &ldquo;{improveResult.sourceSpan}&rdquo;
                  </div>
                  {profile?.experience[0] && (
                    <button
                      type="button"
                      onClick={() => void handleAcceptImproveIntoProfile()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--signal)] text-[var(--signal)] hover:bg-[var(--surface-1)]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Accept into {profile.experience[0].role}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'questions' && (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Project or milestone name</span>
                <input
                  type="text"
                  value={qaProject}
                  onChange={(e) => setQaProject(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">1. What problem or goal did it solve?</span>
                <input
                  type="text"
                  value={qaGoal}
                  onChange={(e) => setQaGoal(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">2. What was your concrete role &amp; technical choice?</span>
                <input
                  type="text"
                  value={qaRole}
                  onChange={(e) => setQaRole(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">3. What measurable outcome changed?</span>
                <input
                  type="text"
                  value={qaOutcome}
                  onChange={(e) => setQaOutcome(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <button
                type="button"
                disabled={qaBusy}
                onClick={() => void handleRunQuestions()}
                data-testid="ai-run-questions"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                {qaBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Draft grounded project summary
              </button>

              {qaDraft && (
                <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-4 space-y-2">
                  <div className="font-semibold text-sm">{qaDraft.tagline}</div>
                  <p className="text-xs text-[var(--text-muted)]">{qaDraft.description}</p>
                  <div className="font-mono-data text-[11px] text-[var(--signal)]">
                    Outcome: {qaDraft.outcome}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'case-study' && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[var(--text-muted)]">Repository / project name</span>
                  <input
                    type="text"
                    value={repoName}
                    onChange={(e) => setRepoName(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[var(--text-muted)]">Repository URL</span>
                  <input
                    type="url"
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">README summary</span>
                <input
                  type="text"
                  value={repoDesc}
                  onChange={(e) => setRepoDesc(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Tech stack (comma-separated)</span>
                <input
                  type="text"
                  value={repoStack}
                  onChange={(e) => setRepoStack(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Key facts / benchmarks from README</span>
                <textarea
                  rows={2}
                  value={repoNotes}
                  onChange={(e) => setRepoNotes(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                />
              </label>
              <button
                type="button"
                disabled={caseBusy || !repoName.trim()}
                onClick={() => void handleRunCaseStudy()}
                data-testid="ai-run-case-study"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                {caseBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderGit2 className="w-3.5 h-3.5" />}
                Generate case study draft
              </button>

              {caseResult && (
                <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-4 space-y-2">
                  <div className="text-sm font-semibold">{caseResult.title}</div>
                  <p className="text-xs text-[var(--text-muted)]">{caseResult.summary}</p>
                  <ul className="space-y-1.5 pt-1">
                    {caseResult.highlights.map((h, idx) => (
                      <li key={idx} className="flex items-start justify-between gap-2 text-xs">
                        <span>• {h.text}</span>
                        <span className="font-mono-data text-[10px] text-[var(--ok)] shrink-0">
                          {h.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {activeTab === 'critic' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Portfolio to critique"
                  value={criticPortId || portfolios[0]?.id || ''}
                  onChange={(e) => setCriticPortId(e.target.value)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.subdomain}.localhost)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={criticBusy || portfolios.length === 0}
                  onClick={() => void handleRunCritic()}
                  data-testid="ai-run-critic"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold disabled:opacity-40"
                  style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                >
                  {criticBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Stethoscope className="w-3.5 h-3.5" />}
                  Run Portfolio Critic
                </button>
              </div>

              {criticResult && (
                <div className="space-y-3" data-testid="ai-critic-result">
                  <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-data text-[11px] text-[var(--signal)]">
                        Deterministic Score: {criticResult.score}/100 ({criticResult.grade})
                      </span>
                    </div>
                    <p className="text-sm text-[var(--text)]">{criticResult.aiSummary}</p>
                  </div>
                  <ul className="space-y-2">
                    {criticResult.items.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium flex items-center gap-1.5">
                            {item.severity === 'warn' ? (
                              <ShieldAlert className="w-3.5 h-3.5 text-[var(--warn)]" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--cool)]" />
                            )}
                            {item.title}
                          </span>
                          <span className="font-mono-data text-[10px] px-1.5 py-0.5 rounded border border-[var(--border)] text-[var(--text-muted)]">
                            {item.kind === 'ai-opinion' ? 'AI Opinion' : 'Deterministic'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">{item.suggestion}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Recent AI Telemetry Runs (Zero Raw Prompt Storage) */}
        <aside className="lg:col-span-4 hairline-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Token &amp; Cost Log</h2>
            <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
              Last 10 runs
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Only operation kind, model, token counts, and cost micros are persisted — raw prompt text is never stored.
          </p>
          {statusData.recentRuns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
              No AI runs recorded yet.
            </div>
          ) : (
            <ul className="space-y-2 text-xs">
              {statusData.recentRuns.map((run) => (
                <li
                  key={run.id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-data text-[11px] text-[var(--signal)]">
                      {run.kind}
                    </span>
                    <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                      {run.provider} · {run.inputTokens + run.outputTokens} tok
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono-data text-[var(--text-muted)]">
                    <span>{run.model}</span>
                    <span>${(run.costMicros / 1_000_000).toFixed(5)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
