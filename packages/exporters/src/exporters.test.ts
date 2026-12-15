import { describe, expect, it } from 'vitest';
import { createEmptyCareerProfile, makeProvenance } from '@signalfolio/schema';
import { extractText, getDocumentProxy } from 'unpdf';
import { exportResumePdfBuffer, renderAtsResumeHtml } from './index.js';

describe('@signalfolio/exporters (Phase A4 ATS PDF)', () => {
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

    const html = renderAtsResumeHtml(profile);
    expect(html).toContain('Jordan Vance');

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
});
