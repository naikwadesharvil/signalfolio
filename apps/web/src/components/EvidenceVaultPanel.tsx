import { useEffect, useState } from 'react';
import type { CareerProfileDoc, EvidenceItem } from '@signalfolio/schema';
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useToast } from '@signalfolio/ui';
import { TrustBadge } from './TrustBadge.js';

interface EvidenceVaultPanelProps {
  doc: CareerProfileDoc;
  onChange: (nextDoc: CareerProfileDoc) => void;
  onSavedOnServer: () => void;
}

export function EvidenceVaultPanel({ doc, onChange, onSavedOnServer }: EvidenceVaultPanelProps) {
  const { pushToast } = useToast();
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [endorseResult, setEndorseResult] = useState<{ evId: string; url: string } | null>(null);
  const [endorsements, setEndorsements] = useState<
    Array<{
      id: string;
      evidenceId: string;
      itemTitle: string;
      status: string;
      endorserName: string | null;
      endorsedAt: string | null;
    }>
  >([]);

  const evidenceList = doc.evidence ?? [];
  const brokenCount = evidenceList.filter((e) => e.checkStatus === 'broken').length;

  useEffect(() => {
    void fetch('/api/evidence/endorsements', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { endorsements: [] }))
      .then((d: { endorsements?: typeof endorsements }) => {
        if (d.endorsements) setEndorsements(d.endorsements);
      })
      .catch(() => {});
  }, []);

  function handleAddLink() {
    if (!linkTitle.trim() || !linkUrl.trim()) return;
    let normalized = linkUrl.trim();
    if (!/^https?:\/\//i.test(normalized)) normalized = `https://${normalized}`;
    const item: EvidenceItem = {
      id: `ev-${Date.now().toString(36)}`,
      kind: 'link',
      title: linkTitle.trim(),
      url: normalized,
      trustLevel: 0,
      checkStatus: 'unchecked',
      createdAt: new Date().toISOString(),
    };
    onChange({ ...doc, evidence: [...evidenceList, item] });
    setLinkTitle('');
    setLinkUrl('');
    pushToast({
      title: 'Link added (Trust 0: Self-reported)',
      description: 'Save profile changes, then run "Check URL" to verify reachability.',
      tone: 'ok',
    });
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', uploadTitle.trim() || file.name);
      const res = await fetch('/api/evidence/upload', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const payload = (await res.json()) as { evidence?: EvidenceItem; message?: string };
      if (!res.ok || !payload.evidence) {
        throw new Error(payload.message ?? 'Upload failed');
      }
      onChange({ ...doc, evidence: [...evidenceList, payload.evidence] });
      onSavedOnServer();
      setUploadTitle('');
      pushToast({
        title: 'Evidence attached (Trust 1)',
        description: 'EXIF metadata stripped cleanly; stored safely.',
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Upload rejected',
        description: err instanceof Error ? err.message : 'Invalid file',
        tone: 'danger',
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleCheckSingle(ev: EvidenceItem) {
    setCheckingId(ev.id);
    try {
      const res = await fetch(`/api/evidence/${ev.id}/check`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ url: ev.url }),
      });
      const data = (await res.json()) as {
        evidence?: EvidenceItem;
        check?: { ok: boolean; error?: string };
        message?: string;
      };
      if (!res.ok || !data.evidence) throw new Error(data.message ?? 'Save profile first, then check URL.');
      onChange({
        ...doc,
        evidence: evidenceList.map((item) => (item.id === ev.id ? data.evidence! : item)),
      });
      onSavedOnServer();
      pushToast({
        title: data.check?.ok ? `Checked (Trust ${data.evidence.trustLevel})` : 'Link unreachable',
        description: data.check?.ok ? data.evidence.sourceMeta || 'HTTP 200 OK' : data.check?.error,
        tone: data.check?.ok ? 'ok' : 'warn',
      });
    } catch (err) {
      pushToast({
        title: 'Check failed',
        description: err instanceof Error ? err.message : 'Save profile changes before running server check.',
        tone: 'danger',
      });
    } finally {
      setCheckingId(null);
    }
  }

  async function handleCheckAll() {
    setCheckingAll(true);
    try {
      const res = await fetch('/api/evidence/check-all', {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await res.json()) as {
        summary?: { checkedCount: number; brokenCount: number };
        evidence?: EvidenceItem[];
      };
      if (!res.ok || !data.evidence) throw new Error('Sweep failed');
      onChange({ ...doc, evidence: data.evidence });
      onSavedOnServer();
      pushToast({
        title: `Checked ${data.summary?.checkedCount ?? 0} link(s)`,
        description:
          data.summary && data.summary.brokenCount > 0
            ? `${data.summary.brokenCount} broken link(s) flagged.`
            : 'All checked links reachable.',
        tone: data.summary && data.summary.brokenCount > 0 ? 'warn' : 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Check all failed',
        description: err instanceof Error ? err.message : 'Unexpected error',
        tone: 'danger',
      });
    } finally {
      setCheckingAll(false);
    }
  }

  async function handleCreateEndorseLink(ev: EvidenceItem) {
    try {
      const res = await fetch(`/api/evidence/${ev.id}/endorse-link`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await res.json()) as { endorsePath?: string; message?: string };
      if (!res.ok || !data.endorsePath) {
        throw new Error(data.message ?? 'Save Career Profile first before generating an endorsement link.');
      }
      const fullUrl = `${window.location.origin}${data.endorsePath}`;
      setEndorseResult({ evId: ev.id, url: fullUrl });
      void navigator.clipboard?.writeText(fullUrl).catch(() => {});
      pushToast({
        title: 'One-time endorsement link created',
        description: 'Copied URL for endorser.',
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Cannot create endorsement link',
        description: err instanceof Error ? err.message : 'Save changes first',
        tone: 'danger',
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[var(--signal)]" />
            Evidence Vault &amp; Trust Levels
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            0 Self-reported · 1 Attached · 2 Link checked · 3 Source-confirmed · 4 Endorsed (identity not verified)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleCheckAll()}
          disabled={checkingAll || evidenceList.length === 0}
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:border-[var(--signal)] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checkingAll ? 'animate-spin' : ''}`} />
          Re-check all links
        </button>
      </div>

      {brokenCount > 0 && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {brokenCount} evidence link{brokenCount === 1 ? ' is' : 's are'} flagged broken. Update the URL and re-check.
          </span>
        </div>
      )}

      {/* Upload + Link Adder */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5 space-y-2 text-xs">
          <div className="font-medium flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-[var(--signal)]" /> Attach File (PNG, JPEG, WebP, PDF ≤ 5 MB)
          </div>
          <input
            type="text"
            placeholder="Artifact title (e.g. TreeHacks Certificate)"
            value={uploadTitle}
            onChange={(e) => setUploadTitle(e.target.value)}
            className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
          />
          <label className="block">
            <span className="sr-only">Choose evidence file</span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf"
              disabled={uploading}
              onChange={(e) => void handleFileUpload(e.target.files?.[0])}
              className="block w-full text-[11px] text-[var(--text-muted)] file:mr-2 file:py-1 file:px-2.5 file:rounded file:border file:border-[var(--border-strong)] file:bg-[var(--surface-1)] file:text-[var(--text)]"
            />
          </label>
          <p className="text-[10px] text-[var(--text-muted)]">
            EXIF/XMP metadata is stripped automatically. PDFs are stored sandboxed and never executed.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5 space-y-2 text-xs">
          <div className="font-medium flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[var(--cool)]" /> Add External Proof URL
          </div>
          <input
            type="text"
            placeholder="Title (e.g. GitHub Repo / Devpost / DOI)"
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
          />
          <div className="flex gap-1.5">
            <input
              type="url"
              placeholder="https://..."
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              className="flex-1 rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5"
            />
            <button
              type="button"
              onClick={handleAddLink}
              className="px-3 py-1.5 rounded font-semibold"
              style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
            >
              Add
            </button>
          </div>
        </div>
      </div>

      {/* Evidence List */}
      {evidenceList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--text-muted)]">
          No evidence attached yet. Attach certificates, PDFs, or links above, then bind them to activities.
        </div>
      ) : (
        <div className="space-y-2.5">
          {evidenceList.map((ev) => (
            <div
              key={ev.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {ev.thumbnailDataUrl && (
                  <img
                    src={ev.thumbnailDataUrl}
                    alt={`${ev.title} thumbnail`}
                    className="w-20 h-12 rounded border border-[var(--border)] object-cover shrink-0"
                  />
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm">{ev.title}</span>
                    <TrustBadge
                      level={ev.trustLevel}
                      endorsementName={ev.endorsement?.endorserName}
                      checkStatus={ev.checkStatus}
                    />
                  </div>
                  {ev.url && (
                    <div className="font-mono-data text-[11px] text-[var(--text-muted)] truncate flex items-center gap-1">
                      <a href={ev.url} target="_blank" rel="noopener noreferrer" className="hover:underline inline-flex items-center gap-1">
                        {ev.url} <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                  {(ev.checkedTitle || ev.sourceMeta) && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {ev.checkedTitle ? `Title: ${ev.checkedTitle}` : ev.sourceMeta}
                      {ev.lastCheckedAt ? ` · Checked ${new Date(ev.lastCheckedAt).toLocaleString()}` : ''}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {ev.kind === 'link' && (
                  <button
                    type="button"
                    onClick={() => void handleCheckSingle(ev)}
                    disabled={checkingId === ev.id}
                    className="px-2.5 py-1 rounded border border-[var(--border-strong)] hover:border-[var(--cool)] text-[11px]"
                  >
                    {checkingId === ev.id ? 'Checking...' : 'Check link'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCreateEndorseLink(ev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-strong)] hover:border-[var(--signal)] text-[11px]"
                >
                  <UserCheck className="w-3 h-3" /> Ask endorser
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${ev.title}`}
                  onClick={() =>
                    onChange({
                      ...doc,
                      evidence: evidenceList.filter((x) => x.id !== ev.id),
                    })
                  }
                  className="p-1.5 rounded border border-[var(--border)] text-[var(--danger)]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {endorseResult?.evId === ev.id && (
                <div className="w-full rounded-lg border border-[var(--signal)]/40 bg-[var(--surface-1)] p-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono-data break-all">{endorseResult.url}</span>
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard?.writeText(endorseResult.url)}
                    className="inline-flex items-center gap-1 text-[var(--signal)] shrink-0"
                  >
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {endorsements.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs space-y-1.5">
          <div className="font-medium text-[var(--text-muted)]">Recent endorsement requests</div>
          {endorsements.slice(0, 5).map((e) => (
            <div key={e.id} className="flex items-center justify-between text-[11px]">
              <span>
                {e.itemTitle} —{' '}
                {e.endorserName ? `Endorsed by ${e.endorserName} (identity not verified)` : 'Pending'}
              </span>
              <span className="font-mono-data text-[var(--text-muted)]">{e.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
