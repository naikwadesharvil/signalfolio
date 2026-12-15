import { createRoot } from 'react-dom/client';
import { PortfolioStage } from './PortfolioStage.js';
import type { SceneData } from './types.js';

function mountScene() {
  const stageEl = document.getElementById('sf-3d-stage');
  const dataEl = document.getElementById('sf-scene-data');
  if (!stageEl || !dataEl || !dataEl.textContent) return;

  try {
    const data = JSON.parse(dataEl.textContent) as SceneData;
    stageEl.innerHTML = '';
    createRoot(stageEl).render(<PortfolioStage data={data} height={440} />);
  } catch (err) {
    console.error('SignalFolio 3D hydration error:', err);
  }
}

if (typeof window !== 'undefined') {
  const schedule =
    'requestIdleCallback' in window
      ? (cb: () => void) =>
          (window as Window & { requestIdleCallback: (fn: () => void) => void }).requestIdleCallback(
            cb,
          )
      : (cb: () => void) => setTimeout(cb, 60);

  if (document.readyState === 'complete') {
    schedule(mountScene);
  } else {
    window.addEventListener('load', () => schedule(mountScene), { once: true });
  }
}
