import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board, COLS, ROWS } from '../src/game/board.js';
import { createPair, tryRotate, lockPair, pairCells } from '../src/game/pieces.js';
import { generateLevel, blobCount, blobTopRow, MAX_LEVEL, mulberry32, creatureFor, CREATURE_ORDER } from '../src/game/levels.js';
import { Game, CLEAR_ANIM_MS, FALL_STEP_MS, LOCK_DELAY_MS, POINTS_PER_CREATURE } from '../src/game/game.js';

const empty = (n = ROWS) => Array(n).fill('.'.repeat(COLS));

// Run the game until it is waiting for input again (or finished).
function settle(game) {
  for (let i = 0; i < 1000 && (game.state === 'clearing' || game.state === 'settling'); i++) {
    game.update(Math.max(CLEAR_ANIM_MS, FALL_STEP_MS));
  }
}

test('horizontal and vertical runs of 4 mixing pearls and blobs match', () => {
  const b = Board.fromStrings(['....', '....', 'RrRr', '.B..', '.b..', '.B..', '.b..'].map((l) => l.padEnd(4, '.')));
  // Row 2 is all colour 0 (pearls and blobs); column 1 rows 3-6 colour 2.
  const m = b.findMatches();
  assert.equal(m.length, 8);
});

test('runs of 3 do not match', () => {
  const b = Board.fromStrings(['rrr.', 'g...', 'g...', 'g...']);
  assert.equal(b.findMatches().length, 0);
});

test('clearing one half frees its partner, which then falls as a loose pearl', () => {
  const b = new Board(4, 4);
  b.set(0, 1, { kind: 'pearl', color: 0, link: 'R' });
  b.set(1, 1, { kind: 'pearl', color: 1, link: 'L' });
  b.set(0, 2, { kind: 'blob', color: 2, link: null });
  b.clear([{ x: 0, y: 1 }]);
  assert.equal(b.get(1, 1).link, null);
  while (b.stepGravity()) {}
  assert.equal(b.get(1, 3).color, 1);
});

test('a horizontal pair with one half supported does not fall', () => {
  const b = new Board(4, 4);
  b.set(0, 1, { kind: 'pearl', color: 0, link: 'R' });
  b.set(1, 1, { kind: 'pearl', color: 1, link: 'L' });
  b.set(0, 2, { kind: 'blob', color: 2, link: null });
  assert.equal(b.stepGravity(), 0);
});

test('blobs never fall', () => {
  const b = Board.fromStrings(['r...', '....', '....', '....']);
  assert.equal(b.stepGravity(), 0);
});

test('rotation kicks off the right wall', () => {
  const b = new Board();
  let p = { x: 7, y: 5, rot: 1, colors: [0, 1] }; // upright against the right wall
  p = tryRotate(b, p, 1);
  assert.ok(p);
  assert.ok(pairCells(p).every((c) => c.x >= 0 && c.x < COLS));
});

test('every level generates the right blob count with no starting matches', () => {
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const b = generateLevel(level, mulberry32(level));
    assert.equal(b.countBlobs(), blobCount(level));
    assert.equal(b.findMatches().length, 0);
    assert.ok(b.highestRow() >= 5, 'blobs stay out of the danger zone');
  }
});

test('chain scoring: a cascade scores x2 on the second clear', () => {
  // Column 0, bottom up: green blobs at rows 13-15, loose red pearls at rows 10-12.
  // Dropping an upright pair (green on top, red below) lands it at rows 8-9:
  //   clear 1 = four red pearls (rows 9-12), chain 1
  //   the green half falls to row 12 -> clear 2 = green pearl + 3 green blobs, chain 2
  const b = new Board();
  for (const y of [13, 14, 15]) b.set(0, y, { kind: 'blob', color: 1, link: null });
  for (const y of [10, 11, 12]) b.set(0, y, { kind: 'pearl', color: 0, link: null });
  const events = [];
  const g = new Game({ board: b, speed: 'slow', emit: (n, d) => events.push([n, d]) });
  g.active = { x: 0, y: 0, rot: 1, colors: [1, 0] };
  g.hardDrop();
  settle(g);

  const clears = events.filter(([n]) => n === 'blob_clear' || n === 'match_clear');
  assert.deepEqual(clears.map(([n, d]) => [n, d.chain, d.points]), [
    ['match_clear', 1, 40],
    ['blob_clear', 2, 3 * 100 * 2 + 10],
  ]);
  assert.ok(events.some(([n]) => n === 'chain_combo'));
  assert.ok(events.some(([n]) => n === 'callout_great'));
  assert.equal(g.state, 'won');
  assert.equal(g.score, 40 + 610 + 500);
});

test('speed multiplies blob points', () => {
  const b = new Board();
  b.set(0, 15, { kind: 'blob', color: 0, link: null });
  b.set(1, 15, { kind: 'blob', color: 1, link: null });
  b.set(0, 14, { kind: 'pearl', color: 0, link: null });
  const g = new Game({ board: b, speed: 'fast', emit: () => {} });
  g.active = { x: 0, y: 0, rot: 1, colors: [0, 0] };
  g.hardDrop();
  settle(g);
  assert.equal(g.score, 100 * 1 * 2 + 3 * 10);
});

test('clearing the last blob wins and adds the bonus', () => {
  const b = new Board();
  b.set(0, 15, { kind: 'blob', color: 0, link: null });
  b.set(0, 14, { kind: 'pearl', color: 0, link: null });
  const events = [];
  const g = new Game({ board: b, speed: 'slow', emit: (n) => events.push(n) });
  g.active = { x: 0, y: 0, rot: 1, colors: [0, 0] };
  g.hardDrop();
  settle(g);
  assert.equal(g.state, 'won');
  assert.equal(g.score, 100 * 1 * 1 + 3 * 10 + 500);
  assert.ok(events.includes('level_complete'));
});

test('game over when the spawn point is blocked', () => {
  const b = new Board();
  b.set(0, 15, { kind: 'blob', color: 0, link: null });
  const g = new Game({ board: b, emit: () => {} });
  b.set(3, 0, { kind: 'pearl', color: 1, link: null });
  b.set(4, 0, { kind: 'pearl', color: 2, link: null });
  g.active = { x: 0, y: 5, rot: 0, colors: [1, 2] };
  g.hardDrop();
  settle(g);
  assert.equal(g.state, 'lost');
});

test('pair locks after the lock delay when grounded', () => {
  const b = new Board();
  b.set(7, 15, { kind: 'blob', color: 0, link: null });
  const g = new Game({ board: b, emit: () => {} });
  g.active = { ...createPair([1, 2]), y: 15 };
  g.update(LOCK_DELAY_MS - 1);
  assert.equal(g.pairsPlaced, 0);
  g.update(2);
  assert.equal(g.pairsPlaced, 1);
});

test('lockPair writes linked halves', () => {
  const b = new Board();
  assert.ok(lockPair(b, { x: 2, y: 10, rot: 1, colors: [0, 1] }));
  assert.equal(b.get(2, 9).link, 'D');
  assert.equal(b.get(2, 10).link, 'U');
});

import { DangerTracker } from '../src/game/danger.js';

test('danger hysteresis: enter in top 5 rows, leave only below row 8', () => {
  const d = new DangerTracker();
  assert.equal(d.update(16), null);
  assert.equal(d.update(5), null); // just outside the zone
  assert.equal(d.update(4), 'enter');
  assert.equal(d.update(3), null);
  for (const row of [5, 6, 7, 4, 7, 5]) assert.equal(d.update(row), null, `no flicker at row ${row}`);
  assert.equal(d.update(8), 'leave');
  assert.equal(d.update(6), null); // back up, but not into the zone yet
  assert.equal(d.update(4), 'enter');
});

test('game emits danger_enter when a move leaves pieces in the danger zone', () => {
  const b = new Board();
  b.set(0, 15, { kind: 'blob', color: 0, link: null });
  for (let y = 5; y < 15; y++) b.set(7, y, { kind: 'pearl', color: y % 2 ? 1 : 2, link: null });
  const events = [];
  const g = new Game({ board: b, emit: (n) => events.push(n) });
  g.active = { x: 7, y: 0, rot: 1, colors: [1, 2] };
  g.hardDrop();
  settle(g);
  assert.ok(g.inDanger);
  assert.equal(events.filter((n) => n === 'danger_enter').length, 1);
});

// ---- Power-ups ---------------------------------------------------------------

const blob = (c) => ({ kind: 'blob', color: c, link: null });
const pearl = (c) => ({ kind: 'pearl', color: c, link: null });

test('a Rainbow Pearl completes a run of any colour', () => {
  const b = new Board();
  b.set(0, 15, blob(2)); b.set(1, 15, blob(2)); b.set(3, 15, pearl(2));
  b.set(2, 15, { kind: 'pearl', color: -1, wild: true, link: null });
  assert.equal(b.findMatches().length, 4);
  // Wildcards alone never match.
  const w = new Board();
  for (let x = 0; x < 4; x++) w.set(x, 15, { kind: 'pearl', color: -1, wild: true, link: null });
  assert.equal(w.findMatches().length, 0);
});

test('clearing 4+ blobs charges a power-up, and only one can be held', () => {
  const b = new Board();
  for (let x = 0; x < 8; x++) b.set(x, 15, blob(x < 6 ? 0 : 1));
  b.set(0, 14, blob(1)); // keeps the level going after the clear
  const events = [];
  const g = new Game({ board: b, emit: (n, d) => events.push([n, d]), rng: () => 0 });
  g.charge = 0;
  g.board.clear([]);
  // Simulate a 6-blob clear through the real flow.
  g.clearing = [0, 1, 2, 3, 4, 5].map((x) => ({ x, y: 15 }));
  g.chain = 1;
  g.state = 'clearing';
  g.timer = 0;
  g.active = null;
  settle(g);
  assert.equal(g.held, 'bomb');
  assert.equal(events.filter(([n]) => n === 'powerup_charged').length, 1);
});

test('Bubble Bomb clears a 3x3 area where it lands', () => {
  const b = new Board();
  for (let x = 2; x <= 4; x++) for (let y = 14; y <= 15; y++) b.set(x, y, blob((x + y) % 3));
  b.set(7, 15, blob(0));
  const events = [];
  const g = new Game({ board: b, emit: (n) => events.push(n) });
  g.held = 'bomb';
  assert.ok(g.usePowerUp());
  assert.equal(g.queuedSpecial, 'bomb');
  g.active = { x: 3, y: 0, rot: 0, colors: [-1, -1], special: 'bomb' };
  g.hardDrop();
  settle(g);
  assert.ok(events.includes('powerup_bomb'));
  // Lands on the stack at row 13, so its 3x3 covers rows 12-14: row 14 goes, row 15 stays.
  assert.equal(g.blobsLeft, 4);
  for (let x = 2; x <= 4; x++) assert.equal(b.get(x, 14), null);
  assert.equal(b.get(3, 13), null, 'the bomb itself is not left behind');
});

test('Rainbow power-up is a double: two joined wildcard pearls that rotate like a pair', () => {
  const b = new Board();
  b.set(0, 15, blob(1)); b.set(1, 15, blob(1)); b.set(2, 15, blob(1)); b.set(7, 15, blob(0));
  const events = [];
  const g = new Game({ board: b, emit: (n) => events.push(n) });
  g.queuedSpecial = 'rainbow';
  g.spawn();
  assert.equal(g.active.special, 'rainbow');
  assert.ok(g.rotate(1) && g.rotate(-1), 'it rotates');
  g.active = { ...g.active, x: 3, y: 0, rot: 0 };
  g.hardDrop();
  settle(g);
  assert.ok(events.includes('powerup_rainbow'));
  assert.equal(g.blobsLeft, 1); // three green blobs + both rainbow halves cleared
});

test('a locked rainbow pair is two linked wild pearls', () => {
  const b = new Board();
  assert.ok(lockPair(b, { x: 2, y: 10, rot: 1, colors: [-1, -1], special: 'rainbow' }));
  assert.deepEqual([b.get(2, 9).wild, b.get(2, 10).wild], [true, true]);
  assert.deepEqual([b.get(2, 9).link, b.get(2, 10).link], ['D', 'U']);
});

test('Current Sweep clears the bottom row and the falling pair carries on', () => {
  const b = new Board();
  for (let x = 0; x < 8; x++) b.set(x, 15, blob(x % 3));
  b.set(0, 14, pearl(1));
  b.set(5, 10, blob(2));
  const events = [];
  const g = new Game({ board: b, emit: (n) => events.push(n) });
  const id = g.pieceId;
  g.held = 'sweep';
  g.usePowerUp();
  settle(g);
  assert.ok(events.includes('powerup_sweep'));
  assert.equal(g.blobsLeft, 1);
  assert.equal(b.get(0, 15).color, 1, 'the loose pearl fell into the swept row');
  assert.equal(g.pieceId, id, 'same falling pair resumes');
  assert.equal(g.state, 'falling');
});

test('a pearls-only line clear adds one charge segment', () => {
  const b = new Board();
  b.set(7, 15, blob(0));
  for (const y of [12, 13, 14, 15]) b.set(0, y, pearl(1));
  const g = new Game({ board: b, emit: () => {} });
  g.clearing = [12, 13, 14, 15].map((y) => ({ x: 0, y }));
  g.chain = 1;
  g.state = 'clearing';
  g.timer = 0;
  g.active = null;
  settle(g);
  assert.equal(g.charge, 1);
});

// ---- Diagonal lines and same-colour neighbours ----------------------------------------

const keys = (list) => list.map(({ x, y }) => `${x},${y}`).sort();

test('diagonal lines of 4 match in both directions; 3 do not', () => {
  const down = new Board();
  for (let i = 0; i < 4; i++) down.set(2 + i, 10 + i, i % 2 ? pearl(1) : blob(1)); // ↘ mixed pearls and blobs
  assert.deepEqual(keys(down.findMatches()), ['2,10', '3,11', '4,12', '5,13']);
  const up = new Board();
  for (let i = 0; i < 4; i++) up.set(i, 15 - i, blob(2)); // ↗
  assert.equal(up.findMatches().length, 4);
  const three = new Board();
  for (let i = 0; i < 3; i++) three.set(i, 15 - i, blob(2));
  assert.equal(three.findMatches().length, 0);
});

test('same-colour pearls and oil blobs touching a match are cleared too (one ring)', () => {
  const b = new Board();
  for (let x = 0; x < 4; x++) b.set(x, 15, blob(0)); // the match
  b.set(1, 14, pearl(0)); // touching pearl, same colour -> cleared
  b.set(2, 14, blob(0)); // touching blob, same colour -> cleared
  b.set(0, 14, pearl(1)); // touching, other colour -> stays
  b.set(5, 15, blob(2)); // touching blob, other colour -> stays
  b.set(1, 13, pearl(0)); // two away -> stays (no chain reaction)
  b.set(2, 13, blob(0)); // two away -> stays
  b.set(4, 15, { kind: 'pearl', color: -1, wild: true, link: null }); // a rainbow pearl in line makes it 5 anyway
  b.set(3, 14, { kind: 'pearl', color: -1, wild: true, link: null }); // touching rainbow -> cleared
  assert.deepEqual(keys(b.findMatches()), ['0,15', '1,14', '1,15', '2,14', '2,15', '3,14', '3,15', '4,15']);
  assert.equal(b.findMatches(4, { spread: false }).length, 5, 'spread can be switched off');
});

test('neighbour blobs count as blobs for score and the blobs-left counter', () => {
  const b = new Board();
  for (let x = 0; x < 4; x++) b.set(x, 15, pearl(1)); // a line of 4 green pearls
  b.set(0, 14, blob(1)); // touching green blob -> cleared with it
  b.set(3, 14, blob(1)); // and another
  b.set(7, 15, blob(0)); // keeps the level going
  const events = [];
  const g = new Game({ board: b, speed: 'slow', emit: (n, d) => events.push([n, d]) });
  g.clearing = b.findMatches();
  g.chain = 1;
  g.state = 'clearing';
  g.timer = 0;
  g.active = null;
  settle(g);
  const clear = events.find(([n]) => n === 'blob_clear')[1];
  assert.equal(clear.blobs, 2);
  assert.equal(clear.points, 2 * 100 + 4 * 10);
  assert.equal(g.blobsLeft, 1);
});

test('a diagonal match also takes its same-colour neighbours, and scores them as pearls', () => {
  const b = new Board();
  for (let i = 0; i < 4; i++) b.set(i, 15 - i, blob(2));
  b.set(1, 15, pearl(2)); // right of (0,15)... and below (1,14): touching the line
  b.set(7, 15, blob(0)); // keeps the level going
  const events = [];
  const g = new Game({ board: b, speed: 'slow', emit: (n, d) => events.push([n, d]) });
  g.clearing = b.findMatches();
  g.chain = 1;
  g.state = 'clearing';
  g.timer = 0;
  g.active = null;
  settle(g);
  const clear = events.find(([n]) => n === 'blob_clear')[1];
  assert.equal(clear.blobs, 4);
  assert.equal(clear.pearls, 1);
  assert.equal(clear.points, 4 * 100 + 10);
});

// ---- Zones, crusted oil and Rising Tide -----------------------------------------------

import { ZONES, zoneFor, crustShare, tideEvery, generateEndlessStart, TIDE_START_ROWS } from '../src/game/levels.js';

const crusty = (c) => ({ kind: 'blob', color: c, link: null, crust: true });

test('10 levels in two zones; the Kelp Forest brings crusted oil', () => {
  assert.equal(MAX_LEVEL, 10);
  assert.deepEqual(ZONES.map((z) => [z.name, z.from, z.to]), [['The Shallows', 1, 5], ['Kelp Forest', 6, 10]]);
  assert.equal(zoneFor(5).id, 'shallows');
  assert.equal(zoneFor(6).id, 'kelp');
  for (let level = 1; level <= 10; level++) {
    const b = generateLevel(level, mulberry32(level * 7));
    let crusts = 0;
    for (const row of b.cells) for (const c of row) if (c?.crust) crusts++;
    assert.equal(crusts, Math.round(blobCount(level) * crustShare(level)), `level ${level}`);
    if (level <= 5) assert.equal(crusts, 0);
  }
});

test('a crusted blob in a match loses its shell first, then clears on the next match', () => {
  const b = new Board();
  b.set(0, 15, crusty(0)); b.set(1, 15, pearl(0)); b.set(2, 15, pearl(0)); b.set(3, 15, pearl(0));
  b.set(7, 15, blob(1));
  const events = [];
  const g = new Game({ board: b, speed: 'slow', emit: (n, d) => events.push([n, d]) });
  g.active = null;
  g.resolve();
  settle(g);
  const crack = events.find(([n]) => n === 'blob_crack')[1];
  assert.equal(crack.cells.length, 1);
  assert.equal(crack.points, 50);
  assert.ok(b.get(0, 15) && !b.get(0, 15).crust, 'still there, shell gone');
  assert.equal(g.blobsLeft, 2, 'not counted as cleared');
  // A second line through it now clears it.
  for (const y of [12, 13, 14]) b.set(0, y, pearl(0));
  events.length = 0;
  g.state = 'falling';
  g.resolve();
  settle(g);
  assert.equal(b.get(0, 15), null);
  assert.ok(events.some(([n]) => n === 'blob_clear'));
});

test('power-ups smash crusted oil outright', () => {
  const b = new Board();
  for (let x = 0; x < 8; x++) b.set(x, 15, crusty(x % 3));
  b.set(0, 14, blob(1));
  const g = new Game({ board: b, emit: () => {} });
  g.held = 'sweep';
  g.usePowerUp();
  settle(g);
  assert.equal(g.blobsLeft, 1, 'the whole crusted bottom row is gone');
});

test('Rising Tide: starts with oil, pushes a new row up every few pairs, never wins', () => {
  const start = generateEndlessStart(mulberry32(3));
  assert.equal(start.highestRow(), 16 - TIDE_START_ROWS);
  const events = [];
  const g = new Game({ mode: 'endless', rng: mulberry32(5), emit: (n) => events.push(n) });
  assert.equal(g.endless, true);
  assert.equal(g.tideIn, tideEvery(0));
  const top = g.board.highestRow();
  for (let i = 0; i < tideEvery(0); i++) {
    if (g.state !== 'falling') break;
    g.active = { x: (i * 2) % 7, y: 0, rot: 0, colors: [i % 3, (i + 1) % 3] };
    g.hardDrop();
    settle(g);
  }
  assert.ok(events.includes('tide_rises'));
  assert.equal(g.tides, 1);
  assert.ok(g.board.highestRow() < top, 'everything moved up');
  assert.ok(!events.includes('level_complete'));
});

test('Rising Tide overflows when a row rises with something in the top row', () => {
  const b = new Board();
  b.set(0, 0, pearl(1));
  b.set(7, 15, blob(0));
  const events = [];
  const g = new Game({ mode: 'endless', board: b, emit: (n) => events.push(n) });
  g.pairsSinceTide = tideEvery(0);
  g.active = null;
  g.finishMove();
  assert.equal(g.state, 'lost');
  assert.ok(events.includes('game_over'));
});

// ---- Trapped sea creatures --------------------------------------------------------

const creature = (species = 'crab') => ({ kind: 'creature', species });

test('a trapped creature never matches, never falls and is not an oil blob', () => {
  const b = Board.fromStrings(['....', '.c..', '....', 'r...']);
  assert.equal(b.countBlobs(), 1);
  assert.equal(b.countCreatures(), 1);
  assert.equal(b.stepGravity(), 0);
  b.set(0, 1, pearl(0)); b.set(2, 1, pearl(0)); b.set(3, 1, pearl(0));
  assert.equal(b.findMatches().length, 0, 'the creature breaks the line');
});

test('a clear touching a creature frees it for bonus points', () => {
  const b = new Board();
  for (let x = 0; x < 4; x++) b.set(x, 15, pearl(0));
  b.set(2, 14, creature('turtle'));
  b.set(7, 15, blob(1));
  const events = [];
  const g = new Game({ board: b, speed: 'slow', emit: (n, d) => events.push([n, d]) });
  assert.deepEqual(g.trapped, ['turtle']);
  g.active = null;
  g.resolve();
  settle(g);
  const freed = events.find(([n]) => n === 'creature_freed')[1];
  assert.deepEqual([freed.x, freed.y, freed.species, freed.points], [2, 14, 'turtle', POINTS_PER_CREATURE]);
  assert.equal(b.countCreatures(), 0);
  assert.deepEqual(g.rescued, ['turtle']);
  assert.deepEqual(g.trapped, []);
  assert.equal(g.score, POINTS_PER_CREATURE + 4 * 10);
});

test('a clear that only reaches diagonally does not free a creature', () => {
  const b = new Board();
  for (let x = 0; x < 4; x++) b.set(x, 15, pearl(0));
  b.set(4, 14, creature());
  b.set(7, 15, blob(1));
  const events = [];
  const g = new Game({ board: b, emit: (n) => events.push(n) });
  g.active = null;
  g.resolve();
  settle(g);
  assert.ok(!events.includes('creature_freed'));
  assert.equal(b.countCreatures(), 1);
});

test('cracking a crusted shell next to a creature frees it too', () => {
  const b = new Board();
  b.set(0, 15, crusty(0)); b.set(1, 15, pearl(0)); b.set(2, 15, pearl(0)); b.set(3, 15, pearl(0));
  b.set(0, 14, creature());
  const g = new Game({ board: b, emit: () => {} });
  g.active = null;
  g.resolve();
  settle(g);
  assert.deepEqual(g.rescued, ['crab']);
});

test('a power-up whose area covers a creature frees it', () => {
  const b = new Board();
  for (let x = 0; x < 7; x++) b.set(x, 15, blob(x % 3));
  b.set(7, 15, creature('octopus'));
  b.set(7, 10, blob(0));
  const g = new Game({ board: b, emit: () => {} });
  g.held = 'sweep';
  g.usePowerUp();
  settle(g);
  assert.deepEqual(g.rescued, ['octopus']);
});

test('levels 2-10 each trap one creature, in species order; level 1 has none', () => {
  assert.equal(creatureFor(1), null);
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const b = generateLevel(level, mulberry32(level * 31));
    const found = [];
    for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) if (b.get(x, y)?.kind === 'creature') found.push({ x, y, ...b.get(x, y) });
    if (level === 1) { assert.equal(found.length, 0); continue; }
    assert.equal(found.length, 1, `level ${level}`);
    assert.equal(found[0].species, CREATURE_ORDER[(level - 2) % 5]);
    assert.ok(found[0].y > blobTopRow(level), 'below the top row of the oil');
    assert.equal(b.countBlobs(), blobCount(level), 'blob count unchanged');
    assert.equal(b.findMatches().length, 0);
  }
});

test('winning a level does not need the creature freed', () => {
  const b = new Board();
  for (let x = 0; x < 3; x++) b.set(x, 15, blob(0));
  b.set(7, 15, creature('jellyfish'));
  const events = [];
  const g = new Game({ board: b, emit: (n) => events.push(n) });
  g.active = { x: 3, y: 0, rot: 1, colors: [1, 0] };
  g.hardDrop();
  settle(g);
  assert.ok(events.includes('level_complete'));
  assert.deepEqual(g.trapped, ['jellyfish']);
});

test('Rising Tide rows sometimes carry a creature, never two at once', () => {
  const b = new Board();
  const rng = mulberry32(9);
  let seen = 0;
  for (let i = 0; i < 40; i++) {
    const g = new Game({ mode: 'endless', board: new Board(), rng, emit: () => {} });
    g.active = null;
    g.riseTide();
    g.riseTide();
    assert.ok(g.board.countCreatures() <= 1);
    if (g.board.countCreatures()) seen++;
    assert.equal(g.trapped.length, g.board.countCreatures());
  }
  assert.ok(seen > 0 && seen < 40);
  assert.equal(b.countCreatures(), 0);
});

// ---- Lightning Eel, Pufferfish, Sea Star -------------------------------------------

function landSpecial(board, kind, x) {
  const events = [];
  const g = new Game({ board, emit: (n, d) => events.push([n, d]) });
  g.held = kind;
  assert.ok(g.usePowerUp());
  assert.equal(g.queuedSpecial, kind);
  g.active = null;
  g.spawn();
  assert.equal(pairCells(g.active).length, 1, 'falls as a single piece');
  assert.equal(g.rotate(1), false, 'nothing to rotate');
  g.active = { ...g.active, x };
  g.hardDrop();
  settle(g);
  return { g, events };
}

test('Lightning Eel clears the whole column it lands in, crusts and all', () => {
  const b = new Board();
  for (let y = 10; y < 16; y++) b.set(2, y, y % 2 ? crusty(y % 3) : pearl(y % 3));
  b.set(3, 15, blob(0));
  b.set(1, 15, blob(1));
  const { g, events } = landSpecial(b, 'eel', 2);
  assert.ok(events.some(([n, d]) => n === 'powerup_eel' && d.x === 2));
  assert.equal(b.cellsInColumn(2).length, 0);
  assert.equal(g.blobsLeft, 2, 'neighbouring columns untouched');
});

test('Pufferfish clears its row and column', () => {
  const b = new Board();
  for (let x = 0; x < 8; x++) b.set(x, 15, blob(x % 3));
  for (let x = 0; x < 8; x++) if (x !== 4) b.set(x, 14, pearl((x + 1) % 3));
  b.set(4, 15, null);
  b.set(4, 15, blob(2));
  // It lands at (4, 14), the only gap in row 14.
  const { g, events } = landSpecial(b, 'puffer', 4);
  assert.ok(events.some(([n, d]) => n === 'powerup_puffer' && d.x === 4 && d.y === 14));
  assert.equal(b.cellsInRow(14).length, 0, 'row cleared');
  assert.equal(b.get(4, 15), null, 'column cleared');
  assert.equal(g.blobsLeft, 7);
});

test('Sea Star clears one colour within 5x5: the colour it lands on', () => {
  const b = new Board();
  for (let x = 0; x < 8; x++) b.set(x, 15, blob(x % 3)); // 0 1 2 0 1 2 0 1
  b.set(3, 14, blob(0)); // it lands on this red blob at (3, 13)
  b.set(3, 12, null);
  const { g, events } = landSpecial(b, 'seastar', 3);
  const ev = events.find(([n]) => n === 'powerup_seastar')[1];
  assert.equal(ev.color, 0);
  // Red within x 1..5, y 11..15: (3,14), (3,15). Red at (0,15), (6,15) is outside.
  assert.equal(b.get(3, 14), null);
  assert.equal(b.get(3, 15), null);
  assert.ok(b.get(0, 15) && b.get(6, 15));
  assert.ok(b.get(1, 15) && b.get(2, 15), 'other colours stay');
  assert.equal(g.blobsLeft, 7);
});

test('Sea Star on the floor picks the most common colour nearby', () => {
  const b = new Board();
  b.set(1, 15, blob(2)); b.set(2, 14, blob(2)); b.set(4, 15, blob(1)); b.set(7, 0 + 15, blob(2));
  b.set(5, 14, creature());
  const { g, events } = landSpecial(b, 'seastar', 3);
  assert.equal(events.find(([n]) => n === 'powerup_seastar')[1].color, 2);
  assert.equal(b.get(1, 15), null);
  assert.equal(b.get(2, 14), null);
  assert.ok(b.get(4, 15), 'teal blob stays');
  assert.ok(b.get(7, 15), 'gold blob outside the area stays');
  assert.deepEqual(g.rescued, ['crab'], 'creature in the area is freed');
});
