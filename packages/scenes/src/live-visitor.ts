// Ultra-lean (<2 KB gz) visitor live-update + presence client for published portfolios.
// Never uses cookies, never stores IPs, and stays off under Reduced Data / Save-Data.

interface LiveCfg {
  subdomain: string;
  portfolioId: string;
  analyticsEndpoint?: string;
  showBadge?: boolean;
}

function bootLiveVisitor() {
  try {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;

    const cfgEl = document.getElementById('sf-live-config');
    if (!cfgEl?.textContent) return;
    const cfg = JSON.parse(cfgEl.textContent) as LiveCfg;
    if (!cfg.subdomain || !cfg.portfolioId) return;

    const startTime = Date.now();
    const deviceClass = window.innerWidth < 640 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop';

    const sendEvent = (extra: Record<string, unknown>) => {
      if (!cfg.analyticsEndpoint) return;
      const body = JSON.stringify({
        referrer: document.referrer || 'direct',
        deviceClass,
        ...extra,
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(cfg.analyticsEndpoint, body);
      } else {
        fetch(cfg.analyticsEndpoint, { method: 'POST', body, keepalive: true }).catch(() => {});
      }
    };

    // Track 3D item opens & Breakout game plays triggered anywhere on page
    document.addEventListener('sf:item-open', ((ev: CustomEvent<{ id?: string }>) => {
      if (ev.detail?.id) sendEvent({ eventType: 'item_open', itemId: ev.detail.id });
    }) as EventListener);

    document.addEventListener('sf:game-play', () => {
      sendEvent({ eventType: 'game_play' });
    });

    window.addEventListener('pagehide', () => {
      const durationSec = Math.min(3600, Math.max(1, Math.round((Date.now() - startTime) / 1000)));
      sendEvent({ eventType: 'heartbeat', durationSec });
    });

    // Optional public viewer count badge (strictly OFF by default)
    if (cfg.showBadge) {
      const badge = document.createElement('div');
      badge.id = 'sf-live-viewers-pill';
      badge.style.cssText =
        'position:fixed;bottom:14px;left:14px;z-index:80;background:rgba(12,12,14,.9);border:1px solid rgba(255,255,255,.16);color:#E4E4E7;padding:5px 10px;border-radius:999px;font:11px/1.2 ui-monospace,monospace;display:none;align-items:center;gap:6px;';
      document.body.appendChild(badge);
      const refreshBadge = () => {
        fetch(`/api/analytics/presence/${encodeURIComponent(cfg.subdomain)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { showBadge?: boolean; activeViewers?: number } | null) => {
            if (!j?.showBadge || !j.activeViewers) {
              badge.style.display = 'none';
              return;
            }
            badge.style.display = 'inline-flex';
            badge.textContent = `● ${j.activeViewers} viewing`;
          })
          .catch(() => {});
      };
      refreshBadge();
      setInterval(refreshBadge, 20000);
    }

    // SSE live publish update notice
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(
      `/api/realtime/stream?channels=${encodeURIComponent(`public-portfolio:${cfg.subdomain}`)}`,
    );
    es.addEventListener('publish.completed', () => {
      if (document.getElementById('sf-live-update-toast')) return;
      const bar = document.createElement('div');
      bar.id = 'sf-live-update-toast';
      bar.setAttribute('role', 'status');
      bar.style.cssText =
        'position:fixed;bottom:16px;right:16px;z-index:90;background:#131316;border:1px solid #C6F24E;color:#F4F4F5;padding:9px 14px;border-radius:999px;font:12px/1.3 system-ui,sans-serif;display:flex;align-items:center;gap:10px;box-shadow:0 10px 30px rgba(0,0,0,.6);';
      bar.innerHTML = '<span>Updated just now</span>';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Refresh';
      btn.style.cssText =
        'background:#C6F24E;color:#09090B;border:0;border-radius:999px;padding:4px 10px;font-weight:700;font-size:11px;cursor:pointer;';
      btn.addEventListener('click', () => window.location.reload());
      bar.appendChild(btn);
      document.body.appendChild(bar);
    });
    window.addEventListener('beforeunload', () => es.close());
  } catch {
    // non-fatal progressive enhancement
  }
}

bootLiveVisitor();
