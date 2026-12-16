import { DESIGN_TOKENS } from '@signalfolio/ui';
import { Download, LogOut, ShieldAlert } from 'lucide-react';
import type { AuthUser } from '../types.js';

interface SuspendedScreenProps {
  user: AuthUser;
  onLogout: () => void;
}

export function SuspendedScreen({ user, onLogout }: SuspendedScreenProps) {
  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ backgroundColor: DESIGN_TOKENS.bg, color: DESIGN_TOKENS.text }}
    >
      <div className="max-w-lg w-full hairline-card rounded-2xl p-8 space-y-5 border border-[var(--danger)]/40">
        <div className="inline-flex items-center gap-2 font-mono-data text-xs uppercase tracking-wider text-[var(--danger)]">
          <ShieldAlert className="w-4 h-4" />
          <span>Account Restricted</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Your account is suspended</h1>
        <p className="text-sm text-[var(--text-muted)]">
          Access to editing, publishing, and AI tools has been paused for <strong className="text-[var(--text)]">{user.email}</strong>.
          Any published portfolios belonging to this account have been unpublished.
        </p>
        {user.suspensionReason && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-xs space-y-1">
            <div className="font-mono-data uppercase text-[10px] text-[var(--text-muted)]">
              Moderation note
            </div>
            <p className="text-[var(--text)]">{user.suspensionReason}</p>
          </div>
        )}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)]">
          <a
            href="/api/account/export"
            download="signalfolio-account-export.json"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs hover:border-[var(--signal)]"
          >
            <Download className="w-3.5 h-3.5 text-[var(--signal)]" />
            <span>Export my data (JSON)</span>
          </a>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-[var(--border-strong)] hover:border-[var(--danger)] text-[var(--text)]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
