import { createRoot } from 'react-dom/client';
import { WorldStage } from './WorldStage.js';
import type { WorldScenePayload } from './world-types.js';

function mountWorlds() {
  const stageEl = document.getElementById('sf-world-stage');
  const dataEl = document.getElementById('sf-world-data');
  if (!stageEl || !dataEl?.textContent) return;

  try {
    const payload = JSON.parse(dataEl.textContent) as WorldScenePayload;
    stageEl.innerHTML = '';
    createRoot(stageEl).render(
      <WorldStage
        profile={payload.profile}
        worldKey={payload.worldKey}
        primaryColor={payload.primaryColor}
        secondaryColor={payload.secondaryColor}
        qualitySetting={payload.qualitySetting}
        height={560}
        onItemOpened={(itemId) => {
          try {
            window.dispatchEvent(new CustomEvent('sf:world-item-open', { detail: { itemId } }));
          } catch {
            // ignore
          }
        }}
      />,
    );
  } catch (err) {
    console.error('SignalFolio Worlds hydration failed:', err);
  }
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'complete') {
    mountWorlds();
  } else {
    window.addEventListener('load', mountWorlds, { once: true });
  }
}
