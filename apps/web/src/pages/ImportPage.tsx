import { useState } from 'react';
import { type CareerProfileDoc, type ProjectItem, type SkillItem } from '@signalfolio/schema';
import {
  AlertTriangle,
  Check,
  FileUp,
  GitBranch,
  Loader2,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { SourceChip, useToast } from '@signalfolio/ui';

interface ParsedFieldConfidence {
  field: string;
  valuePreview: string;
  span: string;
  confidence: number;
}

interface ParseResultPayload {
  doc: CareerProfileDoc;
  fields: ParsedFieldConfidence[];
  warnings: string[];
  injectionFlagged: boolean;
  rawText: string;
}

interface ImportPageProps {
  onConfirmed: () => void;
  onGoManual: () => void;
}

export function ImportPage({ onConfirmed, onGoManual }: ImportPageProps) {
  const { pushToast } = useToast();
  const [stage, setStage] = useState<'idle' | 'reading' | 'structuring' | 'checking' | 'review' | 'scanned'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseResultPayload | null>(null);
  const [draftDoc, setDraftDoc] = useState<CareerProfileDoc | null>(null);
  const [activeSpan, setActiveSpan] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // GitHub import state
  const [ghUser, setGhUser] = useState('jordan-vance-synth');
  const [ghLoading, setGhLoading] = useState(false);
  const [ghResult, setGhResult] = useState<{
    username: string;
    mode: 'live' | 'mock';
    projects: ProjectItem[];
    skills: SkillItem[];
  } | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setStage('reading');

    const form = new FormData();
    form.append('file', file);

    try {
      await new Promise((r) => setTimeout(r, 150));
      setStage('structuring');
      const res = await fetch('/api/import/resume', {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(30000),
        body: form,
      });

      setStage('checking');
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        documentId?: string;
        parseResult?: ParseResultPayload;
      };

      if (res.status === 422 && data.error === 'scanned_pdf') {
        setStage('scanned');
        setError(data.message ?? 'This looks like a scanned document with no text layer.');
        return;
      }

      if (!res.ok || !data.parseResult || !data.documentId) {
        throw new Error(data.message ?? data.error ?? 'Import failed');
      }

      setDocumentId(data.documentId);
      setParseResult(data.parseResult);
      setDraftDoc(data.parseResult.doc);
      setActiveSpan(data.parseResult.fields[0]?.span ?? null);
      setStage('review');
    } catch (err) {
      setStage('idle');
      setError(err instanceof Error ? err.message : 'Unable to parse file');
    }
  }

  async function handleConfirm() {
    if (!documentId || !draftDoc) return;
    setConfirming(true);
    try {
      const res = await fetch(`/api/import/${documentId}/confirm`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ doc: draftDoc }),
      });
      if (!res.ok) throw new Error('Failed to confirm imported profile');
      pushToast({
        title: 'Resume merged into Career Profile',
        description: 'Raw upload deleted after extraction for privacy.',
        tone: 'ok',
      });
      setStage('idle');
      setParseResult(null);
      setDraftDoc(null);
      onConfirmed();
    } catch (err) {
      pushToast({
        title: 'Confirm failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setConfirming(false);
    }
  }

  async function handleGithubFetch(e: React.FormEvent) {
    e.preventDefault();
    setGhLoading(true);
    try {
      const res = await fetch('/api/import/github', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username: ghUser }),
      });
      if (!res.ok) throw new Error('GitHub import failed');
      const data = (await res.json()) as {
        username: string;
        mode: 'live' | 'mock';
        projects: ProjectItem[];
        skills: SkillItem[];
      };
      setGhResult(data);
    } catch (err) {
      pushToast({
        title: 'GitHub import error',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setGhLoading(false);
    }
  }

  async function handleMergeGithub() {
    if (!ghResult) return;
    try {
      const curRes = await fetch('/api/career-profile', { credentials: 'include' });
      const curJson = (await curRes.json()) as { careerProfile: { doc: CareerProfileDoc } };
      const existing = curJson.careerProfile.doc;
      const existingNames = new Set(existing.projects.map((p) => p.name.toLowerCase()));
      const mergedProjects = [
        ...existing.projects,
        ...ghResult.projects.filter((p) => !existingNames.has(p.name.toLowerCase())),
      ];
      const existingSkills = new Set(existing.skills.map((s) => s.name.toLowerCase()));
      const mergedSkills = [
        ...existing.skills,
        ...ghResult.skills.filter((s) => !existingSkills.has(s.name.toLowerCase())),
      ];
      const putRes = await fetch('/api/career-profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          doc: { ...existing, projects: mergedProjects, skills: mergedSkills },
          source: 'github',
        }),
      });
      if (!putRes.ok) throw new Error('Merge failed');
      pushToast({
        title: 'GitHub repositories merged',
        description: `Added evidence from @${ghResult.username} (${ghResult.mode} mode).`,
        tone: 'ok',
      });
      setGhResult(null);
      onConfirmed();
    } catch (err) {
      pushToast({
        title: 'Merge failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    }
  }

  function renderHighlightedText(rawText: string, highlight: string | null) {
    if (!highlight || highlight.length < 3) {
      return <span>{rawText}</span>;
    }
    const idx = rawText.indexOf(highlight);
    if (idx === -1) return <span>{rawText}</span>;
    return (
      <>
        <span>{rawText.slice(0, idx)}</span>
        <mark className="bg-[var(--signal)] text-[var(--signal-ink)] px-1 rounded">
          {highlight}
        </mark>
        <span>{rawText.slice(idx + highlight.length)}</span>
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div className="hairline-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Import Resume & Evidence</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Local text extraction runs first. Nothing reaches your Career Profile until you review and confirm.
          </p>
        </div>
        <span className="font-mono-data text-[11px] px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--text-muted)]">
          PDF · DOCX · TXT · JSON Resume · GitHub
        </span>
      </div>

      {/* Upload Dropzone */}
      {(stage === 'idle' || stage === 'reading' || stage === 'structuring' || stage === 'checking') && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f) void handleFile(f);
          }}
          className="hairline-card rounded-2xl p-10 text-center border-dashed border-2 border-[var(--border-strong)] hover:border-[var(--signal)] transition-colors space-y-4"
        >
          {stage === 'idle' ? (
            <>
              <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--signal)]">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div>
                <p className="text-base font-medium">Drop your resume (PDF, DOCX, TXT, or JSON)</p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  LinkedIn PDF exports work directly here without touching LinkedIn&apos;s API.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                <FileUp className="w-4 h-4" />
                <span>Choose file</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
              </label>
              {error && (
                <p className="text-xs text-[var(--danger)]" role="alert">
                  {error}
                </p>
              )}
            </>
          ) : (
            <div className="py-6 space-y-3">
              <Loader2 className="w-6 h-6 mx-auto animate-spin text-[var(--signal)]" />
              <div className="flex items-center justify-center gap-4 text-xs font-mono-data">
                <span className={stage === 'reading' ? 'text-[var(--signal)]' : 'text-[var(--ok)]'}>
                  1. Reading
                </span>
                <span className="text-[var(--text-muted)]">→</span>
                <span
                  className={
                    stage === 'structuring'
                      ? 'text-[var(--signal)]'
                      : stage === 'checking'
                        ? 'text-[var(--ok)]'
                        : 'text-[var(--text-muted)]'
                  }
                >
                  2. Structuring
                </span>
                <span className="text-[var(--text-muted)]">→</span>
                <span className={stage === 'checking' ? 'text-[var(--signal)]' : 'text-[var(--text-muted)]'}>
                  3. Checking
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Scanned PDF Fallback */}
      {stage === 'scanned' && (
        <div className="hairline-card rounded-2xl p-6 border-[var(--warn)]/40 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[var(--warn)] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-medium">Scanned document detected</h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">{error}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setStage('idle')}
              className="px-3.5 py-2 rounded-lg border border-[var(--border-strong)] text-xs"
            >
              Try another file
            </button>
            <button
              type="button"
              onClick={onGoManual}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold"
              style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
            >
              Enter details manually →
            </button>
          </div>
        </div>
      )}

      {/* Split-View Review Screen */}
      {stage === 'review' && parseResult && draftDoc && (
        <div className="space-y-4">
          <div className="hairline-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <Sparkles className="w-4 h-4 text-[var(--signal)]" />
              <span>
                Review extracted fields before saving. Hover any field to highlight its source span.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStage('idle');
                  setParseResult(null);
                  setDraftDoc(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs hover:bg-[var(--surface-2)]"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={confirming}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                <Check className="w-3.5 h-3.5" />
                {confirming ? 'Saving...' : 'Confirm & merge into Career Profile'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Left: Original Extracted Source Document */}
            <div className="hairline-card rounded-2xl p-5 space-y-2 max-h-[540px] overflow-y-auto">
              <div className="font-mono-data text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Source Document Text
              </div>
              <pre className="whitespace-pre-wrap font-mono-data text-xs leading-relaxed text-[var(--text)]">
                {renderHighlightedText(parseResult.rawText, activeSpan)}
              </pre>
            </div>

            {/* Right: Editable Extracted Fields with Confidence Flags */}
            <div className="hairline-card rounded-2xl p-5 space-y-4 max-h-[540px] overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="font-mono-data text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  Extracted Structure ({parseResult.fields.length} spans)
                </span>
                <SourceChip source="imported" />
              </div>

              <div
                onMouseEnter={() => setActiveSpan(draftDoc.basics.provenance[0]?.span ?? null)}
                className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-muted)]">Identity &amp; Contact</span>
                  <span className="font-mono-data text-[10px] text-[var(--ok)]">97% confidence</span>
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] font-mono-data text-[var(--text-muted)]">Full name</span>
                  <input
                    type="text"
                    value={draftDoc.basics.name}
                    onChange={(e) =>
                      setDraftDoc({
                        ...draftDoc,
                        basics: { ...draftDoc.basics, name: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-mono-data text-[var(--text-muted)]">Headline</span>
                  <input
                    type="text"
                    value={draftDoc.basics.headline}
                    onChange={(e) =>
                      setDraftDoc({
                        ...draftDoc,
                        basics: { ...draftDoc.basics, headline: e.target.value },
                      })
                    }
                    placeholder="Headline"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-mono-data text-[var(--text-muted)]">Email</span>
                  <input
                    type="email"
                    value={draftDoc.basics.email ?? ''}
                    onChange={(e) =>
                      setDraftDoc({
                        ...draftDoc,
                        basics: { ...draftDoc.basics, email: e.target.value },
                      })
                    }
                    placeholder="email@example.invalid"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs font-mono-data"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--text-muted)]">
                  Experience ({draftDoc.experience.length})
                </div>
                {draftDoc.experience.map((exp, idx) => (
                  <div
                    key={exp.id}
                    onMouseEnter={() => setActiveSpan(exp.provenance[0]?.span ?? null)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono-data">
                      <span className="text-[var(--cool)]">
                        {Math.round((exp.provenance[0]?.confidence ?? 0.9) * 100)}% confidence
                      </span>
                      <span>{exp.startDate}</span>
                    </div>
                    <input
                      type="text"
                      value={`${exp.role} — ${exp.company}`}
                      onChange={(e) => {
                        const [role, company] = e.target.value.split('—').map((s) => s.trim());
                        const next = [...draftDoc.experience];
                        next[idx] = {
                          ...exp,
                          role: role || exp.role,
                          company: company || exp.company,
                        };
                        setDraftDoc({ ...draftDoc, experience: next });
                      }}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--text-muted)]">
                  Projects ({draftDoc.projects.length}) & Skills ({draftDoc.skills.length})
                </div>
                {draftDoc.projects.map((proj) => (
                  <div
                    key={proj.id}
                    onMouseEnter={() => setActiveSpan(proj.provenance[0]?.span ?? null)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs"
                  >
                    <div className="font-medium">{proj.name}</div>
                    {proj.tagline && (
                      <div className="text-[var(--text-muted)] text-[11px]">{proj.tagline}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GitHub Read-Only Import */}
      <section className="hairline-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[var(--ok)]" />
            <h2 className="text-sm font-medium">GitHub Repository Import</h2>
          </div>
          <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
            Read-only · Mocked gracefully when offline or without OAuth token
          </span>
        </div>

        <form onSubmit={handleGithubFetch} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={ghUser}
            onChange={(e) => setGhUser(e.target.value)}
            placeholder="GitHub username (e.g. jordan-vance-synth)"
            className="flex-1 min-w-[220px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-mono-data focus:outline-none focus:border-[var(--signal)]"
          />
          <button
            type="submit"
            disabled={ghLoading}
            className="px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs font-medium hover:border-[var(--signal)]"
          >
            {ghLoading ? 'Fetching...' : 'Fetch repositories'}
          </button>
        </form>

        {ghResult && (
          <div className="space-y-3 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)]">
                Found {ghResult.projects.length} repos for @{ghResult.username} ({ghResult.mode} mode)
              </span>
              <button
                type="button"
                onClick={handleMergeGithub}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                Merge repos into Career Profile
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ghResult.projects.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{p.name}</span>
                    <SourceChip source="github" refLabel={p.repoUrl} />
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{p.tagline}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
