import { useEffect, useState } from 'react';
import { Check, GitMerge, X } from 'lucide-react';
import type { CareerProfileDoc } from '@signalfolio/schema';
import { useToast } from '@signalfolio/ui';

export interface DiffOpItem {
  opId: string;
  section: string;
  changeType: 'new' | 'changed' | 'removed';
  label: string;
  existingSummary?: string;
  incomingSummary?: string;
  defaultAccept: boolean;
}

interface ProfileMergeDiffModalProps {
  open: boolean;
  documentId: string;
  incomingDoc: CareerProfileDoc;
  onClose: () => void;
  onMerged: () => void;
}

export function ProfileMergeDiffModal({
  open,
  documentId,
  incomingDoc,
  onClose,
  onMerged,
}: ProfileMergeDiffModalProps) {
  const { pushToast } = useToast();
  const [ops, setOps] = useState<DiffOpItem[]>([]);
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!open || !documentId) return;
    let mounted = true;
    setLoading(true);
    fetch(`/api/import/${documentId}/diff`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ doc: incomingDoc }),
    })
      .then((r) => r.json())
      .then((json: { ops?: DiffOpItem[] }) => {
        if (!mounted) return;
        const list = json.ops ?? [];
        setOps(list);
        const initial: Record<string, boolean> = {};
        for (const op of list) initial[op.opId] = op.defaultAccept;
        setDecisions(initial);
      })
      .catch(() => {
        if (mounted) {
          pushToast({ title: 'Could not compute merge diff', tone: 'danger' });
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [open, documentId, incomingDoc, pushToast]);

  if (!open) return null;

  async function applyMerge() {
    setApplying(true);
    try {
      const res = await fetch(`/api/import/${documentId}/merge`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ doc: incomingDoc, decisions }),
      });
      if (!res.ok) throw new Error('Merge failed');
      pushToast({
        title: 'Merged resume updates safely',
        description: 'Manual edits you kept untouched remain intact.',
        tone: 'ok',
      });
      onMerged();
    } catch (err) {
      pushToast({
        title: 'Merge error',
        description: err instanceof Error ? err.message : 'Unable to apply merge',
        tone: 'danger',
      });
    } finally {
      setApplying(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Resume merge diff review"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitMerge className="w-4 h-4 text-[var(--signal)]" />
            <h2 className="text-sm font-semibold">Re-Import Merge Diff Review</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close merge diff dialog"
            className="p-1 rounded hover:bg-[var(--surface-2)] text-[var(--text-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 text-xs flex-1">
          <p className="text-[var(--text-muted)]">
            Review every addition, change, and removal before updating your existing Career Profile. Unchecked removals keep your existing items intact.
          </p>

          {loading ? (
            <div className="py-8 text-center text-[var(--text-muted)]">Computing diff against Career Profile...</div>
          ) : ops.length === 0 ? (
            <div className="py-8 text-center text-[var(--text-muted)]">
              No differences detected — your Career Profile already matches this resume.
            </div>
          ) : (
            <div className="space-y-2">
              {ops.map((op) => {
                const checked = Boolean(decisions[op.opId]);
                const badgeCls =
                  op.changeType === 'new'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : op.changeType === 'changed'
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : 'bg-rose-500/15 text-rose-300 border-rose-500/30';
                return (
                  <label
                    key={op.opId}
                    className={`block rounded-xl border p-3 cursor-pointer transition-colors ${
                      checked
                        ? 'border-[var(--signal)]/50 bg-[var(--surface-2)]'
                        : 'border-[var(--border)] bg-[var(--surface-1)] opacity-80'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setDecisions((prev) => ({ ...prev, [op.opId]: e.target.checked }))
                        }
                        className="mt-0.5 accent-[var(--signal)]"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-[10px] font-mono-data uppercase px-1.5 py-0.5 rounded border ${badgeCls}`}>
                            {op.changeType}
                          </span>
                          <span className="text-[10px] font-mono-data uppercase text-[var(--text-muted)]">
                            {op.section}
                          </span>
                          <span className="font-semibold text-[var(--text)]">{op.label}</span>
                        </div>
                        {op.existingSummary && (
                          <div className="text-[11px] text-rose-300/90 line-through">
                            Existing: {op.existingSummary}
                          </div>
                        )}
                        {op.incomingSummary && (
                          <div className="text-[11px] text-emerald-300/90">
                            Incoming: {op.incomingSummary}
                          </div>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border)] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--text-muted)]">
            {Object.values(decisions).filter(Boolean).length} of {ops.length} change(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={loading || applying}
              onClick={() => void applyMerge()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
              style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
            >
              <Check className="w-3.5 h-3.5" />
              {applying ? 'Applying merge...' : 'Apply Accepted Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
