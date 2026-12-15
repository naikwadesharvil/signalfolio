import { useState } from 'react';
import { Box, Download, ExternalLink, FolderKanban, Plus, ShieldCheck } from 'lucide-react';
import { EmptyState, useToast } from '@signalfolio/ui';
import { TailoredViewSection } from '../components/TailoredViewSection.js';
import type { AuthUser, NavDestination, OverviewPayload } from '../types.js';

export function PortfoliosPage({
  data,
  onCreated,
  onNavigate,
  onOpenEditor,
}: {
  data: OverviewPayload | null;
  onCreated: () => void;
  onNavigate: (dest: NavDestination) => void;
  onOpenEditor: (portfolioId: string) => void;
}) {
  const { pushToast } = useToast();
  const [title, setTitle] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [creating, setCreating] = useState(false);

  const portfolios = data?.portfolios ?? [];

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch('/api/portfolios', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ title, subdomain, templateKey: 'constellation' }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error ?? 'Could not create portfolio');
      }
      setTitle('');
      setSubdomain('');
      onCreated();
      pushToast({ title: 'Portfolio created', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Create failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="hairline-card rounded-2xl p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Portfolios</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Each portfolio pulls from your Career Profile while keeping its own scene, mode, and publish snapshot.
          </p>
        </div>
        <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Portfolio title"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
          />
          <input
            type="text"
            required
            pattern="[a-z0-9-]+"
            value={subdomain}
            onChange={(e) => setSubdomain(e.target.value.toLowerCase())}
            placeholder="subdomain"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-mono-data focus:outline-none focus:border-[var(--signal)]"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {creating ? 'Creating...' : 'Create'}
          </button>
        </form>
      </div>

      {portfolios.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="w-5 h-5" />}
          title="No portfolios yet"
          description="Create your first portfolio above or fill out your Career Profile first."
          action={
            <button
              type="button"
              onClick={() => onNavigate('career-profile')}
              className="text-xs text-[var(--signal)] hover:underline"
            >
              Edit Career Profile →
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {portfolios.map((p) => (
            <div key={p.id} className="hairline-card rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-medium">{p.title}</h2>
                  <p className="font-mono-data text-xs text-[var(--text-muted)] mt-0.5">
                    http://{p.subdomain}.localhost:5173
                  </p>
                </div>
                <span
                  className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border ${
                    p.status === 'published'
                      ? 'border-[var(--ok)]/40 text-[var(--ok)]'
                      : 'border-[var(--border)] text-[var(--text-muted)]'
                  }`}
                >
                  {p.status.toUpperCase()}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono-data text-[var(--text-muted)]">
                <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)]">
                  Scene: {p.draftDoc.templateKey}
                </span>
                <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)]">
                  Default: {p.draftDoc.defaultMode}
                </span>
                <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--border)]">
                  Palette: {p.draftDoc.palette}
                </span>
              </div>
              <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenEditor(p.id)}
                    className="px-3 py-1 rounded-md font-semibold"
                    style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                  >
                    Open editor
                  </button>
                  <a
                    href={`/api/portfolios/${p.id}/export/zip`}
                    download={`${p.subdomain}-static-site.zip`}
                    data-testid={`export-zip-${p.subdomain}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] hover:border-[var(--signal)]"
                  >
                    <Download className="w-3 h-3 text-[var(--signal)]" />
                    Static ZIP
                  </a>
                </div>
                {p.status === 'published' || p.status === 'has_changes' ? (
                  <a
                    href={`http://${p.subdomain}.localhost:5173`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--cool)] hover:underline"
                  >
                    <span>Live site</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                    <span>Draft</span>
                  </span>
                )}
              </div>
              <TailoredViewSection portfolioId={p.id} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TemplatesPage() {
  const templates = [
    {
      key: 'constellation',
      name: 'Constellation',
      intensity: 'Standard 3D',
      audience: 'Developers',
      summary: 'Skills become stars sized by project & repo evidence; hovering lights up linked work.',
    },
    {
      key: 'path',
      name: 'Path',
      intensity: 'Light 3D',
      audience: 'Students & Early Career',
      summary: 'Career timeline rendered as a continuous spatial route with milestone landmarks.',
    },
    {
      key: 'gallery',
      name: 'Gallery',
      intensity: 'Cinematic 3D',
      audience: 'Designers',
      summary: 'Projects staged as framed architectural obsidian rooms sized by measured impact.',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="hairline-card rounded-2xl p-6">
        <h1 className="text-xl font-semibold tracking-tight">3D Templates</h1>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          Curated procedural scenes built from your Career Profile. Every template ships with a semantic DOM mirror and 2D Recruiter mode.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {templates.map((tpl) => (
          <div key={tpl.key} className="hairline-card rounded-2xl p-5 space-y-3">
            <div className="h-32 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] flex items-center justify-center">
              <Box className="w-7 h-7 text-[var(--signal)]" />
            </div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium">{tpl.name}</h2>
              <span className="font-mono-data text-[10px] px-2 py-0.5 rounded border border-[var(--border)] text-[var(--text-muted)]">
                {tpl.intensity}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">{tpl.summary}</p>
            <div className="text-[11px] font-mono-data text-[var(--cool)]">Best for: {tpl.audience}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsPage({
  user,
  onAccountDeleted,
}: {
  user: AuthUser;
  onAccountDeleted?: () => void;
}) {
  const { pushToast } = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDeleteAccount() {
    setDeleting(true);
    try {
      const res = await fetch('/api/account', { method: 'DELETE', credentials: 'include' });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Could not delete account');
      pushToast({ title: 'Account deleted', tone: 'info' });
      onAccountDeleted?.();
    } catch (err) {
      pushToast({
        title: 'Deletion blocked',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'warn',
      });
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="hairline-card rounded-2xl p-6 space-y-4">
        <h1 className="text-xl font-semibold tracking-tight">Account & Data Portability</h1>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono-data">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text-muted)]">Email</div>
            <div className="mt-1">{user.email}</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text-muted)]">Handle</div>
            <div className="mt-1">@{user.handle}</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text-muted)]">Plan</div>
            <div className="mt-1 uppercase">{user.plan}</div>
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <ShieldCheck className="w-4 h-4 text-[var(--ok)]" />
            <span>Leave-any-time promise: full JSON Resume &amp; account archive exports are free.</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/career-profile/export/json"
              download="career-profile.json"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs hover:border-[var(--signal)]"
            >
              <Download className="w-3.5 h-3.5" />
              JSON Resume
            </a>
            <a
              href="/api/career-profile/export/docx"
              download="resume-ats.docx"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs hover:border-[var(--signal)]"
            >
              <Download className="w-3.5 h-3.5" />
              DOCX Resume
            </a>
            <a
              href="/api/career-profile/export/pdf"
              download="resume-ats.pdf"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs hover:border-[var(--signal)]"
            >
              <Download className="w-3.5 h-3.5" />
              ATS PDF
            </a>
            <a
              href="/api/account/export"
              download="signalfolio-account-export.json"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs hover:border-[var(--signal)]"
            >
              <Download className="w-3.5 h-3.5" />
              Full Account Archive
            </a>
          </div>
        </div>
      </div>

      <div className="hairline-card rounded-2xl p-6 space-y-3">
        <h2 className="text-sm font-medium">Privacy &amp; Data Handling</h2>
        <ul className="space-y-1.5 text-xs text-[var(--text-muted)] list-disc pl-4">
          <li>Resume PDFs/DOCX are extracted locally and raw uploads are deleted after confirmation.</li>
          <li>AI telemetry logs token/cost counts only — never raw prompt text.</li>
          <li>Published portfolios use zero third-party tracking cookies.</li>
        </ul>
      </div>

      <div className="hairline-card rounded-2xl p-6 border-[var(--danger)]/30 space-y-3">
        <h2 className="text-sm font-medium text-[var(--danger)]">Danger Zone</h2>
        <p className="text-xs text-[var(--text-muted)]">
          Deleting your account revokes all sessions and share links and purges stored files.
        </p>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-3.5 py-1.5 rounded-lg border border-[var(--danger)]/40 text-xs text-[var(--danger)] hover:bg-[var(--danger)]/10"
          >
            Delete account
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteAccount()}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--danger)] text-white text-xs font-semibold"
            >
              {deleting ? 'Deleting...' : 'Confirm permanent deletion'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
