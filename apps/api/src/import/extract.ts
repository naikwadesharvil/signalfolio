import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

export type ResumeFileKind = 'pdf' | 'docx' | 'txt' | 'json';

export interface ExtractOutcome {
  kind: ResumeFileKind;
  text: string;
  scanned: boolean;
  pageCount: number;
}

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_PDF_PAGES = 15;

export function detectKindFromFilename(filename: string): ResumeFileKind | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'txt';
  return null;
}

export function validateMagicBytes(bytes: Uint8Array, kind: ResumeFileKind): boolean {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
    return false;
  }
  if (kind === 'pdf') {
    // %PDF-
    return (
      bytes.byteLength >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  }
  if (kind === 'docx') {
    // PK\x03\x04
    return (
      bytes.byteLength >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04
    );
  }
  // txt / json: reject NUL bytes
  const sample = bytes.subarray(0, Math.min(bytes.byteLength, 2048));
  for (const byte of sample) {
    if (byte === 0) return false;
  }
  return true;
}

export async function extractTextFromBuffer(
  bytes: Uint8Array,
  kind: ResumeFileKind,
): Promise<ExtractOutcome> {
  if (!validateMagicBytes(bytes, kind)) {
    throw new Error(`File signature does not match declared ${kind.toUpperCase()} format.`);
  }

  if (kind === 'txt' || kind === 'json') {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const nonWs = text.replace(/\s+/g, '');
    return {
      kind,
      text,
      scanned: nonWs.length < 20,
      pageCount: 1,
    };
  }

  if (kind === 'docx') {
    const res = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    const text = res.value ?? '';
    const nonWs = text.replace(/\s+/g, '');
    return {
      kind: 'docx',
      text,
      scanned: nonWs.length < 40,
      pageCount: 1,
    };
  }

  // PDF via unpdf
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const pageCount = pdf.numPages;
  if (pageCount > MAX_PDF_PAGES) {
    throw new Error(`PDF exceeds the ${MAX_PDF_PAGES}-page limit (${pageCount} pages).`);
  }
  const { text } = await extractText(pdf, { mergePages: true });
  const normalized = typeof text === 'string' ? text : '';
  const nonWs = normalized.replace(/\s+/g, '');
  return {
    kind: 'pdf',
    text: normalized,
    scanned: nonWs.length < 40,
    pageCount,
  };
}
