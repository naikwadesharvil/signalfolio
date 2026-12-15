import { useEffect, useState } from 'react';
import type { CareerProfileDoc, JournalEntry } from '@signalfolio/schema';
import { ArrowUpRight, BookOpen, CheckCircle2, Clock, Loader2, Sparkles } from 'lucide-react';
import { SourceChip, useToast } from '@signalfolio/ui';

interface CareerJournalPanelProps {
  doc: CareerProfileDoc;
  onUpdated: (nextDoc: CareerProfileDoc) => void;
}

const DEFAULT_PROMPTS = [
  'What did you ship, simplify, or unblock this month that had measurable impact?',
  'Which technical bottleneck or tricky bug did you solve, and what metric moved?',
  'What architecture trade-off or cross-team decision did you own recently?',
  'What side project or prototype taught you something worth highlighting?',
];

export function CareerJournalPanel({ doc, onUpdated }: CareerJournalPanelProps) {
  const { pushToast } = useToast();
  const [prompts, setPrompts] = useState<string[]>(DEFAULT_PROMPTS);
  const [selectedPrompt, setSelectedPrompt] = useState<string>(DEFAULT_PROMPTS[0]!);
  const [entryText, setEntryText] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 7));
  const [submitting, setSubmitting] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [expTargetId, setExpTargetId] = useState<string>(doc.experience[0]?.id ?? '');
  const [projTargetId, setProjTargetId] = useState<string>(doc.projects[0]?.id ?? '__new__');

  useEffect(() => {
    let active = true;
    fetch('/api/career-profile/journal', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { currentPrompt?: string; prompts?: string[] } | null) => {
        if (!active || !json) return;
        if (json.prompts?.length) setPrompts(json.prompts);
        if (json.currentPrompt) setSelectedPrompt(json.currentPrompt);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (entryText.trim().length < 3) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/career-profile/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          prompt: selectedPrompt,
          entry: entryText.trim(),
          date: entryDate,
        }),
      });
      const json = (await res.json()) as {
        careerProfile?: { doc: CareerProfileDoc };
        error?: string;
      };
      if (!res.ok || !json.careerProfile) {
        throw new Error(json.error ?? 'Could not save journal entry');
      }
      onUpdated(json.careerProfile.doc);
      setEntryText('');
      pushToast({
        title: 'Journal check-in saved',
        description: 'Promote it anytime to your Experience or Projects with provenance.',
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save journal entry',
        tone: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePromote(
    entry: JournalEntry,
    targetType: 'experience' | 'project',
  ) {
    setPromotingId(`${entry.id}-${targetType}`);
    try {
      const targetId =
        targetType === 'experience'
          ? expTargetId || doc.experience[0]?.id
          : projTargetId === '__new__'
            ? undefined
            : projTargetId || undefined;

      const res = await fetch(`/api/career-profile/journal/${entry.id}/promote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ targetType, targetId }),
      });
      const json = (await res.json()) as {
        careerProfile?: { doc: CareerProfileDoc };
        summary?: string;
        error?: string;
      };
      if (!res.ok || !json.careerProfile) {
        throw new Error(json.error ?? 'Could not promote journal entry');
      }
      onUpdated(json.careerProfile.doc);
      pushToast({
        title: 'Promoted to Career Profile',
        description: json.summary ?? 'Added with Career Journal provenance.',
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Promotion failed',
        description: err instanceof Error ? err.message : 'Could not promote entry',
        tone: 'danger',
      });
    } finally {
      setPromotingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--signal)]" />
            Monthly Career Journal
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            A 30-second monthly reflection. Capture wins fresh and promote them straight to your profile.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 font-mono-data text-[10px] px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]">
          <Clock className="w-3 h-3 text-[var(--signal)]" /> ~30 sec
        </span>
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => void handleSaveEntry(e)}
        className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-[11px] font-mono-data uppercase tracking-wider text-[var(--signal)]">
            Monthly Prompt
          </label>
          <input
            type="month"
            aria-label="Journal month"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1 text-xs font-mono-data"
          />
        </div>

        <select
          aria-label="Choose monthly prompt"
          value={selectedPrompt}
          onChange={(e) => setSelectedPrompt(e.target.value)}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-xs text-[var(--text)]"
        >
          {prompts.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <textarea
          rows={3}
          value={entryText}
          onChange={(e) => setEntryText(e.target.value)}
          placeholder="Example: Reduced PGlite query startup from 480ms to 190ms by precomputing route manifests during seed…"
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-sm placeholder:text-[var(--text-muted)]/60"
        />

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            Stored privately with journal provenance until you promote it.
          </span>
          <button
            type="submit"
            disabled={submitting || entryText.trim().length < 3}
            data-testid="journal-save-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Save check-in
          </button>
        </div>
      </form>

      {/* Promotion Targets Selector */}
      {(doc.experience.length > 0 || doc.projects.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {doc.experience.length > 0 && (
            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--text-muted)]">Promote Experience target</span>
              <select
                value={expTargetId}
                onChange={(e) => setExpTargetId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
              >
                {doc.experience.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.role} · {exp.company}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-[11px] text-[var(--text-muted)]">Promote Project target</span>
            <select
              value={projTargetId}
              onChange={(e) => setProjTargetId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
            >
              <option value="__new__">+ Create new Project card</option>
              {doc.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Append to: {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* Timeline */}
      {doc.journal.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--text-muted)]">
          No journal entries yet. Log your first 30-second milestone above so metrics are never forgotten before your next job search.
        </div>
      ) : (
        <ul className="space-y-3">
          {doc.journal.map((item) => (
            <li
              key={item.id}
              data-testid={`journal-entry-${item.id}`}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono-data text-xs text-[var(--signal)]">{item.date}</span>
                  <SourceChip source="journal" refLabel="Career Journal" />
                </div>
                {item.promotedToProfile && (
                  <span className="inline-flex items-center gap-1 font-mono-data text-[10px] px-2 py-0.5 rounded-full border border-[var(--ok)]/40 text-[var(--ok)]">
                    <CheckCircle2 className="w-3 h-3" /> Promoted
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">{item.prompt}</div>
              <p className="text-sm text-[var(--text)] leading-relaxed">{item.entry}</p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {doc.experience.length > 0 && (
                  <button
                    type="button"
                    disabled={promotingId !== null}
                    onClick={() => void handlePromote(item, 'experience')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-1)] text-[11px] hover:border-[var(--signal)] disabled:opacity-40"
                  >
                    <ArrowUpRight className="w-3 h-3 text-[var(--signal)]" />
                    Promote to Experience
                  </button>
                )}
                <button
                  type="button"
                  disabled={promotingId !== null}
                  onClick={() => void handlePromote(item, 'project')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-1)] text-[11px] hover:border-[var(--cool)] disabled:opacity-40"
                >
                  <ArrowUpRight className="w-3 h-3 text-[var(--cool)]" />
                  Promote to Project
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
