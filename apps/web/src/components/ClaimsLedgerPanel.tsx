import { useState } from 'react';
import type { ClaimRecord } from '@signalfolio/schema';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';

interface ClaimsLedgerPanelProps {
  claims: ClaimRecord[];
  onSyncFromProfile: () => Promise<void>;
  onConfirmClaim: (id: string) => void;
  onRemoveClaim: (id: string) => void;
  onAddFlaggedTestClaim: () => void;
}

export function ClaimsLedgerPanel({
  claims,
  onSyncFromProfile,
  onConfirmClaim,
  onRemoveClaim,
  onAddFlaggedTestClaim,
}: ClaimsLedgerPanelProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const unsupportedCount = claims.filter((c) => c.status === 'unsupported').length;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-[var(--text)]">Claims Ledger</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                await onSyncFromProfile();
              } finally {
                setSyncing(false);
              }
            }}
            className="inline-flex items-center gap-1 text-[10px] font-mono-data text-[var(--cool)] hover:underline"
          >
            <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
            Sync AI
          </button>
          <button
            type="button"
            onClick={onAddFlaggedTestClaim}
            className="text-[10px] font-mono-data text-[var(--text-muted)] hover:text-[var(--signal)]"
          >
            + Flag claim
          </button>
        </div>
      </div>

      {unsupportedCount > 0 ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--warn)]/50 bg-[var(--warn)]/10 p-2.5 flex items-start gap-2 text-[11px]"
        >
          <ShieldAlert className="w-4 h-4 text-[var(--warn)] shrink-0 mt-0.5" />
          <span>
            <strong>{unsupportedCount} unsupported claim</strong> block(s) publishing until you
            confirm or remove them.
          </span>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--ok)]/30 bg-[var(--surface-2)] p-2.5 flex items-center gap-2 text-[11px] text-[var(--ok)]">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>All AI-generated copy is grounded in your source profile or confirmed.</span>
        </div>
      )}

      {claims.length === 0 ? (
        <p className="text-[var(--text-muted)]">
          No AI-authored claims recorded yet. Hover any AI sentence here once created to inspect its
          source excerpt.
        </p>
      ) : (
        <ul className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
          {claims.map((cl) => {
            const isHovered = hoveredId === cl.id;
            return (
              <li
                key={cl.id}
                tabIndex={0}
                onMouseEnter={() => setHoveredId(cl.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(cl.id)}
                onBlur={() => setHoveredId(null)}
                className={`relative rounded-lg border p-2.5 space-y-1.5 transition-colors outline-none ${
                  cl.status === 'unsupported'
                    ? 'border-[var(--warn)]/50 bg-[var(--surface-2)]'
                    : isHovered
                      ? 'border-[var(--signal)]/60 bg-[var(--surface-2)]'
                      : 'border-[var(--border)] bg-[var(--surface-2)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex items-center gap-1 font-mono-data text-[10px] uppercase ${
                      cl.status === 'unsupported' ? 'text-[var(--warn)]' : 'text-[var(--ok)]'
                    }`}
                  >
                    {cl.status === 'unsupported' && <AlertTriangle className="w-3 h-3" />}
                    {cl.status}
                  </span>
                  <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                    {cl.fieldPath}
                  </span>
                </div>

                <p className="text-[var(--text)] leading-relaxed">{cl.text}</p>

                {/* Hover / Focus Source Provenance Card */}
                {isHovered && (
                  <div
                    role="tooltip"
                    className="rounded-md border border-[var(--signal)]/40 bg-[#07080B] p-2 font-mono-data text-[10px] space-y-0.5"
                  >
                    <div className="text-[var(--signal)]">
                      SOURCE: {cl.sourceRef ?? 'No source ref'}
                    </div>
                    <div className="text-[var(--text-muted)]">
                      {cl.sourceSpan ? `"${cl.sourceSpan}"` : 'No matching source span attached.'}
                    </div>
                  </div>
                )}

                {cl.status === 'unsupported' && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onConfirmClaim(cl.id)}
                      className="px-2 py-0.5 rounded bg-[var(--signal)] text-[var(--signal-ink)] font-semibold text-[10px]"
                    >
                      Confirm claim
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveClaim(cl.id)}
                      className="px-2 py-0.5 rounded border border-[var(--border)] text-[10px]"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
