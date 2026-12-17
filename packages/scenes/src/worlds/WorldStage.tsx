import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Canvas } from '@react-three/fiber';
import { isWebGLAvailable, useAutoQualityTier, usePrefersReducedMotion } from '../quality.js';
import type { QualitySetting, QualityTier } from '../types.js';
import { WorldCameraRig } from './WorldPrimitives.js';
import { buildWorldGraph } from './world-layout.js';
import {
  WORLD_ACTIVITY_LABELS,
  WORLD_TRUST_LABELS,
  type WorldDistrict,
  type WorldKey,
  type WorldNodeItem,
  type WorldProfileInput,
  type WorldProps,
} from './world-types.js';

const LazyGalaxy = lazy(() => import('./WorldGalaxy.js'));
const LazyJourney = lazy(() => import('./WorldJourney.js'));
const LazyHall = lazy(() => import('./WorldHall.js'));
const LazyCampus = lazy(() => import('./WorldCampus.js'));
const LazyHub = lazy(() => import('./WorldHub.js'));

class WorldErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export interface WorldStageProps {
  profile: WorldProfileInput;
  worldKey: Exclude<WorldKey, 'none'>;
  primaryColor?: string;
  secondaryColor?: string;
  qualitySetting?: QualitySetting;
  height?: number | string;
  editable?: boolean;
  onSelectItem?: (item: WorldNodeItem | null) => void;
  onEditItemAction?: (item: WorldNodeItem) => void;
  onWorldChange?: (world: Exclude<WorldKey, 'none'>) => void;
  onItemOpened?: (itemId: string) => void;
}

const WORLD_TITLES: Record<Exclude<WorldKey, 'none'>, string> = {
  galaxy: 'Skill Galaxy',
  journey: 'Career Journey',
  hall: 'Achievement Hall',
  campus: 'Campus Districts',
  hub: 'World Hub',
};

const WORLD_DEFAULT_CAM: Record<Exclude<WorldKey, 'none'>, [number, number, number]> = {
  galaxy: [0, 7.2, 14.2],
  journey: [9.5, 5.8, 14.2],
  hall: [0, 4.4, 16.2],
  campus: [0, 14.8, 22.8],
  hub: [10.4, 8.0, 11.4],
};

function WorldRadarMinimap({
  items,
  selectedId,
  primaryColor,
  onPick,
}: {
  items: WorldNodeItem[];
  selectedId: string | null;
  primaryColor: string;
  onPick: (id: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(12, 12, 14, 0.86)';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.strokeRect(0.5, 0.5, c.width - 1, c.height - 1);

    // Compass rings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(c.width / 2, c.height / 2, 24, 0, Math.PI * 2);
    ctx.arc(c.width / 2, c.height / 2, 46, 0, Math.PI * 2);
    ctx.stroke();

    const scale = 3.1;
    items.forEach((it) => {
      const x = c.width / 2 + it.position[0] * scale;
      const y = c.height / 2 + it.position[2] * scale;
      const isSel = it.id === selectedId;
      ctx.fillStyle = isSel ? '#FFFFFF' : primaryColor;
      ctx.beginPath();
      ctx.arc(Math.max(5, Math.min(c.width - 5, x)), Math.max(5, Math.min(c.height - 5, y)), isSel ? 4.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
    });
  }, [items, selectedId, primaryColor]);

  return (
    <canvas
      ref={canvasRef}
      width={118}
      height={118}
      aria-label="World radar minimap"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const cx = ((e.clientX - rect.left) / rect.width) * 118;
        const cy = ((e.clientY - rect.top) / rect.height) * 118;
        let closest: WorldNodeItem | null = null;
        let bestDist = Infinity;
        for (const it of items) {
          const px = 59 + it.position[0] * 3.1;
          const py = 59 + it.position[2] * 3.1;
          const d = Math.hypot(px - cx, py - cy);
          if (d < bestDist) {
            bestDist = d;
            closest = it;
          }
        }
        if (closest && bestDist < 24) onPick(closest.id);
      }}
      style={{
        position: 'absolute',
        right: 12,
        bottom: 52,
        zIndex: 12,
        width: 92,
        height: 92,
        borderRadius: 6,
        cursor: 'pointer',
        border: '1px solid rgba(255,255,255,0.16)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.65)',
        pointerEvents: 'auto',
      }}
    />
  );
}

export function WorldStage({
  profile,
  worldKey,
  primaryColor = '#FF7A3D',
  secondaryColor = '#E5342D',
  qualitySetting = 'auto',
  height = 560,
  editable = false,
  onSelectItem,
  onEditItemAction,
  onWorldChange,
  onItemOpened,
}: WorldStageProps) {
  const autoTier = useAutoQualityTier();
  const reducedMotion = usePrefersReducedMotion();
  const [activeWorld, setActiveWorld] = useState<Exclude<WorldKey, 'none'>>(worldKey);
  const [manualTier, setManualTier] = useState<QualitySetting>(qualitySetting);
  const [downgradedTier, setDowngradedTier] = useState<QualityTier | null>(null);
  const [webglReady, setWebglReady] = useState<boolean>(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [compactHud, setCompactHud] = useState(false);
  const stageRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = stageRootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 900;
      setCompactHud(w < 540);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDistrict, setActiveDistrict] = useState<WorldDistrict | 'all'>('all');
  const [tourIndex, setTourIndex] = useState<number | null>(null);

  useEffect(() => {
    setActiveWorld(worldKey);
    setSelectedId(null);
    setDrawerOpen(false);
    setTourIndex(null);
  }, [worldKey]);

  useEffect(() => {
    setManualTier(qualitySetting);
    setDowngradedTier(null);
  }, [qualitySetting]);

  useEffect(() => {
    setWebglReady(isWebGLAvailable());
  }, []);

  const { items, edges, minYear, maxYear } = useMemo(
    () => buildWorldGraph(profile, primaryColor, secondaryColor, 'public', activeWorld),
    [profile, primaryColor, secondaryColor, activeWorld],
  );

  const [timelineCutoff, setTimelineCutoff] = useState<number>(maxYear + 1);
  useEffect(() => {
    setTimelineCutoff(maxYear + 1);
  }, [maxYear, activeWorld]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (activeDistrict !== 'all' && it.district !== activeDistrict) return false;
      if (!q) return true;
      return `${it.title} ${it.subtitle} ${it.organization} ${it.skills.join(' ')}`.toLowerCase().includes(q);
    });
  }, [items, searchQuery, activeDistrict]);

  // Spatial order for keyboard stepping
  const spatialItems = useMemo(
    () =>
      [...filteredItems].sort(
        (a, b) => a.position[2] - b.position[2] || a.position[0] - b.position[0],
      ),
    [filteredItems],
  );

  // Sync deep link #item-<id> on load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (hash.startsWith('#item-')) {
      const targetId = hash.slice('#item-'.length);
      if (items.some((i) => i.id === targetId)) {
        setSelectedId(targetId);
        setDrawerOpen(true);
      }
    }
  }, [items]);

  const selectItem = useCallback(
    (id: string | null, openDrawer = true) => {
      setSelectedId(id);
      if (id && openDrawer) {
        setDrawerOpen(true);
        onItemOpened?.(id);
        if (typeof document !== 'undefined') {
          document.dispatchEvent(new CustomEvent('sf:item-open', { detail: { id } }));
        }
        if (typeof window !== 'undefined' && window.location.hash !== `#item-${id}`) {
          try {
            window.history.replaceState(null, '', `#item-${id}`);
          } catch {
            // ignore hash update restriction
          }
        }
      }
      const found = id ? items.find((x) => x.id === id) ?? null : null;
      onSelectItem?.(found);
    },
    [items, onItemOpened, onSelectItem],
  );

  const selectedItem = useMemo(
    () => (selectedId ? items.find((i) => i.id === selectedId) ?? null : null),
    [items, selectedId],
  );
  const hoveredItem = useMemo(
    () => (hoveredId ? items.find((i) => i.id === hoveredId) ?? null : null),
    [items, hoveredId],
  );

  const targetPosition = useMemo(() => {
    if (selectedItem) return selectedItem.position;
    if (activeDistrict !== 'all') {
      const first = filteredItems[0];
      if (first) return first.position;
    }
    return null;
  }, [selectedItem, activeDistrict, filteredItems]);

  const tourItems = useMemo(
    () => spatialItems.filter((i) => i.kind !== 'skill').slice(0, 8),
    [spatialItems],
  );

  useEffect(() => {
    if (tourIndex === null || tourItems.length === 0) return;
    const target = tourItems[tourIndex];
    if (target) {
      setSelectedId(target.id);
      setDrawerOpen(false);
    }
    if (reducedMotion) return;
    const timer = setTimeout(() => {
      if (tourIndex + 1 < tourItems.length) {
        setTourIndex(tourIndex + 1);
      } else {
        setTourIndex(null);
      }
    }, 3600);
    return () => clearTimeout(timer);
  }, [tourIndex, tourItems, reducedMotion]);

  const effectiveTier: QualityTier =
    manualTier !== 'auto' ? manualTier : (downgradedTier ?? autoTier);

  const handleDowngradeTier = useCallback(() => {
    setDowngradedTier((prev) => {
      const cur = prev ?? autoTier;
      if (cur === 'high') return 'medium';
      return 'low';
    });
  }, [autoTier]);

  function stepSpatial(delta: -1 | 1) {
    if (spatialItems.length === 0) return;
    const curIdx = selectedId ? spatialItems.findIndex((i) => i.id === selectedId) : -1;
    const nextIdx = (curIdx + delta + spatialItems.length) % spatialItems.length;
    selectItem(spatialItems[nextIdx]!.id, false);
  }

  const worldProps: WorldProps = {
    items: filteredItems,
    edges,
    tier: effectiveTier,
    reducedMotion,
    primaryColor,
    secondaryColor,
    selectedId,
    hoveredId,
    activeDistrict,
    timelineCutoff,
    onSelect: (id) => selectItem(id, true),
    onHover: setHoveredId,
    onFocusDistrict: setActiveDistrict,
    onSwitchWorld: (w) => {
      setActiveWorld(w);
      onWorldChange?.(w);
    },
    onDowngradeTier: handleDowngradeTier,
  };

  const renderWorldContent = () => {
    switch (activeWorld) {
      case 'galaxy':
        return <LazyGalaxy {...worldProps} />;
      case 'journey':
        return <LazyJourney {...worldProps} />;
      case 'hall':
        return <LazyHall {...worldProps} />;
      case 'campus':
        return <LazyCampus {...worldProps} />;
      case 'hub':
        return <LazyHub {...worldProps} />;
    }
  };

  const containerStyle: React.CSSProperties = fullscreen
    ? {
        position: 'fixed',
        inset: 0,
        zIndex: 95,
        background: '#050506',
        border: '1px solid rgba(255,255,255,0.12)',
      }
    : {
        position: 'relative',
        width: '100%',
        height: typeof height === 'number' ? `${height}px` : height,
        minHeight: 420,
        background: '#050506',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 8,
        overflow: 'hidden',
      };

  const camPos = WORLD_DEFAULT_CAM[activeWorld];

  return (
    <div
      ref={stageRootRef}
      style={containerStyle}
      tabIndex={0}
      aria-label={`${WORLD_TITLES[activeWorld]} interactive 3D world`}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          stepSpatial(1);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          stepSpatial(-1);
        } else if (e.key === 'Enter' && selectedId) {
          e.preventDefault();
          setDrawerOpen(true);
        } else if (e.key === 'Escape') {
          setDrawerOpen(false);
          setTourIndex(null);
        }
      }}
    >
      {/* Top HUD Bar */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          right: 10,
          zIndex: 12,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          pointerEvents: 'none',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, pointerEvents: 'auto', alignItems: 'center' }}>
          <span
            style={{
              background: 'rgba(12,12,14,0.88)',
              border: '1px solid rgba(255,255,255,0.14)',
              padding: '4px 8px',
              borderRadius: 5,
              fontSize: 10,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: primaryColor,
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            {WORLD_TITLES[activeWorld]}
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search nodes..."
            aria-label="Search world nodes"
            style={{
              background: 'rgba(12,12,14,0.88)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#F4F4F5',
              padding: '4px 8px',
              borderRadius: 5,
              fontSize: 11,
              width: compactHud ? 105 : 114,
            }}
          />
          <select
            aria-label="Filter by category"
            value={activeDistrict}
            onChange={(e) => setActiveDistrict(e.target.value as WorldDistrict | 'all')}
            style={{
              background: 'rgba(12,12,14,0.88)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#F4F4F5',
              padding: '4px 6px',
              borderRadius: 5,
              fontSize: 11,
            }}
          >
            <option value="all">All categories</option>
            <option value="academics">Academics &amp; Research</option>
            <option value="projects">Projects &amp; Roles</option>
            <option value="leadership">Leadership &amp; Service</option>
            <option value="competitions">Hackathons &amp; OSS</option>
            <option value="certifications">Certifications</option>
          </select>
          <button
            type="button"
            onClick={() => setTourIndex((t) => (t === null ? 0 : null))}
            style={{
              background: tourIndex !== null ? primaryColor : 'rgba(12,12,14,0.88)',
              color: tourIndex !== null ? '#09090B' : '#F4F4F5',
              border: '1px solid rgba(255,255,255,0.16)',
              padding: '4px 9px',
              borderRadius: 5,
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              minHeight: 28,
              whiteSpace: 'nowrap',
            }}
          >
            {tourIndex !== null ? 'Skip tour' : 'Take the tour'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 5, pointerEvents: 'auto', alignItems: 'center' }}>
          <select
            aria-label="World quality tier"
            value={manualTier}
            onChange={(e) => setManualTier(e.target.value as QualitySetting)}
            style={{
              background: 'rgba(12,12,14,0.88)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#F4F4F5',
              padding: '4px 6px',
              borderRadius: 5,
              fontSize: 11,
            }}
          >
            <option value="auto">Quality: Auto ({effectiveTier})</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            aria-label={fullscreen ? 'Exit full screen' : 'Expand world full screen'}
            style={{
              background: 'rgba(12,12,14,0.88)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#F4F4F5',
              padding: '4px 9px',
              borderRadius: 5,
              fontSize: 11,
              cursor: 'pointer',
              minHeight: 28,
              whiteSpace: 'nowrap',
            }}
          >
            {fullscreen ? 'Close ✕' : 'Fullscreen ⤢'}
          </button>
        </div>
      </div>

      {!compactHud && (
        <WorldRadarMinimap
          items={filteredItems}
          selectedId={selectedId}
          primaryColor={primaryColor}
          onPick={(id) => selectItem(id, true)}
        />
      )}

      {/* Career Journey Growth Timeline Scrubber */}
      {activeWorld === 'journey' && maxYear >= minYear && (
        <div
          style={{
            position: 'absolute',
            bottom: 52,
            left: 12,
            zIndex: 12,
            background: 'rgba(12,12,14,0.92)',
            border: '1px solid rgba(255,255,255,0.16)',
            padding: '7px 12px',
            borderRadius: 6,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 11,
            color: '#F4F4F5',
          }}
        >
          <span style={{ whiteSpace: 'nowrap' }}>Timeline: ≤ {Math.floor(timelineCutoff)}</span>
          <input
            type="range"
            aria-label="Growth timeline scrubber"
            min={minYear}
            max={maxYear + 1}
            step={0.25}
            value={timelineCutoff}
            onChange={(e) => setTimelineCutoff(Number(e.target.value))}
            style={{ accentColor: primaryColor, width: 120, cursor: 'pointer' }}
          />
        </div>
      )}

      {/* Hover Badge + Keyboard Prev/Next Strip */}
      <div
        style={{
          position: 'absolute',
          bottom: 10,
          left: 10,
          right: 10,
          zIndex: 12,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            background: 'rgba(12,12,14,0.9)',
            border: '1px solid rgba(255,255,255,0.14)',
            padding: '5px 10px',
            borderRadius: 5,
            fontSize: 11,
            color: '#D4D4D8',
            pointerEvents: 'auto',
          }}
        >
          {hoveredItem
            ? `${hoveredItem.title} · ${hoveredItem.subtitle}`
            : selectedItem
              ? `Selected: ${selectedItem.title} (Press Enter to inspect)`
              : `${filteredItems.length} nodes · Arrows step spatially, click to inspect`}
        </div>

        <div style={{ display: 'flex', gap: 6, pointerEvents: 'auto' }}>
          <button
            type="button"
            onClick={() => stepSpatial(-1)}
            aria-label="Previous spatial node"
            style={{
              background: 'rgba(12,12,14,0.9)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#F4F4F5',
              padding: '5px 10px',
              borderRadius: 5,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            ← Prev
          </button>
          <button
            type="button"
            onClick={() => stepSpatial(1)}
            aria-label="Next spatial node"
            style={{
              background: 'rgba(12,12,14,0.9)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#F4F4F5',
              padding: '5px 10px',
              borderRadius: 5,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            Next →
          </button>
          {tourIndex !== null && (
            <button
              type="button"
              onClick={() =>
                setTourIndex((t) => (t !== null && t + 1 < tourItems.length ? t + 1 : 0))
              }
              style={{
                background: primaryColor,
                color: '#09090B',
                border: 0,
                padding: '5px 10px',
                borderRadius: 5,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Tour {tourIndex + 1}/{tourItems.length} →
            </button>
          )}
        </div>
      </div>

      {/* 3D Canvas or Clean Reduced-Motion / No-WebGL Card Grid Fallback */}
      {webglReady ? (
        <WorldErrorBoundary
          fallback={
            <div style={{ padding: 64, color: '#D4D4D8', fontSize: 13 }}>
              3D context unavailable — full accessible items listed below in DOM mirror.
            </div>
          }
        >
          <Canvas
            dpr={effectiveTier === 'low' ? 1 : [1, 1.5]}
            camera={{ position: camPos, fov: 46, near: 0.1, far: 120 }}
            gl={{ antialias: effectiveTier !== 'low', powerPreference: 'high-performance' }}
            onPointerMissed={() => selectItem(null, false)}
          >
            <WorldCameraRig
              targetPosition={targetPosition}
              defaultCameraPosition={camPos}
              resetKey={activeWorld}
              reducedMotion={reducedMotion}
              onDowngradeTier={handleDowngradeTier}
            />
            <Suspense fallback={null}>{renderWorldContent()}</Suspense>
          </Canvas>
        </WorldErrorBoundary>
      ) : (
        <div
          style={{
            height: '100%',
            padding: '72px 24px 64px',
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: 12,
            alignContent: 'start',
          }}
        >
          {filteredItems.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => selectItem(it.id, true)}
              style={{
                textAlign: 'left',
                padding: 12,
                borderRadius: 6,
                background: '#0C0C0E',
                border: `1px solid ${selectedId === it.id ? primaryColor : 'rgba(255,255,255,0.12)'}`,
                color: '#F4F4F5',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: 10, textTransform: 'uppercase', color: primaryColor }}>
                {it.kind}
              </div>
              <div style={{ fontWeight: 600, fontSize: 13, marginTop: 3 }}>{it.title}</div>
              <div style={{ fontSize: 11, color: '#8C8C95', marginTop: 2 }}>{it.subtitle}</div>
            </button>
          ))}
        </div>
      )}

      {/* Interactive Item Detail Drawer */}
      {drawerOpen && selectedItem && (
        <aside
          role="dialog"
          aria-label={`Details for ${selectedItem.title}`}
          style={{
            position: 'absolute',
            top: 56,
            right: 12,
            bottom: 52,
            width: 'min(360px, calc(100% - 24px))',
            zIndex: 20,
            background: 'rgba(12, 12, 14, 0.96)',
            border: '1px solid rgba(255,255,255,0.18)',
            borderRadius: 8,
            padding: 16,
            overflowY: 'auto',
            color: '#F4F4F5',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.12em', color: primaryColor }}>
                {selectedItem.activityType
                  ? WORLD_ACTIVITY_LABELS[selectedItem.activityType]
                  : selectedItem.kind}
              </div>
              <h3 style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 700 }}>{selectedItem.title}</h3>
              <div style={{ fontSize: 12, color: '#8C8C95' }}>
                {selectedItem.subtitle}
                {selectedItem.dateLabel ? ` · ${selectedItem.dateLabel}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close detail drawer"
              style={{
                background: '#131316',
                border: '1px solid rgba(255,255,255,0.16)',
                color: '#F4F4F5',
                borderRadius: 4,
                padding: '4px 8px',
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>

          <div
            style={{
              display: 'inline-block',
              alignSelf: 'flex-start',
              fontSize: 11,
              padding: '3px 8px',
              borderRadius: 99,
              border: `1px solid ${primaryColor}`,
              color: primaryColor,
            }}
            title="Evidence Trust Level (0=Self-reported, 1=Attached, 2=Link checked, 3=Source-confirmed, 4=Endorsed)"
          >
            Trust {selectedItem.trustLevel}: {WORLD_TRUST_LABELS[selectedItem.trustLevel]}
          </div>

          <p style={{ margin: 0, lineHeight: 1.55, color: '#E4E4E7' }}>{selectedItem.description}</p>

          {selectedItem.impact && (
            <p style={{ margin: 0, fontWeight: 600, color: primaryColor }}>
              Outcome: {selectedItem.impact}
            </p>
          )}

          {selectedItem.skills.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {selectedItem.skills.map((s) => (
                <span
                  key={s}
                  style={{
                    fontSize: 11,
                    padding: '2px 7px',
                    borderRadius: 4,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: '#131316',
                  }}
                >
                  {s}
                </span>
              ))}
            </div>
          )}

          {selectedItem.evidence.length > 0 && (
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 8 }}>
              <div style={{ fontSize: 11, color: '#8C8C95', marginBottom: 4 }}>Attached Evidence</div>
              {selectedItem.evidence.map((ev) => (
                <div key={ev.id} style={{ fontSize: 12, marginBottom: 4 }}>
                  {ev.url ? (
                    <a
                      href={ev.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: primaryColor, textDecoration: 'underline' }}
                    >
                      {ev.title} ↗
                    </a>
                  ) : (
                    <span>{ev.title}</span>
                  )}
                  <span style={{ color: '#8C8C95', marginLeft: 6 }}>
                    ({ev.trustLevel === 4 && ev.endorsement
                      ? `Endorsed by ${ev.endorsement.endorserName}, identity not verified`
                      : WORLD_TRUST_LABELS[ev.trustLevel]})
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto', paddingTop: 8 }}>
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.href.split('#')[0]}#item-${selectedItem.id}`;
                void navigator.clipboard?.writeText(url).catch(() => {});
              }}
              style={{
                background: '#131316',
                border: '1px solid rgba(255,255,255,0.18)',
                color: '#F4F4F5',
                padding: '6px 10px',
                borderRadius: 5,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Copy item link
            </button>
            {editable && onEditItemAction && (
              <button
                type="button"
                onClick={() => onEditItemAction(selectedItem)}
                style={{
                  background: primaryColor,
                  border: 0,
                  color: '#09090B',
                  padding: '6px 10px',
                  borderRadius: 5,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Edit in Inspector
              </button>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
