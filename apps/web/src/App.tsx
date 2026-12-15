import { useEffect, useState } from 'react';
import { DESIGN_TOKENS } from '@signalfolio/ui';
import { SCENE_BUDGETS } from '@signalfolio/scenes';

interface HealthPayload {
  ok: boolean;
  service: string;
  schemaVersion: string;
  db: { engine: string; seedVersion: string };
  storage: { adapter: string; writable: boolean };
}

export function App() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<HealthPayload>;
      })
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to reach API');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ backgroundColor: DESIGN_TOKENS.bg, color: DESIGN_TOKENS.text }}
    >
      <main className="w-full max-w-2xl hairline-card rounded-2xl p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: DESIGN_TOKENS.signal }}
            />
            <span className="font-mono-data text-xs uppercase tracking-widest text-[var(--text-muted)]">
              SignalFolio · Foundations
            </span>
          </div>
          <span className="font-mono-data text-xs px-2.5 py-1 rounded-md border border-[var(--border)] text-[var(--text-muted)]">
            Phase A0
          </span>
        </div>

        <h1 className="text-4xl tracking-tight font-semibold">
          Your career, <span className="font-editorial font-normal text-[var(--signal)]">rendered.</span>
        </h1>

        <p className="text-sm text-[var(--text-muted)] leading-relaxed">
          Obsidian and Signal foundation active. Embedded PGlite database, local object storage
          adapter, strict TypeScript workspace contracts, and procedural 3D budget guards are wired.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono-data">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text-muted)]">API & DB</div>
            <div className="mt-1 text-[var(--text)]">
              {error ? `Error: ${error}` : health ? `${health.db.engine} (${health.db.seedVersion})` : 'Connecting...'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text-muted)]">Storage</div>
            <div className="mt-1 text-[var(--text)]">
              {health ? `${health.storage.adapter} · writable` : 'Checking...'}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text-muted)]">3D Budget</div>
            <div className="mt-1 text-[var(--text)]">
              ≤{(SCENE_BUDGETS.maxTriangles / 1000).toFixed(0)}k tris · ≤{SCENE_BUDGETS.maxParticles} pts
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
