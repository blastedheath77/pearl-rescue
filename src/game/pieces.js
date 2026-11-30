// Pearl pairs: shape, rotation with wall kicks, and locking into the board.
//
// A pair is { x, y, rot, colors: [a, b] }. (x, y) is the bottom-left anchor.
// Power-up pieces carry `special`: the single pieces (bomb, eel, puffer, seastar)
// are one cell that goes off where it lands; 'rainbow' is a normal pair whose two
// halves are both Rainbow Pearls (wildcards).
// Rotation states (A = colors[0], B = colors[1]):
//   rot 0:  A B        rot 1:  A        rot 2:  B A        rot 3:  B
//                              B                                   A
// Clockwise goes 0 -> 1 -> 2 -> 3 -> 0.

import { OPPOSITE } from './board.js';

// [A offset, B offset] relative to the anchor, per rotation.
const OFFSETS = [
  [[0, 0], [1, 0]],
  [[0, -1], [0, 0]],
  [[1, 0], [0, 0]],
  [[0, 0], [0, -1]],
];

// Tried in order when a rotation is blocked.
const KICKS = [[0, 0], [-1, 0], [1, 0]];

export const SPAWN_X = 3;
export const SPAWN_Y = 0;

export function randomColors(rng = Math.random) {
  return [Math.floor(rng() * 3), Math.floor(rng() * 3)];
}

export function createPair(colors) {
  return { x: SPAWN_X, y: SPAWN_Y, rot: 0, colors };
}

// Power-ups that fall as one cell and go off where they land.
export const SINGLE_SPECIALS = new Set(['bomb', 'eel', 'puffer', 'seastar']);
export const isSingle = (p) => SINGLE_SPECIALS.has(p.special);

export function createSpecial(kind) {
  return { x: SPAWN_X, y: SPAWN_Y, rot: 0, colors: [-1, -1], special: kind };
}

export function pairCells(p) {
  if (isSingle(p)) return [{ x: p.x, y: p.y, color: -1, special: p.special }];
  const [oa, ob] = OFFSETS[p.rot];
  const extra = p.special ? { special: p.special } : {};
  return [
    { x: p.x + oa[0], y: p.y + oa[1], color: p.colors[0], ...extra },
    { x: p.x + ob[0], y: p.y + ob[1], color: p.colors[1], ...extra },
  ];
}

export function fits(board, p) {
  return pairCells(p).every((c) => board.isFree(c.x, c.y));
}

export function shifted(p, dx, dy) {
  return { ...p, x: p.x + dx, y: p.y + dy };
}

// dir: +1 clockwise, -1 anticlockwise. Returns the rotated pair or null.
export function tryRotate(board, p, dir) {
  if (isSingle(p)) return null; // a single piece has nothing to rotate
  const rot = (p.rot + dir + 4) % 4;
  for (const [kx, ky] of KICKS) {
    const q = { ...p, rot, x: p.x + kx, y: p.y + ky };
    if (fits(board, q)) return q;
  }
  return null;
}

// Lowest position the pair can fall to.
export function dropPosition(board, p) {
  let q = p;
  while (fits(board, shifted(q, 0, 1))) q = shifted(q, 0, 1);
  return q;
}

function directionTo(a, b) {
  if (b.x > a.x) return 'R';
  if (b.x < a.x) return 'L';
  if (b.y > a.y) return 'D';
  return 'U';
}

// Write the pair into the board as two linked pearls.
// Returns false if any half is above the top of the tank (overflow).
export function lockPair(board, p) {
  const [a, b] = pairCells(p);
  if (a.y < 0 || b.y < 0) return false;
  const linkA = directionTo(a, b);
  const wild = p.special === 'rainbow' ? { wild: true } : {};
  board.set(a.x, a.y, { kind: 'pearl', color: a.color, link: linkA, ...wild });
  board.set(b.x, b.y, { kind: 'pearl', color: b.color, link: OPPOSITE[linkA], ...wild });
  return true;
}
