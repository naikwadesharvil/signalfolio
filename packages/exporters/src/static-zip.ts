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
}

export async function exportStaticSiteZipBuffer(
  options: StaticSiteZipOptions,
): Promise<Buffer> {
  const { profile, portfolio, canonicalUrl, sceneBundleBytes } = options;
  const zip = new JSZip();

  const indexHtml = renderPortfolioHtml({
    profile,
    portfolio,
    canonicalUrl,
    mode: portfolio.defaultMode,
  });

  const recruiterHtml = renderPortfolioHtml({
    profile,
    portfolio,
    canonicalUrl: `${canonicalUrl.replace(/\/$/, '')}/recruiter.html`,
    mode: 'recruiter',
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

  zip.file(
    'README.txt',
    [
      `${profile.basics.name} — Static Portfolio Bundle`,
      `Template: ${portfolio.templateKey} (${portfolio.defaultMode} default)`,
      '',
      'Files included:',
      '  - index.html          Primary portfolio entrypoint',
      '  - recruiter.html      Zero-JS paper-style Recruiter view',
      '  - og.svg              OpenGraph card',
      '  - sitemap.xml         Sitemap',
      '  - robots.txt          Robots directives',
      '  - career-profile.json JSON Resume 1.0 export',
      sceneBundleBytes ? '  - sf-scene/sf-scene.js Progressive 3D WebGL bundle' : '',
      '',
      'Host this folder on GitHub Pages, Cloudflare Pages, Netlify, Vercel, or any static web server.',
    ]
      .filter(Boolean)
      .join('\n'),
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
