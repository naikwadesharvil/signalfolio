import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  createDefaultPortfolioDoc,
  createEmptyCareerProfile,
  makeProvenance,
} from '@signalfolio/schema';
import { extractText, getDocumentProxy } from 'unpdf';
import {
  exportResumeDocxBuffer,
  exportResumePdfBuffer,
  exportStaticSiteZipBuffer,
  renderAtsResumeHtml,
} from './index.js';

describe('@signalfolio/exporters (Phase A4 + B7 Exports)', () => {
  it('renders single-column ATS PDF that extracts cleanly in unpdf', async () => {
    const profile = createEmptyCareerProfile('Jordan Vance', 'jordan.vance@example.invalid');
    profile.basics.headline = 'Senior Full-Stack Engineer';
    profile.basics.summary = 'Builds TypeScript platforms and Postgres tools.';
    profile.experience.push({
      id: 'e1',
      company: 'Northwind Telemetry',
      role: 'Senior Software Engineer',
      startDate: '2024-01',
      current: true,
      highlights: [
        {
          id: 'h1',
          text: 'Cut p95 ingestion latency from 420ms to 110ms.',
          provenance: makeProvenance('typed'),
        },
      ],
      provenance: makeProvenance('typed'),
    });
    profile.projects.push({
      id: 'p1',
      name: 'TraceLite',
      tagline: 'Zero-dependency request tracer',
      description: 'Exports HTML flamegraphs.',
      outcome: '850 GitHub stars',
      techStack: ['TypeScript', 'PostgreSQL'],
      highlights: [],
      media: [],
      featured: true,
      provenance: makeProvenance('github'),
    });
    profile.activities.push({
      id: 'act1',
      type: 'club_leadership',
      title: 'ACM Systems Chapter President',
      organization: 'Cascade State University',
      role: 'President',
      startDate: '2020-09',
      description: 'Led weekly distributed systems reading group.',
      skills: ['TypeScript'],
      relatedProjectIds: ['p1'],
      evidenceIds: [],
      visibility: 'recruiter-only',
      order: 0,
      provenance: makeProvenance('typed'),
    });
    profile.activities.push({
      id: 'act-hidden',
      type: 'sports_arts',
      title: 'Hidden Draft Club',
      organization: 'Private',
      role: '',
      description: 'Should not appear in PDF.',
      skills: [],
      relatedProjectIds: [],
      evidenceIds: [],
      visibility: 'hidden',
      order: 1,
      provenance: makeProvenance('typed'),
    });

    const html = renderAtsResumeHtml(profile);
    expect(html).toContain('Jordan Vance');
    expect(html).toContain('ACM Systems Chapter President');
    expect(html).not.toContain('Hidden Draft Club');

    const pdfBytes = await exportResumePdfBuffer(profile);
    expect(pdfBytes.byteLength).toBeGreaterThan(2000);
    // Verify %PDF- header
    expect(String.fromCharCode(...pdfBytes.subarray(0, 5))).toBe('%PDF-');

    // Verify plain-text extractor parses cleanly
    const pdf = await getDocumentProxy(new Uint8Array(pdfBytes));
    const { text } = await extractText(pdf, { mergePages: true });
    expect(text).toContain('Jordan Vance');
    expect(text).toContain('Northwind Telemetry');
    expect(text).toContain('TraceLite');
  });

  it('exports valid DOCX resume (OOXML PK archive) and full static-site ZIP bundle', async () => {
    const profile = createEmptyCareerProfile('Jordan Vance', 'jordan.vance@example.invalid');
    profile.basics.headline = 'Senior Full-Stack Engineer';
    profile.projects.push({
      id: 'p1',
      name: 'TraceLite',
      tagline: 'Zero-dependency request tracer',
      description: 'Exports HTML flamegraphs.',
      outcome: '850 GitHub stars',
      techStack: ['TypeScript'],
      highlights: [],
      media: [],
      featured: true,
      provenance: makeProvenance('github'),
    });

    const docxBytes = await exportResumeDocxBuffer(profile);
    expect(String.fromCharCode(docxBytes[0]!, docxBytes[1]!)).toBe('PK');
    const docxArchive = await JSZip.loadAsync(docxBytes);
    const docXml = await docxArchive.file('word/document.xml')?.async('string');
    expect(docXml).toContain('Jordan Vance');
    expect(docXml).toContain('TraceLite');

    const portfolio = createDefaultPortfolioDoc('Jordan Vance', 'constellation');
    portfolio.defaultMode = 'immersive';
    const zipBytes = await exportStaticSiteZipBuffer({
      profile,
      portfolio,
      canonicalUrl: 'https://demo.example.invalid',
      sceneBundleBytes: Buffer.from('console.log("sf-scene");'),
    });
    expect(String.fromCharCode(zipBytes[0]!, zipBytes[1]!)).toBe('PK');
    const siteZip = await JSZip.loadAsync(zipBytes);
    expect(siteZip.file('index.html')).toBeTruthy();
    expect(siteZip.file('recruiter.html')).toBeTruthy();
    expect(siteZip.file('og.svg')).toBeTruthy();
    expect(siteZip.file('sitemap.xml')).toBeTruthy();
    expect(siteZip.file('robots.txt')).toBeTruthy();
    expect(siteZip.file('career-profile.json')).toBeTruthy();
    expect(siteZip.file('sf-scene/sf-scene.js')).toBeTruthy();
    const indexHtml = await siteZip.file('index.html')!.async('string');
    expect(indexHtml).toContain('Jordan Vance');

    // Cinematic offline ZIP bundle includes self-hosted fonts & lazy chunks
    const cinPort = createDefaultPortfolioDoc('Jordan Vance', 'cinematic');
    cinPort.defaultMode = 'immersive';
    const cinZipBytes = await exportStaticSiteZipBuffer({
      profile,
      portfolio: cinPort,
      canonicalUrl: 'https://demo-cinematic.example.invalid',
      sceneBundleBytes: Buffer.from('// scene'),
      cinematicBundleBytes: Buffer.from('// cinematic'),
      gameBundleBytes: Buffer.from('// game'),
      fontFiles: { 'syne-latin-800-normal.woff2': Buffer.from('fontbytes') },
    });
    const cinZip = await JSZip.loadAsync(cinZipBytes);
    expect(cinZip.file('sf-scene/sf-cinematic.js')).toBeTruthy();
    expect(cinZip.file('sf-scene/sf-game.js')).toBeTruthy();
    expect(cinZip.file('sf-fonts/syne-latin-800-normal.woff2')).toBeTruthy();
    const cinHtml = await cinZip.file('index.html')!.async('string');
    expect(cinHtml).toContain('./sf-scene/sf-cinematic.js');
    expect(cinHtml).toContain('./sf-fonts/syne-latin-800-normal.woff2');
  });
});
