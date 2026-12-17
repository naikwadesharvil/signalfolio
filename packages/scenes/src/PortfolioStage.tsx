import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import {
  PALETTE_COLORS,
  SCENE_BUDGETS,
  type QualitySetting,
  type QualityTier,
  type SceneData,
} from './types.js';
import { isWebGLAvailable, useAutoQualityTier, usePrefersReducedMotion } from './quality.js';
import { ConstellationScene } from './ConstellationScene.js';
import { PathScene } from './PathScene.js';
import { GalleryScene } from './GalleryScene.js';
import { CinematicHeroCanvas } from './CinematicHeroCanvas.js';

interface ErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface PortfolioStageProps {
  data: SceneData;
  qualitySetting?: QualitySetting;
  onQualityChange?: (q: QualitySetting) => void;
  onFocusEntity?: (entityId: string | null) => void;
  height?: number;
}

export function PortfolioStage({
  data,
  qualitySetting = 'auto',
  onQualityChange,
  onFocusEntity,
  height = 440,
}: PortfolioStageProps) {
  const autoTier = useAutoQualityTier();
  const reducedMotion = usePrefersReducedMotion();
  const [manualTier, setManualTier] = useState<QualitySetting>(qualitySetting);
  const [downgradedTier, setDowngradedTier] = useState<QualityTier | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [webglReady, setWebglReady] = useState<boolean>(false);

  useEffect(() => {
    setManualTier(qualitySetting);
    setDowngradedTier(null);
  }, [qualitySetting]);

  useEffect(() => {
    setWebglReady(isWebGLAvailable());
  }, []);

  const effectiveTier: QualityTier =
    manualTier !== 'auto' ? manualTier : (downgradedTier ?? autoTier);

  const handleDowngrade = useCallback(() => {
    setDowngradedTier((prev) => {
      const current = prev ?? autoTier;
      if (current === 'high') return 'medium';
      if (current === 'medium') return 'low';
      return 'low';
    });
  }, [autoTier]);

  const handleSelect = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      onFocusEntity?.(id);
    },
    [onFocusEntity],
  );

  const palette = PALETTE_COLORS[data.palette] ?? PALETTE_COLORS['signal-lime'];
  const activeId = hoveredId ?? selectedId;

  const activeDetails = useMemo(() => {
    if (!activeId) return null;
    const proj = data.projects.find((p) => p.id === activeId);
    if (proj) {
      return {
        kind: 'Project',
        title: proj.name,
        subtitle: proj.outcome || proj.tagline || proj.techStack.join(', '),
      };
    }
    const skill = data.skills.find((s) => s.id === activeId);
    if (skill) {
      return {
        kind: 'Skill Star',
        title: skill.name,
        subtitle: `${skill.evidenceIds.length} linked evidence item${skill.evidenceIds.length === 1 ? '' : 's'}`,
      };
    }
    const exp = data.experience.find((e) => e.id === activeId);
    if (exp) {
      return {
        kind: 'Role Landmark',
        title: exp.role,
        subtitle: `${exp.company} (${exp.startDate})`,
      };
    }
    return null;
  }, [activeId, data.projects, data.skills, data.experience]);

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const dprCap =
    effectiveTier === 'low' || isMobile
      ? SCENE_BUDGETS.mobileDprCap
      : SCENE_BUDGETS.desktopDprCap;

  const fallbackView = (
    <div
      style={{
        width: '100%',
        height: `${height}px`,
        borderRadius: '16px',
        border: '1px solid rgba(255,255,255,0.1)',
        backgroundColor: palette.bg,
        color: '#E8EAF0',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontFamily: 'ui-monospace, monospace',
          fontSize: '12px',
          textTransform: 'uppercase',
          letterSpacing: '0.1em',
          marginBottom: '8px',
          color: palette.accent,
        }}
      >
        {data.templateKey} · Static Fallback
      </div>
      <p style={{ fontSize: '14px', color: '#8A93A6', maxWidth: '420px', margin: 0 }}>
        WebGL is unavailable on this device. All projects, roles, and skills remain accessible in
        the semantic document below.
      </p>
    </div>
  );

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: `${height}px`,
        borderRadius: '16px',
        overflow: 'hidden',
        border: '1px solid rgba(255,255,255,0.1)',
        backgroundColor: palette.bg,
        color: '#E8EAF0',
      }}
    >
      <SceneErrorBoundary fallback={fallbackView}>
        {data.templateKey === 'cinematic' ? (
          <CinematicHeroCanvas
            name={data.name}
            headline={data.headline}
            accentColor={data.cinematic?.accentColor ?? '#FF7A3D'}
            structColor={data.cinematic?.structColor ?? '#E5342D'}
            portrait={data.portrait ?? null}
            heroTreatment={data.cinematic?.heroTreatment ?? 'photo-particles'}
            tier={effectiveTier}
            reducedMotion={reducedMotion}
            onDowngradeTier={handleDowngrade}
          />
        ) : webglReady ? (
          <Canvas
            dpr={[1, dprCap]}
            camera={{ position: [0, 1.8, 6.2], fov: 46 }}
            frameloop={reducedMotion ? 'demand' : 'always'}
            gl={{ antialias: effectiveTier !== 'low', powerPreference: 'high-performance' }}
          >
            {data.templateKey === 'path' ? (
              <PathScene
                data={data}
                tier={effectiveTier}
                reducedMotion={reducedMotion}
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={handleSelect}
                onHover={setHoveredId}
                onDowngradeTier={handleDowngrade}
              />
            ) : data.templateKey === 'gallery' ? (
              <GalleryScene
                data={data}
                tier={effectiveTier}
                reducedMotion={reducedMotion}
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={handleSelect}
                onHover={setHoveredId}
                onDowngradeTier={handleDowngrade}
              />
            ) : (
              <ConstellationScene
                data={data}
                tier={effectiveTier}
                reducedMotion={reducedMotion}
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={handleSelect}
                onHover={setHoveredId}
                onDowngradeTier={handleDowngrade}
              />
            )}
          </Canvas>
        ) : (
          fallbackView
        )}
      </SceneErrorBoundary>

      {/* Top HUD */}
      <div
        style={{
          position: 'absolute',
          top: '12px',
          left: '12px',
          right: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            pointerEvents: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '4px 12px',
            borderRadius: '999px',
            backgroundColor: 'rgba(14,17,23,0.85)',
            border: '1px solid rgba(255,255,255,0.12)',
            fontSize: '11px',
            fontFamily: 'ui-monospace, monospace',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '999px',
              backgroundColor: palette.accent,
              display: 'inline-block',
            }}
          />
          <span style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {data.templateKey}
          </span>
          {reducedMotion && <span style={{ color: '#8A93A6' }}>· Reduced motion</span>}
        </div>

        <label
          style={{
            pointerEvents: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 10px',
            borderRadius: '999px',
            backgroundColor: 'rgba(14,17,23,0.85)',
            border: '1px solid rgba(255,255,255,0.12)',
            fontSize: '11px',
            fontFamily: 'ui-monospace, monospace',
            color: '#8A93A6',
          }}
        >
          <span>3D:</span>
          <select
            aria-label="3D quality tier"
            value={manualTier}
            onChange={(e) => {
              const next = e.target.value as QualitySetting;
              setManualTier(next);
              onQualityChange?.(next);
            }}
            style={{
              background: 'transparent',
              color: '#E8EAF0',
              border: 'none',
              outline: 'none',
              cursor: 'pointer',
              fontSize: '11px',
              fontFamily: 'inherit',
            }}
          >
            <option value="auto" style={{ background: '#0E1117' }}>
              Auto ({effectiveTier})
            </option>
            <option value="high" style={{ background: '#0E1117' }}>
              High
            </option>
            <option value="medium" style={{ background: '#0E1117' }}>
              Medium
            </option>
            <option value="low" style={{ background: '#0E1117' }}>
              Low
            </option>
          </select>
        </label>
      </div>

      {/* Active Node Inspection Pill */}
      {activeDetails && (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: '52px',
            left: '12px',
            maxWidth: '300px',
            padding: '10px 14px',
            borderRadius: '12px',
            backgroundColor: 'rgba(14,17,23,0.92)',
            border: '1px solid rgba(255,255,255,0.16)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div
            style={{
              fontSize: '10px',
              fontFamily: 'ui-monospace, monospace',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: palette.accent,
            }}
          >
            {activeDetails.kind}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 600, marginTop: '2px' }}>
            {activeDetails.title}
          </div>
          {activeDetails.subtitle && (
            <div style={{ fontSize: '12px', color: '#8A93A6', marginTop: '2px' }}>
              {activeDetails.subtitle}
            </div>
          )}
        </div>
      )}

      {/* Keyboard-Accessible DOM Sync Toolbar */}
      <div
        role="toolbar"
        aria-label="Interactive 3D nodes"
        style={{
          position: 'absolute',
          bottom: '12px',
          left: '12px',
          right: '12px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        {data.templateKey === 'path' &&
          data.experience.slice(0, 4).map((exp) => {
            const active = selectedId === exp.id;
            return (
              <button
                key={exp.id}
                type="button"
                onClick={() => handleSelect(active ? null : exp.id)}
                onFocus={() => setHoveredId(exp.id)}
                onBlur={() => setHoveredId(null)}
                style={{
                  flexShrink: 0,
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontFamily: 'ui-monospace, monospace',
                  border: `1px solid ${active ? palette.accent : 'rgba(255,255,255,0.14)'}`,
                  backgroundColor: active ? palette.accent : 'rgba(14,17,23,0.86)',
                  color: active ? '#0B1200' : '#E8EAF0',
                  cursor: 'pointer',
                }}
              >
                ● {exp.company}
              </button>
            );
          })}
        {data.templateKey === 'constellation' &&
          data.skills.slice(0, 6).map((skill) => {
          const active = selectedId === skill.id;
          return (
            <button
              key={skill.id}
              type="button"
              onClick={() => handleSelect(active ? null : skill.id)}
              onFocus={() => setHoveredId(skill.id)}
              onBlur={() => setHoveredId(null)}
              style={{
                flexShrink: 0,
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '11px',
                fontFamily: 'ui-monospace, monospace',
                border: `1px solid ${active ? palette.accent : 'rgba(255,255,255,0.14)'}`,
                backgroundColor: active ? palette.accent : 'rgba(14,17,23,0.86)',
                color: active ? '#0B1200' : '#E8EAF0',
                cursor: 'pointer',
              }}
            >
              ★ {skill.name}
            </button>
          );
        })}
        {data.projects.slice(0, 4).map((proj) => {
          const active = selectedId === proj.id;
          return (
            <button
              key={proj.id}
              type="button"
              onClick={() => handleSelect(active ? null : proj.id)}
              onFocus={() => setHoveredId(proj.id)}
              onBlur={() => setHoveredId(null)}
              style={{
                flexShrink: 0,
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '11px',
                fontFamily: 'ui-monospace, monospace',
                border: `1px solid ${active ? palette.secondary : 'rgba(255,255,255,0.14)'}`,
                backgroundColor: active ? palette.secondary : 'rgba(14,17,23,0.86)',
                color: active ? '#07080B' : '#E8EAF0',
                cursor: 'pointer',
              }}
            >
              ◆ {proj.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
