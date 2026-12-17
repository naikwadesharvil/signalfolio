import { useMemo, useState } from 'react';
import type {
  CameraMode,
  DensitySetting,
  MotionIntensity,
  PalettePreset,
  TemplateKey,
  WorldKey,
} from '@signalfolio/schema';
import { PortfolioStage, WorldStage, type SceneData } from '@signalfolio/scenes';
import {
  Box,
  CheckCircle2,
  Compass,
  Eye,
  Layers,
  Loader2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { CINEMATIC_ACCENT_PAIRS, renderPortfolioHtml } from '@signalfolio/renderer';
import { EmptyState, useToast } from '@signalfolio/ui';
import { TemplateMiniaturePreview } from '../components/TemplateMiniaturePreview.js';
import type { OverviewPayload } from '../types.js';

interface TemplateCatalogItem {
  key: TemplateKey;
  name: string;
  intensity: 'Light 3D' | 'Standard 3D' | 'Cinematic 3D';
  audience: 'All Roles & Creators' | 'Students & Early Career' | 'Developers' | 'Designers';
  summary: string;
  highlights: string[];
}

const TEMPLATE_CATALOG: TemplateCatalogItem[] = [
  {
    key: 'cinematic',
    name: 'Cinematic',
    intensity: 'Cinematic 3D',
    audience: 'All Roles & Creators',
    summary:
      'Dark obsidian showcase with WebGL2 portrait or name particle field, silver-gradient display typography, generative work plates, and playable Breakout.',
    highlights: ['30k/10k WebGL2 particle hero', 'Generative project plates + case studies', 'Self-hosted fonts + Recruiter fallback'],
  },
  {
    key: 'constellation',
    name: 'Constellation',
    intensity: 'Standard 3D',
    audience: 'Developers',
    summary:
      'Skills become luminous orbital stars sized by project and repository evidence; selecting a star illuminates connected work.',
    highlights: ['Project-to-skill graph edges', 'Evidence-weighted node glow', 'Zero external asset downloads'],
  },
  {
    key: 'path',
    name: 'Path',
    intensity: 'Light 3D',
    audience: 'Students & Early Career',
    summary:
      'Career milestones trace an ascending spatial route with role landmarks, internships, and shipped project checkpoints.',
    highlights: ['Chronological spline route', 'Compact mobile footprint', 'Guided camera progression'],
  },
  {
    key: 'gallery',
    name: 'Gallery',
    intensity: 'Cinematic 3D',
    audience: 'Designers',
    summary:
      'Selected projects staged as framed obsidian architecture bays calibrated by measured outcome and palette.',
    highlights: ['Framed exhibition monoliths', 'Accent edge lighting', 'Focus zoom per artifact'],
  },
];

const PALETTE_SWATCHES: Array<{ key: PalettePreset; label: string; hex: string }> = [
  { key: 'signal-lime', label: 'Signal Lime', hex: '#C6F24E' },
  { key: 'electric-cool', label: 'Electric Cool', hex: '#7C9CFF' },
  { key: 'amber-forge', label: 'Amber Forge', hex: '#FFB454' },
  { key: 'crimson-pulse', label: 'Crimson Pulse', hex: '#FF6B6B' },
];

export function TemplatesPage({
  overview,
  onApplied,
  onOpenEditor,
}: {
  overview: OverviewPayload | null;
  onApplied: () => void;
  onOpenEditor: (portfolioId: string) => void;
}) {
  const { pushToast } = useToast();
  const portfolios = overview?.portfolios ?? [];
  const profile = overview?.careerProfile?.doc ?? null;

  const [targetPortfolioId, setTargetPortfolioId] = useState<string>(portfolios[0]?.id ?? '');
  const activePortfolio =
    portfolios.find((p) => p.id === targetPortfolioId) ?? portfolios[0] ?? null;

  const [selectedTemplate, setSelectedTemplate] = useState<TemplateKey>(
    activePortfolio?.draftDoc.templateKey ?? 'cinematic',
  );
  const [selectedWorld, setSelectedWorld] = useState<WorldKey>(
    activePortfolio?.draftDoc.worldKey ?? 'galaxy',
  );
  const [palette, setPalette] = useState<PalettePreset>(
    activePortfolio?.draftDoc.palette ?? 'signal-lime',
  );
  const [density, setDensity] = useState<DensitySetting>(
    activePortfolio?.draftDoc.density ?? 'balanced',
  );
  const [motionIntensity, setMotionIntensity] = useState<MotionIntensity>(
    activePortfolio?.draftDoc.motionIntensity ?? 'standard',
  );
  const [cameraMode, setCameraMode] = useState<CameraMode>(
    activePortfolio?.draftDoc.cameraMode ?? 'guided',
  );
  const [audienceFilter, setAudienceFilter] = useState<string>('All');
  const [intensityFilter, setIntensityFilter] = useState<string>('All');
  const [previewKind, setPreviewKind] = useState<'3d' | 'world' | 'dom'>('3d');
  const [applying, setApplying] = useState(false);

  const filteredTemplates = useMemo(
    () =>
      TEMPLATE_CATALOG.filter((tpl) => {
        if (audienceFilter !== 'All' && tpl.audience !== audienceFilter) return false;
        if (intensityFilter !== 'All' && tpl.intensity !== intensityFilter) return false;
        return true;
      }),
    [audienceFilter, intensityFilter],
  );

  const sceneData = useMemo<SceneData | null>(() => {
    if (!profile) return null;
    const accentSpec =
      CINEMATIC_ACCENT_PAIRS[activePortfolio?.draftDoc.cinematic?.accentPair ?? 'red-orange'];
    return {
      templateKey: selectedTemplate,
      palette,
      density,
      motionIntensity,
      cameraMode,
      name: profile.basics.name,
      headline: profile.basics.headline,
      portrait: profile.basics.portrait ?? null,
      cinematic: {
        structColor: accentSpec.struct,
        accentColor: accentSpec.accent,
        heroTreatment: activePortfolio?.draftDoc.cinematic?.heroTreatment ?? 'photo-particles',
      },
      projects: profile.projects.map((p) => ({
        id: p.id,
        name: p.name,
        tagline: p.tagline,
        outcome: p.outcome,
        techStack: p.techStack,
      })),
      experience: profile.experience.map((e) => ({
        id: e.id,
        role: e.role,
        company: e.company,
        startDate: e.startDate,
      })),
      skills: profile.skills.map((s) => ({
        id: s.id,
        name: s.name,
        level: s.level,
        evidenceIds: s.evidenceIds,
      })),
    };
  }, [
    profile,
    selectedTemplate,
    palette,
    density,
    motionIntensity,
    cameraMode,
    activePortfolio?.draftDoc.cinematic?.accentPair,
    activePortfolio?.draftDoc.cinematic?.heroTreatment,
  ]);

  async function handleApply() {
    if (!activePortfolio) return;
    setApplying(true);
    try {
      const nextDoc = {
        ...activePortfolio.draftDoc,
        templateKey: selectedTemplate,
        worldKey: selectedWorld,
        palette,
        density,
        motionIntensity,
        cameraMode,
      };
      const res = await fetch(`/api/portfolios/${activePortfolio.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ draftDoc: nextDoc }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? `Failed to apply template (${res.status})`);
      }
      onApplied();
      pushToast({
        title: `Applied "${selectedTemplate}" & theme to ${activePortfolio.title}`,
        description: `Palette: ${palette} · Motion: ${motionIntensity} · Camera: ${cameraMode}`,
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Could not apply template',
        description: err instanceof Error ? err.message : 'Please try again',
        tone: 'danger',
      });
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="space-y-6 min-w-0">
      <div className="hairline-card rounded-2xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">
            3D Templates &amp; Scene Studio
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Preview every procedural scene live with your own Career Profile data, tune palette and camera motion, and apply in one click.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 w-full lg:w-auto">
          {portfolios.length > 0 && (
            <select
              aria-label="Target portfolio"
              value={activePortfolio?.id ?? ''}
              onChange={(e) => setTargetPortfolioId(e.target.value)}
              className="w-full sm:w-auto max-w-full min-w-0 truncate rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs"
            >
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  Target: {p.title} ({p.subdomain}.localhost)
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={!activePortfolio || applying}
            onClick={() => void handleApply()}
            data-testid="apply-template-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-40"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            {applying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Apply to portfolio
          </button>
          {activePortfolio && (
            <button
              type="button"
              onClick={() => onOpenEditor(activePortfolio.id)}
              className="px-3 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs hover:border-[var(--signal)]"
            >
              Open editor →
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[var(--text-muted)] mr-1">Role:</span>
          {['All', 'All Roles & Creators', 'Developers', 'Students & Early Career', 'Designers'].map((aud) => (
            <button
              key={aud}
              type="button"
              onClick={() => setAudienceFilter(aud)}
              className={`px-2.5 py-1 rounded-full border transition-colors ${
                audienceFilter === aud
                  ? 'border-[var(--signal)] bg-[var(--surface-2)] text-[var(--signal)]'
                  : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {aud}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[var(--text-muted)] mr-1">3D Intensity:</span>
          {['All', 'Light 3D', 'Standard 3D', 'Cinematic 3D'].map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setIntensityFilter(lvl)}
              className={`px-2.5 py-1 rounded-full border transition-colors ${
                intensityFilter === lvl
                  ? 'border-[var(--cool)] bg-[var(--surface-2)] text-[var(--cool)]'
                  : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Template Picker Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {filteredTemplates.map((tpl) => {
          const active = selectedTemplate === tpl.key;
          return (
            <button
              key={tpl.key}
              type="button"
              onClick={() => setSelectedTemplate(tpl.key)}
              data-testid={`template-card-${tpl.key}`}
              className={`min-w-0 text-left hairline-card rounded-2xl p-5 space-y-3 transition-all ${
                active
                  ? 'border-[var(--signal)] bg-[var(--surface-2)] ring-1 ring-[var(--signal)]/30'
                  : 'hover:border-[var(--border-strong)]'
              }`}
            >
              <TemplateMiniaturePreview templateKey={tpl.key} className="h-24" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 min-w-0">
                  <Box className="w-4 h-4 text-[var(--signal)] shrink-0" />
                  <h2 className="text-base font-medium truncate">{tpl.name}</h2>
                </div>
                <span className="font-mono-data text-[10px] px-2 py-0.5 rounded border border-[var(--border)] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                  {tpl.intensity}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{tpl.summary}</p>
              <ul className="space-y-1 text-[11px] text-[var(--text-muted)]">
                {tpl.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3 h-3 text-[var(--ok)] shrink-0" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-[11px] font-mono-data">
                <span className="text-[var(--cool)]">Best for: {tpl.audience}</span>
                {active && <span className="text-[var(--signal)] shrink-0">PREVIEWING</span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Preview with User's Own Data + Theme & Scene Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 hairline-card rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] bg-[var(--surface-2)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <Compass className="w-4 h-4 text-[var(--signal)]" />
              <span className="font-medium capitalize">{selectedTemplate} live preview</span>
              {profile && (
                <span className="font-mono-data text-[11px] text-[var(--text-muted)]">
                  · {profile.basics.name} ({profile.projects.length} projects, {profile.experience.length} roles)
                </span>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-0.5 text-[11px] font-mono-data">
              <button
                type="button"
                onClick={() => setPreviewKind('3d')}
                className={`px-2.5 py-1 rounded-md ${
                  previewKind === '3d' ? 'bg-[var(--surface-2)] text-[var(--signal)]' : 'text-[var(--text-muted)]'
                }`}
              >
                3D Stage
              </button>
              <button
                type="button"
                onClick={() => setPreviewKind('world')}
                className={`px-2.5 py-1 rounded-md ${
                  previewKind === 'world' ? 'bg-[var(--surface-2)] text-[var(--signal)]' : 'text-[var(--text-muted)]'
                }`}
              >
                Live World
              </button>
              <button
                type="button"
                onClick={() => setPreviewKind('dom')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                  previewKind === 'dom' ? 'bg-[var(--surface-2)] text-[var(--signal)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <Eye className="w-3 h-3" /> Recruiter Mirror
              </button>
            </div>
          </div>

          <div className="px-4 py-2 border-b border-[var(--border)] bg-[var(--surface-1)] flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-[var(--text-muted)] font-mono-data">3D World:</span>
            {([
              ['galaxy', 'Skill Galaxy'],
              ['journey', 'Career Journey'],
              ['hall', 'Achievement Hall'],
              ['campus', 'Campus'],
              ['hub', 'Hub Portals'],
              ['none', 'Off'],
            ] as const).map(([wk, wLabel]) => (
              <button
                key={wk}
                type="button"
                onClick={() => {
                  setSelectedWorld(wk);
                  if (wk !== 'none') setPreviewKind('world');
                }}
                className={`px-2 py-0.5 rounded border ${
                  selectedWorld === wk
                    ? 'border-[var(--signal)] text-[var(--signal)] bg-[var(--surface-2)]'
                    : 'border-[var(--border)] text-[var(--text-muted)]'
                }`}
              >
                {wLabel}
              </button>
            ))}
          </div>

          {!sceneData ? (
            <div className="p-6">
              <EmptyState
                icon={<Layers className="w-5 h-5" />}
                title="Add Career Profile items to preview"
                description="Your live 3D preview draws directly from your Career Profile — no dummy filler is invented."
              />
            </div>
          ) : previewKind === 'world' && profile ? (
            <div className="p-3 bg-[#050506]" data-testid="live-world-stage">
              <WorldStage
                profile={profile}
                worldKey={selectedWorld === 'none' ? 'galaxy' : selectedWorld}
                height={430}
                onWorldChange={(nextW) => setSelectedWorld(nextW)}
              />
            </div>
          ) : previewKind === '3d' ? (
            selectedTemplate === 'cinematic' && activePortfolio && profile ? (
              <div className="bg-[#050506]" data-testid="live-template-stage">
                <iframe
                  title="Cinematic live preview"
                  srcDoc={renderPortfolioHtml({
                    profile,
                    portfolio: {
                      ...activePortfolio.draftDoc,
                      templateKey: 'cinematic',
                      palette,
                      density,
                      motionIntensity,
                      cameraMode,
                    },
                    canonicalUrl: `http://${activePortfolio.subdomain}.localhost:5173`,
                    mode: 'immersive',
                    cinematicScriptUrl: '/sf-scene/sf-cinematic.js',
                    gameScriptUrl: '/sf-scene/sf-game.js',
                    fontBaseUrl: '/sf-fonts',
                  })}
                  className="w-full h-[460px] bg-[#050506]"
                />
              </div>
            ) : (
              <div className="p-4 bg-[#07080B]" data-testid="live-template-stage">
                <PortfolioStage data={sceneData} qualitySetting="auto" height={380} />
              </div>
            )
          ) : (
            <div
              className="p-6 space-y-4"
              style={{ backgroundColor: 'var(--paper)', color: 'var(--ink)' }}
            >
              <div className="border-b border-[var(--paper-border)] pb-3">
                <div className="text-lg font-semibold">{profile?.basics.name}</div>
                <div className="text-xs text-[var(--ink-muted)]">{profile?.basics.headline}</div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {profile?.projects.slice(0, 4).map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-[var(--paper-border)] p-3 bg-white/70"
                  >
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                      {p.outcome || p.tagline}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Scene & Theme Options */}
        <aside className="lg:col-span-4 hairline-card rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 font-medium text-sm">
            <SlidersHorizontal className="w-4 h-4 text-[var(--signal)]" />
            <span>Theme &amp; Scene Options</span>
          </div>

          <div className="space-y-2">
            <span className="text-[var(--text-muted)] block">Palette preset</span>
            <div className="grid grid-cols-2 gap-1.5">
              {PALETTE_SWATCHES.map((sw) => (
                <button
                  key={sw.key}
                  type="button"
                  onClick={() => setPalette(sw.key)}
                  data-testid={`palette-opt-${sw.key}`}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left ${
                    palette === sw.key
                      ? 'border-[var(--signal)] bg-[var(--surface-2)]'
                      : 'border-[var(--border)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <span className="truncate">{sw.label}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-[var(--text-muted)]">Layout density</span>
            <select
              aria-label="Layout density"
              value={density}
              onChange={(e) => setDensity(e.target.value as DensitySetting)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
            >
              <option value="compact">Compact</option>
              <option value="balanced">Balanced</option>
              <option value="spacious">Spacious</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[var(--text-muted)]">Motion intensity</span>
            <select
              aria-label="Motion intensity"
              value={motionIntensity}
              onChange={(e) => setMotionIntensity(e.target.value as MotionIntensity)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
            >
              <option value="subtle">Subtle (calm drift)</option>
              <option value="standard">Standard</option>
              <option value="cinematic">Cinematic</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[var(--text-muted)]">Camera mode</span>
            <select
              aria-label="Camera mode"
              value={cameraMode}
              onChange={(e) => setCameraMode(e.target.value as CameraMode)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
            >
              <option value="guided">Guided tour waypoints</option>
              <option value="orbit">Interactive orbit</option>
              <option value="fixed">Fixed hero angle</option>
            </select>
          </label>
        </aside>
      </div>
    </div>
  );
}
