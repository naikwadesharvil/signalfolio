import { useEffect, useState } from 'react';
import { DESIGN_TOKENS } from '@signalfolio/ui';
import { CheckCircle2, ShieldAlert } from 'lucide-react';

interface EndorsePageProps {
  token: string;
}

export function EndorsePage({ token }: EndorsePageProps) {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<{
    candidateName: string;
    itemTitle: string;
    itemUrl: string | null;
    status: string;
    endorserName: string | null;
    disclaimer: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [endorserName, setEndorserName] = useState('');
  const [relation, setRelation] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneLabel, setDoneLabel] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/public/endorse/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          candidateName?: string;
          itemTitle?: string;
          itemUrl?: string | null;
          status?: string;
          endorserName?: string | null;
          disclaimer?: string;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error === 'expired' ? 'Endorsement link expired.' : 'Endorsement link not found.');
        setInfo({
          candidateName: data.candidateName ?? 'Candidate',
          itemTitle: data.itemTitle ?? 'Item',
          itemUrl: data.itemUrl ?? null,
          status: data.status ?? 'pending',
          endorserName: data.endorserName ?? null,
          disclaimer: data.disclaimer ?? '',
        });
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load endorsement form'))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!endorserName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/endorse/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endorserName, relation, note }),
      });
      const data = (await res.json()) as { trustLabel?: string; message?: string };
      if (!res.ok) throw new Error(data.message ?? 'Could not submit endorsement');
      setDoneLabel(data.trustLabel ?? `Endorsed by ${endorserName}, identity not verified`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ backgroundColor: DESIGN_TOKENS.bg, color: DESIGN_TOKENS.text }}
    >
      <div className="max-w-md w-full hairline-card rounded-2xl p-6 space-y-4">
        <div className="text-[11px] font-mono-data uppercase tracking-wider text-[var(--signal)]">
          SignalFolio · One-Time Endorsement Request
        </div>

        {loading && <p className="text-xs text-[var(--text-muted)]">Loading endorsement details...</p>}
        {error && !loading && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {info && !doneLabel && info.status !== 'endorsed' && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
            <div>
              <h1 className="text-lg font-semibold">{info.candidateName}</h1>
              <p className="text-[var(--text-muted)] mt-0.5">
                Requested confirmation for: <strong className="text-[var(--text)]">{info.itemTitle}</strong>
              </p>
              {info.itemUrl && (
                <a
                  href={info.itemUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--cool)] hover:underline break-all"
                >
                  {info.itemUrl}
                </a>
              )}
            </div>

            <label className="block space-y-1">
              <span className="text-[var(--text-muted)]">Your full name (required)</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={endorserName}
                onChange={(e) => setEndorserName(e.target.value)}
                placeholder="e.g. Dr. Elena Chen"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[var(--text-muted)]">How you know this work (optional)</span>
              <input
                type="text"
                maxLength={80}
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="e.g. Faculty Advisor, Hackathon Judge"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[var(--text-muted)]">Brief note (optional)</span>
              <textarea
                rows={3}
                maxLength={400}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Plain text confirmation..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5"
              />
            </label>

            <p className="text-[11px] text-[var(--text-muted)]">{info.disclaimer}</p>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg font-semibold text-xs"
              style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
            >
              {submitting ? 'Submitting...' : 'Confirm endorsement'}
            </button>
          </form>
        )}

        {(doneLabel || info?.status === 'endorsed') && (
          <div className="rounded-xl border border-[var(--signal)]/40 bg-[var(--signal)]/10 p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[var(--signal)]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Endorsement recorded</span>
            </div>
            <p className="text-[var(--text)]">
              {doneLabel ?? `Endorsed by ${info?.endorserName ?? 'Endorser'}, identity not verified`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
