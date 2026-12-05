import {
  COLS,
  VISIBLE_ROWS,
  HIDDEN_ROWS,
  PIECE_COLORS,
  PIECE_SHAPES,
  TetrisEngine,
} from './engine.js';
import { SoundEffects } from './audio.js';

const BEST_SCORE_KEY = 'tetris_iphone_best_score';
const LOCK_DELAY_MS = 500;
const MAX_LOCK_RESETS = 15;
const DAS_MS = 155;
const ARR_MS = 48;

const engine = new TetrisEngine();
const sound = new SoundEffects();

// DOM references
const boardCanvas = document.getElementById('boardCanvas');
const boardCtx = boardCanvas.getContext('2d');
const holdCanvas = document.getElementById('holdCanvas');
const holdCtx = holdCanvas.getContext('2d');
const nextCanvas = document.getElementById('nextCanvas');
const nextCtx = nextCanvas.getContext('2d');
const boardWrap = document.querySelector('.board-wrap');

const scoreEl = document.getElementById('scoreValue');
const bestEl = document.getElementById('bestValue');
const levelEl = document.getElementById('levelValue');
const linesEl = document.getElementById('linesValue');

const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayDesc = document.getElementById('overlayDesc');
const overlayStats = document.getElementById('overlayStats');
const finalScoreEl = document.getElementById('finalScore');
const finalBestEl = document.getElementById('finalBest');
const primaryActionBtn = document.getElementById('primaryActionBtn');
const secondaryActionBtn = document.getElementById('secondaryActionBtn');

const pauseBtn = document.getElementById('pauseBtn');
const pauseIcon = document.getElementById('pauseIcon');
const playIcon = document.getElementById('playIcon');
const soundBtn = document.getElementById('soundBtn');
const soundOnIcon = document.getElementById('soundOnIcon');
const soundOffIcon = document.getElementById('soundOffIcon');
const restartQuickBtn = document.getElementById('restartQuickBtn');
const bannerToast = document.getElementById('bannerToast');

const installHelpBtn = document.getElementById('installHelpBtn');
const installModal = document.getElementById('installModal');
const closeInstallModalBtn = document.getElementById('closeInstallModalBtn');

// Game loop & layout state
let state = 'ready'; // 'ready' | 'playing' | 'paused' | 'gameover'
let bestScore = loadBestScore();
let cellSize = 28;
let dropAcc = 0;
let lockAcc = 0;
let lockResets = 0;
let lastFrameTime = 0;
let flashEffect = null; // { rows: number[], until: number }
let toastTimer = null;

function loadBestScore() {
  try {
    return Number(localStorage.getItem(BEST_SCORE_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score) {
  if (score <= bestScore) return;
  bestScore = score;
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
  } catch {
    // ignore storage errors
  }
}

function resizeCanvases() {
  const wrapRect = boardWrap.getBoundingClientRect();
  const maxW = Math.max(180, wrapRect.width - 4);
  const maxH = Math.max(360, wrapRect.height - 4);

  const byHeight = Math.floor(maxH / VISIBLE_ROWS);
  const byWidth = Math.floor(maxW / COLS);
  cellSize = Math.max(14, Math.min(byHeight, byWidth));

  const cssW = cellSize * COLS;
  const cssH = cellSize * VISIBLE_ROWS;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  boardCanvas.style.width = `${cssW}px`;
  boardCanvas.style.height = `${cssH}px`;
  boardCanvas.width = Math.round(cssW * dpr);
  boardCanvas.height = Math.round(cssH * dpr);
  boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  setupMiniCanvas(holdCanvas, holdCtx, 66, 52, dpr);
  setupMiniCanvas(nextCanvas, nextCtx, 66, 168, dpr);
  render();
}

function setupMiniCanvas(canvas, ctx, logicalW, logicalH, dpr) {
  canvas.width = Math.round(logicalW * dpr);
  canvas.height = Math.round(logicalH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  canvas._logicalW = logicalW;
  canvas._logicalH = logicalH;
}

function updateSoundIcon() {
  soundOnIcon.classList.toggle('hidden', !sound.enabled);
  soundOffIcon.classList.toggle('hidden', sound.enabled);
}

function updatePauseIcon() {
  const paused = state !== 'playing';
  pauseIcon.classList.toggle('hidden', paused);
  playIcon.classList.toggle('hidden', !paused);
}

function updateHUD() {
  saveBestScore(engine.score);
  scoreEl.textContent = String(engine.score);
  bestEl.textContent = String(bestScore);
  levelEl.textContent = String(engine.level);
  linesEl.textContent = String(engine.lines);
}

function showBanner(text) {
  if (toastTimer) clearTimeout(toastTimer);
  bannerToast.textContent = text;
  bannerToast.classList.remove('hidden');
  // Restart animation cleanly
  bannerToast.style.animation = 'none';
  void bannerToast.offsetWidth;
  bannerToast.style.animation = '';
  toastTimer = setTimeout(() => {
    bannerToast.classList.add('hidden');
  }, 680);
}

function showOverlay(mode) {
  overlay.classList.remove('hidden');
  if (mode === 'ready') {
    overlayTitle.textContent = '俄罗斯方块';
    overlayDesc.textContent = '点击下方开始游戏，支持底部按键或直接在棋盘上点击旋转、左右滑动移动。';
    overlayStats.classList.add('hidden');
    primaryActionBtn.textContent = '开始游戏';
    secondaryActionBtn.classList.add('hidden');
  } else if (mode === 'paused') {
    overlayTitle.textContent = '游戏已暂停';
    overlayDesc.textContent = '休息一下，随时可以继续当前对局。';
    overlayStats.classList.add('hidden');
    primaryActionBtn.textContent = '继续游戏';
    secondaryActionBtn.textContent = '重新开始';
    secondaryActionBtn.classList.remove('hidden');
  } else if (mode === 'gameover') {
    saveBestScore(engine.score);
    overlayTitle.textContent = '游戏结束';
    overlayDesc.textContent = engine.score >= bestScore && engine.score > 0
      ? '恭喜创造新纪录！再来一局挑战更高分。'
      : '本局结束，点击下方按钮立即再战！';
    finalScoreEl.textContent = String(engine.score);
    finalBestEl.textContent = String(bestScore);
    overlayStats.classList.remove('hidden');
    primaryActionBtn.textContent = '再来一局';
    secondaryActionBtn.classList.add('hidden');
  }
}

function hideOverlay() {
  overlay.classList.add('hidden');
}

function startNewGame() {
  sound.unlock();
  engine.reset();
  dropAcc = 0;
  lockAcc = 0;
  lockResets = 0;
  flashEffect = null;
  state = 'playing';
  hideOverlay();
  updatePauseIcon();
  updateHUD();
  render();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  stopAllRepeats();
  updatePauseIcon();
  showOverlay('paused');
}

function resumeGame() {
  if (state !== 'paused') return;
  sound.unlock();
  state = 'playing';
  lastFrameTime = performance.now();
  updatePauseIcon();
  hideOverlay();
}

function handleLockResult(result) {
  if (!result) return;
  lockAcc = 0;
  lockResets = 0;
  dropAcc = 0;

  if (result.clearedCount > 0) {
    sound.clear(result.clearedCount);
    const visibleCleared = result.clearedIndices
      .map((r) => r - HIDDEN_ROWS)
      .filter((r) => r >= 0);
    if (visibleCleared.length > 0) {
      flashEffect = { rows: visibleCleared, until: performance.now() + 180 };
    }
    const labels = ['', 'SINGLE', 'DOUBLE!', 'TRIPLE!!', 'TETRIS!!!'];
    const msg = result.combo > 0
      ? `${labels[result.clearedCount]} · ${result.combo + 1} 连击`
      : labels[result.clearedCount];
    showBanner(msg);
  } else {
    sound.lock();
  }

  updateHUD();
  if (result.gameOver) {
    state = 'gameover';
    stopAllRepeats();
    sound.gameOver();
    updatePauseIcon();
    showOverlay('gameover');
  }
}

function onPieceMovedOrRotated() {
  if (!engine.current) return;
  const grounded = !engine.isValidPosition(
    engine.current.type,
    engine.current.rotation,
    engine.current.x,
    engine.current.y + 1
  );
  if (grounded && lockResets < MAX_LOCK_RESETS) {
    lockAcc = 0;
    lockResets++;
  }
}

function performAction(action) {
  if (state !== 'playing') return;
  sound.unlock();

  switch (action) {
    case 'left':
      if (engine.move(-1, 0)) {
        sound.move();
        onPieceMovedOrRotated();
      }
      break;
    case 'right':
      if (engine.move(1, 0)) {
        sound.move();
        onPieceMovedOrRotated();
      }
      break;
    case 'down':
      if (engine.softDrop()) {
        dropAcc = 0;
        updateHUD();
      } else {
        handleLockResult(engine.lockCurrentPiece());
      }
      break;
    case 'rotateCW':
      if (engine.rotate(1)) {
        sound.rotate();
        onPieceMovedOrRotated();
      }
      break;
    case 'rotateCCW':
      if (engine.rotate(-1)) {
        sound.rotate();
        onPieceMovedOrRotated();
      }
      break;
    case 'hardDrop': {
      sound.drop();
      const result = engine.hardDrop();
      handleLockResult(result);
      break;
    }
    case 'hold':
      if (engine.hold()) {
        sound.hold();
        dropAcc = 0;
        lockAcc = 0;
        lockResets = 0;
      }
      break;
    default:
      break;
  }
  render();
}

// Drawing helpers
function drawBlock(ctx, px, py, size, color, alpha = 1) {
  const pad = Math.max(1, size * 0.06);
  const bx = px + pad;
  const by = py + pad;
  const bw = size - pad * 2;
  const radius = Math.max(2, bw * 0.18);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  roundRectPath(ctx, bx, by, bw, bw, radius);
  ctx.fill();

  // Top highlight bevel
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  roundRectPath(ctx, bx + 1, by + 1, bw - 2, Math.max(2, bw * 0.28), radius * 0.7);
  ctx.fill();

  // Subtle bottom inner shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(bx + 1, by + bw - Math.max(2, bw * 0.18), bw - 2, Math.max(2, bw * 0.16));
  ctx.restore();
}

function drawGhostBlock(ctx, px, py, size, color) {
  const pad = Math.max(1, size * 0.08);
  const bx = px + pad;
  const by = py + pad;
  const bw = size - pad * 2;
  const radius = Math.max(2, bw * 0.18);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, bx, by, bw, bw, radius);
  ctx.stroke();
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function renderMiniPiece(ctx, type, areaX, areaY, areaW, areaH, blockSize, dimmed = false) {
  if (!type) return;
  const shape = PIECE_SHAPES[type][0];
  let minR = shape.length;
  let maxR = -1;
  let minC = shape[0].length;
  let maxC = -1;

  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c]) {
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      }
    }
  }

  const pw = (maxC - minC + 1) * blockSize;
  const ph = (maxR - minR + 1) * blockSize;
  const ox = areaX + (areaW - pw) / 2;
  const oy = areaY + (areaH - ph) / 2;

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (!shape[r][c]) continue;
      drawBlock(
        ctx,
        ox + (c - minC) * blockSize,
        oy + (r - minR) * blockSize,
        blockSize,
        PIECE_COLORS[type],
        dimmed ? 0.45 : 1
      );
    }
  }
}

function render() {
  const w = COLS * cellSize;
  const h = VISIBLE_ROWS * cellSize;
  boardCtx.clearRect(0, 0, w, h);

  // Grid lines
  boardCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  boardCtx.lineWidth = 1;
  boardCtx.beginPath();
  for (let c = 1; c < COLS; c++) {
    const x = c * cellSize + 0.5;
    boardCtx.moveTo(x, 0);
    boardCtx.lineTo(x, h);
  }
  for (let r = 1; r < VISIBLE_ROWS; r++) {
    const y = r * cellSize + 0.5;
    boardCtx.moveTo(0, y);
    boardCtx.lineTo(w, y);
  }
  boardCtx.stroke();

  // Locked blocks
  for (let r = HIDDEN_ROWS; r < engine.board.length; r++) {
    const vr = r - HIDDEN_ROWS;
    for (let c = 0; c < COLS; c++) {
      const cell = engine.board[r][c];
      if (cell) {
        drawBlock(boardCtx, c * cellSize, vr * cellSize, cellSize, PIECE_COLORS[cell]);
      }
    }
  }

  // Ghost + active piece
  if (engine.current) {
    const { type, rotation, x, y } = engine.current;
    const shape = PIECE_SHAPES[type][rotation];
    const ghostY = engine.getGhostY();

    if (ghostY !== y) {
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (!shape[r][c]) continue;
          const vr = ghostY + r - HIDDEN_ROWS;
          if (vr >= 0 && vr < VISIBLE_ROWS) {
            drawGhostBlock(boardCtx, (x + c) * cellSize, vr * cellSize, cellSize, PIECE_COLORS[type]);
          }
        }
      }
    }

    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const vr = y + r - HIDDEN_ROWS;
        if (vr >= 0 && vr < VISIBLE_ROWS) {
          drawBlock(boardCtx, (x + c) * cellSize, vr * cellSize, cellSize, PIECE_COLORS[type]);
        }
      }
    }
  }

  // Flash effect on line clear
  const now = performance.now();
  if (flashEffect && now < flashEffect.until) {
    boardCtx.fillStyle = 'rgba(224, 242, 254, 0.55)';
    for (const vr of flashEffect.rows) {
      boardCtx.fillRect(0, vr * cellSize, w, cellSize);
    }
  } else {
    flashEffect = null;
  }

  // Hold preview
  const hw = holdCanvas._logicalW || 66;
  const hh = holdCanvas._logicalH || 52;
  holdCtx.clearRect(0, 0, hw, hh);
  if (engine.holdType) {
    renderMiniPiece(holdCtx, engine.holdType, 0, 0, hw, hh, 13, !engine.canHold);
  }

  // Next 3 previews
  const nw = nextCanvas._logicalW || 66;
  const nh = nextCanvas._logicalH || 168;
  nextCtx.clearRect(0, 0, nw, nh);
  const slotH = nh / 3;
  for (let i = 0; i < 3; i++) {
    const type = engine.queue[i];
    if (type) {
      renderMiniPiece(nextCtx, type, 0, i * slotH, nw, slotH, 12.5);
    }
  }
}

// Main game loop
function tick(now) {
  if (!lastFrameTime) lastFrameTime = now;
  const dt = Math.min(100, now - lastFrameTime);
  lastFrameTime = now;

  if (state === 'playing' && engine.current) {
    const isGrounded = !engine.isValidPosition(
      engine.current.type,
      engine.current.rotation,
      engine.current.x,
      engine.current.y + 1
    );

    if (isGrounded) {
      lockAcc += dt;
      if (lockAcc >= LOCK_DELAY_MS) {
        handleLockResult(engine.lockCurrentPiece());
      }
    } else {
      lockAcc = 0;
      dropAcc += dt;
      const interval = engine.getDropIntervalMs();
      if (dropAcc >= interval) {
        dropAcc -= interval;
        engine.move(0, 1);
      }
    }
    render();
  } else if (flashEffect) {
    render();
  }

  requestAnimationFrame(tick);
}

// Button auto-repeat (DAS / ARR)
const activeRepeats = new Map();

function startButtonRepeat(btn, action) {
  stopButtonRepeat(btn);
  btn.classList.add('is-pressed');
  performAction(action);

  if (action === 'left' || action === 'right' || action === 'down') {
    const dasTimeout = setTimeout(() => {
      const intervalMs = action === 'down' ? 42 : ARR_MS;
      const arrInterval = setInterval(() => performAction(action), intervalMs);
      activeRepeats.set(btn, { dasTimeout: null, arrInterval });
    }, DAS_MS);
    activeRepeats.set(btn, { dasTimeout, arrInterval: null });
  }
}

function stopButtonRepeat(btn) {
  btn.classList.remove('is-pressed');
  const timers = activeRepeats.get(btn);
  if (!timers) return;
  if (timers.dasTimeout) clearTimeout(timers.dasTimeout);
  if (timers.arrInterval) clearInterval(timers.arrInterval);
  activeRepeats.delete(btn);
}

function stopAllRepeats() {
  for (const btn of Array.from(activeRepeats.keys())) {
    stopButtonRepeat(btn);
  }
}

document.querySelectorAll('[data-action]').forEach((btn) => {
  const action = btn.dataset.action;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (btn.setPointerCapture) {
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
    }
    startButtonRepeat(btn, action);
  });
  btn.addEventListener('pointerup', () => stopButtonRepeat(btn));
  btn.addEventListener('pointercancel', () => stopButtonRepeat(btn));
  btn.addEventListener('lostpointercapture', () => stopButtonRepeat(btn));
});

// Direct board touch gestures (tap to rotate, drag left/right/down, fast flick down to hard drop)
let gesture = null;

boardCanvas.addEventListener('pointerdown', (e) => {
  if (state !== 'playing') return;
  e.preventDefault();
  sound.unlock();
  gesture = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    lastStepX: e.clientX,
    lastStepY: e.clientY,
    startTime: performance.now(),
    moved: false,
    droppedHard: false,
  };
});

boardCanvas.addEventListener('pointermove', (e) => {
  if (!gesture || e.pointerId !== gesture.pointerId || state !== 'playing') return;
  e.preventDefault();

  const stepX = Math.max(18, cellSize * 0.9);
  const stepY = Math.max(18, cellSize * 0.85);

  const dx = e.clientX - gesture.lastStepX;
  if (Math.abs(dx) >= stepX) {
    const dir = dx > 0 ? 1 : -1;
    const steps = Math.floor(Math.abs(dx) / stepX);
    for (let i = 0; i < steps; i++) {
      performAction(dir > 0 ? 'right' : 'left');
    }
    gesture.lastStepX += dir * steps * stepX;
    gesture.moved = true;
  }

  const dy = e.clientY - gesture.lastStepY;
  if (dy >= stepY) {
    const steps = Math.floor(dy / stepY);
    for (let i = 0; i < steps; i++) {
      performAction('down');
    }
    gesture.lastStepY += steps * stepY;
    gesture.moved = true;
  }
});

boardCanvas.addEventListener('pointerup', (e) => {
  if (!gesture || e.pointerId !== gesture.pointerId) return;
  const totalDx = e.clientX - gesture.startX;
  const totalDy = e.clientY - gesture.startY;
  const elapsed = Math.max(1, performance.now() - gesture.startTime);
  const dist = Math.hypot(totalDx, totalDy);

  if (state === 'playing') {
    if (totalDy > 48 && totalDy / elapsed > 0.72 && Math.abs(totalDx) < 42) {
      performAction('hardDrop');
    } else if (!gesture.moved && dist < 12 && elapsed < 260) {
      performAction('rotateCW');
    }
  }
  gesture = null;
});

boardCanvas.addEventListener('pointercancel', () => {
  gesture = null;
});

// Keyboard support (for desktop testing)
window.addEventListener('keydown', (e) => {
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
    return;
  }
  if (state !== 'playing') return;

  switch (e.key) {
    case 'ArrowLeft':
    case 'a':
    case 'A':
      e.preventDefault();
      performAction('left');
      break;
    case 'ArrowRight':
    case 'd':
    case 'D':
      e.preventDefault();
      performAction('right');
      break;
    case 'ArrowDown':
    case 's':
    case 'S':
      e.preventDefault();
      performAction('down');
      break;
    case 'ArrowUp':
    case 'w':
    case 'W':
    case 'x':
    case 'X':
      e.preventDefault();
      performAction('rotateCW');
      break;
    case 'z':
    case 'Z':
      e.preventDefault();
      performAction('rotateCCW');
      break;
    case ' ':
      e.preventDefault();
      performAction('hardDrop');
      break;
    case 'c':
    case 'C':
    case 'Shift':
      e.preventDefault();
      performAction('hold');
      break;
    default:
      break;
  }
});

// Header & Overlay button handlers
primaryActionBtn.addEventListener('click', () => {
  if (state === 'paused') resumeGame();
  else startNewGame();
});

secondaryActionBtn.addEventListener('click', () => {
  startNewGame();
});

restartQuickBtn.addEventListener('click', () => {
  startNewGame();
});

pauseBtn.addEventListener('click', () => {
  if (state === 'playing') pauseGame();
  else if (state === 'paused') resumeGame();
  else startNewGame();
});

soundBtn.addEventListener('click', () => {
  sound.toggle();
  updateSoundIcon();
});

installHelpBtn.addEventListener('click', () => {
  if (state === 'playing') pauseGame();
  installModal.classList.remove('hidden');
});

closeInstallModalBtn.addEventListener('click', () => {
  installModal.classList.add('hidden');
});

installModal.addEventListener('click', (e) => {
  if (e.target === installModal) {
    installModal.classList.add('hidden');
  }
});

// Auto-pause when app goes into background on iPhone
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') {
    pauseGame();
  }
});

// Prevent iOS Safari pinch-zoom gestures
document.addEventListener('gesturestart', (e) => e.preventDefault());

window.addEventListener('resize', resizeCanvases);

// Register Service Worker for offline installability
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Init
updateSoundIcon();
updatePauseIcon();
updateHUD();
showOverlay('ready');
resizeCanvases();
requestAnimationFrame(tick);
