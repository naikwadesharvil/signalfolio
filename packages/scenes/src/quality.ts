import { useEffect, useState } from 'react';
import { getGPUTier } from 'detect-gpu';
import type { QualityTier } from './types.js';

export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function useAutoQualityTier(): QualityTier {
  const [tier, setTier] = useState<QualityTier>('medium');

  useEffect(() => {
    let active = true;
    getGPUTier()
      .then((res) => {
        if (!active) return;
        if (res.tier <= 1 || res.isMobile) {
          setTier('low');
        } else if (res.tier >= 3) {
          setTier('high');
        } else {
          setTier('medium');
        }
      })
      .catch(() => {
        if (active) setTier('medium');
      });
    return () => {
      active = false;
    };
  }, []);

  return tier;
}
