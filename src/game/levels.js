// Level layouts and the speed curve.

import { Board } from './board.js';

export const MAX_LEVEL = 20;

export const SPEEDS = {
  slow: { label: 'Slow', tickMs: 700, scoreMult: 1 },
  medium: { label: 'Medium', tickMs: 480, scoreMult: 1.5 },
  fast: { label: 'Fast', tickMs: 300, scoreMult: 2 },
};

const MIN_TICK_MS = 90;

// Level 1 has 4 blobs; each level adds 4, capped at 72.
export function blobCount(level) {
  return Math.min(4 * level, 72);
}

// Highest row (0 = top) blobs may occupy. Never enters the danger zone (rows 0-4).
export function blobTopRow(level) {
  if (level <= 4) return 10;
  if (level <= 8) return 8;
  if (level <= 12) return 7;
  if (level <= 16) return 6;
  return 5;
}

// Fall interval: starts at the speed's tick and gets 5% faster every 10 pairs.
export function tickInterval(speed, pairsPlaced) {
  const base = SPEEDS[speed].tickMs;
  return Math.max(MIN_TICK_MS, base * Math.pow(0.95, Math.floor(pairsPlaced / 10)));
}

// Small seedable RNG so a layout can be reproduced in tests.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Length of the same-colour run through (x, y) along one axis if `color` were placed there.
function runLength(board, x, y, color, dx, dy) {
  let n = 1;
  for (const s of [1, -1]) {
    let cx = x + dx * s;
    let cy = y + dy * s;
    while (board.get(cx, cy)?.color === color) {
      n++;
      cx += dx * s;
      cy += dy * s;
    }
  }
  return n;
}

// Place blobs in the lower part of the tank with balanced colours and
// no three of the same colour in a row or column (and no diagonal line of four),
// so nothing starts pre-matched.
export function generateLevel(level, rng = Math.random) {
  const count = blobCount(level);
  const top = blobTopRow(level);

  for (let attempt = 0; attempt < 200; attempt++) {
    const board = new Board();
    const spots = [];
    for (let y = top; y < board.rows; y++) for (let x = 0; x < board.cols; x++) spots.push({ x, y });
    // Shuffle candidate spots.
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }

    let placed = 0;
    for (const { x, y } of spots) {
      if (placed === count) break;
      const preferred = placed % 3;
      const order = [preferred, (preferred + 1) % 3, (preferred + 2) % 3];
      const color = order.find(
        (c) => runLength(board, x, y, c, 1, 0) < 3 && runLength(board, x, y, c, 0, 1) < 3
          && runLength(board, x, y, c, 1, 1) < 4 && runLength(board, x, y, c, 1, -1) < 4
      );
      if (color === undefined) continue;
      board.set(x, y, { kind: 'blob', color, link: null });
      placed++;
    }
    if (placed === count) return board;
  }
  throw new Error(`Could not generate level ${level}`);
}

// Stars (1 to 3) for a cleared level. "Par" is every blob cleared once with no
// chains, plus the clear bonus; chains and combos push the score above it.
export function starsFor(level, speed, score) {
  const par = blobCount(level) * 100 * SPEEDS[speed].scoreMult + 500;
  if (score >= par * 1.6) return 3;
  if (score >= par * 1.25) return 2;
  return 1;
}
