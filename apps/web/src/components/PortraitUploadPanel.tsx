import { useRef, useState } from 'react';
import type { PortraitData } from '@signalfolio/schema';
import { Camera, Crosshair, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { processPortraitFile } from '../lib/portrait-processor.js';

export function PortraitUploadPanel({
  portrait,
  personName,
  onChange,
  compact = false,
}: {
  portrait?: PortraitData;
  personName: string;
  onChange: (next: PortraitData | undefined) => void;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [focusX, setFocusX] = useState<number>(portrait?.focusX ?? 0.5);
  const [focusY, setFocusY] = useState<number>(portrait?.focusY ?? 0.35);
  const [contrast, setContrast] = useState<number>(1.35);
  const [altText, setAltText] = useState<string>(portrait?.alt ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runProcess(file: File, fx: number, fy: number, cBoost: number, alt: string) {
    setBusy(true);
    setError(null);
    try {
      const sampled = await processPortraitFile(file, {
        focusX: fx,
        focusY: fy,
        contrastBoost: cBoost,
        alt: alt || `${personName} monochrome portrait`,
      });
      onChange(sampled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process portrait image.');
    } finally {
      setBusy(false);
    }
  }

  function handleFilePicked(file: File | undefined) {
    if (!file) return;
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPreviewSrc(reader.result);
    };
    reader.readAsDataURL(file);
    void runProcess(file, focusX, focusY, contrast, altText);
  }

  return (
    <div className={`rounded-xl border border-[var(--border)] bg-[var(--surface-2)] ${compact ? 'p-4' : 'p-5'} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium">
            <Camera className="w-4 h-4 text-[var(--signal)]" />
            <span>Hero Portrait (Particle + Halftone Fallback)</span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
            <span>Processed locally in your browser · EXIF &amp; GPS metadata stripped automatically before saving.</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            data-testid="portrait-file-input"
            onChange={(e) => handleFilePicked(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            data-testid="portrait-upload-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-1)] text-xs hover:border-[var(--signal)]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            <span>{portrait ? 'Replace photo' : 'Upload photo'}</span>
          </button>
          {portrait && (
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                setPreviewSrc(null);
                onChange(undefined);
              }}
              data-testid="portrait-remove-btn"
              aria-label="Remove portrait photo"
              className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--danger)]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="text-xs text-[var(--danger)] rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2">
          {error}
        </div>
      )}

      {(previewSrc || portrait?.halftoneWebp) && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center pt-1">
          {/* Interactive focus picker */}
          {previewSrc ? (
            <div className="sm:col-span-4 space-y-1">
              <div className="text-[10px] font-mono-data text-[var(--text-muted)] flex items-center gap-1">
                <Crosshair className="w-3 h-3 text-[var(--signal)]" />
                Click photo to set crop focus
              </div>
              <button
                type="button"
                aria-label="Pick portrait focus point"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const fx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const fy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                  setFocusX(fx);
                  setFocusY(fy);
                  if (selectedFile) void runProcess(selectedFile, fx, fy, contrast, altText);
                }}
                className="relative w-full aspect-[4/5] rounded-lg overflow-hidden border border-[var(--border)] bg-[#050506] block"
              >
                <img
                  src={previewSrc}
                  alt="Original upload preview for focus selection"
                  className="w-full h-full object-cover grayscale"
                />
                <span
                  aria-hidden="true"
                  className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-[var(--signal)] bg-black/50 pointer-events-none"
                  style={{ left: `${focusX * 100}%`, top: `${focusY * 100}%` }}
                />
              </button>
            </div>
          ) : null}

          {/* Halftone + point count preview */}
          {portrait?.halftoneWebp && (
            <div className={`${previewSrc ? 'sm:col-span-4' : 'sm:col-span-5'} space-y-1`}>
              <div className="text-[10px] font-mono-data text-[var(--text-muted)]">
                Halftone fallback · {portrait.pointCount.toLocaleString()} points
              </div>
              <img
                src={portrait.halftoneWebp}
                alt={portrait.alt || `${personName} monochrome halftone portrait`}
                data-testid="portrait-halftone-preview"
                className="w-full aspect-[4/5] object-cover rounded-lg border border-[var(--border)] bg-[#050506]"
              />
            </div>
          )}

          {/* Alt & Contrast controls */}
          <div className={`${previewSrc ? 'sm:col-span-4' : 'sm:col-span-7'} space-y-2.5 text-xs`}>
            <label className="block space-y-1">
              <span className="text-[var(--text-muted)]">Alt description (accessibility)</span>
              <input
                type="text"
                value={altText}
                placeholder={`${personName} monochrome portrait`}
                onChange={(e) => {
                  const nextAlt = e.target.value;
                  setAltText(nextAlt);
                  if (portrait) onChange({ ...portrait, alt: nextAlt });
                }}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
              />
            </label>
            {selectedFile && (
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Contrast ({contrast.toFixed(2)})</span>
                <input
                  type="range"
                  min={1.0}
                  max={2.0}
                  step={0.05}
                  value={contrast}
                  onChange={(e) => {
                    const nextC = Number(e.target.value);
                    setContrast(nextC);
                    void runProcess(selectedFile, focusX, focusY, nextC, altText);
                  }}
                  className="w-full accent-[var(--signal)]"
                />
              </label>
            )}
          </div>
        </div>
      )}

      {!portrait && !previewSrc && (
        <p className="text-[11px] text-[var(--text-muted)]">
          Optional: upload a portrait to condense particles into your photo, or skip to form your name from particles instead.
        </p>
      )}
    </div>
  );
}
