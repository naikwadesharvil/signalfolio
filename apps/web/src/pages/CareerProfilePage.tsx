import { Suspense, lazy, useEffect, useState } from 'react';
import {
  CareerProfileDocSchema,
  makeProvenance,
  type CareerProfileDoc,
} from '@signalfolio/schema';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  History,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ErrorState, Skeleton, SourceChip, useToast } from '@signalfolio/ui';
import { CareerJournalPanel } from '../components/CareerJournalPanel.js';
import { PortraitUploadPanel } from '../components/PortraitUploadPanel.js';
import {
  enqueueOfflineProfileSave,
  flushOfflineProfileQueue,
  readOfflineProfileQueue,
  useChannel,
} from '../lib/realtime.js';
import type { CareerProfileRow, RevisionSummary } from '../types.js';

const LazyActivitiesPanel = lazy(() =>
  import('../components/ActivitiesPanel.js').then((m) => ({ default: m.ActivitiesPanel })),
);
const LazyEvidenceVaultPanel = lazy(() =>
  import('../components/EvidenceVaultPanel.js').then((m) => ({ default: m.EvidenceVaultPanel })),
);

type ProfileSection =
  | 'basics'
  | 'experience'
  | 'projects'
  | 'activities'
  | 'evidence'
  | 'skills'
  | 'education'
  | 'awards'
  | 'journal';

interface CareerProfilePageProps {
  userId?: string;
  onProfileSaved: () => void;
}

export function CareerProfilePage({ userId, onProfileSaved }: CareerProfilePageProps) {
  const { pushToast } = useToast();
  const [row, setRow] = useState<CareerProfileRow | null>(null);
  const [doc, setDoc] = useState<CareerProfileDoc | null>(null);
  const [revisions, setRevisions] = useState<RevisionSummary[]>([]);
  const [activeSection, setActiveSection] = useState<ProfileSection>('basics');
  const [showAtsPreview, setShowAtsPreview] = useState(true);
  const [showRevisions, setShowRevisions] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(() => readOfflineProfileQueue().length);
  const [conflictState, setConflictState] = useState<{
    serverRevision: number;
    serverProfile: CareerProfileDoc;
    conflictingSections: string[];
  } | null>(null);

  // Evidence-bound AI inline diff state
  const [aiDiff, setAiDiff] = useState<{
    expIdx: number;
    hIdx: number;
    runId: string;
    before: string;
    after: string;
    sourceSpan: string;
    status: string;
  } | null>(null);

  // Ask-me-3-questions gap filler state
  const [qaTargetIdx, setQaTargetIdx] = useState<number | null>(null);
  const [qaAnswers, setQaAnswers] = useState({ goal: '', role: '', outcome: '' });
  const [qaSubmitting, setQaSubmitting] = useState(false);

  async function loadProfile() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/career-profile', { credentials: 'include' });
      if (!res.ok) throw new Error(`Failed to load Career Profile (${res.status})`);
      const data = (await res.json()) as {
        careerProfile: CareerProfileRow;
        revisions: RevisionSummary[];
      };
      setRow(data.careerProfile);
      setDoc(data.careerProfile.doc);
      setRevisions(data.revisions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Career Profile');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProfile();
  }, []);

  const { status: liveSyncStatus } = useChannel(
    userId ? [`user:${userId}`] : [],
    (env) => {
      if (env.type !== 'profile.changed') return;
      const incomingRev = typeof env.data['revision'] === 'number' ? env.data['revision'] : null;
      if (incomingRev !== null && row?.revision !== undefined && incomingRev <= row.revision) {
        return;
      }
      void loadProfile();
    },
    Boolean(userId),
  );

  useEffect(() => {
    if (liveSyncStatus !== 'live' && (typeof navigator === 'undefined' || !navigator.onLine)) return;
    if (readOfflineProfileQueue().length === 0) return;
    void flushOfflineProfileQueue().then((res) => {
      setQueuedCount(readOfflineProfileQueue().length);
      if (res.conflict) {
        setConflictState(res.conflict);
      } else if (res.flushed > 0) {
        void loadProfile();
        onProfileSaved();
        pushToast({ title: `Synced ${res.flushed} queued profile edit(s)`, tone: 'ok' });
      }
    });
  }, [liveSyncStatus, onProfileSaved, pushToast]);

  async function handleSave(forceOverwrite = false) {
    if (!doc) return;
    const validated = CareerProfileDocSchema.safeParse(doc);
    if (!validated.success) {
      pushToast({
        title: 'Validation check failed',
        description: validated.error.issues[0]?.message ?? 'Please check required fields.',
        tone: 'danger',
      });
      return;
    }

    const expectedRev = !forceOverwrite ? row?.revision : undefined;
    setSaving(true);
    try {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (typeof expectedRev === 'number') {
        headers['If-Match'] = String(expectedRev);
      }
      const res = await fetch('/api/career-profile', {
        method: 'PUT',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          doc: validated.data,
          baseRevision: expectedRev,
          source: forceOverwrite ? 'conflict-override' : 'edit',
        }),
      });
      if (res.status === 409) {
        const conflictJson = (await res.json()) as {
          serverRevision: number;
          serverProfile: CareerProfileDoc;
          conflictingSections: string[];
        };
        setConflictState(conflictJson);
        pushToast({
          title: 'Changed on another device',
          description: 'Review the conflict banner to keep the server version or apply yours.',
          tone: 'danger',
        });
        return;
      }
      if (!res.ok) throw new Error('Save failed');
      const data = (await res.json()) as {
        careerProfile: CareerProfileRow;
        revisions: RevisionSummary[];
        merged?: boolean;
      };
      setConflictState(null);
      setRow(data.careerProfile);
      setDoc(data.careerProfile.doc);
      setRevisions(data.revisions);
      onProfileSaved();
      pushToast({
        title: data.merged ? 'Career Profile merged & saved' : 'Career Profile saved',
        description: 'Revision recorded and ready for portfolios.',
        tone: 'ok',
      });
    } catch (err) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueOfflineProfileSave({
          doc: validated.data,
          baseRevision: expectedRev,
          source: 'offline-queue',
        });
        setQueuedCount(readOfflineProfileQueue().length);
        pushToast({
          title: 'Saved offline — queued for sync',
          description: 'Changes will replay automatically when your connection resumes.',
          tone: 'info',
        });
      } else {
        pushToast({
          title: 'Save failed',
          description: err instanceof Error ? err.message : 'Unexpected error',
          tone: 'danger',
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleImproveBullet(expIdx: number, hIdx: number, text: string, context: string) {
    try {
      const res = await fetch('/api/ai/improve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ text, sourceContext: context }),
      });
      const json = (await res.json()) as {
        error?: string;
        message?: string;
        runId?: string;
        result?: { before: string; after: string; sourceSpan: string; status: string };
      };
      if (!res.ok || !json.result || !json.runId) {
        throw new Error(json.message ?? json.error ?? 'AI improve failed');
      }
      setAiDiff({
        expIdx,
        hIdx,
        runId: json.runId,
        before: json.result.before,
        after: json.result.after,
        sourceSpan: json.result.sourceSpan,
        status: json.result.status,
      });
    } catch (err) {
      pushToast({
        title: 'AI assist unavailable',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'warn',
      });
    }
  }

  async function handleAcceptAiDiff() {
    if (!aiDiff || !doc) return;
    const exp = doc.experience[aiDiff.expIdx];
    const h = exp?.highlights[aiDiff.hIdx];
    if (!exp || !h) return;

    const nextExp = [...doc.experience];
    const nextH = [...exp.highlights];
    nextH[aiDiff.hIdx] = {
      ...h,
      text: aiDiff.after,
      provenance: makeProvenance('ai-accepted', {
        ref: 'ai-improve',
        span: aiDiff.sourceSpan,
      }),
    };
    nextExp[aiDiff.expIdx] = { ...exp, highlights: nextH };
    setDoc({ ...doc, experience: nextExp });

    await fetch('/api/ai/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ runId: aiDiff.runId }),
    }).catch(() => undefined);

    setAiDiff(null);
    pushToast({ title: 'AI suggestion accepted with source provenance', tone: 'ok' });
  }

  async function handleSubmitGapQa(projIdx: number) {
    if (!doc) return;
    const proj = doc.projects[projIdx];
    if (!proj) return;
    setQaSubmitting(true);
    try {
      const res = await fetch('/api/ai/ask-questions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ projectName: proj.name, answers: qaAnswers }),
      });
      const json = (await res.json()) as {
        runId?: string;
        draft?: { tagline: string; description: string; outcome: string; sourceSpan: string };
        message?: string;
      };
      if (!res.ok || !json.draft) throw new Error(json.message ?? 'Draft failed');

      const nextProjects = [...doc.projects];
      nextProjects[projIdx] = {
        ...proj,
        tagline: json.draft.tagline,
        description: json.draft.description,
        outcome: json.draft.outcome,
        provenance: makeProvenance('ai-accepted', {
          ref: 'ask-3-questions',
          span: json.draft.sourceSpan,
        }),
      };
      setDoc({ ...doc, projects: nextProjects });
      setQaTargetIdx(null);
      setQaAnswers({ goal: '', role: '', outcome: '' });
      pushToast({ title: 'Project copy drafted from your answers', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Gap filler failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setQaSubmitting(false);
    }
  }

  async function handleRestoreRevision(revId: string) {
    try {
      const res = await fetch(`/api/career-profile/revisions/${revId}/restore`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Could not restore revision');
      await loadProfile();
      onProfileSaved();
      pushToast({ title: 'Revision restored', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Restore failed',
        description: err instanceof Error ? err.message : 'Unexpected error',
        tone: 'danger',
      });
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-full rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Skeleton className="lg:col-span-3 h-96 rounded-xl" />
          <Skeleton className="lg:col-span-9 h-96 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !doc || !row) {
    return (
      <ErrorState
        title="Career Profile unavailable"
        message={error ?? 'No Career Profile found.'}
        onRetry={loadProfile}
      />
    );
  }

  const sectionTabs: Array<{ id: ProfileSection; label: string; count?: number }> = [
    { id: 'basics', label: 'Basics' },
    { id: 'experience', label: 'Experience', count: doc.experience.length },
    { id: 'projects', label: 'Projects', count: doc.projects.length },
    { id: 'activities', label: 'Extras & Activities', count: doc.activities?.length ?? 0 },
    { id: 'evidence', label: 'Evidence Vault', count: doc.evidence?.length ?? 0 },
    { id: 'skills', label: 'Skills', count: doc.skills.length },
    { id: 'education', label: 'Education', count: doc.education.length },
    { id: 'awards', label: 'Awards', count: doc.awards.length },
    { id: 'journal', label: 'Career Journal', count: doc.journal.length },
  ];

  return (
    <div className="space-y-5">
      {conflictState && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="text-xs">
            <div className="font-semibold text-amber-200">
              Changed on another device or tab (rev #{conflictState.serverRevision})
            </div>
            <div className="text-[var(--text-muted)] mt-0.5">
              Conflicting sections: {conflictState.conflictingSections.join(', ')}. Choose which copy to keep.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDoc(conflictState.serverProfile);
                setRow({ ...row, revision: conflictState.serverRevision, doc: conflictState.serverProfile });
                setConflictState(null);
                pushToast({ title: 'Loaded latest server profile', tone: 'info' });
              }}
              className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs font-medium"
            >
              Use Server Version
            </button>
            <button
              type="button"
              onClick={() => void handleSave(true)}
              className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[#09090B] text-xs font-semibold"
            >
              Keep My Version
            </button>
          </div>
        </div>
      )}

      {/* Studio Action Bar */}
      <div className="hairline-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">Career Profile · Resume Studio</h1>
            {userId && (
              <span className="text-[10px] font-mono-data uppercase px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)]">
                Sync: {liveSyncStatus}
                {queuedCount > 0 ? ` · ${queuedCount} queued` : ''}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Single source of truth (rev #{row.revision ?? 1}). Every entry carries provenance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRevisions((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs hover:border-[var(--border-strong)]"
          >
            <History className="w-3.5 h-3.5" />
            Revisions ({revisions.length})
          </button>
          <a
            href="/api/career-profile/export/json"
            download="career-profile.json"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs hover:border-[var(--border-strong)]"
          >
            <Download className="w-3.5 h-3.5" />
            JSON Resume
          </a>
          <a
            href="/api/career-profile/export/pdf"
            download="resume-ats.pdf"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs hover:border-[var(--border-strong)]"
          >
            <Download className="w-3.5 h-3.5" />
            ATS PDF
          </a>
          <a
            href="/api/career-profile/export/docx"
            download="resume-ats.docx"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs hover:border-[var(--border-strong)]"
          >
            <Download className="w-3.5 h-3.5" />
            DOCX
          </a>
          <button
            type="button"
            onClick={() => setShowAtsPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs hover:border-[var(--border-strong)]"
          >
            {showAtsPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            ATS Preview
          </button>
          <button
            type="button"
            onClick={() => void handleSave(false)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </div>

      {/* Revisions drawer */}
      {showRevisions && (
        <div className="hairline-card rounded-xl p-4 space-y-2">
          <div className="text-xs font-medium text-[var(--text-muted)]">Recent Revisions</div>
          <div className="flex flex-wrap gap-2">
            {revisions.map((rev) => (
              <div
                key={rev.id}
                className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs"
              >
                <span className="font-mono-data text-[var(--signal)]">{rev.source}</span>
                <span className="text-[var(--text-muted)]">
                  {new Date(rev.createdAt).toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => handleRestoreRevision(rev.id)}
                  className="inline-flex items-center gap-1 text-[var(--cool)] hover:underline ml-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Pane 1: Section list */}
        <div className="lg:col-span-3 hairline-card rounded-xl p-2 space-y-1">
          {sectionTabs.map((tab) => {
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                  active
                    ? 'bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border-strong)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)] border border-transparent'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="font-mono-data text-xs text-[var(--text-muted)]">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Pane 2: Active Section Form */}
        <div
          className={`${
            showAtsPreview ? 'lg:col-span-5' : 'lg:col-span-9'
          } hairline-card rounded-xl p-5 space-y-4`}
        >
          {activeSection === 'basics' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">Basics & Identity</h2>
                <SourceChip
                  source={doc.basics.provenance[0]?.source ?? 'typed'}
                  refLabel={doc.basics.provenance[0]?.ref}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs space-y-1">
                  <span className="text-[var(--text-muted)]">Full name</span>
                  <input
                    type="text"
                    value={doc.basics.name}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        basics: {
                          ...doc.basics,
                          name: e.target.value,
                          provenance: makeProvenance('typed'),
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                  />
                </label>
                <label className="block text-xs space-y-1">
                  <span className="text-[var(--text-muted)]">Email</span>
                  <input
                    type="email"
                    value={doc.basics.email ?? ''}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        basics: { ...doc.basics, email: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                  />
                </label>
              </div>
              <label className="block text-xs space-y-1">
                <span className="text-[var(--text-muted)]">Headline</span>
                <input
                  type="text"
                  value={doc.basics.headline}
                  onChange={(e) =>
                    setDoc({
                      ...doc,
                      basics: {
                        ...doc.basics,
                        headline: e.target.value,
                        provenance: makeProvenance('typed'),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs space-y-1">
                  <span className="text-[var(--text-muted)]">Location</span>
                  <input
                    type="text"
                    value={doc.basics.location ?? ''}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        basics: { ...doc.basics, location: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                  />
                </label>
                <label className="block text-xs space-y-1">
                  <span className="text-[var(--text-muted)]">Website</span>
                  <input
                    type="url"
                    value={doc.basics.website ?? ''}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        basics: { ...doc.basics, website: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                  />
                </label>
              </div>
              <label className="block text-xs space-y-1">
                <span className="text-[var(--text-muted)]">Summary</span>
                <textarea
                  rows={4}
                  value={doc.basics.summary}
                  onChange={(e) =>
                    setDoc({
                      ...doc,
                      basics: {
                        ...doc.basics,
                        summary: e.target.value,
                        provenance: makeProvenance('typed'),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--signal)]"
                />
              </label>

              <PortraitUploadPanel
                portrait={doc.basics.portrait}
                personName={doc.basics.name}
                onChange={(nextPortrait) =>
                  setDoc({
                    ...doc,
                    basics: {
                      ...doc.basics,
                      portrait: nextPortrait,
                    },
                  })
                }
              />
            </div>
          )}

          {activeSection === 'experience' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">Experience</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDoc({
                      ...doc,
                      experience: [
                        ...doc.experience,
                        {
                          id: `exp-${Date.now()}`,
                          company: 'New Company',
                          role: 'Engineer',
                          startDate: '2026-01',
                          current: true,
                          highlights: [],
                          provenance: makeProvenance('typed'),
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-[var(--border-strong)] hover:border-[var(--signal)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add role
                </button>
              </div>
              {doc.experience.map((exp, idx) => (
                <div
                  key={exp.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <SourceChip
                      source={exp.provenance[0]?.source ?? 'typed'}
                      refLabel={exp.provenance[0]?.ref}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDoc({
                          ...doc,
                          experience: doc.experience.filter((item) => item.id !== exp.id),
                        })
                      }
                      aria-label="Remove experience"
                      className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={exp.role}
                      placeholder="Role"
                      onChange={(e) => {
                        const next = [...doc.experience];
                        next[idx] = { ...exp, role: e.target.value };
                        setDoc({ ...doc, experience: next });
                      }}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={exp.company}
                      placeholder="Company"
                      onChange={(e) => {
                        const next = [...doc.experience];
                        next[idx] = { ...exp, company: e.target.value };
                        setDoc({ ...doc, experience: next });
                      }}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    {exp.highlights.map((h, hIdx) => (
                      <div key={h.id} className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={h.text}
                            onChange={(e) => {
                              const nextExp = [...doc.experience];
                              const nextH = [...exp.highlights];
                              nextH[hIdx] = { ...h, text: e.target.value };
                              nextExp[idx] = { ...exp, highlights: nextH };
                              setDoc({ ...doc, experience: nextExp });
                            }}
                            className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void handleImproveBullet(
                                idx,
                                hIdx,
                                h.text,
                                `${exp.role} at ${exp.company}`,
                              )
                            }
                            title="Improve with evidence-bound AI"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border)] text-[11px] text-[var(--signal)] hover:border-[var(--signal)]"
                          >
                            <Sparkles className="w-3 h-3" /> Improve
                          </button>
                          <SourceChip
                            source={h.provenance[0]?.source ?? 'typed'}
                            span={h.provenance[0]?.span}
                          />
                        </div>

                        {aiDiff && aiDiff.expIdx === idx && aiDiff.hIdx === hIdx && (
                          <div className="rounded-lg border border-[var(--signal)]/40 bg-[var(--surface-1)] p-3 space-y-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-mono-data text-[10px] uppercase text-[var(--signal)]">
                                AI Diff · {aiDiff.status}
                              </span>
                              <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                                Source: &ldquo;{aiDiff.sourceSpan}&rdquo;
                              </span>
                            </div>
                            <div className="text-[var(--danger)] line-through opacity-80">
                              - {aiDiff.before}
                            </div>
                            <div className="text-[var(--ok)]">+ {aiDiff.after}</div>
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleAcceptAiDiff()}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--signal)',
                                  color: 'var(--signal-ink)',
                                }}
                              >
                                <Check className="w-3 h-3" /> Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => setAiDiff(null)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] text-[11px]"
                              >
                                <X className="w-3 h-3" /> Reject
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeSection === 'projects' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">Projects</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDoc({
                      ...doc,
                      projects: [
                        ...doc.projects,
                        {
                          id: `proj-${Date.now()}`,
                          name: 'New Project',
                          tagline: '',
                          description: '',
                          outcome: '',
                          techStack: [],
                          highlights: [],
                          media: [],
                          featured: false,
                          provenance: makeProvenance('typed'),
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-[var(--border-strong)] hover:border-[var(--signal)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add project
                </button>
              </div>
              {doc.projects.map((proj, idx) => (
                <div
                  key={proj.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <SourceChip
                      source={proj.provenance[0]?.source ?? 'typed'}
                      refLabel={proj.provenance[0]?.ref}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDoc({
                          ...doc,
                          projects: doc.projects.filter((p) => p.id !== proj.id),
                        })
                      }
                      className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={proj.name}
                    placeholder="Project name"
                    onChange={(e) => {
                      const next = [...doc.projects];
                      next[idx] = { ...proj, name: e.target.value };
                      setDoc({ ...doc, projects: next });
                    }}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={proj.tagline}
                    placeholder="One-line summary"
                    onChange={(e) => {
                      const next = [...doc.projects];
                      next[idx] = { ...proj, tagline: e.target.value };
                      setDoc({ ...doc, projects: next });
                    }}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={proj.outcome ?? ''}
                    placeholder="Measured outcome (e.g. 40% faster LCP)"
                    onChange={(e) => {
                      const next = [...doc.projects];
                      next[idx] = { ...proj, outcome: e.target.value };
                      setDoc({ ...doc, projects: next });
                    }}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                  />
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setQaTargetIdx(qaTargetIdx === idx ? null : idx)}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--cool)] hover:underline"
                    >
                      <MessageSquarePlus className="w-3 h-3" />
                      Ask me 3 questions
                    </button>
                  </div>
                  {qaTargetIdx === idx && (
                    <div className="rounded-lg border border-[var(--cool)]/40 bg-[var(--surface-1)] p-3 space-y-2 text-xs">
                      <div className="font-mono-data text-[10px] uppercase text-[var(--cool)]">
                        Grounded Gap Filler · {proj.name}
                      </div>
                      <input
                        type="text"
                        placeholder="1. What problem or goal did it solve?"
                        value={qaAnswers.goal}
                        onChange={(e) => setQaAnswers({ ...qaAnswers, goal: e.target.value })}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                      />
                      <input
                        type="text"
                        placeholder="2. What was your specific technical role?"
                        value={qaAnswers.role}
                        onChange={(e) => setQaAnswers({ ...qaAnswers, role: e.target.value })}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                      />
                      <input
                        type="text"
                        placeholder="3. What measurable outcome resulted?"
                        value={qaAnswers.outcome}
                        onChange={(e) => setQaAnswers({ ...qaAnswers, outcome: e.target.value })}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                      />
                      <button
                        type="button"
                        disabled={
                          qaSubmitting || !qaAnswers.goal || !qaAnswers.role || !qaAnswers.outcome
                        }
                        onClick={() => void handleSubmitGapQa(idx)}
                        className="px-3 py-1.5 rounded-md text-[11px] font-semibold disabled:opacity-50"
                        style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                      >
                        {qaSubmitting ? 'Drafting...' : 'Draft grounded copy'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeSection === 'skills' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">Skills & Evidence</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDoc({
                      ...doc,
                      skills: [
                        ...doc.skills,
                        {
                          id: `sk-${Date.now()}`,
                          name: 'New Skill',
                          level: 'proficient',
                          evidenceIds: [],
                          provenance: makeProvenance('typed'),
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-[var(--border-strong)] hover:border-[var(--signal)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add skill
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {doc.skills.map((skill, idx) => (
                  <div
                    key={skill.id}
                    className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                  >
                    <input
                      type="text"
                      value={skill.name}
                      onChange={(e) => {
                        const next = [...doc.skills];
                        next[idx] = { ...skill, name: e.target.value };
                        setDoc({ ...doc, skills: next });
                      }}
                      className="flex-1 bg-transparent text-sm focus:outline-none"
                    />
                    <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                      {skill.evidenceIds.length} refs
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDoc({
                          ...doc,
                          skills: doc.skills.filter((s) => s.id !== skill.id),
                        })
                      }
                      className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'education' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">Education</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDoc({
                      ...doc,
                      education: [
                        ...doc.education,
                        {
                          id: `edu-${Date.now()}`,
                          institution: 'University',
                          degree: 'B.S.',
                          field: 'Computer Science',
                          highlights: [],
                          provenance: makeProvenance('typed'),
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-[var(--border-strong)] hover:border-[var(--signal)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add degree
                </button>
              </div>
              {doc.education.map((edu, idx) => (
                <div
                  key={edu.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-2"
                >
                  <input
                    type="text"
                    value={edu.institution}
                    onChange={(e) => {
                      const next = [...doc.education];
                      next[idx] = { ...edu, institution: e.target.value };
                      setDoc({ ...doc, education: next });
                    }}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={edu.degree}
                      onChange={(e) => {
                        const next = [...doc.education];
                        next[idx] = { ...edu, degree: e.target.value };
                        setDoc({ ...doc, education: next });
                      }}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={edu.field ?? ''}
                      onChange={(e) => {
                        const next = [...doc.education];
                        next[idx] = { ...edu, field: e.target.value };
                        setDoc({ ...doc, education: next });
                      }}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeSection === 'awards' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">Awards</h2>
                <button
                  type="button"
                  onClick={() =>
                    setDoc({
                      ...doc,
                      awards: [
                        ...doc.awards,
                        {
                          id: `aw-${Date.now()}`,
                          title: 'Recognition',
                          issuer: 'Organization',
                          provenance: makeProvenance('typed'),
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-[var(--border-strong)] hover:border-[var(--signal)]"
                >
                  <Plus className="w-3.5 h-3.5" /> Add award
                </button>
              </div>
              {doc.awards.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No awards added yet.</p>
              ) : (
                doc.awards.map((aw, idx) => (
                  <div
                    key={aw.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-2"
                  >
                    <input
                      type="text"
                      value={aw.title}
                      onChange={(e) => {
                        const next = [...doc.awards];
                        next[idx] = { ...aw, title: e.target.value };
                        setDoc({ ...doc, awards: next });
                      }}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-sm"
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {activeSection === 'activities' && (
            <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
              <LazyActivitiesPanel doc={doc} onChange={(nextDoc) => setDoc(nextDoc)} />
            </Suspense>
          )}

          {activeSection === 'evidence' && (
            <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
              <LazyEvidenceVaultPanel
                doc={doc}
                onChange={(nextDoc) => setDoc(nextDoc)}
                onSavedOnServer={onProfileSaved}
              />
            </Suspense>
          )}

          {activeSection === 'journal' && (
            <CareerJournalPanel
              doc={doc}
              onUpdated={(nextDoc) => {
                setDoc(nextDoc);
                onProfileSaved();
              }}
            />
          )}
        </div>

        {/* Pane 3: Live Paper-Style ATS Resume Preview */}
        {showAtsPreview && (
          <aside
            aria-label="Live ATS resume preview"
            className="lg:col-span-4 rounded-xl p-6 shadow-xl border border-[var(--paper-border)]"
            style={{ backgroundColor: 'var(--paper)', color: 'var(--ink)' }}
          >
            <div className="border-b border-[var(--paper-border)] pb-3 mb-4">
              <div className="text-lg font-semibold tracking-tight">{doc.basics.name}</div>
              <div className="text-xs text-[var(--ink-muted)] mt-0.5">{doc.basics.headline}</div>
              <div className="text-[11px] font-mono-data text-[var(--ink-muted)] mt-1">
                {[doc.basics.email, doc.basics.location].filter(Boolean).join(' · ')}
              </div>
            </div>

            {doc.basics.summary && (
              <div className="mb-4">
                <h3 className="text-[10px] font-mono-data uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Summary
                </h3>
                <p className="text-xs leading-relaxed">{doc.basics.summary}</p>
              </div>
            )}

            {doc.experience.length > 0 && (
              <div className="mb-4 space-y-2">
                <h3 className="text-[10px] font-mono-data uppercase tracking-wider text-[var(--ink-muted)]">
                  Experience
                </h3>
                {doc.experience.map((exp) => (
                  <div key={exp.id} className="text-xs">
                    <div className="font-semibold">
                      {exp.role} · {exp.company}
                    </div>
                    <ul className="list-disc pl-4 mt-0.5 space-y-0.5 text-[11px] text-[var(--ink-muted)]">
                      {exp.highlights.slice(0, 2).map((h) => (
                        <li key={h.id}>{h.text}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {doc.projects.length > 0 && (
              <div className="mb-4 space-y-1.5">
                <h3 className="text-[10px] font-mono-data uppercase tracking-wider text-[var(--ink-muted)]">
                  Selected Projects
                </h3>
                {doc.projects.slice(0, 3).map((p) => (
                  <div key={p.id} className="text-xs">
                    <span className="font-semibold">{p.name}</span>
                    {p.outcome ? ` — ${p.outcome}` : p.tagline ? ` — ${p.tagline}` : ''}
                  </div>
                ))}
              </div>
            )}

            {doc.skills.length > 0 && (
              <div className="mb-4">
                <h3 className="text-[10px] font-mono-data uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Skills
                </h3>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {doc.skills.map((s) => s.name).join(', ')}
                </div>
              </div>
            )}

            {(doc.activities ?? []).filter((a) => a.visibility !== 'hidden').length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-[10px] font-mono-data uppercase tracking-wider text-[var(--ink-muted)]">
                  Leadership &amp; Activities
                </h3>
                {(doc.activities ?? [])
                  .filter((a) => a.visibility !== 'hidden')
                  .slice(0, 4)
                  .map((act) => (
                    <div key={act.id} className="text-xs">
                      <span className="font-semibold">{act.title}</span>
                      {act.organization ? ` · ${act.organization}` : ''}
                    </div>
                  ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
