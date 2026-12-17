import { EVIDENCE_TRUST_LABELS, type EvidenceItem, type EvidenceTrustLevel } from '@signalfolio/schema';
import { AlertTriangle, CheckCircle2, FileCheck2, GitBranch, ShieldAlert, UserCheck } from 'lucide-react';

interface TrustBadgeProps {
  level: EvidenceTrustLevel;
  endorsementName?: string;
  checkStatus?: EvidenceItem['checkStatus'];
  compact?: boolean;
}

const TRUST_TOOLTIPS: Record<EvidenceTrustLevel, string> = {
  0: 'Self-reported by the owner with no attached file or link check.',
  1: 'File uploaded directly (EXIF stripped; PDFs stored without script execution).',
  2: 'External link checked server-side with SSRF guards and returned HTTP 200.',
  3: 'Public GitHub repository confirmed via linked GitHub handle / public API.',
  4: 'Confirmed through a one-time endorsement link by a self-declared endorser (identity not verified).',
};

export function TrustBadge({ level, endorsementName, checkStatus, compact = false }: TrustBadgeProps) {
  const isBroken = checkStatus === 'broken';
  const label =
    isBroken
      ? 'Link broken'
      : level === 4 && endorsementName
        ? `Endorsed by ${endorsementName} (identity not verified)`
        : `${level} · ${EVIDENCE_TRUST_LABELS[level]}`;

  const tooltip = isBroken
    ? 'Periodic reachability check failed. Update or replace the broken URL.'
    : TRUST_TOOLTIPS[level];

  const toneClass = isBroken
    ? 'border-red-500/40 bg-red-500/10 text-red-300'
    : level >= 3
      ? 'border-[var(--signal)]/50 bg-[var(--signal)]/10 text-[var(--signal)]'
      : level >= 1
        ? 'border-[var(--cool)]/40 bg-[var(--cool)]/10 text-[var(--cool)]'
        : 'border-[var(--border)] bg-[var(--surface-1)] text-[var(--text-muted)]';

  const Icon = isBroken
    ? AlertTriangle
    : level === 4
      ? UserCheck
      : level === 3
        ? GitBranch
        : level === 2
          ? CheckCircle2
          : level === 1
            ? FileCheck2
            : ShieldAlert;

  return (
    <span
      title={tooltip}
      aria-label={`${label}. ${tooltip}`}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono-data ${
        compact ? 'text-[10px]' : 'text-[11px]'
      } ${toneClass}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
