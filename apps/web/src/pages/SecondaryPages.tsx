import { useState } from 'react';
import { Download, ExternalLink, FolderKanban, Plus, ShieldCheck } from 'lucide-react';
import { EmptyState, useToast } from '@signalfolio/ui';
import { BillingDomainsPanel } from '../components/BillingDomainsPanel.js';
import { TailoredViewSection } from '../components/TailoredViewSection.js';
import type { AuthUser, NavDestination, OverviewPayload, PortfolioRow } from '../types.js';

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
  const [templateKey, setTemplateKey] = useState<'cinematic' | 'constellation' | 'path' | 'gallery'>('cinematic');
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
        body: JSON.stringify({ title, subdomain, templateKey }),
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
          <select
            aria-label="Template for new portfolio"
            value={templateKey}
            onChange={(e) =>
              setTemplateKey(
                e.target.value as 'cinematic' | 'constellation' | 'path' | 'gallery',
              )
            }
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
          >
            <option value="cinematic">Cinematic (Flagship)</option>
            <option value="constellation">Constellation (3D)</option>
            <option value="path">Path (3D)</option>
            <option value="gallery">Gallery (3D Pro)</option>
          </select>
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
              {p.unpublishReason && (
                <div
                  role="status"
                  className="rounded-lg border border-[var(--warn)]/40 bg-[var(--warn)]/10 px-3 py-2 text-xs text-[var(--warn)]"
                >
                  <strong>Moderation note:</strong> {p.unpublishReason}
                </div>
              )}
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

export function SettingsPage({
  user,
  portfolios = [],
  onPlanChanged,
  onAccountDeleted,
}: {
  user: AuthUser;
  portfolios?: PortfolioRow[];
  onPlanChanged?: () => void;
  onAccountDeleted?: () => void;
}) {
  const { pushToast } = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [displayName, setDisplayName] = useState(user.name);
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);
  const [sendingEmailStub, setSendingEmailStub] = useState(false);
  const [devConfirmUrl, setDevConfirmUrl] = useState<string | null>(null);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch('/api/account/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name: displayName }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Could not update profile');
      pushToast({ title: 'Account profile saved', tone: 'ok' });
      onPlanChanged?.();
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      pushToast({ title: 'Passwords do not match', tone: 'warn' });
      return;
    }
    setChangingPw(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Could not change password');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushToast({ title: 'Password updated', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Password change failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setChangingPw(false);
    }
  }

  async function handleRequestEmailStub() {
    setSendingEmailStub(true);
    setDevConfirmUrl(null);
    try {
      const res = await fetch('/api/auth/request-email-confirm-stub', {
        method: 'POST',
        credentials: 'include',
      });
      const json = (await res.json()) as { message?: string; devConfirmUrl?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Failed');
      if (json.devConfirmUrl) setDevConfirmUrl(json.devConfirmUrl);
      pushToast({
        title: 'Confirmation link generated',
        description: 'Link printed to the API dev console.',
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Stub request failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setSendingEmailStub(false);
    }
  }

  async function handleConfirmEmailStub(url: string) {
    try {
      const token = new URL(url).searchParams.get('confirm_email_token') ?? '';
      const res = await fetch('/api/auth/confirm-email-stub', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ token }),
      });
      if (!res.ok) throw new Error('Failed to confirm');
      setDevConfirmUrl(null);
      pushToast({ title: 'Email address confirmed', tone: 'ok' });
      onPlanChanged?.();
    } catch (err) {
      pushToast({
        title: 'Confirmation failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    }
  }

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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono-data">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text)]/75">Email</div>
            <div className="mt-1 truncate">{user.email}</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text)]/75">Handle</div>
            <div className="mt-1">@{user.handle}</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text)]/75">Plan</div>
            <div className="mt-1 uppercase">{user.plan}</div>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="text-[var(--text)]/75">Email status</div>
            <div className="mt-1 text-[var(--text)]">
              {user.emailConfirmed ? 'Confirmed' : 'Not confirmed yet'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-[var(--border)]">
          <form onSubmit={handleSaveProfile} className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium">Account profile</h2>
              {!user.emailConfirmed && (
                <button
                  type="button"
                  disabled={sendingEmailStub}
                  onClick={() => void handleRequestEmailStub()}
                  className="text-[11px] font-mono-data text-[var(--signal)] hover:underline disabled:opacity-50"
                >
                  {sendingEmailStub ? 'Generating...' : 'Send confirmation link'}
                </button>
              )}
            </div>
            {devConfirmUrl && (
              <div className="rounded-lg border border-[var(--signal)]/40 bg-[var(--surface-1)] p-2.5 text-xs space-y-1">
                <p className="text-[var(--text-muted)]">Confirmation link printed to local server console.</p>
                <button
                  type="button"
                  onClick={() => void handleConfirmEmailStub(devConfirmUrl)}
                  className="font-mono-data text-[11px] text-[var(--signal)] underline"
                >
                  Confirm email address →
                </button>
              </div>
            )}
            <label className="block text-xs text-[var(--text-muted)]">
              Display name
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--signal)]"
              />
            </label>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold"
              style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
            >
              {savingProfile ? 'Saving...' : 'Save profile'}
            </button>
          </form>

          <form onSubmit={handleChangePassword} className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-4 space-y-3">
            <h2 className="text-sm font-medium">Change password</h2>
            {user.isDemo ? (
              <p className="text-xs text-[var(--text-muted)]">
                The shared Demo workspace password is fixed so evaluators can sign in reliably.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current"
                    aria-label="Current password"
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New (8+ chars)"
                    aria-label="New password"
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new"
                    aria-label="Confirm new password"
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[var(--signal)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={changingPw}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs font-medium hover:border-[var(--signal)]"
                >
                  {changingPw ? 'Updating...' : 'Update password'}
                </button>
              </>
            )}
          </form>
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

      <BillingDomainsPanel portfolios={portfolios} onPlanChanged={onPlanChanged} />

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
              className="px-3.5 py-1.5 rounded-lg bg-[var(--danger)] text-[#080A0E] text-xs font-semibold"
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
