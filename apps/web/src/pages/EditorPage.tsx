import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type {
  CameraMode,
  CareerProfileDoc,
  CinematicAccentPair,
  CinematicFontPair,
  CinematicHeroTreatment,
  DeliveryMode,
  DensitySetting,
  MotionIntensity,
  PalettePreset,
  PortfolioDoc,
  PortfolioSettings,
  SectionKind,
  TemplateKey,
  WorldKey,
} from '@signalfolio/schema';
import {
  CINEMATIC_ACCENT_PAIRS,
  CINEMATIC_FONT_PAIRS,
  renderPortfolioHtml,
  resolveCinematicConfig,
} from '@signalfolio/renderer';
import { PortfolioStage, type QualitySetting, type SceneData } from '@signalfolio/scenes';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  History,
  Laptop,
  Link2,
  Rocket,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  Redo2,
  Plus,
  X,
  AlertCircle,
} from 'lucide-react';
import { ErrorState, Skeleton, useToast } from '@signalfolio/ui';
import { ClaimsLedgerPanel } from '../components/ClaimsLedgerPanel.js';
import { HealthScorePanel } from '../components/HealthScorePanel.js';
import { LiveWorldEditor } from '../components/LiveWorldEditor.js';
import { ReviewFeedbackDrawer } from '../components/ReviewFeedbackDrawer.js';
import { VersionHistoryModal } from '../components/VersionHistoryModal.js';
import { useChannel } from '../lib/realtime.js';
import type { PortfolioRow } from '../types.js';

interface SnapshotRow {
  id: string;
  version: number;
  doc: PortfolioDoc;
  publishedAt: string;
}

interface PrepublishCheck {
  id: string;
  label: string;
  passed: boolean;
  blocking: boolean;
  detail: string;
}

interface ShareLinkRow {
  id: string;
  label: string;
  mode: string;
  tokenPreview: string;
  hasPassword: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
}

function RealQrCode({ value }: { value: string }) {
  const [dataUri, setDataUri] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toString(value, { type: 'svg', margin: 1, width: 112 })
      .then((svg) => {
        if (active) {
          setDataUri(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value]);

  if (!dataUri) {
    return (
      <div
        aria-label="Generating QR code"
        className="w-24 h-24 rounded-lg bg-white/90 shrink-0"
      />
    );
  }
  return (
    <img
      src={dataUri}
      width={96}
      height={96}
      alt="QR code for published portfolio"
      className="rounded-lg bg-white p-1 shrink-0"
    />
  );
}

interface EditorPageProps {
  portfolioId: string;
  userId?: string;
  careerProfile: CareerProfileDoc | null;
  careerProfileRevision?: number;
  onBack: () => void;
  onUpdated: () => void;
}

const PREVIEW_HOST_SRCDOC = `<!doctype html>
<html>
<head><meta charset="utf-8"><style>body{margin:0;background:#FAFAF7;font-family:sans-serif}</style></head>
<body>
<div id="mount">Loading preview...</div>
<script>
window.addEventListener('message', function(ev) {
  if (!ev.data || ev.data.type !== 'SF_PREVIEW_HTML') return;
  document.open();
  document.write(ev.data.html);
  document.close();
});
</script>
</body>
</html>`;

const ALL_SECTION_KINDS: Array<{ kind: SectionKind; title: string }> = [
  { kind: 'hero', title: 'Overview' },
  { kind: 'about', title: 'About' },
  { kind: 'projects', title: 'Selected Projects' },
  { kind: 'experience', title: 'Experience' },
  { kind: 'activities', title: 'Activities & Achievements' },
  { kind: 'skills', title: 'Skills & Evidence' },
  { kind: 'education', title: 'Education' },
  { kind: 'awards', title: 'Awards' },
  { kind: 'contact', title: 'Contact' },
];

export function EditorPage({
  portfolioId,
  userId,
  careerProfile,
  careerProfileRevision,
  onBack,
  onUpdated,
}: EditorPageProps) {
  const { pushToast } = useToast();
  const [liveCareerProfile, setLiveCareerProfile] = useState<CareerProfileDoc | null>(careerProfile);
  const [liveProfileRev, setLiveProfileRev] = useState<number | undefined>(careerProfileRevision);
  const [portfolio, setPortfolio] = useState<PortfolioRow | null>(null);
  const [doc, setDoc] = useState<PortfolioDoc | null>(null);
  const [settings, setSettings] = useState<PortfolioSettings>({
    qualityOverride: 'auto',
    enable3D: true,
  });
  const [history, setHistory] = useState<PortfolioDoc[]>([]);
  const [future, setFuture] = useState<PortfolioDoc[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [showSnapshots, setShowSnapshots] = useState(false);

  const [selectedSectionId, setSelectedSectionId] = useState<string>('sec-hero');
  const [inspectorTab, setInspectorTab] = useState<'content' | 'style' | 'scene' | 'seo' | 'claims' | 'health' | 'review'>('style');
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'phone'>('desktop');
  const [previewMode, setPreviewMode] = useState<DeliveryMode | 'world'>('recruiter');
  const [docViewMode, setDocViewMode] = useState<'draft' | 'live'>('draft');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    setLiveCareerProfile(careerProfile);
  }, [careerProfile]);
  useEffect(() => {
    setLiveProfileRev(careerProfileRevision);
  }, [careerProfileRevision]);

  useChannel(
    userId ? [`user:${userId}`] : [],
    (env) => {
      if (env.type !== 'profile.changed') return;
      fetch('/api/career-profile', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { careerProfile?: { doc: CareerProfileDoc; revision: number } } | null) => {
          if (json?.careerProfile) {
            setLiveCareerProfile(json.careerProfile.doc);
            setLiveProfileRev(json.careerProfile.revision);
          }
        })
        .catch(() => {});
    },
    Boolean(userId),
  );

  // Pre-publish checklist, publish success modal & share links
  const [prepublishModal, setPrepublishModal] = useState<{
    readyToPublish: boolean;
    checks: PrepublishCheck[];
  } | null>(null);
  const [publishSuccess, setPublishSuccess] = useState<{
    version: number;
    url: string;
  } | null>(null);
  const [shareLinksList, setShareLinksList] = useState<ShareLinkRow[]>([]);
  const [newShareLabel, setNewShareLabel] = useState('Hiring Team');
  const [newShareMode, setNewShareMode] = useState<DeliveryMode>('recruiter');
  const [newSharePassword, setNewSharePassword] = useState('');
  const [latestCreatedShareUrl, setLatestCreatedShareUrl] = useState<string | null>(null);
  const [subdomainDraft, setSubdomainDraft] = useState('');

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, sRes, slRes] = await Promise.all([
        fetch(`/api/portfolios/${portfolioId}`, { credentials: 'include' }),
        fetch(`/api/portfolios/${portfolioId}/snapshots`, { credentials: 'include' }),
        fetch(`/api/portfolios/${portfolioId}/share-links`, { credentials: 'include' }),
      ]);
      if (!pRes.ok) throw new Error(`Portfolio not found (${pRes.status})`);
      const pJson = (await pRes.json()) as { portfolio: PortfolioRow };
      const sJson = sRes.ok
        ? ((await sRes.json()) as { snapshots: SnapshotRow[] })
        : { snapshots: [] };
      const slJson = slRes.ok
        ? ((await slRes.json()) as { shareLinks: ShareLinkRow[] })
        : { shareLinks: [] };

      setPortfolio(pJson.portfolio);
      setSubdomainDraft(pJson.portfolio.subdomain);
      setDoc(pJson.portfolio.draftDoc);
      setSettings(pJson.portfolio.settings);
      setPreviewMode(pJson.portfolio.draftDoc.defaultMode);
      setSnapshots(sJson.snapshots);
      setShareLinksList(slJson.shareLinks);
      setHistory([]);
      setFuture([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load portfolio');
    } finally {
      setLoading(false);
    }
  }, [portfolioId]);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  const persistDraft = useCallback(
    async (nextDoc: PortfolioDoc, nextSettings: PortfolioSettings) => {
      setSaveState('saving');
      try {
        const res = await fetch(`/api/portfolios/${portfolioId}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ draftDoc: nextDoc, settings: nextSettings }),
        });
        if (!res.ok) throw new Error('Autosave failed');
        const json = (await res.json()) as { portfolio: PortfolioRow };
        setPortfolio(json.portfolio);
        setSaveState('saved');
        onUpdated();
      } catch {
        setSaveState('dirty');
      }
    },
    [portfolioId, onUpdated],
  );

  const applyDocChange = useCallback(
    (updater: (prev: PortfolioDoc) => PortfolioDoc) => {
      setDoc((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        setHistory((h) => [...h.slice(-24), prev]);
        setFuture([]);
        setSaveState('dirty');

        if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = setTimeout(() => {
          void persistDraft(next, settings);
        }, 550);

        return next;
      });
    },
    [persistDraft, settings],
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0 || !doc) return h;
      const previous = h[h.length - 1]!;
      setFuture((f) => [doc, ...f]);
      setDoc(previous);
      void persistDraft(previous, settings);
      return h.slice(0, -1);
    });
  }, [doc, persistDraft, settings]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0 || !doc) return f;
      const next = f[0]!;
      setHistory((h) => [...h, doc]);
      setDoc(next);
      void persistDraft(next, settings);
      return f.slice(1);
    });
  }, [doc, persistDraft, settings]);

  // Keyboard Ctrl+Z / Ctrl+Shift+Z
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Push live Recruiter preview HTML over postMessage with zero round-trip
  useEffect(() => {
    if (!doc || !careerProfile || previewMode !== 'recruiter') return;
    const html = renderPortfolioHtml({
      profile: careerProfile,
      portfolio: doc,
      canonicalUrl: `http://${portfolio?.subdomain ?? 'preview'}.localhost:5173`,
      mode: 'recruiter',
    });
    iframeRef.current?.contentWindow?.postMessage({ type: 'SF_PREVIEW_HTML', html }, '*');
  }, [doc, careerProfile, previewMode, portfolio?.subdomain]);

  const sceneData = useMemo<SceneData | null>(() => {
    if (!doc || !careerProfile) return null;
    const cin = resolveCinematicConfig(doc.cinematic);
    const accent = CINEMATIC_ACCENT_PAIRS[cin.accentPair];
    return {
      templateKey: doc.templateKey,
      palette: doc.palette,
      density: doc.density,
      motionIntensity: doc.motionIntensity,
      cameraMode: doc.cameraMode,
      name: careerProfile.basics.name,
      headline: careerProfile.basics.headline,
      portrait: careerProfile.basics.portrait ?? null,
      cinematic: {
        structColor: accent.struct,
        accentColor: accent.accent,
        heroTreatment: cin.heroTreatment,
      },
      projects: careerProfile.projects.map((p) => ({
        id: p.id,
        name: p.name,
        tagline: p.tagline,
        outcome: p.outcome,
        techStack: p.techStack,
      })),
      experience: careerProfile.experience.map((e) => ({
        id: e.id,
        role: e.role,
        company: e.company,
        startDate: e.startDate,
      })),
      skills: careerProfile.skills.map((s) => ({
        id: s.id,
        name: s.name,
        level: s.level,
        evidenceIds: s.evidenceIds,
      })),
    };
  }, [doc, careerProfile]);

  async function openPrepublishChecklist() {
    if (!doc) return;
    await persistDraft(doc, settings);
    const res = await fetch(`/api/portfolios/${portfolioId}/prepublish`, {
      credentials: 'include',
    });
    if (res.ok) {
      const data = (await res.json()) as {
        readyToPublish: boolean;
        checks: PrepublishCheck[];
      };
      setPrepublishModal(data);
    } else {
      await handlePublish();
    }
  }

  async function handlePublish() {
    if (!doc) return;
    setPublishing(true);
    try {
      await persistDraft(doc, settings);
      const res = await fetch(`/api/portfolios/${portfolioId}/publish`, {
        method: 'POST',
        credentials: 'include',
      });
      const json = (await res.json()) as {
        error?: string;
        message?: string;
        snapshot?: SnapshotRow;
      };
      if (!res.ok) {
        throw new Error(json.message ?? json.error ?? 'Publish failed');
      }
      setPrepublishModal(null);
      await loadPortfolio();
      onUpdated();
      const liveUrl = `http://${portfolio?.subdomain}.localhost:5173`;
      setPublishSuccess({ version: json.snapshot?.version ?? 1, url: liveUrl });
      pushToast({
        title: `Published snapshot v${json.snapshot?.version ?? ''}`,
        description: `Live at ${liveUrl}`,
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Publish blocked',
        description: err instanceof Error ? err.message : 'Unable to publish',
        tone: 'danger',
      });
    } finally {
      setPublishing(false);
    }
  }

  async function handleClaimSubdomain() {
    try {
      const res = await fetch(`/api/portfolios/${portfolioId}/subdomain`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ subdomain: subdomainDraft }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Could not update subdomain');
      await loadPortfolio();
      onUpdated();
      pushToast({ title: 'Subdomain updated', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Subdomain unavailable',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    }
  }

  async function handleCreateShareLink() {
    try {
      const res = await fetch(`/api/portfolios/${portfolioId}/share-links`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          label: newShareLabel,
          mode: newShareMode,
          password: newSharePassword.trim() || undefined,
          expiresInDays: 30,
        }),
      });
      if (!res.ok) throw new Error('Could not create share link');
      const json = (await res.json()) as { sharePath: string };
      setLatestCreatedShareUrl(`${window.location.origin}${json.sharePath}`);
      setNewSharePassword('');
      await loadPortfolio();
      pushToast({ title: 'Share link created', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Share link error',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    }
  }

  async function handleRevokeShareLink(linkId: string) {
    await fetch(`/api/share-links/${linkId}/revoke`, {
      method: 'POST',
      credentials: 'include',
    });
    await loadPortfolio();
    pushToast({ title: 'Share link revoked', tone: 'info' });
  }

  async function handleRollback(snapshotId: string) {
    try {
      const res = await fetch(`/api/portfolios/${portfolioId}/rollback/${snapshotId}`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Rollback failed');
      await loadPortfolio();
      onUpdated();
      pushToast({ title: 'Rolled back live snapshot', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Rollback failed',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Skeleton className="lg:col-span-3 h-[560px] rounded-xl" />
          <Skeleton className="lg:col-span-6 h-[560px] rounded-xl" />
          <Skeleton className="lg:col-span-3 h-[560px] rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !portfolio || !doc) {
    return (
      <ErrorState
        title="Editor unavailable"
        message={error ?? 'Could not load portfolio.'}
        onRetry={loadPortfolio}
      />
    );
  }

  const orderedSections = [...doc.sections].sort((a, b) => a.order - b.order);
  const selectedSection = orderedSections.find((s) => s.id === selectedSectionId) ?? orderedSections[0];
  const existingKinds = new Set(orderedSections.map((s) => s.kind));
  const addableKinds = ALL_SECTION_KINDS.filter((k) => !existingKinds.has(k.kind));

  const moveSection = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= orderedSections.length) return;
    applyDocChange((prev) => {
      const copy = [...orderedSections];
      const a = copy[idx]!;
      const b = copy[targetIdx]!;
      copy[idx] = b;
      copy[targetIdx] = a;
      return {
        ...prev,
        sections: copy.map((s, order) => ({ ...s, order })),
      };
    });
  };

  const frameWidth =
    device === 'phone' ? 'max-w-[390px]' : device === 'tablet' ? 'max-w-[768px]' : 'w-full';

  return (
    <div className="space-y-3">
      {/* Top Preview Controls Bar */}
      <div className="hairline-card rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Portfolios
          </button>
          <span className="text-[var(--border-strong)]">|</span>
          <span className="text-sm font-medium truncate max-w-[180px]">{doc.title}</span>
          <span
            className={`font-mono-data text-[10px] px-2 py-0.5 rounded-full border ${
              portfolio.status === 'published'
                ? 'border-[var(--ok)]/40 text-[var(--ok)]'
                : portfolio.status === 'has_changes'
                  ? 'border-[var(--warn)]/40 text-[var(--warn)]'
                  : 'border-[var(--border)] text-[var(--text-muted)]'
            }`}
          >
            {portfolio.status.replace('_', ' ').toUpperCase()}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Device switcher */}
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
            {[
              { id: 'desktop', icon: Laptop, label: 'Desktop' },
              { id: 'tablet', icon: Tablet, label: 'Tablet' },
              { id: 'phone', icon: Smartphone, label: 'Phone' },
            ].map((d) => {
              const Icon = d.icon;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDevice(d.id as 'desktop' | 'tablet' | 'phone')}
                  aria-label={d.label}
                  className={`p-1.5 rounded-md ${
                    device === d.id
                      ? 'bg-[var(--surface-1)] text-[var(--signal)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>

          {/* Preview mode switcher: Recruiter 2D | 3D Immersive | Live 3D World Editor */}
          <div className="inline-flex rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] p-0.5 text-[11px] font-mono-data">
            {(
              [
                ['recruiter', 'Recruiter 2D'],
                ['immersive', '3D Immersive'],
                ['world', 'Live 3D Editor'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setPreviewMode(m)}
                className={`px-2.5 py-1 rounded-md ${
                  previewMode === m
                    ? 'bg-[var(--signal)] text-[#09090B] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {snapshots.length > 0 && (
            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5 text-[11px] font-mono-data">
              {(['draft', 'live'] as const).map((dv) => (
                <button
                  key={dv}
                  type="button"
                  onClick={() => setDocViewMode(dv)}
                  className={`px-2 py-1 rounded-md capitalize ${
                    docViewMode === dv
                      ? 'bg-[var(--surface-1)] text-[var(--signal)] border border-[var(--border)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {dv === 'live' ? `Live v${snapshots[0]!.version}` : 'Draft'}
                </button>
              ))}
            </div>
          )}

          {/* Quality override */}
          <select
            aria-label="Editor 3D quality"
            value={settings.qualityOverride}
            onChange={(e) => {
              const nextSettings = {
                ...settings,
                qualityOverride: e.target.value as QualitySetting,
              };
              setSettings(nextSettings);
              void persistDraft(doc, nextSettings);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs font-mono-data"
          >
            <option value="auto">3D: Auto</option>
            <option value="high">3D: High</option>
            <option value="medium">3D: Medium</option>
            <option value="low">3D: Low</option>
          </select>
        </div>
      </div>

      {/* 3-Pane Editor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Structure (280px equivalent = 3 cols) */}
        <aside className="lg:col-span-3 hairline-card rounded-xl p-3 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="font-mono-data text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Structure
            </span>
            {addableKinds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const nextKind = addableKinds[0]!;
                  applyDocChange((prev) => ({
                    ...prev,
                    sections: [
                      ...prev.sections,
                      {
                        id: `sec-${nextKind.kind}`,
                        kind: nextKind.kind,
                        title: nextKind.title,
                        visible: true,
                        order: prev.sections.length,
                      },
                    ],
                  }));
                }}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--signal)] hover:underline"
              >
                <Plus className="w-3 h-3" /> Add section
              </button>
            )}
          </div>

          <ul className="space-y-1">
            {orderedSections.map((sec, idx) => {
              const selected = sec.id === selectedSection?.id;
              return (
                <li
                  key={sec.id}
                  className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 border text-xs ${
                    selected
                      ? 'bg-[var(--surface-2)] border-[var(--border-strong)] text-[var(--text)]'
                      : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-2)]/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSectionId(sec.id)}
                    className="flex-1 text-left truncate"
                  >
                    {sec.title}
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Move ${sec.title} up`}
                      onClick={() => moveSection(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 hover:text-[var(--text)] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${sec.title} down`}
                      onClick={() => moveSection(idx, 1)}
                      disabled={idx === orderedSections.length - 1}
                      className="p-1 hover:text-[var(--text)] disabled:opacity-30"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Toggle ${sec.title} visibility`}
                      onClick={() =>
                        applyDocChange((prev) => ({
                          ...prev,
                          sections: prev.sections.map((item) =>
                            item.id === sec.id ? { ...item, visible: !item.visible } : item,
                          ),
                        }))
                      }
                      className="p-1 hover:text-[var(--signal)]"
                    >
                      {sec.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Centre: Live Preview (6 cols) */}
        <div className="lg:col-span-6 flex justify-center">
          <div
            className={`${frameWidth} transition-all duration-200 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] overflow-hidden`}
          >
            {(() => {
              const activeDoc = docViewMode === 'live' && snapshots[0] ? snapshots[0].doc : doc;
              const profileForView = liveCareerProfile ?? careerProfile;
              const worldChoice =
                activeDoc.worldKey && activeDoc.worldKey !== 'none' ? activeDoc.worldKey : 'galaxy';

              if (previewMode === 'world' && profileForView) {
                return (
                  <LiveWorldEditor
                    profile={profileForView}
                    worldKey={worldChoice}
                    qualitySetting={settings.qualityOverride}
                    baseRevision={liveProfileRev}
                    onProfileCommitted={(updatedDoc, nextRev) => {
                      setLiveCareerProfile(updatedDoc);
                      setLiveProfileRev(nextRev);
                      onUpdated();
                    }}
                  />
                );
              }
              if (previewMode === 'recruiter') {
                return (
                  <iframe
                    ref={iframeRef}
                    title="Live Recruiter Preview"
                    srcDoc={PREVIEW_HOST_SRCDOC}
                    onLoad={() => {
                      if (!profileForView) return;
                      const html = renderPortfolioHtml({
                        profile: profileForView,
                        portfolio: activeDoc,
                        canonicalUrl: `http://${portfolio.subdomain}.localhost:5173`,
                        mode: 'recruiter',
                      });
                      iframeRef.current?.contentWindow?.postMessage(
                        { type: 'SF_PREVIEW_HTML', html },
                        '*',
                      );
                    }}
                    className="w-full h-[540px] bg-[#FAFAF7]"
                  />
                );
              }
              if (activeDoc.templateKey === 'cinematic' && profileForView) {
                return (
                  <iframe
                    key={`cin-${docViewMode}-${activeDoc.worldKey ?? 'galaxy'}-${activeDoc.cinematic?.accentPair ?? 'red-orange'}-${activeDoc.cinematic?.fontPair ?? 'syne-jakarta'}-${activeDoc.cinematic?.heroTreatment ?? 'photo-particles'}-${activeDoc.cinematic?.enableGame ?? true}-${activeDoc.cinematic?.enableMarquee ?? true}-${activeDoc.cinematic?.gamePhrase ?? ''}-${activeDoc.cinematic?.contactAccentWord ?? ''}`}
                    title="Live Cinematic Preview"
                    srcDoc={renderPortfolioHtml({
                      profile: profileForView,
                      portfolio: activeDoc,
                      canonicalUrl: `http://${portfolio.subdomain}.localhost:5173`,
                      mode: 'immersive',
                      cinematicScriptUrl: '/sf-scene/sf-cinematic.js',
                      gameScriptUrl: '/sf-scene/sf-game.js',
                      worldScriptUrl: '/sf-scene/worlds/sf-worlds.js',
                      fontBaseUrl: '/sf-fonts',
                    })}
                    className="w-full h-[540px] bg-[#050506]"
                  />
                );
              }
              return (
                <div className="p-4 space-y-4 h-[540px] overflow-y-auto bg-[#07080B]">
                  {sceneData && (
                    <PortfolioStage
                      data={sceneData}
                      qualitySetting={settings.qualityOverride}
                      height={340}
                    />
                  )}
                  {profileForView && (
                    <div className="space-y-2 border-t border-[var(--border)] pt-3">
                      <div className="text-lg font-semibold">{profileForView.basics.name}</div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {profileForView.basics.headline}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Right: Inspector (320px equivalent = 3 cols) */}
        <aside className="lg:col-span-3 hairline-card rounded-xl p-4 space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-2)] p-1 text-[10px] font-mono-data">
            {(['content', 'style', 'scene', 'seo', 'claims', 'health', 'review'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setInspectorTab(tab)}
                className={`py-1.5 px-1.5 rounded-md capitalize truncate ${
                  inspectorTab === tab
                    ? 'bg-[var(--surface-1)] text-[var(--signal)] border border-[var(--border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {inspectorTab === 'content' && (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Portfolio title</span>
                <input
                  type="text"
                  value={doc.title}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      title: e.target.value,
                      seo:
                        prev.seo.title === prev.title || !prev.seo.title
                          ? { ...prev.seo, title: e.target.value }
                          : prev.seo,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5"
                />
              </label>
              {selectedSection && (
                <label className="block space-y-1">
                  <span className="text-[var(--text-muted)]">
                    Section title ({selectedSection.kind})
                  </span>
                  <input
                    type="text"
                    value={selectedSection.title}
                    onChange={(e) =>
                      applyDocChange((prev) => ({
                        ...prev,
                        sections: prev.sections.map((s) =>
                          s.id === selectedSection.id ? { ...s, title: e.target.value } : s,
                        ),
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5"
                  />
                </label>
              )}
            </div>
          )}

          {inspectorTab === 'style' && (
            <div className="space-y-3 text-xs">
              <div className="space-y-1.5">
                <span className="text-[var(--text-muted)] block">Signal Palette</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['signal-lime', 'Signal Lime', '#C6F24E'],
                      ['electric-cool', 'Electric Cool', '#7C9CFF'],
                      ['amber-forge', 'Amber Forge', '#FFB454'],
                      ['crimson-pulse', 'Crimson Pulse', '#FF6B6B'],
                    ] as Array<[PalettePreset, string, string]>
                  ).map(([key, label, swatch]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyDocChange((prev) => ({ ...prev, palette: key }))}
                      className={`flex items-center gap-1.5 px-2 py-2 rounded-lg border text-left text-[11px] ${
                        doc.palette === key
                          ? 'border-[var(--signal)] bg-[var(--surface-2)]'
                          : 'border-[var(--border)]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: swatch }}
                      />
                      <span className="leading-tight">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Layout density</span>
                <select
                  value={doc.density}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      density: e.target.value as DensitySetting,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                >
                  <option value="compact">Compact</option>
                  <option value="balanced">Balanced</option>
                  <option value="spacious">Spacious</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Default visitor mode</span>
                <select
                  value={doc.defaultMode}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      defaultMode: e.target.value as DeliveryMode,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                >
                  <option value="recruiter">Recruiter mode (2D fast)</option>
                  <option value="immersive">Immersive mode (3D)</option>
                </select>
              </label>

              {doc.templateKey === 'cinematic' && (() => {
                const cin = resolveCinematicConfig(doc.cinematic);
                return (
                  <div className="pt-3 border-t border-[var(--border)] space-y-3">
                    <div className="font-mono-data text-[10px] uppercase tracking-wider text-[var(--signal)]">
                      Cinematic Typography &amp; Accents
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-[var(--text-muted)] block">Curated Accent Pair</span>
                      <div className="grid grid-cols-1 gap-1.5">
                        {(Object.keys(CINEMATIC_ACCENT_PAIRS) as CinematicAccentPair[]).map((k) => {
                          const pair = CINEMATIC_ACCENT_PAIRS[k];
                          const active = cin.accentPair === k;
                          return (
                            <button
                              key={k}
                              type="button"
                              onClick={() =>
                                applyDocChange((prev) => ({
                                  ...prev,
                                  cinematic: { ...resolveCinematicConfig(prev.cinematic), accentPair: k },
                                }))
                              }
                              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-left text-[11px] ${
                                active ? 'border-[var(--signal)] bg-[var(--surface-2)]' : 'border-[var(--border)]'
                              }`}
                            >
                              <span>{pair.label}</span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: pair.struct }} />
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: pair.accent }} />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[var(--text-muted)]">Display Font Pair</span>
                      <select
                        value={cin.fontPair}
                        onChange={(e) =>
                          applyDocChange((prev) => ({
                            ...prev,
                            cinematic: {
                              ...resolveCinematicConfig(prev.cinematic),
                              fontPair: e.target.value as CinematicFontPair,
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                      >
                        {(Object.keys(CINEMATIC_FONT_PAIRS) as CinematicFontPair[]).map((fk) => (
                          <option key={fk} value={fk}>
                            {CINEMATIC_FONT_PAIRS[fk].label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                );
              })()}
            </div>
          )}

          {inspectorTab === 'scene' && (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Curated Template</span>
                <select
                  value={doc.templateKey}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      templateKey: e.target.value as TemplateKey,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                >
                  <option value="cinematic">Cinematic (Flagship Particles &amp; Plates)</option>
                  <option value="constellation">Constellation (Skills &amp; Projects 3D)</option>
                  <option value="path">Path (Timeline Route 3D)</option>
                  <option value="gallery">Gallery (Framed Rooms 3D)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">3D World Explorer</span>
                <select
                  aria-label="3D World Explorer"
                  value={doc.worldKey ?? 'galaxy'}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      worldKey: e.target.value as WorldKey,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                >
                  <option value="galaxy">Skill Galaxy (Evidence-Weighted Graph)</option>
                  <option value="journey">Career Journey (Chronological Ribbon)</option>
                  <option value="hall">Achievement Hall (Exhibition Vault)</option>
                  <option value="campus">Campus (5 Spatial Districts)</option>
                  <option value="hub">World Hub (Multi-World Portals)</option>
                  <option value="none">Disabled (Hero &amp; Editorial Only)</option>
                </select>
              </label>

              <label className="flex items-center justify-between gap-2 cursor-pointer py-1">
                <span className="text-[var(--text)]">Show public &ldquo;N viewing&rdquo; badge</span>
                <input
                  type="checkbox"
                  checked={Boolean(doc.showLiveViewersBadge)}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      showLiveViewersBadge: e.target.checked,
                    }))
                  }
                  className="accent-[var(--signal)]"
                />
              </label>

              {doc.templateKey === 'cinematic' && (() => {
                const cin = resolveCinematicConfig(doc.cinematic);
                const updateCin = (patch: Partial<typeof cin>) =>
                  applyDocChange((prev) => ({
                    ...prev,
                    cinematic: { ...resolveCinematicConfig(prev.cinematic), ...patch },
                  }));
                return (
                  <div className="space-y-3 pt-2 border-t border-[var(--border)]">
                    <label className="block space-y-1">
                      <span className="text-[var(--text-muted)]">Hero visual treatment</span>
                      <select
                        value={cin.heroTreatment}
                        onChange={(e) =>
                          updateCin({ heroTreatment: e.target.value as CinematicHeroTreatment })
                        }
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                      >
                        <option value="photo-particles">Photo particles (falls back to name)</option>
                        <option value="name-particles">Kinetic name particles only</option>
                      </select>
                    </label>

                    <div className="space-y-1.5">
                      {[
                        ['enableLoader', 'Enable first-visit intro loader'] as const,
                        ['enableMarquee', 'Enable expertise marquee'] as const,
                        ['enableGame', 'Enable Play Breakout section'] as const,
                      ].map(([key, label]) => (
                        <label key={key} className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
                          <span className="text-[var(--text)]">{label}</span>
                          <input
                            type="checkbox"
                            checked={cin[key]}
                            onChange={(e) => updateCin({ [key]: e.target.checked })}
                            className="accent-[var(--signal)]"
                          />
                        </label>
                      ))}
                    </div>

                    {cin.enableGame && (
                      <label className="block space-y-1">
                        <span className="text-[var(--text-muted)]">Play phrase (max 24 chars)</span>
                        <input
                          type="text"
                          maxLength={24}
                          value={cin.gamePhrase}
                          onChange={(e) => updateCin({ gamePhrase: e.target.value.toUpperCase() })}
                          placeholder="Default: derived from name"
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono-data"
                        />
                      </label>
                    )}

                    <div className="space-y-1.5 pt-1 border-t border-[var(--border)]">
                      <span className="text-[var(--text-muted)] block">Contact stacked statement</span>
                      <input
                        type="text"
                        maxLength={60}
                        aria-label="Contact opening line"
                        value={cin.contactLine1}
                        onChange={(e) => updateCin({ contactLine1: e.target.value })}
                        placeholder="Let's build"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1"
                      />
                      <input
                        type="text"
                        maxLength={40}
                        aria-label="Contact italic accent word"
                        value={cin.contactAccentWord}
                        onChange={(e) => updateCin({ contactAccentWord: e.target.value })}
                        placeholder="something"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 italic"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        aria-label="Contact closing line"
                        value={cin.contactLine2}
                        onChange={(e) => updateCin({ contactLine2: e.target.value })}
                        placeholder="worth remembering."
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1"
                      />
                    </div>
                  </div>
                );
              })()}

              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Motion intensity</span>
                <select
                  value={doc.motionIntensity}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      motionIntensity: e.target.value as MotionIntensity,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                >
                  <option value="subtle">Subtle</option>
                  <option value="standard">Standard</option>
                  <option value="cinematic">Cinematic</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Camera behaviour</span>
                <select
                  value={doc.cameraMode}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      cameraMode: e.target.value as CameraMode,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                >
                  <option value="guided">Guided auto-orbit</option>
                  <option value="orbit">Free user orbit</option>
                  <option value="fixed">Fixed architectural angle</option>
                </select>
              </label>
            </div>
          )}

          {inspectorTab === 'seo' && (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">SEO Title</span>
                <input
                  type="text"
                  value={doc.seo.title}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      seo: { ...prev.seo, title: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[var(--text-muted)]">Meta Description</span>
                <textarea
                  rows={3}
                  value={doc.seo.description}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      seo: { ...prev.seo, description: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5"
                />
              </label>
              <div className="space-y-1.5">
                <span className="text-[var(--text-muted)] block">Subdomain</span>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={subdomainDraft}
                    onChange={(e) => setSubdomainDraft(e.target.value.toLowerCase())}
                    className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono-data"
                  />
                  <button
                    type="button"
                    onClick={() => void handleClaimSubdomain()}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] hover:border-[var(--signal)]"
                  >
                    Claim
                  </button>
                </div>
                <div className="font-mono-data text-[10px] text-[var(--text-muted)]">
                  http://{portfolio.subdomain}.localhost:5173
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border)] space-y-2">
                <div className="flex items-center gap-1.5 font-medium">
                  <Link2 className="w-3.5 h-3.5 text-[var(--signal)]" />
                  <span>Share Links</span>
                </div>
                <input
                  type="text"
                  value={newShareLabel}
                  onChange={(e) => setNewShareLabel(e.target.value)}
                  placeholder="Label (e.g. Acme Corp)"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={newShareMode}
                    onChange={(e) => setNewShareMode(e.target.value as DeliveryMode)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5"
                  >
                    <option value="recruiter">Recruiter 2D</option>
                    <option value="immersive">3D Immersive</option>
                  </select>
                  <input
                    type="password"
                    value={newSharePassword}
                    onChange={(e) => setNewSharePassword(e.target.value)}
                    placeholder="Password (opt)"
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleCreateShareLink()}
                  className="w-full py-1.5 rounded-lg text-[11px] font-semibold"
                  style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                >
                  Create share link
                </button>
                {latestCreatedShareUrl && (
                  <div className="rounded-lg border border-[var(--signal)]/40 bg-[var(--surface-2)] p-2 space-y-1">
                    <div className="text-[10px] text-[var(--signal)] font-mono-data">
                      Copy now (shown once):
                    </div>
                    <div className="font-mono-data text-[10px] break-all">
                      {latestCreatedShareUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(latestCreatedShareUrl);
                        pushToast({ title: 'Share link copied', tone: 'ok' });
                      }}
                      className="inline-flex items-center gap-1 text-[10px] text-[var(--cool)] hover:underline"
                    >
                      <Copy className="w-3 h-3" /> Copy link
                    </button>
                  </div>
                )}
                {shareLinksList.length > 0 && (
                  <ul className="space-y-1.5 max-h-36 overflow-y-auto">
                    {shareLinksList.map((sl) => (
                      <li
                        key={sl.id}
                        className="flex items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-[10px]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">{sl.label}</div>
                          <div className="font-mono-data text-[var(--text-muted)]">
                            {sl.mode} {sl.hasPassword ? '· 🔒' : ''}{' '}
                            {sl.revokedAt ? '· REVOKED' : ''}
                          </div>
                        </div>
                        {!sl.revokedAt && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeShareLink(sl.id)}
                            aria-label={`Revoke ${sl.label}`}
                            className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {inspectorTab === 'claims' && (
            <ClaimsLedgerPanel
              claims={doc.claims}
              onSyncFromProfile={async () => {
                const res = await fetch(`/api/portfolios/${portfolioId}/claims/sync`, {
                  method: 'POST',
                  credentials: 'include',
                });
                if (res.ok) {
                  const json = (await res.json()) as { claims: PortfolioDoc['claims'] };
                  applyDocChange((prev) => ({ ...prev, claims: json.claims }));
                  pushToast({ title: 'Claims synced from Career Profile', tone: 'ok' });
                }
              }}
              onConfirmClaim={(id) =>
                applyDocChange((prev) => ({
                  ...prev,
                  claims: prev.claims.map((item) =>
                    item.id === id ? { ...item, status: 'confirmed' } : item,
                  ),
                }))
              }
              onRemoveClaim={(id) =>
                applyDocChange((prev) => ({
                  ...prev,
                  claims: prev.claims.filter((item) => item.id !== id),
                }))
              }
              onAddFlaggedTestClaim={() =>
                applyDocChange((prev) => ({
                  ...prev,
                  claims: [
                    ...prev.claims,
                    {
                      id: `cl-${Date.now()}`,
                      section: 'projects',
                      fieldPath: 'projects[0].outcome',
                      text: 'Unsupported metric claim awaiting confirmation',
                      status: 'unsupported',
                    },
                  ],
                }))
              }
            />
          )}

          {inspectorTab === 'health' && (
            <HealthScorePanel
              compact
              portfolioId={portfolioId}
              onFixed={() => {
                void loadPortfolio();
                onUpdated();
              }}
            />
          )}

          {inspectorTab === 'review' && (
            <ReviewFeedbackDrawer portfolioId={portfolioId} userId={userId} />
          )}
        </aside>
      </div>

      {/* Bottom Action Bar */}
      <div className="hairline-card rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            aria-label="Undo"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs disabled:opacity-40 hover:border-[var(--border-strong)]"
          >
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            aria-label="Redo"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs disabled:opacity-40 hover:border-[var(--border-strong)]"
          >
            <Redo2 className="w-3.5 h-3.5" /> Redo
          </button>
          <span className="font-mono-data text-[11px] text-[var(--text-muted)] ml-2">
            {saveState === 'saving'
              ? 'Saving draft...'
              : saveState === 'dirty'
                ? 'Unsaved changes...'
                : 'Draft saved'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSnapshots((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-xs"
          >
            <History className="w-3.5 h-3.5" />
            Snapshots ({snapshots.length})
          </button>
          <button
            type="button"
            onClick={() => void openPrepublishChecklist()}
            disabled={publishing}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            <Rocket className="w-3.5 h-3.5" />
            {publishing ? 'Publishing...' : 'Publish snapshot'}
          </button>
        </div>
      </div>

      {showSnapshots && (
        <VersionHistoryModal
          snapshots={snapshots}
          currentSnapshotId={portfolio.currentSnapshotId}
          currentDraftDoc={doc}
          onRollback={async (snapshotId) => {
            await handleRollback(snapshotId);
            setShowSnapshots(false);
          }}
          onClose={() => setShowSnapshots(false)}
        />
      )}

      {/* Pre-Publish Checklist Modal */}
      {prepublishModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pre-publish checklist"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
        >
          <div className="w-full max-w-md floating-glass rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Pre-publish check</h2>
              <button
                type="button"
                onClick={() => setPrepublishModal(null)}
                aria-label="Close checklist"
                className="text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2.5 text-xs">
              {prepublishModal.checks.map((ch) => (
                <li
                  key={ch.id}
                  className="flex items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3"
                >
                  {ch.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        ch.blocking ? 'text-[var(--danger)]' : 'text-[var(--warn)]'
                      }`}
                    />
                  )}
                  <div>
                    <div className="font-medium">{ch.label}</div>
                    <div className="text-[var(--text-muted)] mt-0.5">{ch.detail}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPrepublishModal(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!prepublishModal.readyToPublish || publishing}
                onClick={() => void handlePublish()}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                {publishing ? 'Publishing...' : 'Confirm & publish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confetti-free Publish Success Modal */}
      {publishSuccess && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Portfolio published"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
        >
          <div className="w-full max-w-md floating-glass rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-mono-data text-xs text-[var(--ok)] uppercase">
                Snapshot v{publishSuccess.version} Live
              </span>
              <button
                type="button"
                onClick={() => setPublishSuccess(null)}
                aria-label="Close publish dialog"
                className="text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <h2 className="text-xl font-semibold tracking-tight">Your portfolio is live.</h2>
            <div className="flex items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <RealQrCode value={publishSuccess.url} />
              <div className="min-w-0 flex-1 space-y-2 text-xs">
                <div className="font-mono-data text-[var(--text)] break-all">
                  {publishSuccess.url}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(`${publishSuccess.url}?mode=recruiter`);
                      pushToast({ title: 'Recruiter link copied', tone: 'ok' });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold text-[11px]"
                    style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                  >
                    <Copy className="w-3 h-3" /> Copy recruiter link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(`${publishSuccess.url}?mode=immersive`);
                      pushToast({ title: '3D link copied', tone: 'ok' });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-strong)] text-[11px]"
                  >
                    <Copy className="w-3 h-3" /> Copy 3D link
                  </button>
                  <a
                    href="/api/career-profile/export/pdf"
                    download="resume-ats.pdf"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-strong)] text-[11px] hover:border-[var(--signal)]"
                  >
                    <Download className="w-3 h-3 text-[var(--signal)]" /> ATS PDF
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
