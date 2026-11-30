// Levels, zones, the endless mode's rising rows, and the speed curve.

import { Board } from './board.js';

export const MAX_LEVEL = 10;

// Two zones of five levels; each introduces something new. After level 10
// comes the endless Rising Tide.
export const ZONES = [
  { id: 'shallows', name: 'The Shallows', from: 1, to: 5, intro: 'Line up 4 of a colour to clear the oil.' },
  { id: 'kelp', name: 'Kelp Forest', from: 6, to: 10, intro: 'Crusted oil has a hard shell: it takes two clears.' },
];
export const ENDLESS = { id: 'tide', name: 'Rising Tide', intro: 'The oil keeps rising. Survive as long as you can.' };

// Sea creatures trapped in the oil: one per level from level 2, in this order.
// Freeing one is optional; rescued creatures join the menu aquarium.
export const CREATURES = { crab: 'Crab', seahorse: 'Seahorse', turtle: 'Turtle', jellyfish: 'Jellyfish', octopus: 'Octopus' };
export const CREATURE_ORDER = Object.keys(CREATURES);
export const creatureFor = (level) => (level >= 2 && level <= MAX_LEVEL ? CREATURE_ORDER[(level - 2) % CREATURE_ORDER.length] : null);

// Rising Tide: chance that a new row of oil carries a trapped creature (bonus points).
export const TIDE_CREATURE_CHANCE = 0.25;

export const zoneFor = (level) => ZONES.find((z) => level >= z.from && level <= z.to) ?? ZONES[ZONES.length - 1];

export const SPEEDS = {
  slow: { label: 'Slow', tickMs: 700, scoreMult: 1 },
  medium: { label: 'Medium', tickMs: 480, scoreMult: 1.5 },
  fast: { label: 'Fast', tickMs: 300, scoreMult: 2 },
};

const MIN_TICK_MS = 90;

// Level 1 has 4 blobs; each level adds 4 (level 10 has 40).
export function blobCount(level) {
  return 4 * Math.min(level, MAX_LEVEL);
}

// Highest row (0 = top) blobs may occupy. Never enters the danger zone (rows 0-4).
export function blobTopRow(level) {
  if (level <= 3) return 10;
  if (level <= 6) return 9;
  if (level <= 8) return 8;
  return 7;
}

// Share of a level's blobs that are crusted (Kelp Forest onwards).
export function crustShare(level) {
  return [0, 0, 0, 0, 0, 0, 0.2, 0.3, 0.35, 0.4, 0.5][Math.min(level, MAX_LEVEL)] ?? 0;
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
    if (placed === count) {
      addCrusts(board, Math.round(count * crustShare(level)), rng);
      const species = creatureFor(level);
      if (species && !placeCreature(board, species, top, rng)) continue;
      return board;
    }
  }
  throw new Error(`Could not generate level ${level}`);
}

// Put the level's creature in an empty cell among the oil (below the top row of
// the oil area, touching at least one blob so clearing nearby frees it).
function placeCreature(board, species, top, rng) {
  const spots = [];
  for (let y = top + 1; y < board.rows; y++) {
    for (let x = 0; x < board.cols; x++) {
      if (board.cells[y][x]) continue;
      const blobs = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([nx, ny]) => board.get(nx, ny)?.kind === 'blob').length;
      if (blobs >= 1 && blobs <= 3) spots.push({ x, y });
    }
  }
  if (spots.length === 0) return false;
  const { x, y } = spots[Math.floor(rng() * spots.length)];
  board.set(x, y, { kind: 'creature', species });
  return true;
}

function addCrusts(board, n, rng) {
  const blobs = [];
  for (let y = 0; y < board.rows; y++) for (let x = 0; x < board.cols; x++) if (board.cells[y][x]?.kind === 'blob') blobs.push(board.cells[y][x]);
  for (let i = blobs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [blobs[i], blobs[j]] = [blobs[j], blobs[i]];
  }
  blobs.slice(0, n).forEach((b) => { b.crust = true; });
}

// A colour for (x, y) that won't make a ready-made line, or undefined.
function safeColour(board, x, y, rng) {
  const start = Math.floor(rng() * 3);
  for (let k = 0; k < 3; k++) {
    const c = (start + k) % 3;
    if (runLength(board, x, y, c, 1, 0) < 3 && runLength(board, x, y, c, 0, 1) < 3
      && runLength(board, x, y, c, 1, 1) < 4 && runLength(board, x, y, c, 1, -1) < 4) return c;
  }
  return undefined;
}

// ---- Rising Tide (endless) -------------------------------------------------------------

export const TIDE_START_ROWS = 3; // rows of oil at the start
export const TIDE_FIRST_EVERY = 10; // pairs between tides at first...
export const TIDE_MIN_EVERY = 5; // ...speeding up to this

// Pairs between tides after `tides` have already risen: one fewer every 2 tides.
export const tideEvery = (tides) => Math.max(TIDE_MIN_EVERY, TIDE_FIRST_EVERY - Math.floor(tides / 2));

// Crust chance for new oil in the endless mode, rising with each tide.
export const tideCrustChance = (tides) => Math.min(0.45, 0.1 + tides * 0.03);

export function generateEndlessStart(rng = Math.random) {
  const board = new Board();
  for (let i = 0; i < TIDE_START_ROWS; i++) fillBottomRow(board, rng, 0.1, i > 0);
  return board;
}

// Fill the bottom row with a new row of oil (most cells, a couple of gaps).
// shift=true pushes everything up one row first. Never creates a ready-made line.
// creature: a species to trap in one of the gaps (Rising Tide bonus), or null.
export function fillBottomRow(board, rng, crustChance, shift = true, creature = null) {
  if (shift) {
    board.cells.shift();
    board.cells.push(Array(board.cols).fill(null));
  }
  const y = board.rows - 1;
  const gaps = new Set();
  while (gaps.size < 2) gaps.add(Math.floor(rng() * board.cols));
  for (let x = 0; x < board.cols; x++) {
    if (gaps.has(x)) continue;
    const color = safeColour(board, x, y, rng);
    if (color === undefined) continue;
    board.set(x, y, { kind: 'blob', color, link: null, ...(rng() < crustChance ? { crust: true } : {}) });
  }
  if (creature) board.set([...gaps][0], y, { kind: 'creature', species: creature });
}

// Stars (1 to 3) for a cleared level. "Par" is every blob cleared once with no
// chains, plus the clear bonus; chains and combos push the score above it.
export function starsFor(level, speed, score) {
  const par = blobCount(level) * 100 * SPEEDS[speed].scoreMult + 500;
  if (score >= par * 1.6) return 3;
  if (score >= par * 1.25) return 2;
  return 1;
}
