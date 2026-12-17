import JSZip from 'jszip';
import { toJsonResume, type CareerProfileDoc, type PortfolioDoc } from '@signalfolio/schema';
import {
  renderOgSvg,
  renderPortfolioHtml,
  renderRobotsTxt,
  renderSitemapXml,
} from '@signalfolio/renderer';

export interface StaticSiteZipOptions {
  profile: CareerProfileDoc;
  portfolio: PortfolioDoc;
  canonicalUrl: string;
  sceneBundleBytes?: Uint8Array | Buffer | null;
  cinematicBundleBytes?: Uint8Array | Buffer | null;
  gameBundleBytes?: Uint8Array | Buffer | null;
  worldFiles?: Record<string, Uint8Array | Buffer>;
  fontFiles?: Record<string, Uint8Array | Buffer>;
}

export async function exportStaticSiteZipBuffer(
  options: StaticSiteZipOptions,
): Promise<Buffer> {
  const {
    profile,
    portfolio,
    canonicalUrl,
    sceneBundleBytes,
    cinematicBundleBytes,
    gameBundleBytes,
    worldFiles,
    fontFiles,
  } = options;
  const zip = new JSZip();

  const indexHtml = renderPortfolioHtml({
    profile,
    portfolio,
    canonicalUrl,
    mode: portfolio.defaultMode,
    sceneScriptUrl: './sf-scene/sf-scene.js',
    cinematicScriptUrl: portfolio.templateKey === 'cinematic' ? './sf-scene/sf-cinematic.js' : undefined,
    gameScriptUrl: './sf-scene/sf-game.js',
    worldScriptUrl: './sf-scene/worlds/sf-worlds.js',
    fontBaseUrl: './sf-fonts',
  });

  const recruiterHtml = renderPortfolioHtml({
    profile,
    portfolio,
    canonicalUrl: `${canonicalUrl.replace(/\/$/, '')}/recruiter.html`,
    mode: 'recruiter',
    fontBaseUrl: './sf-fonts',
  });

  zip.file('index.html', indexHtml);
  zip.file('recruiter.html', recruiterHtml);
  zip.file('og.svg', renderOgSvg(profile, portfolio));
  zip.file('sitemap.xml', renderSitemapXml(canonicalUrl));
  zip.file('robots.txt', renderRobotsTxt(canonicalUrl));
  zip.file('career-profile.json', JSON.stringify(toJsonResume(profile), null, 2));

  if (sceneBundleBytes && sceneBundleBytes.byteLength > 0) {
    zip.file('sf-scene/sf-scene.js', sceneBundleBytes);
  }
  if (cinematicBundleBytes && cinematicBundleBytes.byteLength > 0) {
    zip.file('sf-scene/sf-cinematic.js', cinematicBundleBytes);
  }
  if (gameBundleBytes && gameBundleBytes.byteLength > 0) {
    zip.file('sf-scene/sf-game.js', gameBundleBytes);
  }
  if (worldFiles) {
    for (const [name, buf] of Object.entries(worldFiles)) {
      if (buf && buf.byteLength > 0) {
        zip.file(`sf-scene/worlds/${name}`, buf);
      }
    }
  }
  if (fontFiles) {
    for (const [name, buf] of Object.entries(fontFiles)) {
      if (buf && buf.byteLength > 0) {
        zip.file(`sf-fonts/${name}`, buf);
      }
    }
  }

  zip.file(
    'README.txt',
    [
      `${profile.basics.name} — Static Portfolio Bundle`,
      `Template: ${portfolio.templateKey} (${portfolio.defaultMode} default)`,
      '',
      'Files included:',
      '  - index.html               Primary portfolio entrypoint',
      '  - recruiter.html           Zero-JS paper-style Recruiter view',
      '  - og.svg                   OpenGraph card',
      '  - sitemap.xml              Sitemap',
      '  - robots.txt               Robots directives',
      '  - career-profile.json      JSON Resume 1.0 export',
      sceneBundleBytes ? '  - sf-scene/sf-scene.js     Progressive 3D WebGL bundle' : '',
      cinematicBundleBytes ? '  - sf-scene/sf-cinematic.js Cinematic particle, reveal & smooth scroll runtime' : '',
      gameBundleBytes ? '  - sf-scene/sf-game.js      Lazy Play Breakout mini-game chunk' : '',
      fontFiles && Object.keys(fontFiles).length > 0 ? '  - sf-fonts/*.woff2         Self-hosted display/body font subsets (offline ready)' : '',
      '',
      'Host this folder on GitHub Pages, Cloudflare Pages, Netlify, Vercel, or any static file host.',
    ]
      .filter(Boolean)
      .join('\n'),
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
