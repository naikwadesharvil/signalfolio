import { useState } from 'react';
import { diffPortfolioDocs, type PortfolioDoc } from '@signalfolio/schema';
import { CheckCircle2, GitCompare, History, RotateCcw, X } from 'lucide-react';

export interface VersionSnapshotRow {
  id: string;
  version: number;
  doc: PortfolioDoc;
  publishedAt: string;
}

interface VersionHistoryModalProps {
  snapshots: VersionSnapshotRow[];
  currentSnapshotId: string | null;
  currentDraftDoc: PortfolioDoc;
  onRollback: (snapshotId: string) => void | Promise<void>;
  onClose: () => void;
}

export function VersionHistoryModal({
  snapshots,
  currentSnapshotId,
  currentDraftDoc,
  onRollback,
  onClose,
}: VersionHistoryModalProps) {
  const [selectedId, setSelectedId] = useState<string>(snapshots[0]?.id ?? '');
  const [compareMode, setCompareMode] = useState<'vs-draft' | 'vs-prev'>('vs-draft');
  const [rollingBack, setRollingBack] = useState(false);

  const selectedIndex = snapshots.findIndex((s) => s.id === selectedId);
  const selected = (selectedIndex >= 0 ? snapshots[selectedIndex] : snapshots[0]) ?? null;
  const previousSnap =
    selectedIndex >= 0 && selectedIndex + 1 < snapshots.length
      ? snapshots[selectedIndex + 1]!
      : null;

  const diffs =
    selected == null
      ? []
      : compareMode === 'vs-draft'
        ? diffPortfolioDocs(selected.doc, currentDraftDoc)
        : previousSnap
          ? diffPortfolioDocs(previousSnap.doc, selected.doc)
          : [];

  const isLive = selected != null && selected.id === currentSnapshotId;
  const draftMatchesSelected =
    selected != null && diffPortfolioDocs(selected.doc, currentDraftDoc).length === 0;

  async function triggerRollback() {
    if (!selected) return;
    setRollingBack(true);
    try {
      await onRollback(selected.id);
    } finally {
      setRollingBack(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Version history and diff"
      data-testid="version-history-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
    >
      <div className="w-full max-w-3xl floating-glass rounded-2xl p-6 space-y-5 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--signal)]" />
              Version History &amp; Diff
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Compare immutable published snapshots against your current draft or prior version, and roll back in one click.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-xs text-[var(--text-muted)]">
            No published snapshots yet. Publish your portfolio once to start tracking immutable version history.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-0 flex-1 overflow-hidden">
            {/* Left timeline */}
            <div className="md:col-span-4 space-y-2 overflow-y-auto pr-1">
              {snapshots.map((snap) => {
                const active = snap.id === selected?.id;
                const live = snap.id === currentSnapshotId;
                return (
                  <button
                    key={snap.id}
                    type="button"
                    onClick={() => setSelectedId(snap.id)}
                    data-testid={`snapshot-item-v${snap.version}`}
                    className={`w-full text-left rounded-xl border p-3 transition-colors space-y-1 ${
                      active
                        ? 'border-[var(--signal)] bg-[var(--surface-2)]'
                        : 'border-[var(--border)] bg-[var(--surface-1)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-data text-xs font-semibold text-[var(--signal)]">
                        Snapshot v{snap.version}
                      </span>
                      {live && (
                        <span className="font-mono-data text-[9px] px-1.5 py-0.5 rounded-full border border-[var(--ok)]/40 text-[var(--ok)]">
                          LIVE
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium truncate">{snap.doc.title}</div>
                    <div className="font-mono-data text-[10px] text-[var(--text-muted)]">
                      {snap.doc.templateKey} · {new Date(snap.publishedAt).toLocaleString()}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right diff detail */}
            {selected && (
              <div className="md:col-span-8 flex flex-col min-h-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg bg-[var(--surface-1)] p-1 border border-[var(--border)] text-[11px] font-mono-data">
                    <button
                      type="button"
                      onClick={() => setCompareMode('vs-draft')}
                      className={`px-2.5 py-1 rounded-md ${
                        compareMode === 'vs-draft'
                          ? 'bg-[var(--surface-2)] text-[var(--signal)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      v{selected.version} → Current Draft
                    </button>
                    <button
                      type="button"
                      disabled={!previousSnap}
                      onClick={() => setCompareMode('vs-prev')}
                      className={`px-2.5 py-1 rounded-md disabled:opacity-40 ${
                        compareMode === 'vs-prev'
                          ? 'bg-[var(--surface-2)] text-[var(--signal)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {previousSnap ? `v${previousSnap.version} → v${selected.version}` : 'First Snapshot'}
                    </button>
                  </div>

                  {(!isLive || !draftMatchesSelected) && (
                    <button
                      type="button"
                      disabled={rollingBack}
                      onClick={() => void triggerRollback()}
                      data-testid={`rollback-v${selected.version}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                      style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {rollingBack ? 'Restoring...' : `Rollback to v${selected.version}`}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                  <GitCompare className="w-3.5 h-3.5 text-[var(--cool)]" />
                  <span>
                    {diffs.length === 0
                      ? compareMode === 'vs-draft'
                        ? `Current draft matches Snapshot v${selected.version} cleanly.`
                        : `Snapshot v${selected.version} is identical to v${previousSnap?.version}.`
                      : `${diffs.length} difference${diffs.length > 1 ? 's' : ''} detected:`}
                  </span>
                </div>

                <div className="overflow-y-auto space-y-2 pr-1 flex-1">
                  {diffs.length === 0 ? (
                    <div className="flex items-center gap-2 text-xs text-[var(--ok)] rounded-lg border border-[var(--ok)]/30 bg-[var(--surface-1)] p-3">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>No configuration or structural differences.</span>
                    </div>
                  ) : (
                    diffs.map((d) => (
                      <div
                        key={d.id}
                        data-testid={`diff-row-${d.field}`}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--text)]">{d.label}</span>
                          <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                            {d.field}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono-data text-[11px]">
                          <div className="rounded bg-[var(--danger)]/10 border border-[var(--danger)]/30 px-2 py-1 text-[var(--danger)] break-words">
                            − {d.before}
                          </div>
                          <div className="rounded bg-[var(--ok)]/10 border border-[var(--ok)]/30 px-2 py-1 text-[var(--ok)] break-words">
                            + {d.after}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
