import { DESIGN_TOKENS } from '@signalfolio/ui';
import { ArrowLeft } from 'lucide-react';

interface NotFound404PageProps {
  onGoHome: () => void;
}

export function NotFound404Page({ onGoHome }: NotFound404PageProps) {
  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ backgroundColor: DESIGN_TOKENS.bg, color: DESIGN_TOKENS.text }}
    >
      <div className="max-w-md w-full hairline-card rounded-2xl p-8 space-y-5 text-center">
        <div className="font-mono-data text-xs uppercase tracking-[0.2em] text-[var(--signal)]">
          404 · Not Found
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">This page does not exist.</h1>
        <p className="text-sm text-[var(--text-muted)]">
          The URL you requested is unavailable or you do not have access to view it.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-transform active:scale-[0.98]"
            style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to SignalFolio</span>
          </button>
        </div>
      </div>
    </div>
  );
}
