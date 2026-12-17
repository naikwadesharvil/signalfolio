import { useEffect, useRef, useState } from 'react';
import {
  mountCinematicParticleField,
  type PortraitSampleInput,
} from './cinematicParticles.js';
import type { QualityTier } from './types.js';

export function CinematicHeroCanvas({
  name,
  headline,
  accentColor,
  structColor,
  portrait,
  heroTreatment,
  tier,
  reducedMotion,
  onDowngradeTier,
}: {
  name: string;
  headline?: string;
  accentColor: string;
  structColor: string;
  portrait?: PortraitSampleInput | null;
  heroTreatment: 'photo-particles' | 'name-particles';
  tier: QualityTier;
  reducedMotion: boolean;
  onDowngradeTier: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [fallbackActive, setFallbackActive] = useState(reducedMotion);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    setFallbackActive(reducedMotion);

    const ctrl = mountCinematicParticleField({
      container: el,
      name,
      structColor,
      accentColor,
      portrait,
      heroTreatment,
      initialTier: tier,
      reducedMotion,
      onDowngrade: onDowngradeTier,
      onWebGLFailed: () => setFallbackActive(true),
    });

    return () => {
      ctrl.destroy();
    };
  }, [name, structColor, accentColor, portrait, heroTreatment, tier, reducedMotion, onDowngradeTier]);

  const firstName = name.trim().split(/\s+/)[0] || name;

  return (
    <div
      ref={hostRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        backgroundColor: '#050506',
        overflow: 'hidden',
      }}
    >
      {fallbackActive && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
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
              fontFamily: 'system-ui, sans-serif',
              fontWeight: 800,
              fontSize: 'clamp(2.5rem, 6vw, 4.5rem)',
              letterSpacing: '-0.03em',
              textTransform: 'uppercase',
              color: '#F4F4F5',
            }}
          >
            {firstName}
          </div>
          {headline && (
            <div style={{ color: '#8C8C95', fontSize: '12px', marginTop: '8px' }}>
              {headline}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
