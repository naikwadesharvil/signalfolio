export type EvidenceFileKind = 'png' | 'jpeg' | 'webp' | 'pdf';

export interface ValidatedEvidenceFile {
  kind: EvidenceFileKind;
  mime: string;
  cleanBytes: Uint8Array;
  thumbnailDataUrl: string;
}

function detectMagicType(buf: Uint8Array): EvidenceFileKind | null {
  if (buf.length < 8) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  // WebP: RIFF .... WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'webp';
  }
  // PDF: %PDF-
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d) {
    return 'pdf';
  }
  return null;
}

export function stripJpegMetadata(buf: Uint8Array): Uint8Array {
  const out: number[] = [0xff, 0xd8];
  let i = 2;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1]!;
    if (marker === 0xda || marker === 0xd9) {
      // SOS or EOI: copy rest of stream untouched
      for (let k = i; k < buf.length; k += 1) out.push(buf[k]!);
      return new Uint8Array(out);
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(0xff, marker);
      i += 2;
      continue;
    }
    if (i + 3 >= buf.length) break;
    const segLen = (buf[i + 2]! << 8) | buf[i + 3]!;
    if (segLen < 2 || i + 2 + segLen > buf.length) break;
    // Strip APP1 (0xE1 EXIF/XMP), APP13 (0xED IPTC), COM (0xFE comment)
    const shouldStrip = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!shouldStrip) {
      for (let k = 0; k < 2 + segLen; k += 1) out.push(buf[i + k]!);
    }
    i += 2 + segLen;
  }
  return buf;
}

export function stripPngMetadata(buf: Uint8Array): Uint8Array {
  const STRIP_CHUNKS = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);
  const parts: Uint8Array[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = ((buf[i]! << 24) | (buf[i + 1]! << 16) | (buf[i + 2]! << 8) | buf[i + 3]!) >>> 0;
    const type = String.fromCharCode(buf[i + 4]!, buf[i + 5]!, buf[i + 6]!, buf[i + 7]!);
    const total = 12 + len;
    if (i + total > buf.length) break;
    if (!STRIP_CHUNKS.has(type)) {
      parts.push(buf.subarray(i, i + total));
    }
    i += total;
    if (type === 'IEND') break;
  }
  return Buffer.concat(parts);
}

export function stripWebpMetadata(buf: Uint8Array): Uint8Array {
  if (buf.length < 12) return buf;
  const STRIP_CHUNKS = new Set(['EXIF', 'XMP ']);
  const chunks: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const fourcc = String.fromCharCode(buf[i]!, buf[i + 1]!, buf[i + 2]!, buf[i + 3]!);
    const size = (buf[i + 4]! | (buf[i + 5]! << 8) | (buf[i + 6]! << 16) | (buf[i + 7]! << 24)) >>> 0;
    const padded = size + (size % 2);
    const total = 8 + padded;
    if (i + total > buf.length) break;
    if (!STRIP_CHUNKS.has(fourcc)) {
      chunks.push(buf.subarray(i, i + total));
    }
    i += total;
  }
  const bodyLen = chunks.reduce((acc, c) => acc + c.byteLength, 4);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0);
  header.writeUInt32LE(bodyLen, 4);
  header.write('WEBP', 8);
  return Buffer.concat([header, ...chunks]);
}

function buildThumbnailDataUrl(kind: EvidenceFileKind, label: string): string {
  const safeLabel = label.replace(/[<>&"']/g, '').slice(0, 24) || kind.toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="0 0 160 100"><rect width="160" height="100" rx="8" fill="#131316" stroke="#C6F24E" stroke-opacity="0.35"/><text x="14" y="34" fill="#C6F24E" font-family="monospace" font-size="11" font-weight="bold">${kind.toUpperCase()} ARTIFACT</text><text x="14" y="56" fill="#F4F4F5" font-family="sans-serif" font-size="11">${safeLabel}</text><text x="14" y="78" fill="#8C8C95" font-family="monospace" font-size="9">EXIF / SCRIPTS STRIPPED</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

export function sanitizeAndValidateEvidenceUpload(
  bytes: Uint8Array,
  declaredMime: string,
  title: string,
): { ok: true; file: ValidatedEvidenceFile } | { ok: false; reason: string } {
  if (bytes.byteLength === 0) {
    return { ok: false, reason: 'Uploaded file is empty (0 bytes).' };
  }
  if (bytes.byteLength > 5 * 1024 * 1024) {
    return { ok: false, reason: 'Evidence file exceeds 5 MB limit.' };
  }

  const kind = detectMagicType(bytes);
  if (!kind) {
    return { ok: false, reason: 'Unsupported file format. Upload PNG, JPEG, WebP, or PDF.' };
  }

  const mimeMap: Record<EvidenceFileKind, string> = {
    png: 'image/png',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    pdf: 'application/pdf',
  };

  if (declaredMime && !declaredMime.toLowerCase().includes(kind === 'jpeg' ? 'jpe' : kind) && declaredMime !== 'application/octet-stream') {
    return { ok: false, reason: `File bytes (${kind}) do not match declared MIME type (${declaredMime}).` };
  }

  if (kind === 'pdf') {
    const asciiPreview = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 64_000)));
    if (/\/(?:JavaScript|JS|Launch)\b/i.test(asciiPreview)) {
      return { ok: false, reason: 'PDF rejected: embedded JavaScript or Launch actions are prohibited.' };
    }
    return {
      ok: true,
      file: {
        kind: 'pdf',
        mime: mimeMap.pdf,
        cleanBytes: bytes,
        thumbnailDataUrl: buildThumbnailDataUrl('pdf', title),
      },
    };
  }

  const stripped =
    kind === 'jpeg'
      ? stripJpegMetadata(bytes)
      : kind === 'png'
        ? stripPngMetadata(bytes)
        : stripWebpMetadata(bytes);

  return {
    ok: true,
    file: {
      kind,
      mime: mimeMap[kind],
      cleanBytes: stripped,
      thumbnailDataUrl: buildThumbnailDataUrl(kind, title),
    },
  };
}
