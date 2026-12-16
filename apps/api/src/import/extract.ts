import { createRequire } from 'node:module';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import mammoth from 'mammoth';
import { getDocumentProxy } from 'unpdf';

export type ResumeFileKind = 'pdf' | 'docx' | 'txt' | 'json';

export type ImportErrorCode =
  | 'unsupported_format'
  | 'empty_file'
  | 'file_too_large'
  | 'magic_byte_mismatch'
  | 'password_protected_pdf'
  | 'too_many_pages'
  | 'corrupt_file'
  | 'scanned_pdf';

export class ImportValidationError extends Error {
  constructor(
    readonly code: ImportErrorCode,
    message: string,
    readonly nextStep: string,
    readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'ImportValidationError';
  }
}

export interface ExtractOutcome {
  kind: ResumeFileKind;
  text: string;
  scanned: boolean;
  pageCount: number;
  ocrUsed?: boolean;
  ocrAttempted?: boolean;
}

export interface ExtractOptions {
  enableOcr?: boolean;
  ocrTimeoutMs?: number;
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
    return (
      bytes.byteLength >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04
    );
  }
  const sample = bytes.subarray(0, Math.min(bytes.byteLength, 2048));
  for (const byte of sample) {
    if (byte === 0) return false;
  }
  return true;
}

interface PositionedSpan {
  str: string;
  x: number;
  y: number;
  width: number;
}

function groupSpansIntoText(spans: PositionedSpan[], pageWidth: number): string {
  if (spans.length === 0) return '';

  // Sort top-to-bottom (higher y first in PDF coordinate space), then left-to-right
  const sorted = [...spans].sort((a, b) => {
    if (Math.abs(b.y - a.y) > 4) return b.y - a.y;
    return a.x - b.x;
  });

  // Cluster by horizontal baseline
  const yRows: PositionedSpan[][] = [];
  for (const sp of sorted) {
    const lastRow = yRows[yRows.length - 1];
    if (lastRow && Math.abs((lastRow[0]?.y ?? 0) - sp.y) <= 4.5) {
      lastRow.push(sp);
    } else {
      yRows.push([sp]);
    }
  }

  // Detect 2-column / sidebar split across page when rows consistently have wide horizontal gaps
  const splitX = pageWidth * 0.42;
  let twoColRowCount = 0;
  for (const row of yRows) {
    const ordered = [...row].sort((a, b) => a.x - b.x);
    for (let i = 0; i < ordered.length - 1; i += 1) {
      const cur = ordered[i]!;
      const next = ordered[i + 1]!;
      const gap = next.x - (cur.x + cur.width);
      if (gap >= 28 && cur.x < splitX && next.x >= splitX * 0.9) {
        twoColRowCount += 1;
        break;
      }
    }
  }

  const isMultiColumn = yRows.length >= 6 && twoColRowCount / yRows.length >= 0.35;
  if (isMultiColumn) {
    const leftLines: string[] = [];
    const rightLines: string[] = [];
    for (const row of yRows) {
      const ordered = [...row].sort((a, b) => a.x - b.x);
      const leftText = ordered
        .filter((s) => s.x < splitX)
        .map((s) => s.str)
        .join(' ')
        .trim();
      const rightText = ordered
        .filter((s) => s.x >= splitX)
        .map((s) => s.str)
        .join(' ')
        .trim();
      if (leftText) leftLines.push(leftText);
      if (rightText) rightLines.push(rightText);
    }
    return [...leftLines, '', ...rightLines].join('\n').trim();
  }

  const lines: string[] = [];
  for (const row of yRows) {
    const ordered = [...row].sort((a, b) => a.x - b.x);
    let line = '';
    let prevEnd = 0;
    for (const seg of ordered) {
      if (!line) {
        line = seg.str;
      } else {
        const gap = seg.x - prevEnd;
        line += gap > 24 ? `    ${seg.str}` : gap > 2 ? ` ${seg.str}` : seg.str;
      }
      prevEnd = Math.max(prevEnd, seg.x + seg.width);
    }
    if (line.trim()) lines.push(line.trimEnd());
  }
  return lines.join('\n').trim();
}

function htmlTablesToStructuredText(html: string, fallbackRaw: string): string {
  // Convert HTML tables into markdown pipe rows while preserving paragraph/list line breaks
  let out = html
    .replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, (_m, rowInner: string) => {
      const cells = [...rowInner.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
        (c[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      );
      return cells.length >= 2 ? `\n| ${cells.join(' | ')} |\n` : `\n${cells.join(' ')}\n`;
    })
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner: string) => {
      const clean = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return clean ? `\n- ${clean}\n` : '\n';
    })
    .replace(/<\/?(?:p|div|h[1-6]|br)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (out.replace(/\s+/g, '').length < 20) {
    out = fallbackRaw;
  }
  return out;
}

// Pure-JS PNG encoder (zero native deps) for sending raw PDF bitmap scans into local Tesseract OCR
function encodeRgbaToPng(width: number, height: number, channels: 1 | 3 | 4, raw: Uint8Array): Buffer {
  const rowBytes = width * 4;
  const rawScanlines = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const outRow = y * (rowBytes + 1);
    rawScanlines[outRow] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      const dst = outRow + 1 + x * 4;
      if (channels === 4) {
        const src = (y * width + x) * 4;
        rawScanlines[dst] = raw[src] ?? 255;
        rawScanlines[dst + 1] = raw[src + 1] ?? 255;
        rawScanlines[dst + 2] = raw[src + 2] ?? 255;
        rawScanlines[dst + 3] = raw[src + 3] ?? 255;
      } else if (channels === 3) {
        const src = (y * width + x) * 3;
        rawScanlines[dst] = raw[src] ?? 255;
        rawScanlines[dst + 1] = raw[src + 1] ?? 255;
        rawScanlines[dst + 2] = raw[src + 2] ?? 255;
        rawScanlines[dst + 3] = 255;
      } else {
        const g = raw[y * width + x] ?? 255;
        rawScanlines[dst] = g;
        rawScanlines[dst + 1] = g;
        rawScanlines[dst + 2] = g;
        rawScanlines[dst + 3] = 255;
      }
    }
  }

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }

  function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcInput = Buffer.concat([typeBuf, data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(crcInput), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = deflateSync(rawScanlines);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function runOfflineOcrOnPdfPages(
  pdf: Awaited<ReturnType<typeof getDocumentProxy>>,
  timeoutMs = 15000,
): Promise<string> {
  const req = createRequire(import.meta.url);
  const { createWorker } = await import('tesseract.js');
  const engPkgPath = req.resolve('@tesseract.js-data/eng/package.json');
  const langPath = path.join(path.dirname(engPkgPath), '4.0.0');

  const imagesToOcr: Buffer[] = [];
  const maxOcrPages = Math.min(pdf.numPages, 3);
  for (let pNum = 1; pNum <= maxOcrPages; pNum += 1) {
    const page = await pdf.getPage(pNum);
    const opList = await page.getOperatorList();
    for (let i = 0; i < opList.fnArray.length; i += 1) {
      // OPS.paintImageXObject === 85 in pdfjs-dist
      if (opList.fnArray[i] === 85) {
        const objId = opList.argsArray[i]?.[0];
        if (typeof objId === 'string') {
          try {
            const img = await new Promise<{ width: number; height: number; data: Uint8Array; kind: number }>(
              (resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('image_timeout')), 1500);
                page.objs.get(objId, (val: unknown) => {
                  clearTimeout(timer);
                  resolve(val as { width: number; height: number; data: Uint8Array; kind: number });
                });
              },
            );
            if (img && img.width > 40 && img.height > 40 && img.data) {
              const channels: 1 | 3 | 4 =
                img.kind === 1 ? 1 : img.kind === 3 ? 4 : 3;
              imagesToOcr.push(encodeRgbaToPng(img.width, img.height, channels, img.data));
            }
          } catch {
            // Skip unreadable image object
          }
        }
      }
    }
  }

  if (imagesToOcr.length === 0) return '';

  const worker = await createWorker('eng', 1, {
    langPath,
    cacheMethod: 'none',
    gzip: true,
  });

  try {
    const parts: string[] = [];
    const deadline = Date.now() + timeoutMs;
    for (const pngBuf of imagesToOcr) {
      if (Date.now() > deadline) break;
      const result = await worker.recognize(pngBuf);
      if (result.data.text) parts.push(result.data.text);
    }
    return parts.join('\n').trim();
  } finally {
    await worker.terminate();
  }
}

export async function extractTextFromBuffer(
  bytes: Uint8Array,
  kind: ResumeFileKind,
  opts: ExtractOptions = {},
): Promise<ExtractOutcome> {
  if (bytes.byteLength === 0) {
    throw new ImportValidationError(
      'empty_file',
      'Uploaded file is empty (0 bytes).',
      'Choose a valid PDF or DOCX resume, or paste your resume text instead.',
    );
  }
  if (bytes.byteLength > MAX_BYTES) {
    throw new ImportValidationError(
      'file_too_large',
      `File size (${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MB) exceeds the 10 MB upload limit.`,
      'Export a smaller PDF/DOCX or paste your resume text directly.',
    );
  }
  if (!validateMagicBytes(bytes, kind)) {
    throw new ImportValidationError(
      'magic_byte_mismatch',
      `File signature does not match declared ${kind.toUpperCase()} format.`,
      'Upload an uncorrupted PDF or DOCX file, or paste your resume text.',
    );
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
    try {
      const [rawRes, htmlRes] = await Promise.all([
        mammoth.extractRawText({ buffer: Buffer.from(bytes) }),
        mammoth.convertToHtml({ buffer: Buffer.from(bytes) }),
      ]);
      const text = htmlRes.value
        ? htmlTablesToStructuredText(htmlRes.value, rawRes.value ?? '')
        : (rawRes.value ?? '');
      const nonWs = text.replace(/\s+/g, '');
      return {
        kind: 'docx',
        text,
        scanned: nonWs.length < 40,
        pageCount: 1,
      };
    } catch {
      throw new ImportValidationError(
        'corrupt_file',
        'Could not read this DOCX file — the archive appears corrupted.',
        'Re-save the document as DOCX or PDF in your editor, or paste your resume text.',
      );
    }
  }

  // Coordinate-aware PDF extraction via unpdf / pdfjs-dist
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    if (name === 'PasswordException' || /password|encrypted/i.test(msg)) {
      throw new ImportValidationError(
        'password_protected_pdf',
        'This PDF is password-protected or encrypted.',
        'Unlock and re-export the PDF without a password, upload a DOCX, or paste the resume text.',
        422,
      );
    }
    throw new ImportValidationError(
      'corrupt_file',
      'Unable to parse PDF file structure.',
      'Re-export the file as PDF or DOCX, or paste your resume text instead.',
    );
  }

  const pageCount = pdf.numPages;
  if (pageCount > MAX_PDF_PAGES) {
    throw new ImportValidationError(
      'too_many_pages',
      `PDF exceeds the ${MAX_PDF_PAGES}-page limit (${pageCount} pages).`,
      'Trim older pages or paste the most relevant sections directly.',
    );
  }

  const pageTexts: string[] = [];
  for (let p = 1; p <= pageCount; p += 1) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const spans: PositionedSpan[] = [];
    for (const rawItem of content.items) {
      const item = rawItem as { str?: string; transform?: number[]; width?: number };
      if (typeof item.str === 'string' && item.str.trim()) {
        spans.push({
          str: item.str,
          x: Number(item.transform?.[4] ?? 0),
          y: Number(item.transform?.[5] ?? 0),
          width: Number(item.width ?? 0),
        });
      }
    }
    pageTexts.push(groupSpansIntoText(spans, viewport.width));
  }

  let normalized = pageTexts.filter(Boolean).join('\n\n').trim();
  let nonWs = normalized.replace(/\s+/g, '');
  let ocrUsed = false;
  let ocrAttempted = false;

  if (nonWs.length < 40 && opts.enableOcr) {
    ocrAttempted = true;
    try {
      const ocrText = await runOfflineOcrOnPdfPages(pdf, opts.ocrTimeoutMs ?? 15000);
      if (ocrText.replace(/\s+/g, '').length >= 40) {
        normalized = ocrText;
        nonWs = normalized.replace(/\s+/g, '');
        ocrUsed = true;
      }
    } catch {
      // OCR gracefully degrades to scanned manual entry
    }
  }

  return {
    kind: 'pdf',
    text: normalized,
    scanned: nonWs.length < 40,
    pageCount,
    ocrUsed,
    ocrAttempted,
  };
}
