import type { ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-[var(--surface-2)] ${className}`} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="hairline-card rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-3">
      {icon && (
        <div className="w-10 h-10 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] flex items-center justify-center text-[var(--signal)]">
          {icon}
        </div>
      )}
      <h3 className="text-base font-medium text-[var(--text)]">{title}</h3>
      <p className="text-sm text-[var(--text-muted)] max-w-md">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="hairline-card rounded-2xl p-6 border-[var(--danger)]/30 flex items-start gap-3"
    >
      <AlertCircle className="w-5 h-5 text-[var(--danger)] shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <h3 className="text-sm font-medium text-[var(--text)]">{title}</h3>
        <p className="mt-1 text-xs text-[var(--text-muted)]">{message}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:border-[var(--signal)] transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export type SourceChipKind =
  | 'imported'
  | 'typed'
  | 'github'
  | 'ai-accepted'
  | 'ai-suggested'
  | 'journal';

const SOURCE_LABELS: Record<SourceChipKind, { label: string; tone: string }> = {
  imported: { label: 'Imported', tone: 'text-[var(--cool)] border-[var(--cool)]/30' },
  typed: { label: 'Typed', tone: 'text-[var(--text-muted)] border-[var(--border)]' },
  github: { label: 'GitHub', tone: 'text-[var(--ok)] border-[var(--ok)]/30' },
  'ai-accepted': { label: 'AI-accepted', tone: 'text-[var(--signal)] border-[var(--signal)]/30' },
  'ai-suggested': { label: 'AI-unconfirmed', tone: 'text-[var(--warn)] border-[var(--warn)]/40' },
  journal: { label: 'Journal', tone: 'text-[var(--cool)] border-[var(--cool)]/30' },
};

export function SourceChip({
  source,
  refLabel,
  span,
}: {
  source: SourceChipKind;
  refLabel?: string;
  span?: string;
}) {
  const meta = SOURCE_LABELS[source];
  const title = [refLabel ? `Source: ${refLabel}` : null, span ? `Excerpt: "${span}"` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <span
      title={title || meta.label}
      className={`inline-flex items-center gap-1 font-mono-data text-[10px] px-2 py-0.5 rounded-full border bg-[var(--surface-2)] ${meta.tone}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  );
}
