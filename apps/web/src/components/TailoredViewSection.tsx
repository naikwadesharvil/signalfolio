import { useState } from 'react';
import { ArrowRight, Download, ExternalLink, Sparkles } from 'lucide-react';
import { useToast } from '@signalfolio/ui';

interface TailorDiffItem {
  id: string;
  name: string;
  beforeRank: number;
  afterRank: number;
  matchedTerms: string[];
}

export function TailoredViewSection({ portfolioId }: { portfolioId: string }) {
  const { pushToast } = useToast();
  const [open, setOpen] = useState(false);
  const [jobTitle, setJobTitle] = useState('Staff Postgres Security Engineer');
  const [company, setCompany] = useState('Boreal DB');
  const [jd, setJd] = useState(
    'Seeking an engineer experienced in PostgreSQL Row-Level Security, multi-tenant isolation, Drizzle ORM, TypeScript, and Vitest.',
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    sharePath: string;
    pdfPath: string;
    matchedKeywords: string[];
    projectDiff: TailorDiffItem[];
  } | null>(null);

  async function handleTailor(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/portfolios/${portfolioId}/tailored-views`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ jobTitle, company, jobDescription: jd }),
      });
      const json = (await res.json()) as {
        sharePath: string;
        pdfPath: string;
        selection: {
          matchedKeywords: string[];
          projectDiff: TailorDiffItem[];
        };
        message?: string;
      };
      if (!res.ok) throw new Error(json.message ?? 'Tailoring failed');
      setResult({
        sharePath: json.sharePath,
        pdfPath: json.pdfPath,
        matchedKeywords: json.selection.matchedKeywords,
        projectDiff: json.selection.projectDiff,
      });
      pushToast({ title: `Tailored view created for ${company}`, tone: 'ok' });
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'TimeoutError'
          ? 'Tailoring timed out after 25s — please try again.'
          : err instanceof Error
            ? err.message
            : 'Error';
      setErrorMsg(msg);
      pushToast({
        title: 'Tailoring error',
        description: msg,
        tone: 'danger',
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="pt-3 border-t border-[var(--border)] space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs text-[var(--cool)] hover:underline"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>{open ? 'Hide Job-Tailored View' : 'Tailor for a job description'}</span>
      </button>

      {open && (
        <form
          onSubmit={handleTailor}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5 space-y-2.5 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Target role title"
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
            />
            <input
              type="text"
              required
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Company"
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
            />
          </div>
          <textarea
            rows={3}
            required
            minLength={20}
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            placeholder="Paste job description — reorders existing evidence only, never invents."
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-3.5 py-1.5 rounded-lg font-semibold text-xs disabled:opacity-50"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            {loading ? 'Tailoring with active AI (reordering only)...' : 'Generate tailored Recruiter link & PDF'}
          </button>

          {errorMsg && (
            <div role="alert" className="rounded-lg border border-[var(--danger)]/40 bg-[var(--surface-1)] px-3 py-2 text-[11px] text-[var(--danger)]">
              {errorMsg}
            </div>
          )}

          {result && (
            <div className="pt-2 border-t border-[var(--border)] space-y-2">
              <div className="font-mono-data text-[10px] text-[var(--ok)]">
                REORDER DIFF (0 INVENTED ITEMS) · KEYWORDS: {result.matchedKeywords.join(', ')}
              </div>
              <ul className="space-y-1">
                {result.projectDiff.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between rounded bg-[var(--surface-1)] px-2.5 py-1.5"
                  >
                    <span className="font-medium">{item.name}</span>
                    <span className="font-mono-data text-[10px] text-[var(--text-muted)] flex items-center gap-1">
                      #{item.beforeRank} <ArrowRight className="w-3 h-3 text-[var(--signal)]" /> #
                      {item.afterRank}
                      {item.matchedTerms.length > 0 && ` (${item.matchedTerms.join(', ')})`}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={result.sharePath}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--signal)]/50 text-[var(--signal)]"
                >
                  Open tailored link <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={result.pdfPath}
                  download
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-strong)]"
                >
                  <Download className="w-3 h-3" /> Tailored ATS PDF
                </a>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
