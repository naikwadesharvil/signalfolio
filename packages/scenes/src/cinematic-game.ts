// Built-in 5x7 bitmap font glyphs (5 bits wide, 7 rows tall)
const GLYPHS_5X7: Record<string, number[]> = {
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11100, 0b10010, 0b10001, 0b10001, 0b10001, 0b10010, 0b11100],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01110],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b10010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  '0': [0b01110, 0b10011, 0b10101, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  '3': [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b01110, 0b10000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00001, 0b01110],
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 0b01100, 0b01100],
  '-': [0, 0, 0, 0b01110, 0, 0, 0],
  '!': [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0, 0b00100],
  '?': [0b01110, 0b10001, 0b00001, 0b00110, 0b00100, 0, 0b00100],
};

interface Brick {
  x: number;
  y: number;
  r: number;
  alive: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface BreakoutMountOptions {
  canvas: HTMLCanvasElement;
  hudEl: HTMLElement | null;
  overlayEl: HTMLElement | null;
  startBtn: HTMLButtonElement | null;
  touchRow: HTMLElement | null;
  leftBtn: HTMLButtonElement | null;
  rightBtn: HTMLButtonElement | null;
  phrase: string;
  accentColor: string;
  structColor: string;
  reducedMotion: boolean;
}

const BEST_SCORE_KEY = 'sf_play_best_v1';

function readBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    const num = Number(raw ?? '0');
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function writeBestScore(score: number) {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch {
    // ignore storage limits
  }
}

function buildDotMatrixBricks(phrase: string, width: number, height: number): Brick[] {
  const clean = (phrase || 'SIGNAL').toUpperCase().replace(/[^A-Z0-9 .\-!?]/g, '').slice(0, 24) || 'SIGNAL';
  // Split into 2 lines automatically if > 11 chars
  let lines: string[] = [clean];
  if (clean.length > 11) {
    const mid = Math.floor(clean.length / 2);
    const spaceIdx = clean.lastIndexOf(' ', mid + 2);
    if (spaceIdx > 2 && spaceIdx < clean.length - 1) {
      lines = [clean.slice(0, spaceIdx), clean.slice(spaceIdx + 1)];
    } else {
      lines = [clean.slice(0, 11), clean.slice(11)];
    }
  }

  const maxLineLen = Math.max(...lines.map((l) => l.length));
  const totalCols = Math.max(1, maxLineLen * 6 - 1);
  const availW = width - 72;
  const cell = Math.min(12, Math.max(4.5, availW / totalCols));
  const brickR = Math.max(1.8, cell * 0.36);

  const bricks: Brick[] = [];
  const startY = height * 0.14;

  lines.forEach((line, lineIdx) => {
    const lineCols = line.length * 6 - 1;
    const startX = (width - lineCols * cell) / 2;
    const lineTop = startY + lineIdx * (cell * 8.6);

    for (let ci = 0; ci < line.length; ci += 1) {
      const ch = line[ci] ?? ' ';
      const glyph = GLYPHS_5X7[ch] ?? GLYPHS_5X7[' ']!;
      for (let row = 0; row < 7; row += 1) {
        const mask = glyph[row] ?? 0;
        for (let col = 0; col < 5; col += 1) {
          if ((mask >> (4 - col)) & 1) {
            bricks.push({
              x: startX + (ci * 6 + col) * cell + cell / 2,
              y: lineTop + row * cell + cell / 2,
              r: brickR,
              alive: true,
            });
          }
        }
      }
    }
  });

  return bricks;
}

export function mountBreakoutGame(opts: BreakoutMountOptions): () => void {
  const { canvas, hudEl, overlayEl, startBtn, touchRow, leftBtn, rightBtn } = opts;
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const W = canvas.width || 760;
  const H = canvas.height || 320;

  let bestScore = readBestScore();
  let score = 0;
  let running = false;
  let finished = false;
  let inView = true;

  const paddleW = Math.max(76, Math.round(W * 0.13));
  const paddleH = 10;
  let paddleX = (W - paddleW) / 2;
  const paddleY = H - 24;

  let ballX = W / 2;
  let ballY = paddleY - 12;
  let ballVx = 3.2;
  let ballVy = -3.4;
  const ballR = 6;

  let bricks = buildDotMatrixBricks(opts.phrase, W, H);
  let sparks: Spark[] = [];

  const keys = { left: false, right: false };

  const updateHud = () => {
    if (score > bestScore) {
      bestScore = score;
      writeBestScore(bestScore);
    }
    if (hudEl) {
      hudEl.textContent = `Score: ${score} · Best: ${bestScore}`;
    }
  };

  const resetGame = () => {
    score = 0;
    paddleX = (W - paddleW) / 2;
    ballX = W / 2;
    ballY = paddleY - 12;
    ballVx = (Math.random() > 0.5 ? 1 : -1) * 3.2;
    ballVy = -3.4;
    bricks = buildDotMatrixBricks(opts.phrase, W, H);
    sparks = [];
    finished = false;
    updateHud();
  };

  const draw = () => {
    ctx.fillStyle = '#050506';
    ctx.fillRect(0, 0, W, H);

    // Subtle top hairline
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(0, 0.5);
    ctx.lineTo(W, 0.5);
    ctx.stroke();

    // Bricks
    for (let i = 0; i < bricks.length; i += 1) {
      const b = bricks[i]!;
      if (!b.alive) continue;
      ctx.fillStyle = '#F4F4F5';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sparks
    if (!opts.reducedMotion) {
      for (let i = 0; i < sparks.length; i += 1) {
        const sp = sparks[i]!;
        ctx.fillStyle = opts.accentColor;
        ctx.globalAlpha = Math.max(0, sp.life);
        ctx.fillRect(sp.x, sp.y, 2.5, 2.5);
      }
      ctx.globalAlpha = 1;
    }

    // Paddle
    ctx.fillStyle = opts.accentColor;
    ctx.fillRect(paddleX, paddleY, paddleW, paddleH);

    // Ball
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.arc(ballX, ballY, ballR, 0, Math.PI * 2);
    ctx.fill();
  };

  // Initial static render so bricks show behind "Press to play"
  updateHud();
  draw();

  if (touchRow && typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
    touchRow.style.display = 'flex';
  }

  let rafId = 0;

  const stepPhysics = () => {
    if (keys.left) paddleX -= 6.2;
    if (keys.right) paddleX += 6.2;
    paddleX = Math.max(0, Math.min(W - paddleW, paddleX));

    if (opts.reducedMotion) {
      // Reduced-motion mode: calm manual pulse clearing nearest bricks above paddle
      return;
    }

    ballX += ballVx;
    ballY += ballVy;

    if (ballX - ballR < 0) {
      ballX = ballR;
      ballVx = Math.abs(ballVx);
    } else if (ballX + ballR > W) {
      ballX = W - ballR;
      ballVx = -Math.abs(ballVx);
    }
    if (ballY - ballR < 0) {
      ballY = ballR;
      ballVy = Math.abs(ballVy);
    }

    // Paddle bounce
    if (
      ballVy > 0 &&
      ballY + ballR >= paddleY &&
      ballY - ballR <= paddleY + paddleH &&
      ballX >= paddleX - 4 &&
      ballX <= paddleX + paddleW + 4
    ) {
      const hitOffset = (ballX - (paddleX + paddleW / 2)) / (paddleW / 2);
      ballVx = hitOffset * 4.4;
      ballVy = -Math.max(2.9, Math.abs(ballVy));
      ballY = paddleY - ballR - 1;
    }

    // Bricks collision
    let remaining = 0;
    for (let i = 0; i < bricks.length; i += 1) {
      const b = bricks[i]!;
      if (!b.alive) continue;
      remaining += 1;
      const dx = ballX - b.x;
      const dy = ballY - b.y;
      if (dx * dx + dy * dy <= (b.r + ballR) * (b.r + ballR)) {
        b.alive = false;
        remaining -= 1;
        score += 10;
        ballVy = -ballVy;
        for (let s = 0; s < 6; s += 1) {
          const ang = (Math.PI * 2 * s) / 6;
          sparks.push({
            x: b.x,
            y: b.y,
            vx: Math.cos(ang) * (1.2 + Math.random() * 1.8),
            vy: Math.sin(ang) * (1.2 + Math.random() * 1.8),
            life: 1,
          });
        }
        updateHud();
        break;
      }
    }

    sparks = sparks
      .map((s) => ({ ...s, x: s.x + s.vx, y: s.y + s.vy, life: s.life - 0.06 }))
      .filter((s) => s.life > 0);

    if (remaining === 0) {
      running = false;
      finished = true;
      if (overlayEl && startBtn) {
        startBtn.textContent = `Cleared (${score} pts) · Play again`;
        overlayEl.style.display = 'flex';
      }
    } else if (ballY - ballR > H) {
      running = false;
      finished = true;
      if (overlayEl && startBtn) {
        startBtn.textContent = `Game over (${score} pts) · Try again`;
        overlayEl.style.display = 'flex';
      }
    }
  };

  const loop = () => {
    if (!running) return;
    if (inView && !document.hidden) {
      stepPhysics();
      draw();
    }
    rafId = requestAnimationFrame(loop);
  };

  const startPlay = () => {
    if (finished || bricks.every((b) => !b.alive)) resetGame();
    running = true;
    if (overlayEl) overlayEl.style.display = 'none';
    if (opts.reducedMotion) {
      // Static calm step action: pulse upward column clear
      draw();
    } else {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(loop);
    }
  };

  const reducedPulse = () => {
    if (!opts.reducedMotion || !running) return;
    const center = paddleX + paddleW / 2;
    let cleared = false;
    for (let i = bricks.length - 1; i >= 0; i -= 1) {
      const b = bricks[i]!;
      if (b.alive && Math.abs(b.x - center) < paddleW * 0.6) {
        b.alive = false;
        score += 10;
        cleared = true;
        break;
      }
    }
    if (cleared) {
      updateHud();
      draw();
      if (bricks.every((b) => !b.alive)) {
        running = false;
        finished = true;
        if (overlayEl && startBtn) {
          startBtn.textContent = `Cleared (${score} pts) · Play again`;
          overlayEl.style.display = 'flex';
        }
      }
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      keys.left = true;
      if (opts.reducedMotion && running) {
        paddleX = Math.max(0, paddleX - 24);
        draw();
      }
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      keys.right = true;
      if (opts.reducedMotion && running) {
        paddleX = Math.min(W - paddleW, paddleX + 24);
        draw();
      }
    } else if (e.key === ' ' && opts.reducedMotion && running) {
      e.preventDefault();
      reducedPulse();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!running) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (e.clientX - rect.left) / rect.width;
    paddleX = Math.max(0, Math.min(W - paddleW, ratio * W - paddleW / 2));
    if (opts.reducedMotion) draw();
  };

  const onCanvasClick = () => {
    if (opts.reducedMotion && running) reducedPulse();
  };

  const onLeftDown = () => {
    keys.left = true;
    if (opts.reducedMotion && running) {
      paddleX = Math.max(0, paddleX - 24);
      draw();
    }
  };
  const onLeftUp = () => {
    keys.left = false;
  };
  const onRightDown = () => {
    keys.right = true;
    if (opts.reducedMotion && running) {
      paddleX = Math.min(W - paddleW, paddleX + 24);
      draw();
    }
  };
  const onRightUp = () => {
    keys.right = false;
  };

  const handleStartClick = () => {
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent('sf:game-play'));
    }
    startPlay();
  };
  startBtn?.addEventListener('click', handleStartClick);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('click', onCanvasClick);
  leftBtn?.addEventListener('pointerdown', onLeftDown);
  leftBtn?.addEventListener('pointerup', onLeftUp);
  rightBtn?.addEventListener('pointerdown', onRightDown);
  rightBtn?.addEventListener('pointerup', onRightUp);

  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            inView = entries[0]?.isIntersecting ?? true;
          },
          { threshold: 0.1 },
        )
      : null;
  io?.observe(canvas);

  return () => {
    running = false;
    cancelAnimationFrame(rafId);
    io?.disconnect();
    startBtn?.removeEventListener('click', handleStartClick);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('click', onCanvasClick);
    leftBtn?.removeEventListener('pointerdown', onLeftDown);
    leftBtn?.removeEventListener('pointerup', onLeftUp);
    rightBtn?.removeEventListener('pointerdown', onRightDown);
    rightBtn?.removeEventListener('pointerup', onRightUp);
  };
}
