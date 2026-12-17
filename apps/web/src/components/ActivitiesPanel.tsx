import { useState } from 'react';
import {
  ACTIVITY_TYPE_LABELS,
  makeProvenance,
  type ActivityItem,
  type ActivityType,
  type ActivityVisibility,
  type CareerProfileDoc,
  type EvidenceItem,
} from '@signalfolio/schema';
import { TrustBadge } from './TrustBadge.js';
import {
  ArrowDown,
  ArrowUp,
  Award,
  ClipboardPaste,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { SourceChip, useToast } from '@signalfolio/ui';

interface ActivitiesPanelProps {
  doc: CareerProfileDoc;
  onChange: (nextDoc: CareerProfileDoc) => void;
}

const ALL_TYPES = Object.keys(ACTIVITY_TYPE_LABELS) as ActivityType[];

export function ActivitiesPanel({ doc, onChange }: ActivitiesPanelProps) {
  const { pushToast } = useToast();
  const [filterType, setFilterType] = useState<'all' | ActivityType>('all');
  const [showWizard, setShowWizard] = useState(false);
  const [showQuickCapture, setShowQuickCapture] = useState(false);

  // Add-what-you-did wizard state
  const [wizType, setWizType] = useState<ActivityType>('club_leadership');
  const [wizTitle, setWizTitle] = useState('');
  const [wizOrg, setWizOrg] = useState('');
  const [wizRole, setWizRole] = useState('');
  const [wizStart, setWizStart] = useState('');
  const [wizEnd, setWizEnd] = useState('');
  const [wizVis, setWizVis] = useState<ActivityVisibility>('public');
  const [wizGoal, setWizGoal] = useState('');
  const [wizQRole, setWizQRole] = useState('');
  const [wizOutcome, setWizOutcome] = useState('');
  const [wizDesc, setWizDesc] = useState('');
  const [wizImpact, setWizImpact] = useState('');
  const [wizSkills, setWizSkills] = useState<string[]>([]);
  const [wizProv, setWizProv] = useState(() => makeProvenance('typed'));
  const [wizBusy, setWizBusy] = useState(false);
  const [wizWarning, setWizWarning] = useState<string | null>(null);

  // Quick capture state
  const [qcRawText, setQcRawText] = useState('');
  const [qcBusy, setQcBusy] = useState(false);
  const [qcDraft, setQcDraft] = useState<{
    activity: ActivityItem;
    suggestedEvidence?: { title: string; url: string; kind: 'link' };
    status: 'supported' | 'unsupported';
    ungroundedTokens: string[];
  } | null>(null);

  const activities = doc.activities ?? [];
  const evidenceById = new Map((doc.evidence ?? []).map((e) => [e.id, e]));
  const filtered = activities
    .map((act, idx) => ({ act, idx }))
    .filter(({ act }) => (filterType === 'all' ? true : act.type === filterType));

  function updateActivity(idx: number, patch: Partial<ActivityItem>) {
    const next = [...activities];
    const current = next[idx];
    if (!current) return;
    next[idx] = { ...current, ...patch };
    onChange({ ...doc, activities: next });
  }

  function moveActivity(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= activities.length) return;
    const next = [...activities];
    const temp = next[idx]!;
    next[idx] = next[target]!;
    next[target] = temp;
    onChange({
      ...doc,
      activities: next.map((item, i) => ({ ...item, order: i })),
    });
  }

  function removeActivity(idx: number) {
    const next = activities.filter((_, i) => i !== idx).map((item, i) => ({ ...item, order: i }));
    onChange({ ...doc, activities: next });
  }

  async function handleWizardAiDraft() {
    if (!wizGoal.trim() || !wizQRole.trim()) {
      pushToast({ title: 'Answer at least Goal & Role questions first', tone: 'warn' });
      return;
    }
    setWizBusy(true);
    setWizWarning(null);
    try {
      const res = await fetch('/api/ai/activity-draft', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          type: wizType,
          title: wizTitle || undefined,
          organization: wizOrg || undefined,
          answers: { goal: wizGoal, role: wizQRole, outcome: wizOutcome },
          knownSkills: doc.skills.map((s) => s.name),
        }),
      });
      const payload = (await res.json()) as {
        runId?: string;
        draft?: {
          description: string;
          impact: string;
          skills: string[];
          sourceSpan: string;
          status: 'supported' | 'unsupported';
          ungroundedTokens: string[];
        };
        message?: string;
      };
      if (!res.ok || !payload.draft) {
        throw new Error(payload.message ?? 'AI draft failed');
      }
      setWizDesc(payload.draft.description);
      if (payload.draft.impact) setWizImpact(payload.draft.impact);
      if (payload.draft.skills.length > 0) setWizSkills(payload.draft.skills);
      setWizProv(
        makeProvenance(payload.draft.status === 'supported' ? 'ai-accepted' : 'ai-suggested', {
          ref: 'ask-3-questions',
          span: payload.draft.sourceSpan,
        }),
      );
      if (payload.draft.status === 'unsupported') {
        setWizWarning(
          `Flagged unsupported claim tokens (${payload.draft.ungroundedTokens.join(', ')}). Confirm or edit before saving.`,
        );
      }
      if (payload.runId) {
        void fetch('/api/ai/accept', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ runId: payload.runId }),
        }).catch(() => {});
      }
    } catch (err) {
      pushToast({
        title: 'AI draft unavailable',
        description: err instanceof Error ? err.message : 'Write manually below.',
        tone: 'danger',
      });
    } finally {
      setWizBusy(false);
    }
  }

  function handleSaveWizard() {
    if (!wizTitle.trim()) {
      pushToast({ title: 'Title is required', tone: 'warn' });
      return;
    }
    const newItem: ActivityItem = {
      id: `act-${Date.now().toString(36)}`,
      type: wizType,
      title: wizTitle.trim(),
      organization: wizOrg.trim(),
      role: wizRole.trim(),
      startDate: wizStart.trim() || undefined,
      endDate: wizEnd.trim() || undefined,
      description: wizDesc.trim(),
      impact: wizImpact.trim() || undefined,
      skills: wizSkills,
      relatedProjectIds: [],
      evidenceIds: [],
      visibility: wizVis,
      order: activities.length,
      provenance: wizProv,
    };
    onChange({ ...doc, activities: [...activities, newItem] });
    setShowWizard(false);
    setWizTitle('');
    setWizOrg('');
    setWizRole('');
    setWizStart('');
    setWizEnd('');
    setWizGoal('');
    setWizQRole('');
    setWizOutcome('');
    setWizDesc('');
    setWizImpact('');
    setWizSkills([]);
    setWizWarning(null);
    pushToast({ title: 'Added to Extras & Activities', description: 'Save changes to persist.', tone: 'ok' });
  }

  async function handleRunQuickCapture() {
    if (!qcRawText.trim()) return;
    setQcBusy(true);
    try {
      const res = await fetch('/api/ai/quick-capture', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ rawText: qcRawText }),
      });
      const payload = (await res.json()) as {
        capture?: {
          activity: ActivityItem;
          suggestedEvidence?: { title: string; url: string; kind: 'link' };
          status: 'supported' | 'unsupported';
          ungroundedTokens: string[];
        };
        message?: string;
      };
      if (!res.ok || !payload.capture) {
        throw new Error(payload.message ?? 'Quick capture extraction failed');
      }
      setQcDraft(payload.capture);
    } catch (err) {
      pushToast({
        title: 'Quick Capture error',
        description: err instanceof Error ? err.message : 'Unable to parse snippet',
        tone: 'danger',
      });
    } finally {
      setQcBusy(false);
    }
  }

  function handleConfirmQuickCapture() {
    if (!qcDraft) return;
    const nextEvidence: EvidenceItem[] = [...(doc.evidence ?? [])];
    const evidenceIds = [...qcDraft.activity.evidenceIds];
    if (qcDraft.suggestedEvidence) {
      const evId = `ev-${Date.now().toString(36)}`;
      nextEvidence.push({
        id: evId,
        kind: 'link',
        title: qcDraft.suggestedEvidence.title,
        url: qcDraft.suggestedEvidence.url,
        trustLevel: 0,
        checkStatus: 'unchecked',
        createdAt: new Date().toISOString(),
      });
      evidenceIds.push(evId);
    }
    const nextAct: ActivityItem = {
      ...qcDraft.activity,
      evidenceIds,
      order: activities.length,
    };
    onChange({
      ...doc,
      activities: [...activities, nextAct],
      evidence: nextEvidence,
    });
    setQcDraft(null);
    setQcRawText('');
    setShowQuickCapture(false);
    pushToast({ title: 'Confirmed and added', description: 'Remember to Save changes.', tone: 'ok' });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium flex items-center gap-1.5">
            <Award className="w-4 h-4 text-[var(--signal)]" />
            Extras, Leadership &amp; Achievements
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Clubs, hackathons, volunteering, certifications, research, talks &amp; scholarships.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setShowQuickCapture((v) => !v);
              setShowWizard(false);
            }}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-md border border-[var(--border-strong)] hover:border-[var(--signal)]"
          >
            <ClipboardPaste className="w-3.5 h-3.5" /> Quick capture
          </button>
          <button
            type="button"
            onClick={() => {
              setShowWizard(true);
              setShowQuickCapture(false);
            }}
            className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-md font-semibold"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            <Wand2 className="w-3.5 h-3.5" /> Add what you did
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setFilterType('all')}
          className={`px-2 py-1 rounded text-[11px] border ${
            filterType === 'all'
              ? 'border-[var(--signal)] text-[var(--signal)] bg-[var(--surface-2)]'
              : 'border-[var(--border)] text-[var(--text-muted)]'
          }`}
        >
          All ({activities.length})
        </button>
        {ALL_TYPES.filter((t) => activities.some((a) => a.type === t)).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilterType(t)}
            className={`px-2 py-1 rounded text-[11px] border ${
              filterType === t
                ? 'border-[var(--signal)] text-[var(--signal)] bg-[var(--surface-2)]'
                : 'border-[var(--border)] text-[var(--text-muted)]'
            }`}
          >
            {ACTIVITY_TYPE_LABELS[t]}
          </button>
        ))}
      </div>

      {/* Quick Capture Panel */}
      {showQuickCapture && (
        <div className="rounded-xl border border-[var(--cool)]/40 bg-[var(--surface-2)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">
              Quick capture: paste a certificate email, event text, post, or URL
            </span>
            <button type="button" onClick={() => setShowQuickCapture(false)} aria-label="Close quick capture">
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            rows={3}
            value={qcRawText}
            onChange={(e) => setQcRawText(e.target.value)}
            placeholder="e.g. Congratulations! You earned AWS Solutions Architect (2025) https://..."
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-2.5 text-xs"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              Extracts structured fields locally or via Ollama without automatically fetching URLs.
            </span>
            <button
              type="button"
              onClick={() => void handleRunQuickCapture()}
              disabled={qcBusy || !qcRawText.trim()}
              className="px-3 py-1.5 rounded-lg border border-[var(--signal)] text-xs text-[var(--signal)] disabled:opacity-50"
            >
              {qcBusy ? 'Extracting...' : 'Extract item'}
            </button>
          </div>

          {qcDraft && (
            <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-1)] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <strong>Review extracted entry (confirm before saving)</strong>
                <span className="font-mono-data text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-2)]">
                  {ACTIVITY_TYPE_LABELS[qcDraft.activity.type]}
                </span>
              </div>
              {qcDraft.status === 'unsupported' && (
                <p className="text-amber-300 text-[11px]">
                  Unsupported numbers/dates/awards detected ({qcDraft.ungroundedTokens.join(', ')}). Verify before saving.
                </p>
              )}
              <input
                type="text"
                value={qcDraft.activity.title}
                onChange={(e) =>
                  setQcDraft({
                    ...qcDraft,
                    activity: { ...qcDraft.activity, title: e.target.value },
                  })
                }
                className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={qcDraft.activity.organization}
                  placeholder="Organization"
                  onChange={(e) =>
                    setQcDraft({
                      ...qcDraft,
                      activity: { ...qcDraft.activity, organization: e.target.value },
                    })
                  }
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs"
                />
                <input
                  type="text"
                  value={qcDraft.activity.startDate ?? ''}
                  placeholder="Date"
                  onChange={(e) =>
                    setQcDraft({
                      ...qcDraft,
                      activity: { ...qcDraft.activity, startDate: e.target.value },
                    })
                  }
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs"
                />
              </div>
              {qcDraft.suggestedEvidence && (
                <div className="text-[11px] text-[var(--text-muted)]">
                  Evidence URL: <span className="font-mono-data">{qcDraft.suggestedEvidence.url}</span>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQcDraft(null)}
                  className="px-2.5 py-1 rounded border border-[var(--border)]"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleConfirmQuickCapture}
                  className="px-3 py-1 rounded font-semibold"
                  style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                >
                  Confirm &amp; Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add-what-you-did Wizard Modal */}
      {showWizard && (
        <div
          role="dialog"
          aria-label="Add activity wizard"
          className="rounded-xl border border-[var(--signal)]/50 bg-[var(--surface-2)] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--signal)]">
              Add what you did
            </h3>
            <button type="button" onClick={() => setShowWizard(false)} aria-label="Close wizard">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">Category</span>
              <select
                value={wizType}
                onChange={(e) => setWizType(e.target.value as ActivityType)}
                className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
              >
                {ALL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ACTIVITY_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">Visibility</span>
              <select
                value={wizVis}
                onChange={(e) => setWizVis(e.target.value as ActivityVisibility)}
                className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
              >
                <option value="public">Public (Web + 3D World + Resume)</option>
                <option value="recruiter-only">Recruiter only (Recruiter view + ATS)</option>
                <option value="hidden">Hidden (Draft only)</option>
              </select>
            </label>
            <input
              type="text"
              placeholder="Title (e.g. ACM Chapter President)"
              value={wizTitle}
              onChange={(e) => setWizTitle(e.target.value)}
              className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
            />
            <input
              type="text"
              placeholder="Organization / Event"
              value={wizOrg}
              onChange={(e) => setWizOrg(e.target.value)}
              className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
            />
            <input
              type="text"
              placeholder="Your role (optional)"
              value={wizRole}
              onChange={(e) => setWizRole(e.target.value)}
              className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Start (e.g. 2025-01)"
                value={wizStart}
                onChange={(e) => setWizStart(e.target.value)}
                className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
              />
              <input
                type="text"
                placeholder="End (optional)"
                value={wizEnd}
                onChange={(e) => setWizEnd(e.target.value)}
                className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-[var(--signal)]" />
                Optional: Ask me 3 questions (AI drafts strictly from your answers)
              </span>
              <button
                type="button"
                onClick={() => void handleWizardAiDraft()}
                disabled={wizBusy}
                className="px-2.5 py-1 rounded border border-[var(--signal)] text-[var(--signal)] disabled:opacity-50"
              >
                {wizBusy ? 'Drafting...' : 'Draft wording'}
              </button>
            </div>
            <input
              type="text"
              placeholder="1. What were you trying to build, organize, or accomplish?"
              value={wizGoal}
              onChange={(e) => setWizGoal(e.target.value)}
              className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1"
            />
            <input
              type="text"
              placeholder="2. What did you personally own or do?"
              value={wizQRole}
              onChange={(e) => setWizQRole(e.target.value)}
              className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1"
            />
            <input
              type="text"
              placeholder="3. Any concrete outcome, attendance, or artifact? (optional)"
              value={wizOutcome}
              onChange={(e) => setWizOutcome(e.target.value)}
              className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1"
            />
            {wizWarning && <p className="text-[11px] text-amber-300">{wizWarning}</p>}
          </div>

          <textarea
            rows={2}
            placeholder="Description"
            value={wizDesc}
            onChange={(e) => setWizDesc(e.target.value)}
            className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] p-2 text-xs"
          />
          <input
            type="text"
            placeholder="Impact statement (user-written or grounded, optional)"
            value={wizImpact}
            onChange={(e) => setWizImpact(e.target.value)}
            className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5 text-xs"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowWizard(false)}
              className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveWizard}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
            >
              <Plus className="w-3.5 h-3.5" /> Add activity
            </button>
          </div>
        </div>
      )}

      {/* List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--text-muted)]">
          No activities recorded here yet. Click <strong>Add what you did</strong> or{' '}
          <strong>Quick capture</strong> to showcase leadership, hackathons, volunteering, or certifications.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ act, idx }) => {
            const topEv = act.evidenceIds
              .map((id) => evidenceById.get(id))
              .filter((ev): ev is EvidenceItem => Boolean(ev))
              .sort((a, b) => b.trustLevel - a.trustLevel)[0];

            return (
              <div
                key={act.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Activity type"
                      value={act.type}
                      onChange={(e) => updateActivity(idx, { type: e.target.value as ActivityType })}
                      className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1 text-[11px]"
                    >
                      {ALL_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {ACTIVITY_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Activity visibility"
                      value={act.visibility}
                      onChange={(e) =>
                        updateActivity(idx, { visibility: e.target.value as ActivityVisibility })
                      }
                      className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1 text-[11px]"
                    >
                      <option value="public">Public</option>
                      <option value="recruiter-only">Recruiter only</option>
                      <option value="hidden">Hidden</option>
                    </select>
                    <TrustBadge
                      compact
                      level={topEv?.trustLevel ?? 0}
                      endorsementName={topEv?.endorsement?.endorserName}
                      checkStatus={topEv?.checkStatus}
                    />
                    <SourceChip
                      source={act.provenance[0]?.source ?? 'typed'}
                      refLabel={act.provenance[0]?.ref}
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveActivity(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${act.title} up`}
                      className="p-1 rounded border border-[var(--border)] disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveActivity(idx, 1)}
                      disabled={idx === activities.length - 1}
                      aria-label={`Move ${act.title} down`}
                      className="p-1 rounded border border-[var(--border)] disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeActivity(idx)}
                      aria-label={`Remove ${act.title}`}
                      className="p-1 rounded border border-[var(--border)] text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={act.title}
                    placeholder="Title"
                    onChange={(e) => updateActivity(idx, { title: e.target.value })}
                    className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5 text-sm font-medium"
                  />
                  <input
                    type="text"
                    value={act.organization}
                    placeholder="Organization"
                    onChange={(e) => updateActivity(idx, { organization: e.target.value })}
                    className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    value={act.role}
                    placeholder="Role"
                    onChange={(e) => updateActivity(idx, { role: e.target.value })}
                    className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={act.startDate ?? ''}
                      placeholder="Start date"
                      onChange={(e) => updateActivity(idx, { startDate: e.target.value })}
                      className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
                    />
                    <input
                      type="text"
                      value={act.endDate ?? ''}
                      placeholder="End date"
                      onChange={(e) => updateActivity(idx, { endDate: e.target.value })}
                      className="rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
                    />
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={act.description}
                  placeholder="Description"
                  onChange={(e) => updateActivity(idx, { description: e.target.value })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] p-2"
                />
                <input
                  type="text"
                  value={act.impact ?? ''}
                  placeholder="Impact statement (optional)"
                  onChange={(e) => updateActivity(idx, { impact: e.target.value })}
                  className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
                />
                {(doc.evidence ?? []).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-[var(--text-muted)]">Attach evidence:</span>
                    {(doc.evidence ?? []).map((ev) => {
                      const linked = act.evidenceIds.includes(ev.id);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() =>
                            updateActivity(idx, {
                              evidenceIds: linked
                                ? act.evidenceIds.filter((x) => x !== ev.id)
                                : [...act.evidenceIds, ev.id],
                            })
                          }
                          className={`px-2 py-0.5 rounded border text-[11px] ${
                            linked
                              ? 'border-[var(--signal)] text-[var(--signal)] bg-[var(--surface-1)]'
                              : 'border-[var(--border)] text-[var(--text-muted)]'
                          }`}
                        >
                          {linked ? '✓ ' : '+ '}
                          {ev.title}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
