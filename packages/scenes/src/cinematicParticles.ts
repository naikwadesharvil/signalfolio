export interface PortraitSampleInput {
  pointsB64: string;
  pointCount: number;
  width: number;
  height: number;
  focusX: number;
  focusY: number;
}

export interface CinematicParticleOptions {
  container: HTMLElement;
  name: string;
  structColor: string;
  accentColor: string;
  portrait?: PortraitSampleInput | null;
  heroTreatment: 'photo-particles' | 'name-particles';
  initialTier?: 'high' | 'medium' | 'low';
  reducedMotion?: boolean;
  startScattered?: boolean;
  onDowngrade?: () => void;
  onWebGLFailed?: () => void;
}

export interface CinematicParticleController {
  destroy: () => void;
  triggerCondense: () => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [1, 0.48, 0.24];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function decodePortraitAnchors(pointsB64: string, maxPoints: number): Float32Array {
  let bytes: Uint8Array;
  try {
    const bin = atob(pointsB64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  } catch {
    return new Float32Array(0);
  }
  const count = Math.min(maxPoints, Math.floor(bytes.length / 3));
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const x = bytes[i * 3]! / 255;
    const y = bytes[i * 3 + 1]! / 255;
    const lum = bytes[i * 3 + 2]! / 255;
    out[i * 3] = x * 2 - 1;
    out[i * 3 + 1] = -(y * 2 - 1);
    out[i * 3 + 2] = lum;
  }
  return out;
}

function sampleNameAnchors(name: string): Float32Array {
  const label = (name.trim().split(/\s+/)[0] || name || 'SIGNAL').toUpperCase().slice(0, 14);
  const cvs = document.createElement('canvas');
  cvs.width = 280;
  cvs.height = 140;
  const ctx = cvs.getContext('2d');
  if (!ctx) return new Float32Array(0);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, cvs.width, cvs.height);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = label.length > 8 ? 44 : 58;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(label, cvs.width / 2, cvs.height / 2);

  const img = ctx.getImageData(0, 0, cvs.width, cvs.height).data;
  const pts: number[] = [];
  for (let y = 0; y < cvs.height; y += 2) {
    for (let x = 0; x < cvs.width; x += 2) {
      const idx = (y * cvs.width + x) * 4;
      const v = img[idx] ?? 0;
      if (v > 64) {
        const nx = (x / cvs.width) * 1.65 - 0.825;
        const ny = -((y / cvs.height) * 1.15 - 0.575);
        pts.push(nx, ny, v / 255);
      }
    }
  }
  return new Float32Array(pts);
}

const VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_target;
layout(location = 1) in vec2 a_random;
layout(location = 2) in float a_lum;
layout(location = 3) in float a_seed;
layout(location = 4) in float a_kind; // 0 = portrait/name, 1 = star dust

uniform float u_time;
uniform float u_scatter;
uniform vec2 u_pointer;
uniform float u_pointer_active;
uniform float u_dpr;
uniform float u_base_size;

out float v_lum;
out float v_kind;
out float v_seed;

void main() {
  vec2 pos = mix(a_target, a_random, clamp(u_scatter, 0.0, 1.0));

  // Gentle breathing and drift (top-down atmospheric cadence)
  float breath = sin(u_time * 1.1 + a_seed * 6.2831) * 0.008;
  float driftX = cos(u_time * 0.45 + a_seed * 12.56) * (a_kind > 0.5 ? 0.025 : 0.005);
  pos += vec2(driftX, breath);

  // Pointer repulsion field
  if (u_pointer_active > 0.01) {
    vec2 diff = pos - u_pointer;
    float dist = length(diff);
    float radius = 0.28;
    if (dist < radius && dist > 0.0001) {
      float force = (1.0 - dist / radius);
      force = force * force * 0.16 * u_pointer_active;
      pos += normalize(diff) * force;
    }
  }

  gl_Position = vec4(pos, 0.0, 1.0);
  float topLight = clamp(0.65 + pos.y * 0.35, 0.35, 1.15);
  v_lum = a_lum * topLight;
  v_kind = a_kind;
  v_seed = a_seed;

  float sizeScale = a_kind > 0.5 ? (0.6 + fract(a_seed * 7.3) * 0.8) : (0.75 + a_lum * 0.95);
  gl_PointSize = u_base_size * u_dpr * sizeScale;
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;

uniform vec3 u_accent;
in float v_lum;
in float v_kind;
in float v_seed;

out vec4 outColor;

void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float r2 = dot(c, c);
  if (r2 > 0.25) discard;

  float alpha = smoothstep(0.25, 0.04, r2);
  vec3 mono = mix(vec3(0.45, 0.46, 0.50), vec3(0.96, 0.96, 0.97), clamp(v_lum, 0.0, 1.0));

  if (v_kind > 0.5) {
    // Sparse dust particles: mostly muted silver, occasional warm accent spark
    float isWarm = step(0.86, fract(v_seed * 19.7));
    vec3 dustCol = mix(vec3(0.56, 0.58, 0.64), u_accent, isWarm);
    outColor = vec4(dustCol, alpha * 0.48);
  } else {
    outColor = vec4(mono, alpha * clamp(0.35 + v_lum * 0.65, 0.18, 0.96));
  }
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export function mountCinematicParticleField(
  opts: CinematicParticleOptions,
): CinematicParticleController {
  const reducedMotion = Boolean(opts.reducedMotion);
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  let particleCap = isMobile || opts.initialTier === 'low' ? 10_000 : 30_000;

  if (reducedMotion) {
    opts.onWebGLFailed?.();
    return { destroy: () => {}, triggerCondense: () => {} };
  }

  const canvas = document.createElement('canvas');
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.pointerEvents = 'none';
  canvas.setAttribute('aria-hidden', 'true');

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });

  if (!gl) {
    opts.onWebGLFailed?.();
    return { destroy: () => {}, triggerCondense: () => {} };
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!vs || !fs || !program) {
    opts.onWebGLFailed?.();
    return { destroy: () => {}, triggerCondense: () => {} };
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    opts.onWebGLFailed?.();
    return { destroy: () => {}, triggerCondense: () => {} };
  }

  // Build particle buffers (seeded deterministic PRNG for crisp silhouette expansion)
  const anchors =
    opts.heroTreatment === 'photo-particles' && opts.portrait?.pointsB64
      ? decodePortraitAnchors(opts.portrait.pointsB64, 16000)
      : sampleNameAnchors(opts.name);

  if (anchors.length < 30) {
    opts.onWebGLFailed?.();
    return { destroy: () => {}, triggerCondense: () => {} };
  }

  const anchorCount = Math.floor(anchors.length / 3);
  const targetData = new Float32Array(particleCap * 2);
  const randomData = new Float32Array(particleCap * 2);
  const lumData = new Float32Array(particleCap);
  const seedData = new Float32Array(particleCap);
  const kindData = new Float32Array(particleCap);

  const dustStart = Math.floor(particleCap * 0.88);
  let prng = 133791;
  const rand = () => {
    prng = (prng * 1664525 + 1013904223) >>> 0;
    return prng / 4294967296;
  };

  for (let i = 0; i < particleCap; i += 1) {
    seedData[i] = rand();
    randomData[i * 2] = (rand() * 2 - 1) * 1.15;
    randomData[i * 2 + 1] = (rand() * 2 - 1) * 1.15;

    if (i < dustStart) {
      const aIdx = (i * 7919) % anchorCount;
      const jitter = 0.011;
      targetData[i * 2] = anchors[aIdx * 3]! + (rand() - 0.5) * jitter;
      targetData[i * 2 + 1] = anchors[aIdx * 3 + 1]! + (rand() - 0.5) * jitter;
      lumData[i] = anchors[aIdx * 3 + 2]!;
      kindData[i] = 0;
    } else {
      targetData[i * 2] = (rand() * 2 - 1) * 0.98;
      targetData[i * 2 + 1] = (rand() * 2 - 1) * 0.98;
      lumData[i] = 0.45 + rand() * 0.4;
      kindData[i] = 1;
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const bindAttr = (loc: number, data: Float32Array, size: number) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return buf;
  };

  const bTarget = bindAttr(0, targetData, 2);
  const bRandom = bindAttr(1, randomData, 2);
  const bLum = bindAttr(2, lumData, 1);
  const bSeed = bindAttr(3, seedData, 1);
  const bKind = bindAttr(4, kindData, 1);

  const uTime = gl.getUniformLocation(program, 'u_time');
  const uScatter = gl.getUniformLocation(program, 'u_scatter');
  const uPointer = gl.getUniformLocation(program, 'u_pointer');
  const uPointerActive = gl.getUniformLocation(program, 'u_pointer_active');
  const uDpr = gl.getUniformLocation(program, 'u_dpr');
  const uBaseSize = gl.getUniformLocation(program, 'u_base_size');
  const uAccent = gl.getUniformLocation(program, 'u_accent');

  // Hide static image under live canvas cleanly once WebGL2 succeeds
  const fallbackImg = opts.container.querySelector<HTMLElement>('.sf-halftone-fallback, .sf-hero-name-particle-fallback');
  if (fallbackImg) fallbackImg.style.opacity = '0';
  opts.container.appendChild(canvas);

  let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rect = opts.container.getBoundingClientRect();
    canvas.width = Math.max(2, Math.round(rect.width * dpr));
    canvas.height = Math.max(2, Math.round(rect.height * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  resize();

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(opts.container);

  let pointerX = 0;
  let pointerY = 0;
  let pointerActive = 0;
  let targetPointerActive = 0;

  const onPointerMove = (e: PointerEvent) => {
    const rect = opts.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    targetPointerActive = 1;
  };
  const onPointerLeave = () => {
    targetPointerActive = 0;
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  opts.container.addEventListener('pointerleave', onPointerLeave);

  let inView = true;
  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            inView = entries[0]?.isIntersecting ?? true;
          },
          { threshold: 0.05 },
        )
      : null;
  io?.observe(opts.container);

  let scatter = opts.startScattered ? 1.0 : 0.0;
  let rafId = 0;
  let lastTime = performance.now();
  let slowAccumMs = 0;
  let downgraded = opts.initialTier === 'low';
  const [ar, ag, ab] = hexToRgb(opts.accentColor);
  let destroyed = false;

  const drawFrame = (now: number) => {
    if (destroyed) return;
    rafId = requestAnimationFrame(drawFrame);

    const deltaMs = now - lastTime;
    lastTime = now;

    if (!inView || document.hidden) return;

    // Auto-downgrade when frame time exceeds 20ms for 2s
    if (!downgraded && deltaMs > 20 && deltaMs < 250) {
      slowAccumMs += deltaMs;
      if (slowAccumMs >= 2000) {
        downgraded = true;
        particleCap = Math.min(particleCap, 10_000);
        opts.onDowngrade?.();
      }
    } else {
      slowAccumMs = Math.max(0, slowAccumMs - 16);
    }

    scatter = Math.max(0, scatter - deltaMs * 0.00075);
    pointerActive += (targetPointerActive - pointerActive) * 0.1;

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniform1f(uTime, now * 0.001);
    gl.uniform1f(uScatter, scatter);
    gl.uniform2f(uPointer, pointerX, pointerY);
    gl.uniform1f(uPointerActive, pointerActive);
    gl.uniform1f(uDpr, dpr);
    gl.uniform1f(uBaseSize, isMobile ? 1.85 : 1.7);
    gl.uniform3f(uAccent, ar, ag, ab);

    gl.drawArrays(gl.POINTS, 0, particleCap);
  };

  rafId = requestAnimationFrame(drawFrame);

  return {
    triggerCondense: () => {
      scatter = 1.0;
    },
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      io?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      opts.container.removeEventListener('pointerleave', onPointerLeave);
      [bTarget, bRandom, bLum, bSeed, bKind].forEach((b) => gl.deleteBuffer(b));
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      canvas.remove();
      if (fallbackImg) fallbackImg.style.opacity = '';
    },
  };
}
