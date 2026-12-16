import { useRef, useState } from 'react';
import { DESIGN_TOKENS } from '@signalfolio/ui';
import { AlertCircle, ClipboardType, FileUp, ShieldCheck, UploadCloud } from 'lucide-react';

export interface DropZoneError {
  message: string;
  nextStep?: string;
}

interface ResumeDropZoneProps {
  compact?: boolean;
  busy?: boolean;
  externalError?: DropZoneError | null;
  submitLabel?: string;
  onFileSelected: (file: File) => void;
  onTextSubmitted?: (text: string) => void;
  onClearError?: () => void;
}

const ACCEPTED_EXT = ['.pdf', '.docx', '.txt', '.md', '.json'];
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function validateClientFile(file: File): DropZoneError | null {
  const lower = file.name.toLowerCase();
  const okExt = ACCEPTED_EXT.some((ext) => lower.endsWith(ext));
  if (!okExt) {
    return {
      message: `Unsupported file type "${file.name}".`,
      nextStep: 'Upload a PDF or DOCX resume (TXT/JSON also supported), or switch to Paste Text.',
    };
  }
  if (file.size === 0) {
    return {
      message: `"${file.name}" is empty (0 bytes).`,
      nextStep: 'Select a complete PDF or DOCX file, or paste your resume text.',
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      message: `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB (limit is 10 MB).`,
      nextStep: 'Export a compressed PDF/DOCX or paste your resume text.',
    };
  }
  return null;
}

export function ResumeDropZone({
  compact = false,
  busy = false,
  externalError = null,
  submitLabel = 'Parse resume text',
  onFileSelected,
  onTextSubmitted,
  onClearError,
}: ResumeDropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [dragging, setDragging] = useState(false);
  const [clientError, setClientError] = useState<DropZoneError | null>(null);
  const [pastedText, setPastedText] = useState('');

  const activeError = clientError ?? externalError;

  function handleIncomingFile(file: File | undefined) {
    if (!file || busy) return;
    setClientError(null);
    onClearError?.();
    const err = validateClientFile(file);
    if (err) {
      setClientError(err);
      return;
    }
    onFileSelected(file);
  }

  function handlePasteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !onTextSubmitted) return;
    const trimmed = pastedText.trim();
    if (trimmed.replace(/\s+/g, '').length < 40) {
      setClientError({
        message: 'Pasted text is too short to extract a portfolio.',
        nextStep: 'Paste at least a few lines covering your name, experience, or projects.',
      });
      return;
    }
    setClientError(null);
    onClearError?.();
    onTextSubmitted(trimmed);
  }

  return (
    <div className="space-y-3">
      {onTextSubmitted && (
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('file');
                setClientError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md transition-colors ${
                mode === 'file'
                  ? 'bg-[var(--surface-1)] text-[var(--signal)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload PDF / DOCX</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('paste');
                setClientError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md transition-colors ${
                mode === 'paste'
                  ? 'bg-[var(--surface-1)] text-[var(--signal)] font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <ClipboardType className="w-3.5 h-3.5" />
              <span>Paste text</span>
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
            <span>Raw file deleted after parsing by default</span>
          </span>
        </div>
      )}

      {mode === 'file' ? (
        <div
          role="region"
          aria-label="Resume file drop zone"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!dragging) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleIncomingFile(e.dataTransfer.files[0]);
          }}
          className={`rounded-2xl border-2 border-dashed transition-colors text-center focus:outline-none focus:ring-2 focus:ring-[var(--signal)] ${
            compact ? 'p-5 space-y-3' : 'p-8 sm:p-10 space-y-4'
          } ${
            dragging
              ? 'border-[var(--signal)] bg-[var(--signal)]/5'
              : 'border-[var(--border-strong)] bg-[var(--surface-1)] hover:border-[var(--signal)]'
          }`}
        >
          <div className="w-11 h-11 mx-auto rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-[var(--signal)]">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div>
            <p className={compact ? 'text-sm font-medium' : 'text-base font-medium'}>
              Drop your resume (PDF or DOCX)
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Up to 10 MB and 15 pages. Multi-column, sidebar, table, and LinkedIn PDFs supported.
            </p>
          </div>
          <div>
            <label
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-transform active:scale-[0.98]"
              style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
            >
              <FileUp className="w-4 h-4" />
              <span>Choose file</span>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md,.json"
                disabled={busy}
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  handleIncomingFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {!onTextSubmitted && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Raw file deleted after parsing by default; only extracted fields are kept.
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={handlePasteSubmit} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
          <label className="block text-xs text-[var(--text-muted)]">
            Paste plain resume text (no upload stored)
            <textarea
              rows={compact ? 5 : 8}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste your name, summary, roles, projects, education, and skills..."
              className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs font-mono-data text-[var(--text)] focus:outline-none focus:border-[var(--signal)]"
            />
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-50"
              style={{ backgroundColor: DESIGN_TOKENS.signal, color: DESIGN_TOKENS.signalInk }}
            >
              {submitLabel}
            </button>
          </div>
        </form>
      )}

      {activeError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3.5 text-left text-xs space-y-1"
        >
          <div className="flex items-center gap-2 font-semibold text-[var(--danger)]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{activeError.message}</span>
          </div>
          {activeError.nextStep && (
            <p className="text-[var(--text)]/90 pl-6">Next step: {activeError.nextStep}</p>
          )}
        </div>
      )}
    </div>
  );
}
