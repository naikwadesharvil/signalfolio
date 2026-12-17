import { Suspense, lazy, useEffect, useState } from 'react';
import {
  makeProvenance,
  type ActivityItem,
  type ActivityType,
  type CareerProfileDoc,
  type WorldKey,
} from '@signalfolio/schema';
import type { QualitySetting, WorldNodeItem } from '@signalfolio/scenes';
import { useToast } from '@signalfolio/ui';
import { ArrowLeft, ArrowRight, Plus, Redo2, Save, Undo2 } from 'lucide-react';

const LazyWorldStage = lazy(() =>
  import('@signalfolio/scenes').then((m) => ({ default: m.WorldStage })),
);

const ACTIVITY_TYPE_OPTIONS: Array<{ value: ActivityType; label: string }> = [
  { value: 'club_leadership', label: 'Club & Leadership' },
  { value: 'hackathon', label: 'Hackathon / Competition' },
  { value: 'volunteering', label: 'Volunteering & Community' },
  { value: 'certification', label: 'Certification / Course' },
  { value: 'open_source', label: 'Open Source' },
  { value: 'research', label: 'Research & Publications' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'talk_event', label: 'Talk / Event' },
  { value: 'mentoring', label: 'Mentoring' },
  { value: 'scholarship_award', label: 'Scholarship / Award' },
];

interface LiveWorldEditorProps {
  profile: CareerProfileDoc;
  worldKey: Exclude<WorldKey, 'none'>;
  qualitySetting: QualitySetting;
  primaryColor?: string;
  secondaryColor?: string;
  baseRevision?: number;
  onProfileCommitted: (updatedProfile: CareerProfileDoc, revision: number) => void;
}

export function LiveWorldEditor({
  profile,
  worldKey,
  qualitySetting,
  primaryColor = '#FF7A3D',
  secondaryColor = '#E5342D',
  baseRevision,
  onProfileCommitted,
}: LiveWorldEditorProps) {
  const { pushToast } = useToast();
  const [draft, setDraft] = useState<CareerProfileDoc>(profile);
  const [undoStack, setUndoStack] = useState<CareerProfileDoc[]>([]);
  const [redoStack, setRedoStack] = useState<CareerProfileDoc[]>([]);
  const [selectedNode, setSelectedNode] = useState<WorldNodeItem | null>(null);
  const [saving, setSaving] = useState(false);

  // Add item at location state
  const [showAdd, setShowAdd] = useState(false);
  const [newType, setNewType] = useState<ActivityType>('hackathon');
  const [newTitle, setNewTitle] = useState('');
  const [newOrg, setNewOrg] = useState('');
  const [newDesc, setNewDesc] = useState('');

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  function applyLocalEdit(next: CareerProfileDoc) {
    setUndoStack((prev) => [...prev.slice(-19), draft]);
    setRedoStack([]);
    setDraft(next);
  }

  async function saveToServer(docToSave: CareerProfileDoc) {
    setSaving(true);
    try {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (typeof baseRevision === 'number') headers['If-Match'] = String(baseRevision);
      const res = await fetch('/api/career-profile', {
        method: 'PUT',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          doc: docToSave,
          baseRevision,
          source: '3d-editor',
        }),
      });
      if (!res.ok) throw new Error(`Save failed (${res.status})`);
      const json = (await res.json()) as {
        careerProfile: { doc: CareerProfileDoc; revision: number };
      };
      onProfileCommitted(json.careerProfile.doc, json.careerProfile.revision);
      pushToast({ title: 'Live 3D edit synced', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Could not sync 3D edit',
        description: err instanceof Error ? err.message : 'Save error',
        tone: 'danger',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, draft]);
    setDraft(prev);
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((u) => [...u, draft]);
    setDraft(next);
  }

  function handleAddActivityAtSlot() {
    if (!newTitle.trim()) return;
    const act: ActivityItem = {
      id: `act-${Date.now().toString(36)}`,
      type: newType,
      title: newTitle.trim(),
      organization: newOrg.trim(),
      role: 'Participant',
      description: newDesc.trim() || `${newTitle.trim()} added in 3D World Editor.`,
      skills: [],
      relatedProjectIds: [],
      evidenceIds: [],
      visibility: 'public',
      order: (draft.activities ?? []).length,
      provenance: makeProvenance('typed', { ref: '3d-world-slot' }),
    };
    const next: CareerProfileDoc = {
      ...draft,
      activities: [...(draft.activities ?? []), act],
    };
    applyLocalEdit(next);
    setNewTitle('');
    setNewOrg('');
    setNewDesc('');
    setShowAdd(false);
    void saveToServer(next);
  }

  // Locate editable item inside draft
  const editActivityIdx =
    selectedNode?.kind === 'activity'
      ? (draft.activities ?? []).findIndex((a) => a.id === selectedNode.id)
      : -1;
  const editProjectIdx =
    selectedNode?.kind === 'project'
      ? draft.projects.findIndex((p) => p.id === selectedNode.id)
      : -1;
  const editExpIdx =
    selectedNode?.kind === 'experience'
      ? draft.experience.findIndex((e) => e.id === selectedNode.id)
      : -1;

  function moveActivitySlot(delta: -1 | 1) {
    if (editActivityIdx < 0) return;
    const list = [...(draft.activities ?? [])];
    const targetIdx = editActivityIdx + delta;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const cur = list[editActivityIdx]!;
    list[editActivityIdx] = { ...list[targetIdx]!, order: editActivityIdx };
    list[targetIdx] = { ...cur, order: targetIdx };
    applyLocalEdit({ ...draft, activities: list });
  }

  return (
    <div className="space-y-3 bg-[#050506] p-3">
      {/* Toolbar: Undo/Redo, Add at Slot, Sync */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--surface-2)] disabled:opacity-40"
          >
            <Undo2 className="w-3 h-3" /> Undo ({undoStack.length})
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--surface-2)] disabled:opacity-40"
          >
            <Redo2 className="w-3 h-3" /> Redo
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--signal)]"
          >
            <Plus className="w-3 h-3" /> Add item to world
          </button>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void saveToServer(draft)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded font-semibold disabled:opacity-60"
          style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
        >
          <Save className="w-3 h-3" />
          {saving ? 'Syncing...' : 'Sync Live Edit'}
        </button>
      </div>

      {showAdd && (
        <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] p-3 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <select
            aria-label="New world item type"
            value={newType}
            onChange={(e) => setNewType(e.target.value as ActivityType)}
            className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5"
          >
            {ACTIVITY_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Title (e.g. Global Hack Finalist)"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
          />
          <input
            type="text"
            placeholder="Organisation"
            value={newOrg}
            onChange={(e) => setNewOrg(e.target.value)}
            className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
          />
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Short fact / outcome"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="flex-1 min-w-0 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
            />
            <button
              type="button"
              onClick={handleAddActivityAtSlot}
              className="px-2.5 py-1.5 rounded bg-[var(--signal)] text-[#09090B] font-semibold"
            >
              Add
            </button>
          </div>
        </div>
      )}

      <Suspense
        fallback={
          <div className="h-[380px] rounded-xl border border-[var(--border)] flex items-center justify-center text-xs text-[var(--text-muted)]">
            Loading interactive 3D world canvas...
          </div>
        }
      >
        <LazyWorldStage
          profile={draft}
          worldKey={worldKey}
          qualitySetting={qualitySetting}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          editable
          height={380}
          onSelectItem={(item) => setSelectedNode(item)}
        />
      </Suspense>

      {/* Selected 3D Object Inline Inspector */}
      {selectedNode ? (
        <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-mono-data text-[10px] uppercase tracking-wider text-[var(--signal)]">
              Editing {selectedNode.kind} · {selectedNode.district}
            </div>
            {editActivityIdx >= 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => moveActivitySlot(-1)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-2)]"
                >
                  <ArrowLeft className="w-3 h-3" /> Move slot earlier
                </button>
                <button
                  type="button"
                  onClick={() => moveActivitySlot(1)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-2)]"
                >
                  Move slot later <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {editActivityIdx >= 0 && (() => {
            const act = (draft.activities ?? [])[editActivityIdx]!;
            const updateAct = (patch: Partial<ActivityItem>) => {
              const nextActs = [...(draft.activities ?? [])];
              nextActs[editActivityIdx] = {
                ...act,
                ...patch,
                provenance: makeProvenance('typed', { ref: '3d-inspector' }),
              };
              applyLocalEdit({ ...draft, activities: nextActs });
            };
            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <input
                  aria-label="Edit selected activity title"
                  type="text"
                  value={act.title}
                  onChange={(e) => updateAct({ title: e.target.value })}
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                />
                <input
                  aria-label="Edit selected activity impact"
                  type="text"
                  placeholder="Impact statement..."
                  value={act.impact ?? ''}
                  onChange={(e) => updateAct({ impact: e.target.value })}
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                />
                <select
                  aria-label="Edit selected activity visibility"
                  value={act.visibility}
                  onChange={(e) =>
                    updateAct({ visibility: e.target.value as ActivityItem['visibility'] })
                  }
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5"
                >
                  <option value="public">Visible in 3D &amp; Recruiter</option>
                  <option value="recruiter-only">Recruiter mode only</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>
            );
          })()}

          {editProjectIdx >= 0 && (() => {
            const proj = draft.projects[editProjectIdx]!;
            const updateProj = (patch: Partial<typeof proj>) => {
              const nextProjects = [...draft.projects];
              nextProjects[editProjectIdx] = {
                ...proj,
                ...patch,
                provenance: makeProvenance('typed', { ref: '3d-inspector' }),
              };
              applyLocalEdit({ ...draft, projects: nextProjects });
            };
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <input
                  aria-label="Edit project title"
                  type="text"
                  value={proj.name}
                  onChange={(e) => updateProj({ name: e.target.value })}
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                />
                <input
                  aria-label="Edit project outcome"
                  type="text"
                  placeholder="Verified metric / outcome..."
                  value={proj.outcome}
                  onChange={(e) => updateProj({ outcome: e.target.value })}
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                />
              </div>
            );
          })()}

          {editExpIdx >= 0 && (() => {
            const exp = draft.experience[editExpIdx]!;
            const updateExp = (patch: Partial<typeof exp>) => {
              const nextExp = [...draft.experience];
              nextExp[editExpIdx] = {
                ...exp,
                ...patch,
                provenance: makeProvenance('typed', { ref: '3d-inspector' }),
              };
              applyLocalEdit({ ...draft, experience: nextExp });
            };
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <input
                  aria-label="Edit role title"
                  type="text"
                  value={exp.role}
                  onChange={(e) => updateExp({ role: e.target.value })}
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                />
                <input
                  aria-label="Edit company"
                  type="text"
                  value={exp.company}
                  onChange={(e) => updateExp({ company: e.target.value })}
                  className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                />
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="text-[11px] text-[var(--text-muted)] px-1">
          Click any 3D object or node above to inspect, edit text inline, adjust slot order, or toggle visibility.
        </div>
      )}
    </div>
  );
}
