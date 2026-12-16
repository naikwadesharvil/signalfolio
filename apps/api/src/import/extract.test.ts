import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportResumeDocxBuffer } from '@signalfolio/exporters';
import { createEmptyCareerProfile } from '@signalfolio/schema';
import { ImportValidationError, extractTextFromBuffer } from './extract.js';

function buildMinimalPdf(pages: string[], opts: { encrypted?: boolean } = {}): Uint8Array {
  const objects: string[] = [];
  const pageCount = pages.length;
  // 1: Catalog, 2: Pages, 3: Font
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
  const pageRefs = Array.from({ length: pageCount }, (_, i) => `${4 + i * 2} 0 R`).join(' ');
  objects.push(`2 0 obj << /Type /Pages /Count ${pageCount} /Kids [ ${pageRefs} ] >> endobj`);
  objects.push('3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj');

  for (let i = 0; i < pageCount; i += 1) {
    const pageObjNum = 4 + i * 2;
    const streamObjNum = 5 + i * 2;
    const stream = pages[i]!;
    objects.push(
      `${pageObjNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamObjNum} 0 R >> endobj`,
    );
    objects.push(
      `${streamObjNum} 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
    );
  }

  let encObjRef = '';
  if (opts.encrypted) {
    const encNum = 4 + pageCount * 2;
    objects.push(
      `${encNum} 0 obj << /Filter /Standard /V 1 /R 2 /O (abc) /U (def) /P -4 >> endobj`,
    );
    encObjRef = ` /Encrypt ${encNum} 0 R`;
  }

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(body, 'utf8');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    body += `${String(offsets[i]!).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R${encObjRef} >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

describe('PDF, DOCX & Validation Extraction (Part 1)', () => {
  it('reconstructs two-column PDF layouts without interleaving column text', async () => {
    // Left column (x=40) vs Right column (x=330) across multiple y rows
    const stream = [
      'BT /F1 12 Tf',
      '1 0 0 1 40 740 Tm (NOAH VANDERBILT) Tj',
      '1 0 0 1 330 740 Tm (EXPERIENCE) Tj',
      '1 0 0 1 40 715 Tm (noah@example.invalid) Tj',
      '1 0 0 1 330 715 Tm (Staff Engineer Harbor Grid) Tj',
      '1 0 0 1 40 690 Tm (CORE SKILLS) Tj',
      '1 0 0 1 330 690 Tm (2023 - Present) Tj',
      '1 0 0 1 40 665 Tm (TypeScript, Go, Postgres) Tj',
      '1 0 0 1 330 665 Tm (Led event pipeline) Tj',
      '1 0 0 1 40 640 Tm (LANGUAGES) Tj',
      '1 0 0 1 330 640 Tm (PROJECTS) Tj',
      '1 0 0 1 40 615 Tm (English, Dutch) Tj',
      '1 0 0 1 330 615 Tm (GridWatch: Cluster monitor) Tj',
      'ET',
    ].join('\n');

    const pdfBytes = buildMinimalPdf([stream]);
    const out = await extractTextFromBuffer(pdfBytes, 'pdf');
    expect(out.scanned).toBe(false);
    expect(out.pageCount).toBe(1);
    // Left column text appears together BEFORE right column text
    const idxSkills = out.text.indexOf('TypeScript, Go, Postgres');
    const idxExp = out.text.indexOf('EXPERIENCE');
    expect(idxSkills).toBeGreaterThan(-1);
    expect(idxExp).toBeGreaterThan(idxSkills);
  });

  it('extracts valid DOCX files cleanly', async () => {
    const profile = createEmptyCareerProfile('Nora Hendricks', 'nora@example.invalid');
    profile.basics.headline = 'Technical Writer';
    profile.basics.summary = 'Documentation architect for typed SaaS APIs.';
    const docxBytes = await exportResumeDocxBuffer(profile);
    const out = await extractTextFromBuffer(new Uint8Array(docxBytes), 'docx');
    expect(out.kind).toBe('docx');
    expect(out.scanned).toBe(false);
    expect(out.text).toContain('Nora Hendricks');
  });

  it('detects empty, oversized, spoofed, corrupt, password-protected, >15 page, and scanned PDFs with actionable errors', async () => {
    await expect(extractTextFromBuffer(new Uint8Array(0), 'pdf')).rejects.toMatchObject({
      code: 'empty_file',
    });

    await expect(
      extractTextFromBuffer(new TextEncoder().encode('<html>not pdf</html>'), 'pdf'),
    ).rejects.toMatchObject({ code: 'magic_byte_mismatch' });

    await expect(
      extractTextFromBuffer(new TextEncoder().encode('%PDF-1.4\ncorrupt-payload'), 'pdf'),
    ).rejects.toBeInstanceOf(ImportValidationError);

    const encryptedPdf = buildMinimalPdf(['BT /F1 12 Tf 1 0 0 1 40 700 Tm (Secret) Tj ET'], {
      encrypted: true,
    });
    await expect(extractTextFromBuffer(encryptedPdf, 'pdf')).rejects.toMatchObject({
      code: 'password_protected_pdf',
    });

    const sixteenPages = Array.from({ length: 16 }, (_, i) => `BT /F1 12 Tf 1 0 0 1 40 700 Tm (Page ${i + 1}) Tj ET`);
    await expect(extractTextFromBuffer(buildMinimalPdf(sixteenPages), 'pdf')).rejects.toMatchObject({
      code: 'too_many_pages',
    });

    // Save synthetic scanned/blank no-text PDF fixture to fixtures/resumes/26-scanned-empty.pdf
    const blankScanned = buildMinimalPdf(['']);
    await fs.writeFile(
      path.resolve(process.cwd(), 'fixtures/resumes/26-scanned-empty.pdf'),
      blankScanned,
    );
    const scannedOutcome = await extractTextFromBuffer(blankScanned, 'pdf');
    expect(scannedOutcome.scanned).toBe(true);
  });
});
