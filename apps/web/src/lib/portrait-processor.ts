import type { PortraitData } from '@signalfolio/schema';

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * Loads an uploaded image in memory onto a fresh Canvas (which inherently strips
 * EXIF/IPTC/GPS metadata), crops around the chosen focus point, converts to
 * high-contrast monochrome, samples up to 6,500 luminance-weighted particle coordinates,
 * and pre-bakes a static halftone WebP fallback.
 */
export async function processPortraitFile(
  file: File,
  opts: { focusX: number; focusY: number; contrastBoost?: number; alt?: string },
): Promise<PortraitData> {
  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
    throw new Error('Please upload a PNG, JPG, or WebP portrait image.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Portrait image must be under 10 MB.');
  }

  const bitmap = await loadImageBitmap(file);
  try {
    return sampleImageToPortraitData(bitmap, opts);
  } finally {
    if ('close' in bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

async function loadImageBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file);
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}

function getSourceDims(src: ImageBitmap | HTMLImageElement): { w: number; h: number } {
  if ('naturalWidth' in src) {
    return { w: src.naturalWidth || src.width, h: src.naturalHeight || src.height };
  }
  return { w: src.width, h: src.height };
}

export function sampleImageToPortraitData(
  src: ImageBitmap | HTMLImageElement,
  opts: { focusX: number; focusY: number; contrastBoost?: number; alt?: string },
): PortraitData {
  const targetW = 240;
  const targetH = 300;
  const sampleCvs = document.createElement('canvas');
  sampleCvs.width = targetW;
  sampleCvs.height = targetH;
  const sCtx = sampleCvs.getContext('2d');
  if (!sCtx) throw new Error('Canvas 2D unavailable.');

  const { w: srcW, h: srcH } = getSourceDims(src);
  const targetAspect = targetW / targetH;
  const srcAspect = srcW / Math.max(1, srcH);

  let cropW = srcW;
  let cropH = srcH;
  if (srcAspect > targetAspect) {
    cropW = Math.round(srcH * targetAspect);
  } else {
    cropH = Math.round(srcW / targetAspect);
  }

  const maxOffsetX = Math.max(0, srcW - cropW);
  const maxOffsetY = Math.max(0, srcH - cropH);
  const sx = Math.round(Math.max(0, Math.min(maxOffsetX, opts.focusX * srcW - cropW / 2)));
  const sy = Math.round(Math.max(0, Math.min(maxOffsetY, opts.focusY * srcH - cropH / 2)));

  // Re-encoding into new canvas guarantees 0 EXIF metadata remains
  sCtx.fillStyle = '#050506';
  sCtx.fillRect(0, 0, targetW, targetH);
  sCtx.drawImage(src, sx, sy, cropW, cropH, 0, 0, targetW, targetH);

  const imgData = sCtx.getImageData(0, 0, targetW, targetH);
  const px = imgData.data;
  const contrast = opts.contrastBoost ?? 1.35;

  // Greyscale + high contrast + static ordered Bayer halftone output
  const htCvs = document.createElement('canvas');
  htCvs.width = targetW;
  htCvs.height = targetH;
  const hCtx = htCvs.getContext('2d');
  const htImg = hCtx ? hCtx.createImageData(targetW, targetH) : null;

  const candidates: Array<{ x: number; y: number; lum: number }> = [];

  for (let y = 0; y < targetH; y += 1) {
    for (let x = 0; x < targetW; x += 1) {
      const idx = (y * targetW + x) * 4;
      const r = px[idx] ?? 0;
      const g = px[idx + 1] ?? 0;
      const b = px[idx + 2] ?? 0;
      const rawLuma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Top-down portrait vignette + S-curve high contrast
      const normY = y / targetH;
      const topLight = 1.08 - normY * 0.22;
      const centered = (rawLuma * topLight - 0.5) * contrast + 0.5;
      const lum = Math.max(0, Math.min(1, centered));
      const lumByte = Math.round(lum * 255);

      if (htImg) {
        const threshold = (BAYER_4X4[y & 3]![x & 3]! + 0.5) / 16;
        const on = lum > threshold;
        htImg.data[idx] = on ? 236 : 5;
        htImg.data[idx + 1] = on ? 236 : 5;
        htImg.data[idx + 2] = on ? 240 : 6;
        htImg.data[idx + 3] = 255;
      }

      // Sample every 2px lattice where brightness clears dark threshold
      if ((x & 1) === 0 && (y & 1) === 0 && lumByte >= 34) {
        candidates.push({
          x: Math.round((x / (targetW - 1)) * 255),
          y: Math.round((y / (targetH - 1)) * 255),
          lum: lumByte,
        });
      }
    }
  }

  let halftoneWebp: string | undefined;
  if (hCtx && htImg) {
    hCtx.putImageData(htImg, 0, 0);
    const dataUrl = htCvs.toDataURL('image/webp', 0.8);
    halftoneWebp = dataUrl.startsWith('data:image/webp')
      ? dataUrl
      : htCvs.toDataURL('image/png');
  }

  // Uniformly thin to at most 6,500 crisp points to keep JSON/HTML slim
  const maxPts = 6500;
  const step = candidates.length > maxPts ? candidates.length / maxPts : 1;
  const selected: Array<{ x: number; y: number; lum: number }> = [];
  for (let i = 0; i < candidates.length && selected.length < maxPts; i += step) {
    selected.push(candidates[Math.floor(i)]!);
  }

  const buf = new Uint8Array(selected.length * 3);
  selected.forEach((pt, idx) => {
    buf[idx * 3] = pt.x;
    buf[idx * 3 + 1] = pt.y;
    buf[idx * 3 + 2] = pt.lum;
  });

  let bin = '';
  for (let i = 0; i < buf.length; i += 1) {
    bin += String.fromCharCode(buf[i]!);
  }
  const pointsB64 = btoa(bin);

  return {
    pointsB64,
    pointCount: selected.length,
    width: targetW,
    height: targetH,
    focusX: Number(opts.focusX.toFixed(3)),
    focusY: Number(opts.focusY.toFixed(3)),
    halftoneWebp,
    alt: opts.alt?.trim() || '',
    updatedAt: new Date().toISOString(),
  };
}
