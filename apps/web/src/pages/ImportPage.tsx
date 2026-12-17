import { useCallback, useEffect, useRef, useState } from 'react';
import type { CareerProfileDoc, ProjectItem, SkillItem } from '@signalfolio/schema';
import { DESIGN_TOKENS, SourceChip, useToast } from '@signalfolio/ui';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  GitBranch,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ResumeDropZone, type DropZoneError } from '../components/ResumeDropZone.js';
import { PortraitUploadPanel } from '../components/PortraitUploadPanel.js';
import { ProfileMergeDiffModal } from '../components/ProfileMergeDiffModal.js';
import { useChannel } from '../lib/realtime.js';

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
  detectedRole?: string;
  recommendedTemplate?: string;
}

type WizardStage =
  | 'idle'
  | 'uploading'
  | 'reading'
  | 'understanding'
  | 'checking'
  | 'building'
  | 'review'
  | 'scanned';

interface WizardCheckpoint {
  documentId: string;
  filename: string;
  draftDoc?: CareerProfileDoc;
}

const WIZARD_STORAGE_KEY = 'sf_resume_wizard_checkpoint_v1';

const STAGE_STEPS: Array<{ id: WizardStage; label: string; detail: string }> = [
  { id: 'uploading', label: '1. Uploading', detail: 'Validating signature, size & page limits' },
  { id: 'reading', label: '2. Reading', detail: 'Extracting layout, columns & tables locally' },
  { id: 'understanding', label: '3. Understanding', detail: 'Structuring entities & date spans' },
  { id: 'checking', label: '4. Checking', detail: 'Validating schema & confidence flags' },
  { id: 'building', label: '5. Building', detail: 'Choosing 3D template & writing grounded copy' },
];

interface ImportPageProps {
  userId?: string;
  pendingFile?: File | null;
  pendingText?: string | null;
  onConsumedPending?: () => void;
  onConfirmed: () => void;
  onPortfolioBuilt?: (portfolioId: string, info?: { templateKey: string; detectedRole: string }) => void;
  onGoManual: () => void;
}

function swapItems<T>(arr: T[], idx: number, dir: -1 | 1): T[] {
  const target = idx + dir;
  if (target < 0 || target >= arr.length) return arr;
  const copy = [...arr];
  const a = copy[idx]!;
  copy[idx] = copy[target]!;
  copy[target] = a;
  return copy;
}

function readCheckpoint(): WizardCheckpoint | null {
  try {
    const raw = localStorage.getItem(WIZARD_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WizardCheckpoint;
  } catch {
    return null;
  }
}

function writeCheckpoint(cp: WizardCheckpoint | null) {
  try {
    if (!cp) localStorage.removeItem(WIZARD_STORAGE_KEY);
    else localStorage.setItem(WIZARD_STORAGE_KEY, JSON.stringify(cp));
  } catch {
    // ignore storage quota errors
  }
}

export function ImportPage({
  userId,
  pendingFile = null,
  pendingText = null,
  onConsumedPending,
  onConfirmed,
  onPortfolioBuilt,
  onGoManual,
}: ImportPageProps) {
  const { pushToast } = useToast();
  const [stage, setStage] = useState<WizardStage>('idle');
  const [progressPct, setProgressPct] = useState(0);
  const [activeFilename, setActiveFilename] = useState('');
  const [error, setError] = useState<DropZoneError | null>(null);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseResultPayload | null>(null);
  const [draftDoc, setDraftDoc] = useState<CareerProfileDoc | null>(null);
  const [activeSpan, setActiveSpan] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [mergeDiffOpen, setMergeDiffOpen] = useState(false);
  const [lastScannedFile, setLastScannedFile] = useState<File | null>(null);
  const [newSkillText, setNewSkillText] = useState('');

  // GitHub import state
  const [ghUser, setGhUser] = useState('jordan-vance-synth');
  const [ghLoading, setGhLoading] = useState(false);
  const [ghResult, setGhResult] = useState<{
    username: string;
    mode: 'live' | 'mock';
    projects: ProjectItem[];
    skills: SkillItem[];
  } | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const lastConsumedFileRef = useRef<File | null>(null);
  const lastConsumedTextRef = useRef<string | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const pollOnceForDoc = useCallback(
    async (docId: string, filename: string) => {
      try {
        const res = await fetch(`/api/import/${docId}/status`, { credentials: 'include' });
        if (!res.ok) {
          stopPolling();
          return;
        }
        const json = (await res.json()) as {
          documentId: string;
          filename: string;
          stage: WizardStage | 'failed' | 'cancelled' | 'completed';
          progressPct: number;
          error?: string | null;
          parseResult?: ParseResultPayload | null;
        };

        setProgressPct(json.progressPct);
        if (json.stage === 'review' && json.parseResult) {
          stopPolling();
          setDocumentId(docId);
          setParseResult(json.parseResult);
          const saved = readCheckpoint();
          const restoredDraft =
            saved?.documentId === docId && saved.draftDoc ? saved.draftDoc : json.parseResult.doc;
          setDraftDoc(restoredDraft);
          setActiveSpan(json.parseResult.fields[0]?.span ?? null);
          setStage('review');
          writeCheckpoint({ documentId: docId, filename, draftDoc: restoredDraft });
        } else if (json.stage === 'scanned') {
          stopPolling();
          setStage('scanned');
          setError({
            message:
              json.error ??
              'This PDF appears image-only with no selectable text layer.',
            nextStep: 'Run offline local OCR, paste text manually, or fill out your Career Profile.',
          });
        } else if (json.stage === 'failed') {
          stopPolling();
          setStage('idle');
          writeCheckpoint(null);
          setError({
            message: json.error ?? 'Failed to parse uploaded document.',
            nextStep: 'Verify the file is uncorrupted and unlocked, or paste resume text.',
          });
        } else if (json.stage === 'cancelled') {
          stopPolling();
          setStage('idle');
          writeCheckpoint(null);
        } else if (
          json.stage === 'reading' ||
          json.stage === 'understanding' ||
          json.stage === 'checking' ||
          json.stage === 'uploading'
        ) {
          setStage(json.stage);
        }
      } catch {
        // Transient hiccup; keep backup fallback running cleanly
      }
    },
    [stopPolling],
  );

  const sseRunning =
    Boolean(userId) &&
    (stage === 'uploading' ||
      stage === 'reading' ||
      stage === 'understanding' ||
      stage === 'checking');

  const { status: streamStatus } = useChannel(
    userId ? [`user:${userId}`] : [],
    (env) => {
      if (env.type !== 'parse.progress' || !documentId) return;
      if (env.data['documentId'] !== documentId) return;
      const pct = Number(env.data['progressPct'] ?? 0);
      const nextStage = String(env.data['stage'] ?? '');
      setProgressPct(pct);
      if (
        nextStage === 'reading' ||
        nextStage === 'understanding' ||
        nextStage === 'checking'
      ) {
        setStage(nextStage);
      } else if (nextStage === 'review' || nextStage === 'scanned' || nextStage === 'failed') {
        void pollOnceForDoc(documentId, activeFilename || 'resume');
      }
    },
    sseRunning,
  );

  const pollJobStatus = useCallback(
    (docId: string, filename: string) => {
      stopPolling();
      void pollOnceForDoc(docId, filename);
      // SSE drives instant updates; keep a relaxed 2200ms safety check if SSE is unavailable
      pollTimerRef.current = window.setInterval(() => {
        if (streamStatus === 'live') return;
        void pollOnceForDoc(docId, filename);
      }, 2200);
    },
    [pollOnceForDoc, stopPolling, streamStatus],
  );

  // Recover active import job or unsaved review draft across page reloads / tab close
  useEffect(() => {
    let mounted = true;
    async function restoreActive() {
      try {
        const res = await fetch('/api/import/active', { credentials: 'include' });
        if (!res.ok || !mounted) return;
        const json = (await res.json()) as {
          activeJob: {
            documentId: string;
            filename: string;
            stage: WizardStage | 'scanned' | 'review';
            progressPct: number;
            error?: string | null;
            parseResult?: ParseResultPayload | null;
          } | null;
        };
        const job = json.activeJob;
        if (!job || !mounted) return;

        setDocumentId(job.documentId);
        setActiveFilename(job.filename || 'resume');
        setProgressPct(job.progressPct);

        if (job.stage === 'review' && job.parseResult) {
          const saved = readCheckpoint();
          const draft =
            saved?.documentId === job.documentId && saved.draftDoc
              ? saved.draftDoc
              : job.parseResult.doc;
          setParseResult(job.parseResult);
          setDraftDoc(draft);
          setActiveSpan(job.parseResult.fields[0]?.span ?? null);
          setStage('review');
        } else if (job.stage === 'scanned') {
          setStage('scanned');
          setError({
            message: job.error ?? 'Scanned PDF detected.',
            nextStep: 'Paste text manually or open Career Profile.',
          });
        } else if (
          job.stage === 'uploading' ||
          job.stage === 'reading' ||
          job.stage === 'understanding' ||
          job.stage === 'checking'
        ) {
          setStage(job.stage);
          pollJobStatus(job.documentId, job.filename || 'resume');
        }
      } catch {
        // ignore restore errors cleanly
      }
    }
    void restoreActive();
    return () => {
      mounted = false;
      stopPolling();
    };
  }, [pollJobStatus, stopPolling]);

  // Persist unsaved edits in Review stage across tab close/refresh
  useEffect(() => {
    if (stage === 'review' && documentId && draftDoc) {
      writeCheckpoint({ documentId, filename: activeFilename, draftDoc });
    }
  }, [stage, documentId, activeFilename, draftDoc]);

  const startFileImport = useCallback(
    async (file: File, useOcr = false) => {
      setError(null);
      setActiveFilename(file.name);
      setLastScannedFile(file);
      setStage('uploading');
      setProgressPct(12);

      const form = new FormData();
      form.append('file', file);

      try {
        const res = await fetch(`/api/import/resume?async=true${useOcr ? '&ocr=true' : ''}`, {
          method: 'POST',
          credentials: 'include',
          signal: AbortSignal.timeout(30000),
          body: form,
        });

        const data = (await res.json()) as {
          error?: string;
          message?: string;
          nextStep?: string;
          documentId?: string;
          stage?: WizardStage;
          progressPct?: number;
        };

        if (!res.ok || !data.documentId) {
          setStage('idle');
          setError({
            message: data.message ?? data.error ?? 'Upload validation failed.',
            nextStep:
              data.nextStep ??
              'Try another PDF/DOCX file or switch to the Paste Text tab.',
          });
          return;
        }

        setDocumentId(data.documentId);
        writeCheckpoint({ documentId: data.documentId, filename: file.name });
        setStage(data.stage ?? 'reading');
        setProgressPct(data.progressPct ?? 20);
        pollJobStatus(data.documentId, file.name);
      } catch (err) {
        setStage('idle');
        setError({
          message: err instanceof Error ? err.message : 'Unable to upload file.',
          nextStep: 'Check file integrity or paste your resume text instead.',
        });
      }
    },
    [pollJobStatus],
  );

  const startTextImport = useCallback(
    async (text: string) => {
      setError(null);
      setActiveFilename('pasted-resume.txt');
      setStage('understanding');
      setProgressPct(55);

      try {
        const res = await fetch('/api/import/text', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({ text, async: true }),
        });
        const data = (await res.json()) as {
          error?: string;
          message?: string;
          nextStep?: string;
          documentId?: string;
        };
        if (!res.ok || !data.documentId) {
          setStage('idle');
          setError({
            message: data.message ?? 'Could not parse pasted text.',
            nextStep: data.nextStep ?? 'Paste at least 40 characters including your name and roles.',
          });
          return;
        }
        setDocumentId(data.documentId);
        writeCheckpoint({ documentId: data.documentId, filename: 'pasted-resume.txt' });
        pollJobStatus(data.documentId, 'pasted-resume.txt');
      } catch (err) {
        setStage('idle');
        setError({
          message: err instanceof Error ? err.message : 'Parse failed',
          nextStep: 'Try again or enter fields manually in Career Profile.',
        });
      }
    },
    [pollJobStatus],
  );

  // Automatically start handed-off pending upload from Landing / Overview
  useEffect(() => {
    if (pendingFile && pendingFile !== lastConsumedFileRef.current) {
      lastConsumedFileRef.current = pendingFile;
      onConsumedPending?.();
      void startFileImport(pendingFile);
    } else if (pendingText && pendingText !== lastConsumedTextRef.current) {
      lastConsumedTextRef.current = pendingText;
      onConsumedPending?.();
      void startTextImport(pendingText);
    }
  }, [pendingFile, pendingText, onConsumedPending, startFileImport, startTextImport]);

  async function handleCancel() {
    stopPolling();
    const idToCancel = documentId;
    setStage('idle');
    setProgressPct(0);
    setDocumentId(null);
    setParseResult(null);
    setDraftDoc(null);
    setError(null);
    writeCheckpoint(null);

    if (idToCancel) {
      await fetch(`/api/import/${idToCancel}/cancel`, {
        method: 'POST',
        credentials: 'include',
      }).catch(() => {});
    }
    pushToast({ title: 'Import cancelled', description: 'No changes saved.', tone: 'info' });
  }

  async function handleConfirmOnly() {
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
      writeCheckpoint(null);
      setStage('idle');
      setParseResult(null);
      setDraftDoc(null);
      pushToast({
        title: 'Saved to Career Profile',
        description: 'Raw upload removed after extraction.',
        tone: 'ok',
      });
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

  async function handleConfirmAndBuild() {
    if (!documentId || !draftDoc) return;
    setConfirming(true);
    setStage('building');
    setProgressPct(95);
    try {
      const res = await fetch(`/api/import/${documentId}/confirm-and-build`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ doc: draftDoc }),
      });
      const json = (await res.json()) as {
        portfolio?: { id: string };
        autoBuild?: { detectedRole: string; templateKey: string; reason: string };
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.portfolio) {
        throw new Error(json.message ?? json.error ?? 'Failed to build portfolio draft');
      }

      writeCheckpoint(null);
      setStage('idle');
      setParseResult(null);
      setDraftDoc(null);
      pushToast({
        title: `Portfolio built (${json.autoBuild?.templateKey ?? 'cinematic'} flagship)`,
        description: json.autoBuild?.reason,
        tone: 'ok',
      });
      if (onPortfolioBuilt) {
        onPortfolioBuilt(json.portfolio.id, json.autoBuild);
      } else {
        onConfirmed();
      }
    } catch (err) {
      setStage('review');
      pushToast({
        title: 'Auto-build failed',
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

  const isProcessing =
    stage === 'uploading' ||
    stage === 'reading' ||
    stage === 'understanding' ||
    stage === 'checking' ||
    stage === 'building';

  const lowConfidenceFields =
    parseResult?.fields.filter((f) => f.confidence < 0.75) ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="hairline-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono-data text-[10px] uppercase tracking-widest text-[var(--signal)]">
            Resume-to-Portfolio Wizard
          </p>
          <h1 className="text-xl font-semibold tracking-tight mt-0.5">
            Upload a resume, get a finished 3D portfolio
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Hybrid local extraction runs first. Nothing reaches your Career Profile until you review and confirm.
          </p>
        </div>
        <span className="font-mono-data text-[11px] px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--text-muted)]">
          PDF · DOCX · Paste Text · GitHub
        </span>
      </div>

      {/* Step 1: Drop Zone & Paste Text */}
      {stage === 'idle' && (
        <div className="hairline-card rounded-2xl p-6">
          <ResumeDropZone
            externalError={error}
            onClearError={() => setError(null)}
            onFileSelected={(f) => void startFileImport(f)}
            onTextSubmitted={(t) => void startTextImport(t)}
          />
        </div>
      )}

      {/* Step 2: Live Progress Screen (refresh-safe + cancellable) */}
      {isProcessing && (
        <div
          role="status"
          aria-live="polite"
          data-testid="wizard-progress"
          className="hairline-card rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-[var(--signal)] animate-spin motion-reduce:animate-none" />
              <div>
                <h2 className="text-base font-medium">
                  Processing {activeFilename || 'resume'}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Progress saves automatically if you refresh or close the tab.
                </p>
              </div>
            </div>

            {stage !== 'building' && (
              <button
                type="button"
                onClick={() => void handleCancel()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs text-[var(--text)] hover:border-[var(--danger)]"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          {/* Progress Track */}
          <div className="w-full h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div
              className="h-full transition-all duration-300 motion-reduce:transition-none"
              style={{ width: `${Math.max(8, progressPct)}%`, backgroundColor: DESIGN_TOKENS.signal }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {STAGE_STEPS.map((step, idx) => {
              const currentIdx = STAGE_STEPS.findIndex((s) => s.id === stage);
              const done = idx < currentIdx;
              const current = idx === currentIdx;
              return (
                <div
                  key={step.id}
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    current
                      ? 'border-[var(--signal)] bg-[var(--surface-2)]'
                      : done
                        ? 'border-[var(--ok)]/40 bg-[var(--surface-1)]'
                        : 'border-[var(--border)] bg-[var(--surface-1)] opacity-60'
                  }`}
                >
                  <div
                    className={`font-mono-data font-medium ${
                      current
                        ? 'text-[var(--signal)]'
                        : done
                          ? 'text-[var(--ok)]'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {step.label}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">{step.detail}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scanned PDF Recovery & Optional Local Offline OCR */}
      {stage === 'scanned' && (
        <div className="hairline-card rounded-2xl p-6 border-[var(--warn)]/40 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[var(--warn)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-medium">Scanned / image-only PDF detected</h2>
              <p className="text-xs text-[var(--text-muted)]">
                {error?.message ?? 'No selectable text layer was found in this PDF.'}
              </p>
              <p className="text-xs text-[var(--text)]/85">
                {error?.nextStep ??
                  'Try offline local OCR (uses local Tesseract WASM, zero external servers), paste text, or fill in Career Profile manually.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {lastScannedFile && (
              <button
                type="button"
                onClick={() => void startFileImport(lastScannedFile, true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--signal)]/60 text-xs text-[var(--signal)] hover:bg-[var(--surface-2)]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Run offline local OCR</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setStage('idle');
                setError(null);
              }}
              className="px-3.5 py-2 rounded-lg border border-[var(--border-strong)] text-xs"
            >
              Upload another file or paste text
            </button>
            <button
              type="button"
              onClick={() => {
                writeCheckpoint(null);
                onGoManual();
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold"
              style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
            >
              Enter details manually →
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Interactive Split-View Review Screen */}
      {stage === 'review' && parseResult && draftDoc && (
        <div className="space-y-4" data-testid="wizard-review">
          <div className="hairline-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Sparkles className="w-4 h-4 text-[var(--signal)]" />
                <span className="font-medium">
                  Review extracted fields before building. Nothing is saved yet.
                </span>
                {parseResult.recommendedTemplate && (
                  <span className="font-mono-data text-[10px] px-2 py-0.5 rounded-full border border-[var(--cool)]/40 text-[var(--cool)]">
                    Auto template: {parseResult.recommendedTemplate} ({parseResult.detectedRole ?? 'developer'})
                  </span>
                )}
              </div>
              {lowConfidenceFields.length > 0 && (
                <p className="text-[11px] text-[var(--warn)]">
                  {lowConfidenceFields.length} field{lowConfidenceFields.length > 1 ? 's' : ''} flagged low-confidence or missing — left blank rather than guessed.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCancel()}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs hover:bg-[var(--surface-2)]"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => setMergeDiffOpen(true)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs hover:border-[var(--signal)]"
              >
                Merge with existing (Diff)
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmOnly()}
                disabled={confirming}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs hover:border-[var(--signal)]"
              >
                Save to Profile only
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmAndBuild()}
                disabled={confirming}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold"
                style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
              >
                <Check className="w-3.5 h-3.5" />
                {confirming ? 'Building portfolio...' : 'Confirm & Build Portfolio →'}
              </button>
            </div>
          </div>

          {parseResult.warnings.length > 0 && (
            <div
              role="status"
              className="rounded-xl border border-[var(--warn)]/40 bg-[var(--warn)]/10 p-3 text-xs text-[var(--warn)] space-y-1"
            >
              {parseResult.warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Left Pane: Original Source Document with Span Highlight */}
            <div
              tabIndex={0}
              role="region"
              aria-label="Original extracted resume text"
              className="hairline-card rounded-2xl p-5 space-y-2 max-h-[640px] overflow-y-auto focus:outline-none focus:ring-2 focus:ring-[var(--signal)]"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-data text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  Original Extracted Text ({activeFilename || 'document'})
                </span>
                <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                  Hover/focus right fields to locate source
                </span>
              </div>
              <pre className="whitespace-pre-wrap font-mono-data text-xs leading-relaxed text-[var(--text)]">
                {renderHighlightedText(parseResult.rawText, activeSpan)}
              </pre>
            </div>

            {/* Right Pane: Editable Fields + Add / Remove / Reorder */}
            <div className="hairline-card rounded-2xl p-5 space-y-5 max-h-[640px] overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="font-mono-data text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  Extracted Fields ({parseResult.fields.length} spans)
                </span>
                <SourceChip source="imported" />
              </div>

              {/* Basics */}
              <div
                onMouseEnter={() => setActiveSpan(draftDoc.basics.provenance[0]?.span ?? null)}
                className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text)]">Identity &amp; Contact</span>
                  {!draftDoc.basics.email ? (
                    <span className="font-mono-data text-[10px] text-[var(--warn)]">
                      Low confidence: email missing
                    </span>
                  ) : (
                    <span className="font-mono-data text-[10px] text-[var(--ok)]">
                      Email syntax checked
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-mono-data text-[var(--text)]/75">Full name</span>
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
                    <span className="text-[10px] font-mono-data text-[var(--text)]/75">Email</span>
                    <input
                      type="email"
                      value={draftDoc.basics.email ?? ''}
                      onChange={(e) =>
                        setDraftDoc({
                          ...draftDoc,
                          basics: { ...draftDoc.basics, email: e.target.value },
                        })
                      }
                      placeholder="Missing — enter email"
                      className={`w-full rounded-lg border bg-[var(--surface-1)] px-3 py-1.5 text-xs font-mono-data ${
                        !draftDoc.basics.email
                          ? 'border-[var(--warn)]/60'
                          : 'border-[var(--border)]'
                      }`}
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] font-mono-data text-[var(--text)]/75">Headline</span>
                  <input
                    type="text"
                    value={draftDoc.basics.headline}
                    onChange={(e) =>
                      setDraftDoc({
                        ...draftDoc,
                        basics: { ...draftDoc.basics, headline: e.target.value },
                      })
                    }
                    placeholder="Role or specialty"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-mono-data text-[var(--text)]/75">Summary</span>
                  <textarea
                    rows={2}
                    value={draftDoc.basics.summary}
                    onChange={(e) =>
                      setDraftDoc({
                        ...draftDoc,
                        basics: { ...draftDoc.basics, summary: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs"
                  />
                </label>
              </div>

              {/* Optional Portrait Upload Step (EXIF-stripped) */}
              <PortraitUploadPanel
                compact
                portrait={draftDoc.basics.portrait}
                personName={draftDoc.basics.name || 'Candidate'}
                onChange={(nextPortrait) =>
                  setDraftDoc({
                    ...draftDoc,
                    basics: {
                      ...draftDoc.basics,
                      portrait: nextPortrait,
                    },
                  })
                }
              />

              {/* Experience (Edit, Add, Remove, Reorder) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text)]">
                    Experience ({draftDoc.experience.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftDoc({
                        ...draftDoc,
                        experience: [
                          ...draftDoc.experience,
                          {
                            id: `exp-manual-${Date.now()}`,
                            role: 'Role Title',
                            company: 'Company',
                            startDate: '',
                            current: false,
                            highlights: [],
                            provenance: [],
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-mono-data text-[var(--signal)] hover:underline"
                  >
                    <Plus className="w-3 h-3" /> Add role
                  </button>
                </div>

                {draftDoc.experience.map((exp, idx) => {
                  const conf = exp.provenance[0]?.confidence ?? 0.9;
                  const lowConf = conf < 0.75 || !exp.startDate;
                  return (
                    <div
                      key={exp.id}
                      onMouseEnter={() => setActiveSpan(exp.provenance[0]?.span ?? null)}
                      onFocus={() => setActiveSpan(exp.provenance[0]?.span ?? null)}
                      className={`rounded-xl border bg-[var(--surface-2)] p-3 space-y-2 ${
                        lowConf ? 'border-[var(--warn)]/50' : 'border-[var(--border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-data">
                        <span className={lowConf ? 'text-[var(--warn)]' : 'text-[var(--cool)]'}>
                          {lowConf
                            ? `Flagged (${Math.round(conf * 100)}% conf${!exp.startDate ? ', missing dates' : ''})`
                            : `${Math.round(conf * 100)}% confidence`}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            aria-label={`Move experience ${idx + 1} up`}
                            onClick={() =>
                              setDraftDoc({
                                ...draftDoc,
                                experience: swapItems(draftDoc.experience, idx, -1),
                              })
                            }
                            className="p-1 rounded border border-[var(--border)] disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draftDoc.experience.length - 1}
                            aria-label={`Move experience ${idx + 1} down`}
                            onClick={() =>
                              setDraftDoc({
                                ...draftDoc,
                                experience: swapItems(draftDoc.experience, idx, 1),
                              })
                            }
                            className="p-1 rounded border border-[var(--border)] disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove experience ${idx + 1}`}
                            onClick={() =>
                              setDraftDoc({
                                ...draftDoc,
                                experience: draftDoc.experience.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1 rounded border border-[var(--danger)]/40 text-[var(--danger)]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          aria-label={`Experience ${idx + 1} role`}
                          value={exp.role}
                          onChange={(e) => {
                            const next = [...draftDoc.experience];
                            next[idx] = { ...exp, role: e.target.value };
                            setDraftDoc({ ...draftDoc, experience: next });
                          }}
                          placeholder="Role"
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs"
                        />
                        <input
                          type="text"
                          aria-label={`Experience ${idx + 1} company`}
                          value={exp.company}
                          onChange={(e) => {
                            const next = [...draftDoc.experience];
                            next[idx] = { ...exp, company: e.target.value };
                            setDraftDoc({ ...draftDoc, experience: next });
                          }}
                          placeholder="Company"
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs"
                        />
                        <input
                          type="text"
                          aria-label={`Experience ${idx + 1} dates`}
                          value={exp.startDate}
                          onChange={(e) => {
                            const next = [...draftDoc.experience];
                            next[idx] = { ...exp, startDate: e.target.value };
                            setDraftDoc({ ...draftDoc, experience: next });
                          }}
                          placeholder="Start year (e.g. 2023)"
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs font-mono-data"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Projects (Edit, Add, Remove, Reorder) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text)]">
                    Projects ({draftDoc.projects.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftDoc({
                        ...draftDoc,
                        projects: [
                          ...draftDoc.projects,
                          {
                            id: `proj-manual-${Date.now()}`,
                            name: 'New Project',
                            tagline: '',
                            description: '',
                            techStack: [],
                            highlights: [],
                            media: [],
                            featured: true,
                            provenance: [],
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-mono-data text-[var(--signal)] hover:underline"
                  >
                    <Plus className="w-3 h-3" /> Add project
                  </button>
                </div>

                {draftDoc.projects.map((proj, idx) => (
                  <div
                    key={proj.id}
                    onMouseEnter={() => setActiveSpan(proj.provenance[0]?.span ?? null)}
                    onFocus={() => setActiveSpan(proj.provenance[0]?.span ?? null)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        aria-label={`Project ${idx + 1} name`}
                        value={proj.name}
                        onChange={(e) => {
                          const next = [...draftDoc.projects];
                          next[idx] = { ...proj, name: e.target.value };
                          setDraftDoc({ ...draftDoc, projects: next });
                        }}
                        className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 font-medium"
                      />
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          aria-label={`Move project ${idx + 1} up`}
                          onClick={() =>
                            setDraftDoc({
                              ...draftDoc,
                              projects: swapItems(draftDoc.projects, idx, -1),
                            })
                          }
                          className="p-1 rounded border border-[var(--border)] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftDoc.projects.length - 1}
                          aria-label={`Move project ${idx + 1} down`}
                          onClick={() =>
                            setDraftDoc({
                              ...draftDoc,
                              projects: swapItems(draftDoc.projects, idx, 1),
                            })
                          }
                          className="p-1 rounded border border-[var(--border)] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove project ${idx + 1}`}
                          onClick={() =>
                            setDraftDoc({
                              ...draftDoc,
                              projects: draftDoc.projects.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1 rounded border border-[var(--danger)]/40 text-[var(--danger)]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      aria-label={`Project ${idx + 1} tagline`}
                      value={proj.tagline}
                      onChange={(e) => {
                        const next = [...draftDoc.projects];
                        next[idx] = { ...proj, tagline: e.target.value, description: e.target.value };
                        setDraftDoc({ ...draftDoc, projects: next });
                      }}
                      placeholder="Short outcome or description"
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1 text-xs"
                    />
                  </div>
                ))}
              </div>

              {/* Education (Edit, Add, Remove) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--text)]">
                    Education ({draftDoc.education.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftDoc({
                        ...draftDoc,
                        education: [
                          ...draftDoc.education,
                          {
                            id: `edu-manual-${Date.now()}`,
                            degree: 'Degree',
                            institution: 'University',
                            highlights: [],
                            provenance: [],
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-mono-data text-[var(--signal)] hover:underline"
                  >
                    <Plus className="w-3 h-3" /> Add education
                  </button>
                </div>
                {draftDoc.education.map((edu, idx) => (
                  <div
                    key={edu.id}
                    onMouseEnter={() => setActiveSpan(edu.provenance[0]?.span ?? null)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5 flex flex-wrap items-center gap-2 text-xs"
                  >
                    <input
                      type="text"
                      aria-label={`Education ${idx + 1} degree`}
                      value={edu.degree}
                      onChange={(e) => {
                        const next = [...draftDoc.education];
                        next[idx] = { ...edu, degree: e.target.value };
                        setDraftDoc({ ...draftDoc, education: next });
                      }}
                      className="w-28 rounded border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1"
                    />
                    <input
                      type="text"
                      aria-label={`Education ${idx + 1} institution`}
                      value={edu.institution}
                      onChange={(e) => {
                        const next = [...draftDoc.education];
                        next[idx] = { ...edu, institution: e.target.value };
                        setDraftDoc({ ...draftDoc, education: next });
                      }}
                      className="flex-1 rounded border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1"
                    />
                    <button
                      type="button"
                      aria-label={`Remove education ${idx + 1}`}
                      onClick={() =>
                        setDraftDoc({
                          ...draftDoc,
                          education: draftDoc.education.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1 rounded border border-[var(--danger)]/40 text-[var(--danger)]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Skills Chips (Add / Remove) */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--text)]">
                  Skills ({draftDoc.skills.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {draftDoc.skills.map((sk, idx) => (
                    <span
                      key={sk.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] text-[11px] font-mono-data"
                    >
                      <span>{sk.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove skill ${sk.name}`}
                        onClick={() =>
                          setDraftDoc({
                            ...draftDoc,
                            skills: draftDoc.skills.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newSkillText}
                    onChange={(e) => setNewSkillText(e.target.value)}
                    placeholder="Add skill..."
                    className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newSkillText.trim();
                      if (!clean) return;
                      setDraftDoc({
                        ...draftDoc,
                        skills: [
                          ...draftDoc.skills,
                          {
                            id: `skill-manual-${Date.now()}`,
                            name: clean,
                            level: 'proficient',
                            evidenceIds: [],
                            provenance: [],
                          },
                        ],
                      });
                      setNewSkillText('');
                    }}
                    className="px-3 py-1 rounded-lg border border-[var(--border-strong)] text-xs hover:border-[var(--signal)]"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GitHub Read-Only Import */}
      {stage === 'idle' && (
        <section className="hairline-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-[var(--ok)]" />
              <h2 className="text-sm font-medium">GitHub Repository Import</h2>
            </div>
            <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
              Read-only · Automatically uses sample repositories when offline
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
                  onClick={() => void handleMergeGithub()}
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
      )}

      {documentId && draftDoc && (
        <ProfileMergeDiffModal
          open={mergeDiffOpen}
          documentId={documentId}
          incomingDoc={draftDoc}
          onClose={() => setMergeDiffOpen(false)}
          onMerged={() => {
            setMergeDiffOpen(false);
            writeCheckpoint(null);
            setStage('idle');
            setParseResult(null);
            setDraftDoc(null);
            onConfirmed();
          }}
        />
      )}
    </div>
  );
}
