export const COLS = 10;
export const VISIBLE_ROWS = 20;
export const HIDDEN_ROWS = 2;
export const TOTAL_ROWS = VISIBLE_ROWS + HIDDEN_ROWS;

export const PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export const PIECE_COLORS = {
  I: '#22d3ee',
  O: '#facc15',
  T: '#c084fc',
  S: '#4ade80',
  Z: '#fb7185',
  J: '#60a5fa',
  L: '#fb923c',
};

// Base 4x4 / 3x3 / 2x2 matrices in orientation 0 (clockwise rotation derives 1, 2, 3)
const BASE_SHAPES = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

function rotateMatrixCW(matrix) {
  const n = matrix.length;
  const out = Array.from({ length: n }, () => Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      out[c][n - 1 - r] = matrix[r][c];
    }
  }
  return out;
}

export const PIECE_SHAPES = {};
for (const type of PIECE_TYPES) {
  const states = [BASE_SHAPES[type]];
  for (let i = 1; i < 4; i++) {
    states.push(rotateMatrixCW(states[i - 1]));
  }
  PIECE_SHAPES[type] = states;
}

// Standard SRS Wall Kicks (dx, dy where +dy is downward in board coordinates)
const JLSTZ_KICKS = {
  '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const I_KICKS = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

const LINE_SCORES = [0, 100, 300, 500, 800];

export function createEmptyBoard() {
  return Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(null));
}

export class TetrisEngine {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.board = createEmptyBoard();
    this.bag = [];
    this.queue = [];
    this.holdType = null;
    this.canHold = true;
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.combo = -1;
    this.gameOver = false;
    this.current = null;
    this.refillQueue();
    this.spawnNext();
  }

  refillQueue() {
    while (this.queue.length < 5) {
      if (this.bag.length === 0) {
        const nextBag = [...PIECE_TYPES];
        for (let i = nextBag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          [nextBag[i], nextBag[j]] = [nextBag[j], nextBag[i]];
        }
        this.bag = nextBag;
      }
      this.queue.push(this.bag.pop());
    }
  }

  spawnPiece(type) {
    const shape = PIECE_SHAPES[type][0];
    const width = shape[0].length;
    const x = Math.floor((COLS - width) / 2);
    const y = type === 'I' ? 0 : 1;
    const piece = { type, rotation: 0, x, y };

    if (!this.isValidPosition(piece.type, piece.rotation, piece.x, piece.y)) {
      this.current = null;
      this.gameOver = true;
      return false;
    }
    this.current = piece;
    return true;
  }

  spawnNext() {
    this.refillQueue();
    const nextType = this.queue.shift();
    this.refillQueue();
    this.canHold = true;
    return this.spawnPiece(nextType);
  }

  getShape(type = this.current?.type, rotation = this.current?.rotation) {
    return PIECE_SHAPES[type][rotation];
  }

  isValidPosition(type, rotation, x, y) {
    const shape = PIECE_SHAPES[type][rotation];
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const bx = x + c;
        const by = y + r;
        if (bx < 0 || bx >= COLS || by >= TOTAL_ROWS) {
          return false;
        }
        if (by >= 0 && this.board[by][bx] !== null) {
          return false;
        }
      }
    }
    return true;
  }

  move(dx, dy) {
    if (this.gameOver || !this.current) return false;
    const nx = this.current.x + dx;
    const ny = this.current.y + dy;
    if (this.isValidPosition(this.current.type, this.current.rotation, nx, ny)) {
      this.current.x = nx;
      this.current.y = ny;
      return true;
    }
    return false;
  }

  rotate(dir = 1) {
    if (this.gameOver || !this.current) return false;
    const { type, rotation, x, y } = this.current;
    if (type === 'O') return true;

    const nextRot = (rotation + dir + 4) % 4;
    const key = `${rotation}>${nextRot}`;
    const kicks = type === 'I' ? I_KICKS[key] : JLSTZ_KICKS[key];

    for (const [kx, ky] of kicks) {
      if (this.isValidPosition(type, nextRot, x + kx, y + ky)) {
        this.current.rotation = nextRot;
        this.current.x = x + kx;
        this.current.y = y + ky;
        return true;
      }
    }
    return false;
  }

  getGhostY() {
    if (!this.current) return 0;
    let gy = this.current.y;
    while (this.isValidPosition(this.current.type, this.current.rotation, this.current.x, gy + 1)) {
      gy++;
    }
    return gy;
  }

  softDrop() {
    if (this.move(0, 1)) {
      this.score += 1;
      return true;
    }
    return false;
  }

  hardDrop() {
    if (this.gameOver || !this.current) return null;
    const targetY = this.getGhostY();
    const distance = targetY - this.current.y;
    this.current.y = targetY;
    this.score += distance * 2;
    return this.lockCurrentPiece();
  }

  hold() {
    if (this.gameOver || !this.current || !this.canHold) return false;
    const activeType = this.current.type;
    if (this.holdType === null) {
      this.holdType = activeType;
      this.spawnNext();
    } else {
      const swapType = this.holdType;
      this.holdType = activeType;
      this.spawnPiece(swapType);
    }
    this.canHold = false;
    return true;
  }

  lockCurrentPiece() {
    if (!this.current) return null;
    const { type, rotation, x, y } = this.current;
    const shape = PIECE_SHAPES[type][rotation];

    let lockedAboveVisible = true;
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const bx = x + c;
        const by = y + r;
        if (by >= 0 && by < TOTAL_ROWS) {
          this.board[by][bx] = type;
          if (by >= HIDDEN_ROWS) lockedAboveVisible = false;
        }
      }
    }

    const clearedIndices = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (this.board[r].every((cell) => cell !== null)) {
        clearedIndices.push(r);
      }
    }

    const clearedCount = clearedIndices.length;
    if (clearedCount > 0) {
      for (let i = clearedIndices.length - 1; i >= 0; i--) {
        this.board.splice(clearedIndices[i], 1);
      }
      while (this.board.length < TOTAL_ROWS) {
        this.board.unshift(Array(COLS).fill(null));
      }
      this.combo += 1;
      this.lines += clearedCount;
      const basePoints = LINE_SCORES[clearedCount] * this.level;
      const comboPoints = this.combo > 0 ? 50 * this.combo * this.level : 0;
      this.score += basePoints + comboPoints;
      this.level = Math.floor(this.lines / 10) + 1;
    } else {
      this.combo = -1;
    }

    if (lockedAboveVisible) {
      this.current = null;
      this.gameOver = true;
      return { clearedIndices, clearedCount, combo: this.combo, gameOver: true };
    }

    const spawned = this.spawnNext();
    return {
      clearedIndices,
      clearedCount,
      combo: this.combo,
      gameOver: !spawned || this.gameOver,
    };
  }

  getDropIntervalMs() {
    return Math.max(90, Math.round(800 * Math.pow(0.84, this.level - 1)));
  }
}
