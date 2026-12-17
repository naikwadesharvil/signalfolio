import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  mountCinematicParticleField,
  type CinematicParticleController,
} from './cinematicParticles.js';

gsap.registerPlugin(ScrollTrigger);

interface CinematicRuntimePayload {
  name: string;
  firstName: string;
  lastName: string;
  density: 'compact' | 'balanced' | 'spacious';
  motionIntensity: 'subtle' | 'standard' | 'cinematic';
  heroTreatment: 'photo-particles' | 'name-particles';
  enableLoader: boolean;
  enableMarquee: boolean;
  enableGame: boolean;
  gamePhrase: string;
  gameScriptUrl: string;
  worldKey?: string;
  worldScriptUrl?: string;
  structColor: string;
  accentColor: string;
  portrait: {
    pointsB64: string;
    pointCount: number;
    width: number;
    height: number;
    focusX: number;
    focusY: number;
  } | null;
  projects: Array<{
    id: string;
    name: string;
    role: string;
    tagline: string;
    description: string;
    outcome: string;
    techStack: string[];
    highlights: string[];
    url: string;
    repoUrl: string;
    imageUrl: string;
    imageAlt: string;
  }>;
}

function getPayload(): CinematicRuntimePayload | null {
  const el = document.getElementById('sf-cinematic-data');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as CinematicRuntimePayload;
  } catch {
    return null;
  }
}

function setupFocusTrappedOverlayMenu(lenis: Lenis | null) {
  const toggleBtn = document.getElementById('sf-menu-toggle') as HTMLButtonElement | null;
  const closeBtn = document.getElementById('sf-menu-close') as HTMLButtonElement | null;
  const overlay = document.getElementById('sf-mobile-nav') as HTMLElement | null;
  if (!toggleBtn || !closeBtn || !overlay) return;

  const getFocusable = () =>
    Array.from(
      overlay.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );

  const openMenu = () => {
    overlay.hidden = false;
    toggleBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    lenis?.stop();
    closeBtn.focus();
  };

  const closeMenu = (restoreFocus = true) => {
    overlay.hidden = true;
    toggleBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    lenis?.start();
    if (restoreFocus) toggleBtn.focus();
  };

  toggleBtn.addEventListener('click', openMenu);
  closeBtn.addEventListener('click', () => closeMenu(true));

  overlay.querySelectorAll<HTMLAnchorElement>('[data-mobile-link]').forEach((a) => {
    a.addEventListener('click', () => closeMenu(false));
  });

  overlay.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
      return;
    }
    if (e.key !== 'Tab') return;
    const focusables = getFocusable();
    if (focusables.length === 0) return;
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

function setupScrollProgressAndNav() {
  const progressBar = document.getElementById('sf-scroll-progress');
  const navLinks = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('a[data-nav-section]'),
  );
  const sections = navLinks
    .map((a) => document.getElementById(a.dataset.navSection || ''))
    .filter((el): el is HTMLElement => Boolean(el));

  const updateProgress = () => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
    if (progressBar) {
      progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
  };

  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress, { passive: true });
  updateProgress();

  if ('IntersectionObserver' in window && sections.length > 0) {
    const setActive = (id: string) => {
      navLinks.forEach((a) => {
        a.classList.toggle('is-active', a.dataset.navSection === id);
      });
    };

    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActive(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.05, 0.25, 0.5] },
    );
    sections.forEach((sec) => obs.observe(sec));
  }
}

function setupMaskedRevealsAndParallax(reducedMotion: boolean) {
  if (reducedMotion) return;

  const revealNodes = Array.from(document.querySelectorAll<HTMLElement>('[data-sf-reveal]'));
  const wordTargetsMap = new Map<HTMLElement, HTMLElement[]>();

  revealNodes.forEach((el) => {
    const kind = el.dataset.sfReveal;
    if (kind === 'hero') return;

    if (kind === 'heading' && el.children.length === 0 && el.textContent) {
      const fullText = el.textContent.trim();
      el.setAttribute('aria-label', fullText);
      const words = fullText.split(/\s+/);
      el.innerHTML = words
        .map(
          (w) =>
            `<span aria-hidden="true" style="display:inline-block;overflow:hidden;vertical-align:top;margin-right:0.22em;"><span class="sf-word-inner" style="display:inline-block;">${w.replace(/</g, '&lt;')}</span></span>`,
        )
        .join('');
      const wordSpans = Array.from(el.querySelectorAll<HTMLElement>('.sf-word-inner'));
      wordTargetsMap.set(el, wordSpans);
    }
  });

  const revealed = new WeakSet<HTMLElement>();
  const playReveal = (el: HTMLElement) => {
    if (revealed.has(el)) return;
    revealed.add(el);
    const wordSpans = wordTargetsMap.get(el);
    if (wordSpans && wordSpans.length > 0) {
      gsap.fromTo(
        wordSpans,
        { yPercent: 95, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 1.0,
          stagger: 0.05,
          ease: 'expo.out',
          clearProps: 'transform,opacity',
        },
      );
    } else {
      gsap.fromTo(
        el,
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.95,
          ease: 'expo.out',
          clearProps: 'transform,opacity',
        },
      );
    }
  };

  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLElement;
            obs.unobserve(target);
            playReveal(target);
          }
        });
      },
      { threshold: 0.05 },
    );
    revealNodes.forEach((el) => {
      if (el.dataset.sfReveal === 'hero') return;
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.95) {
        revealed.add(el);
      } else {
        obs.observe(el);
      }
    });
  }

  // Experience timeline vertical red spine draw
  const expLine = document.getElementById('sf-exp-line');
  if (expLine) {
    gsap.fromTo(
      expLine,
      { scaleY: 0.15 },
      {
        scaleY: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: expLine.parentElement || expLine,
          start: 'top 80%',
          end: 'bottom 70%',
          scrub: true,
        },
      },
    );
  }

  // Subtle parallax (capped at max +/- 10% of element height)
  document.querySelectorAll<HTMLElement>('[data-parallax]').forEach((el) => {
    const rate = Math.max(-0.1, Math.min(0.1, Number(el.dataset.parallax || 0)));
    if (!rate) return;
    gsap.to(el, {
      yPercent: rate * 100,
      ease: 'none',
      scrollTrigger: {
        trigger: el,
        start: 'top bottom',
        end: 'bottom top',
        scrub: true,
      },
    });
  });
}

function setupBasicInteractions(payload: CinematicRuntimePayload | null) {
  // Skill numbered accordion rows
  document.querySelectorAll<HTMLButtonElement>('[data-acc-trigger]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const panelId = btn.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) return;
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      panel.hidden = expanded;
    });
  });

  // Copy email feedback
  const copyBtn = document.getElementById('sf-copy-email') as HTMLButtonElement | null;
  const copyStatus = document.getElementById('sf-copy-status');
  if (copyBtn) {
    const orig = copyBtn.textContent || 'Copy email';
    copyBtn.addEventListener('click', () => {
      const email = copyBtn.dataset.email || '';
      if (!email) return;
      void navigator.clipboard?.writeText(email).catch(() => {});
      copyBtn.textContent = 'Copied';
      if (copyStatus) copyStatus.textContent = 'Email copied to clipboard';
      setTimeout(() => {
        copyBtn.textContent = orig;
        if (copyStatus) copyStatus.textContent = '';
      }, 1800);
    });
  }

  // Case study modal dialog + plate hover tilt / RGB-split glitch / "VIEW" custom cursor
  const dialog = document.getElementById('sf-case-dialog') as HTMLDialogElement | null;
  const closeBtn = document.getElementById('sf-case-close') as HTMLButtonElement | null;
  const titleEl = document.getElementById('sf-case-title');
  const roleEl = document.getElementById('sf-case-role');
  const bodyEl = document.getElementById('sf-case-body');

  if (dialog && closeBtn && titleEl && roleEl && bodyEl && payload) {
    let lastTrigger: HTMLElement | null = null;
    const closeCase = () => {
      if (dialog.open) dialog.close();
      lastTrigger?.focus();
    };
    closeBtn.addEventListener('click', closeCase);
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) closeCase();
    });

    document.querySelectorAll<HTMLElement>('[data-project-open]').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const id = trigger.dataset.projectOpen;
        const proj = payload.projects.find((p) => p.id === id);
        if (!proj) return;
        lastTrigger = trigger;
        roleEl.textContent = proj.role || 'Selected Project';
        titleEl.textContent = proj.name;
        bodyEl.innerHTML = '';

        if (proj.imageUrl) {
          const img = document.createElement('img');
          img.src = proj.imageUrl;
          img.alt = proj.imageAlt || `${proj.name} visual`;
          img.style.width = '100%';
          img.style.maxHeight = '320px';
          img.style.objectFit = 'cover';
          img.style.filter = 'grayscale(1) contrast(1.18)';
          img.style.border = '1px solid rgba(255,255,255,0.09)';
          bodyEl.appendChild(img);
        }

        if (proj.tagline) {
          const p = document.createElement('p');
          p.style.margin = '0';
          p.style.fontWeight = '600';
          p.textContent = proj.tagline;
          bodyEl.appendChild(p);
        }
        if (proj.description && proj.description !== proj.tagline) {
          const p = document.createElement('p');
          p.style.margin = '0';
          p.style.color = '#8C8C95';
          p.textContent = proj.description;
          bodyEl.appendChild(p);
        }
        if (proj.outcome) {
          const p = document.createElement('p');
          p.style.margin = '0';
          p.style.color = payload.accentColor;
          p.textContent = `Outcome: ${proj.outcome}`;
          bodyEl.appendChild(p);
        }
        if (proj.techStack.length > 0) {
          const tags = document.createElement('div');
          tags.style.display = 'flex';
          tags.style.flexWrap = 'wrap';
          tags.style.gap = '6px';
          proj.techStack.forEach((t) => {
            const sp = document.createElement('span');
            sp.className = 'sf-acc-chip';
            sp.textContent = t;
            tags.appendChild(sp);
          });
          bodyEl.appendChild(tags);
        }
        if (proj.highlights.length > 0) {
          const ul = document.createElement('ul');
          ul.style.margin = '0';
          ul.style.paddingLeft = '18px';
          proj.highlights.forEach((h) => {
            const li = document.createElement('li');
            li.textContent = h;
            ul.appendChild(li);
          });
          bodyEl.appendChild(ul);
        }
        if (proj.url || proj.repoUrl) {
          const row = document.createElement('div');
          row.style.display = 'flex';
          row.style.gap = '14px';
          row.style.flexWrap = 'wrap';
          if (proj.url) {
            const a = document.createElement('a');
            a.href = proj.url;
            a.rel = 'noopener noreferrer';
            a.textContent = 'Live deployment ↗';
            row.appendChild(a);
          }
          if (proj.repoUrl) {
            const a = document.createElement('a');
            a.href = proj.repoUrl;
            a.rel = 'noopener noreferrer';
            a.textContent = 'Source repository ↗';
            row.appendChild(a);
          }
          bodyEl.appendChild(row);
        }
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', 'open');
        closeBtn.focus();
      });
    });
  }
}

function setupProjectPlateEffects(reducedMotion: boolean) {
  if (reducedMotion || typeof window === 'undefined') return;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const viewCursor = document.getElementById('sf-view-cursor');
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-sf-project-row]'));

  const triggerGlitch = (title: HTMLElement | null) => {
    if (!title) return;
    title.classList.remove('is-glitch');
    void title.offsetWidth;
    title.classList.add('is-glitch');
    setTimeout(() => title.classList.remove('is-glitch'), 360);
  };

  if (finePointer) {
    rows.forEach((row) => {
      const plateBtn = row.querySelector<HTMLButtonElement>('.sf-plate-btn');
      const title = row.querySelector<HTMLElement>('[data-project-title]');
      if (!plateBtn) return;

      plateBtn.addEventListener('pointerenter', () => {
        triggerGlitch(title);
        if (viewCursor) viewCursor.style.opacity = '1';
      });

      plateBtn.addEventListener('pointermove', (e) => {
        const rect = plateBtn.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        const ry = (nx * 6).toFixed(2);
        const rx = (-ny * 5).toFixed(2);
        plateBtn.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) scale(1.01)`;
        if (viewCursor) {
          viewCursor.style.transform = `translate3d(${e.clientX + 16}px, ${e.clientY + 16}px, 0)`;
        }
      });

      plateBtn.addEventListener('pointerleave', () => {
        plateBtn.style.transform = '';
        if (viewCursor) viewCursor.style.opacity = '0';
      });
    });
  } else if ('IntersectionObserver' in window) {
    // Touch: play brief title glitch once when entering viewport
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const title = entry.target.querySelector<HTMLElement>('[data-project-title]');
            triggerGlitch(title);
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.45 },
    );
    rows.forEach((r) => obs.observe(r));
  }
}

export function runSessionLoader(
  payload: CinematicRuntimePayload,
  reducedMotion: boolean,
  onDone: () => void,
) {
  if (reducedMotion || !payload.enableLoader) {
    onDone();
    return;
  }

  let seenKey = 'sf_cin_loader_v1';
  try {
    seenKey = `sf_cin_loader_${payload.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    if (sessionStorage.getItem(seenKey) === '1') {
      onDone();
      return;
    }
    sessionStorage.setItem(seenKey, '1');
  } catch {
    // ignore storage errors
  }

  const overlay = document.createElement('div');
  overlay.className = 'sf-loader';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-label', 'Loading portfolio');

  const dotLine = document.createElement('div');
  dotLine.className = 'sf-loader-dot-line';
  dotLine.style.width = '8px';

  const lettersWrap = document.createElement('div');
  lettersWrap.className = 'sf-loader-letters';
  lettersWrap.setAttribute('aria-hidden', 'true');
  const word = (payload.firstName || payload.name || 'SIGNAL').toUpperCase().slice(0, 12);
  const letterSpans = [...word].map((ch) => {
    const s = document.createElement('span');
    s.setAttribute('aria-hidden', 'true');
    s.textContent = ch;
    s.style.display = 'inline-block';
    s.style.opacity = '0';
    return s;
  });
  letterSpans.forEach((s) => lettersWrap.appendChild(s));

  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'sf-btn-secondary';
  skipBtn.style.minHeight = '44px';
  skipBtn.textContent = 'Skip intro';

  overlay.appendChild(dotLine);
  overlay.appendChild(lettersWrap);
  overlay.appendChild(skipBtn);
  const host = document.getElementById('sf-particle-stage');
  if (host) {
    host.appendChild(overlay);
  } else {
    overlay.style.position = 'fixed';
    overlay.style.zIndex = '120';
    document.body.appendChild(overlay);
  }

  let closed = false;
  const finish = () => {
    if (closed) return;
    closed = true;
    onDone();
    gsap.to(overlay, {
      opacity: 0,
      duration: 0.35,
      ease: 'power2.out',
      onComplete: () => {
        overlay.remove();
      },
    });
  };

  skipBtn.addEventListener('click', finish);
  const onEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      window.removeEventListener('keydown', onEsc);
      finish();
    }
  };
  window.addEventListener('keydown', onEsc);

  const tl = gsap.timeline();
  tl.to(dotLine, { width: '140px', duration: 0.32, ease: 'expo.out' })
    .fromTo(
      letterSpans,
      {
        opacity: 0,
        y: () => (Math.random() - 0.5) * 44,
        x: () => (Math.random() - 0.5) * 28,
      },
      {
        opacity: 1,
        x: 0,
        y: 0,
        duration: 0.42,
        stagger: 0.03,
        ease: 'expo.out',
      },
    )
    .to({}, { duration: 0.3 })
    .call(() => {
      window.removeEventListener('keydown', onEsc);
      finish();
    });

  // Strict max safety cap (< 2.2s)
  setTimeout(finish, 2000);
}

export function initCinematicPortfolio() {
  const payload = getPayload();
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let particleCtrl: CinematicParticleController | null = null;
  const stageEl = document.getElementById('sf-particle-stage');
  if (stageEl && payload) {
    const startParticles = () => {
      if (particleCtrl) return;
      particleCtrl = mountCinematicParticleField({
        container: stageEl,
        name: payload.name,
        structColor: payload.structColor,
        accentColor: payload.accentColor,
        portrait: payload.portrait,
        heroTreatment: payload.heroTreatment,
        reducedMotion,
        startScattered: !reducedMotion,
      });
    };

    runSessionLoader(payload, reducedMotion, () => {
      startParticles();
      particleCtrl?.triggerCondense();
    });
  }

  let lenis: Lenis | null = null;
  if (!reducedMotion) {
    lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
    });
    lenis.on('scroll', () => {
      ScrollTrigger.update();
    });
    gsap.ticker.add((time) => {
      lenis?.raf(time * 1000);
    });
    gsap.ticker.lagSmoothing(0);
  }

  // Ensure smooth anchor scrolling works with Lenis, skip-link, and back/forward hashes
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const href = anchor.getAttribute('href');
      if (!href || href === '#') return;
      const target = document.querySelector<HTMLElement>(href);
      if (!target) return;
      e.preventDefault();
      if (lenis && !reducedMotion) {
        lenis.scrollTo(target, { offset: -72 });
      } else {
        target.scrollIntoView({ behavior: 'auto' });
      }
      if (href === '#main-content' || target.tabIndex >= 0) {
        target.focus({ preventScroll: true });
      }
      history.pushState(null, '', href);
    });
  });

  setupFocusTrappedOverlayMenu(lenis);
  setupScrollProgressAndNav();
  setupMaskedRevealsAndParallax(reducedMotion);
  setupBasicInteractions(payload);
  setupProjectPlateEffects(reducedMotion);
  setupLazyPlayGame(payload, reducedMotion);
  setupLazyWorldStage(payload);
}

function setupLazyWorldStage(payload: CinematicRuntimePayload | null) {
  if (!payload || !payload.worldKey || payload.worldKey === 'none') return;
  const exploreEl = document.getElementById('explore');
  const stageEl = document.getElementById('sf-world-stage');
  const launchBtn = document.getElementById('sf-launch-world');
  if (!exploreEl || !stageEl) return;

  let loaded = false;
  const loadWorld = () => {
    if (loaded) return;
    loaded = true;
    const url = payload.worldScriptUrl || '/sf-scene/worlds/sf-worlds.js';
    void import(/* @vite-ignore */ url).catch(() => {
      // keep accessible HTML fallback
    });
  };

  launchBtn?.addEventListener('click', loadWorld, { once: true });
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#item-')) {
    loadWorld();
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          io.disconnect();
          loadWorld();
        }
      },
      { rootMargin: '200px 0px' },
    );
    io.observe(exploreEl);
  }
}

function setupLazyPlayGame(payload: CinematicRuntimePayload | null, reducedMotion: boolean) {
  if (!payload || !payload.enableGame) return;
  const playSection = document.getElementById('play');
  const canvas = document.getElementById('sf-game-canvas') as HTMLCanvasElement | null;
  const hudEl = document.getElementById('sf-game-hud');
  const overlayEl = document.getElementById('sf-game-overlay');
  const startBtn = document.getElementById('sf-game-start') as HTMLButtonElement | null;
  const touchRow = document.getElementById('sf-game-touch-controls');
  const leftBtn = document.getElementById('sf-game-left') as HTMLButtonElement | null;
  const rightBtn = document.getElementById('sf-game-right') as HTMLButtonElement | null;
  if (!playSection || !canvas) return;

  let loaded = false;
  let mounted = false;
  let pendingStart = false;

  const loadChunk = () => {
    if (loaded) return;
    loaded = true;
    const url = payload.gameScriptUrl || '/sf-scene/sf-game.js';
    void import(/* @vite-ignore */ url)
      .then((mod: {
        mountBreakoutGame?: (opts: Record<string, unknown>) => () => void;
      }) => {
        if (typeof mod.mountBreakoutGame !== 'function') return;
        mounted = true;
        mod.mountBreakoutGame({
          canvas,
          hudEl,
          overlayEl,
          startBtn,
          touchRow,
          leftBtn,
          rightBtn,
          phrase: payload.gamePhrase,
          accentColor: payload.accentColor,
          structColor: payload.structColor,
          reducedMotion,
        });
        if (pendingStart && startBtn) {
          pendingStart = false;
          startBtn.click();
        }
      })
      .catch(() => {
        if (hudEl) hudEl.textContent = 'Game chunk unavailable offline';
      });
  };

  startBtn?.addEventListener('click', () => {
    if (!mounted) {
      pendingStart = true;
      if (!loaded) loadChunk();
    }
  });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          io.disconnect();
          loadChunk();
        }
      },
      { rootMargin: '250px 0px' },
    );
    io.observe(playSection);
  }
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCinematicPortfolio, { once: true });
  } else {
    initCinematicPortfolio();
  }
}
