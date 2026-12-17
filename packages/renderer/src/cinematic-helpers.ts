import type {
  CinematicAccentPair,
  CinematicConfig,
  CinematicFontPair,
  CareerProfileDoc,
} from '@signalfolio/schema';
import { escapeHtml } from './security.js';

export const CINEMATIC_FONT_FILES = [
  'syne-latin-800-normal.woff2',
  'bricolage-grotesque-latin-800-normal.woff2',
  'space-grotesk-latin-700-normal.woff2',
  'instrument-serif-latin-400-italic.woff2',
  'plus-jakarta-sans-latin-400-normal.woff2',
  'plus-jakarta-sans-latin-500-normal.woff2',
  'plus-jakarta-sans-latin-700-normal.woff2',
  'inter-latin-400-normal.woff2',
  'inter-latin-600-normal.woff2',
] as const;

export const CINEMATIC_ACCENT_PAIRS: Record<
  CinematicAccentPair,
  { label: string; struct: string; accent: string; accentInk: string }
> = {
  'red-orange': {
    label: 'Signal Red & Orange',
    struct: '#E5342D',
    accent: '#FF7A3D',
    accentInk: '#050506',
  },
  'crimson-amber': {
    label: 'Crimson & Amber',
    struct: '#F43F5E',
    accent: '#FFB347',
    accentInk: '#050506',
  },
  'ruby-cyan': {
    label: 'Ruby & Glacier Cyan',
    struct: '#FB7185',
    accent: '#5EEAD4',
    accentInk: '#050506',
  },
  'indigo-lime': {
    label: 'Indigo & Electric Lime',
    struct: '#818CF8',
    accent: '#C6F24E',
    accentInk: '#050506',
  },
};

export interface FontPairSpec {
  label: string;
  displayFamily: string;
  bodyFamily: string;
  serifFamily: string;
  isUltraWideDisplay?: boolean;
  faceCss: (fontBaseUrl: string) => string;
}

export const CINEMATIC_FONT_PAIRS: Record<CinematicFontPair, FontPairSpec> = {
  'syne-jakarta': {
    label: 'Syne + Plus Jakarta Sans',
    displayFamily: "'SfSyne', 'Space Grotesk', system-ui, sans-serif",
    bodyFamily: "'SfJakarta', system-ui, -apple-system, sans-serif",
    serifFamily: "'SfInstrumentItalic', Georgia, serif",
    isUltraWideDisplay: true,
    faceCss: (base) => `
      @font-face {
        font-family: 'SfSyne';
        src: url('${base}/syne-latin-800-normal.woff2') format('woff2');
        font-weight: 800;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfJakarta';
        src: url('${base}/plus-jakarta-sans-latin-400-normal.woff2') format('woff2');
        font-weight: 400;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfJakarta';
        src: url('${base}/plus-jakarta-sans-latin-500-normal.woff2') format('woff2');
        font-weight: 500;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfJakarta';
        src: url('${base}/plus-jakarta-sans-latin-700-normal.woff2') format('woff2');
        font-weight: 700;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfInstrumentItalic';
        src: url('${base}/instrument-serif-latin-400-italic.woff2') format('woff2');
        font-weight: 400;
        font-style: italic;
        font-display: swap;
      }
    `,
  },
  'bricolage-jakarta': {
    label: 'Bricolage Grotesque + Plus Jakarta Sans',
    displayFamily: "'SfBricolage', system-ui, sans-serif",
    bodyFamily: "'SfJakarta', system-ui, -apple-system, sans-serif",
    serifFamily: "'SfInstrumentItalic', Georgia, serif",
    faceCss: (base) => `
      @font-face {
        font-family: 'SfBricolage';
        src: url('${base}/bricolage-grotesque-latin-800-normal.woff2') format('woff2');
        font-weight: 800;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfJakarta';
        src: url('${base}/plus-jakarta-sans-latin-400-normal.woff2') format('woff2');
        font-weight: 400;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfJakarta';
        src: url('${base}/plus-jakarta-sans-latin-700-normal.woff2') format('woff2');
        font-weight: 700;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfInstrumentItalic';
        src: url('${base}/instrument-serif-latin-400-italic.woff2') format('woff2');
        font-weight: 400;
        font-style: italic;
        font-display: swap;
      }
    `,
  },
  'space-inter': {
    label: 'Space Grotesk + Inter',
    displayFamily: "'SfSpaceGrotesk', system-ui, sans-serif",
    bodyFamily: "'SfInter', system-ui, -apple-system, sans-serif",
    serifFamily: "'SfInstrumentItalic', Georgia, serif",
    faceCss: (base) => `
      @font-face {
        font-family: 'SfSpaceGrotesk';
        src: url('${base}/space-grotesk-latin-700-normal.woff2') format('woff2');
        font-weight: 700;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfInter';
        src: url('${base}/inter-latin-400-normal.woff2') format('woff2');
        font-weight: 400;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfInter';
        src: url('${base}/inter-latin-600-normal.woff2') format('woff2');
        font-weight: 600;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: 'SfInstrumentItalic';
        src: url('${base}/instrument-serif-latin-400-italic.woff2') format('woff2');
        font-weight: 400;
        font-style: italic;
        font-display: swap;
      }
    `,
  },
};

export function splitHeroName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { firstName: parts[0] ?? 'Portfolio', lastName: '' };
  }
  return {
    firstName: parts[0]!,
    lastName: parts.slice(1).join(' '),
  };
}

export function formatHeadlineWithItalicAccent(headline: string): string {
  const trimmed = headline.trim();
  if (!trimmed) return '';
  const words = trimmed.split(/\s+/);
  if (words.length === 1) {
    return `<em class="sf-italic-accent">${escapeHtml(words[0]!)}</em>`;
  }
  // Pick final substantive word (>= 3 alpha chars) so only one word gets italic orange emphasis
  let targetIdx = words.length - 1;
  for (let i = words.length - 1; i >= 0; i -= 1) {
    if (/[A-Za-z]{3,}/.test(words[i]!)) {
      targetIdx = i;
      break;
    }
  }
  return words
    .map((w, i) =>
      i === targetIdx
        ? `<em class="sf-italic-accent">${escapeHtml(w)}</em>`
        : escapeHtml(w),
    )
    .join(' ');
}

export function highlightSummaryMetrics(summary: string): string {
  const escaped = escapeHtml(summary.trim());
  // Emphasize real numerical outcomes already present in the user text
  return escaped.replace(
    /(\b\d+(?:\.\d+)?(?:\s?(?:%|ms|s|x|k|M|B|\+))(?:\s*(?:to|–|-)\s*\d+(?:\.\d+)?(?:\s?(?:%|ms|s|x|k|M|B|\+))?)?|\b\d{1,3}(?:,\d{3})+(?:\+)?)/g,
    '<strong>$1</strong>',
  );
}

export function sanitizeGamePhrase(raw: string | undefined, fallbackName: string): string {
  const source = (raw && raw.trim().length > 0 ? raw : fallbackName).toUpperCase();
  const clean = source
    .replace(/[^A-Z0-9 .\-!?]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return clean || 'SIGNAL';
}

export function resolveCinematicConfig(raw?: Partial<CinematicConfig>): CinematicConfig {
  return {
    accentPair: raw?.accentPair ?? 'red-orange',
    fontPair: raw?.fontPair ?? 'syne-jakarta',
    heroTreatment: raw?.heroTreatment ?? 'photo-particles',
    enableLoader: raw?.enableLoader ?? true,
    enableMarquee: raw?.enableMarquee ?? true,
    enableGame: raw?.enableGame ?? true,
    gamePhrase: raw?.gamePhrase ?? '',
    contactLine1: raw?.contactLine1 ?? "Let's build",
    contactAccentWord: raw?.contactAccentWord ?? 'something',
    contactLine2: raw?.contactLine2 ?? 'worth remembering.',
  };
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Generates deterministic procedural monochrome-plus-accent plate SVG art seeded by project name.
 */
export function renderProceduralPlateSvg(
  projectName: string,
  techStack: string[],
  accentColor: string,
  structColor: string,
  index = 0,
): string {
  const seed = hashSeed(`${projectName}:${techStack.join(',')}`);
  const mode = ((seed % 3) + index) % 3;
  const shapes: string[] = [];

  if (mode === 0) {
    // Halftone architectural matrix + signal focal rings
    const cx = 180 + (seed % 280);
    const cy = 120 + ((seed >> 4) % 160);
    for (let gx = 40; gx <= 600; gx += 26) {
      for (let gy = 36; gy <= 384; gy += 26) {
        const dx = gx - cx;
        const dy = gy - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const wave = Math.sin(dist * 0.032 + (seed % 7)) * 0.5 + 0.5;
        const r = (1.2 + wave * 4.4).toFixed(2);
        const isFocus = dist < 96 && wave > 0.72;
        shapes.push(
          `<circle cx="${gx}" cy="${gy}" r="${r}" fill="${isFocus ? accentColor : '#F4F4F5'}" fill-opacity="${isFocus ? '0.88' : (0.12 + wave * 0.35).toFixed(2)}"/>`,
        );
      }
    }
    shapes.push(
      `<circle cx="${cx}" cy="${cy}" r="74" fill="none" stroke="${structColor}" stroke-opacity="0.7" stroke-width="1.2"/>`,
      `<circle cx="${cx}" cy="${cy}" r="118" fill="none" stroke="rgba(255,255,255,0.12)" stroke-dasharray="4 6"/>`,
    );
  } else if (mode === 1) {
    // Topographic elevation contour interference lines
    const amp = 18 + (seed % 24);
    const freq = 0.012 + ((seed >> 5) % 9) * 0.002;
    for (let row = 0; row < 16; row += 1) {
      const yBase = 44 + row * 22;
      const dParts: string[] = [];
      for (let x = 28; x <= 612; x += 18) {
        const offset =
          Math.sin(x * freq + row * 0.52 + (seed % 11)) * amp * Math.cos((x - 320) * 0.0035);
        dParts.push(`${x === 28 ? 'M' : 'L'}${x},${(yBase + offset).toFixed(1)}`);
      }
      const isHighlight = row === 5 || row === 10;
      shapes.push(
        `<path d="${dParts.join(' ')}" fill="none" stroke="${row === 5 ? accentColor : isHighlight ? structColor : '#F4F4F5'}" stroke-opacity="${isHighlight ? '0.85' : (0.14 + (row % 3) * 0.09).toFixed(2)}" stroke-width="${isHighlight ? '1.6' : '1'}"/>`,
      );
    }
  } else {
    // Brutalist Bayer dithering columns + coordinate lattice
    const cols = 18;
    const colW = 580 / cols;
    for (let i = 0; i < cols; i += 1) {
      const v = ((seed >> (i % 16)) ^ (i * 37)) & 255;
      const h = 48 + (v % 260);
      const y = 376 - h;
      const x = 30 + i * colW;
      const isAccentCol = i === seed % cols || i === (seed + 5) % cols;
      shapes.push(
        `<rect x="${x.toFixed(1)}" y="${y}" width="${(colW - 6).toFixed(1)}" height="${h}" fill="${isAccentCol ? accentColor : '#F4F4F5'}" fill-opacity="${isAccentCol ? '0.78' : '0.14'}"/>`,
        `<rect x="${x.toFixed(1)}" y="${y}" width="${(colW - 6).toFixed(1)}" height="2" fill="${isAccentCol ? accentColor : structColor}" fill-opacity="0.85"/>`,
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420" width="640" height="420" role="img" aria-label="${escapeHtml(projectName)} procedural plate">
    <rect width="640" height="420" fill="#0C0C0E"/>
    ${shapes.join('')}
    <rect x="0.5" y="0.5" width="639" height="419" fill="none" stroke="rgba(255,255,255,0.09)"/>
  </svg>`;
}

export function groupSkillsByCategory(
  skills: CareerProfileDoc['skills'],
): Array<{ category: string; skills: CareerProfileDoc['skills'] }> {
  const map = new Map<string, CareerProfileDoc['skills']>();
  for (const sk of skills) {
    const cat = (sk.category && sk.category.trim()) || 'Core Craft';
    const existing = map.get(cat);
    if (existing) existing.push(sk);
    else map.set(cat, [sk]);
  }
  return [...map.entries()].map(([category, items]) => ({ category, skills: items }));
}
