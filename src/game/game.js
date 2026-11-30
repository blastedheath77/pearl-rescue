// Game state machine: falling pair, locking, match/clear/gravity chains,
// scoring, win and game over. Pure logic: no DOM, no drawing, no audio.
//
// Every noteworthy moment is reported through `emit(name, data)`. Event names
// match the sound slot IDs in the PRD where they map one-to-one.

import {
  createPair, createSpecial, randomColors, fits, shifted, tryRotate, dropPosition, lockPair, isSingle, SINGLE_SPECIALS,
} from './pieces.js';
import {
  generateLevel, generateEndlessStart, fillBottomRow, tideEvery, tideCrustChance, tickInterval, SPEEDS,
  CREATURE_ORDER, TIDE_CREATURE_CHANCE,
} from './levels.js';
import { DangerTracker } from './danger.js';

export const LOCK_DELAY_MS = 400;
export const MAX_LOCK_RESETS = 15;
export const SOFT_DROP_MS = 70; // soft drop speed while held: one row per 70 ms
export const CLEAR_ANIM_MS = 280;
export const FALL_STEP_MS = 70;

export const POINTS_PER_BLOB = 100;
export const POINTS_PER_PEARL = 10;
export const POINTS_PER_CRACK = 50; // cracking a crusted blob's shell (times chain and speed)
export const POINTS_PER_CREATURE = 500; // freeing a trapped creature (times speed)
export const LEVEL_CLEAR_BONUS = 500;

// Power-ups: the charge meter fills as you clear. Each blob adds one segment and
// a pearls-only line clear adds one; full after 4. (The PRD said 6 blobs; Andreas
// asked for power-ups to come round more often.)
export const CHARGE_FULL = 4;
export const POWERUPS = ['bomb', 'rainbow', 'sweep', 'eel', 'puffer', 'seastar'];
export const SEASTAR_RADIUS = 2; // Sea Star: 5x5 area

export class Game {
  // mode: 'level' (clear every blob to win) or 'endless' (Rising Tide: no win;
  // a new row of oil rises from the bottom every few pairs).
  constructor({ level = 1, mode = 'level', speed = 'medium', rng = Math.random, emit = () => {}, board = null } = {}) {
    this.mode = mode;
    this.level = mode === 'endless' ? null : level;
    this.speed = speed;
    this.rng = rng;
    this.emit = emit;
    this.board = board ?? (mode === 'endless' ? generateEndlessStart(rng) : generateLevel(level, rng));
    this.tides = 0; // Rising Tide: rows risen so far
    this.pairsSinceTide = 0;
    this.powerClear = false; // the current clear came from a power-up (smashes crusts outright)
    this.score = 0;
    this.pairsPlaced = 0;
    this.blobsLeft = this.board.countBlobs();
    this.trapped = this.trappedSpecies(); // species still trapped in the tank
    this.rescued = []; // species freed this game, in order
    this.state = 'falling'; // falling | clearing | settling | won | lost
    this.next = randomColors(rng);
    this.active = null;
    this.pieceId = 0;
    this.softDrop = false;
    this.fallAcc = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.timer = 0;
    this.chain = 0;
    this.clearing = [];
    this.moveBlobs = 0; // blobs cleared by the current pair, across all chain steps
    this.fellThisMove = false;
    this.danger = new DangerTracker();
    this.charge = 0; // blobs towards the next power-up
    this.held = null; // power-up waiting in the button: one of POWERUPS
    this.queuedSpecial = null; // a power-up piece that replaces the next pair
    this.suspended = null; // falling pair parked while Current Sweep resolves
    this.spawn();
  }

  get playing() {
    return this.state === 'falling' && this.active !== null;
  }

  get inDanger() {
    return this.danger.inDanger;
  }

  get endless() {
    return this.mode === 'endless';
  }

  // Rising Tide: pairs left before the next row of oil rises.
  get tideIn() {
    return Math.max(0, tideEvery(this.tides) - this.pairsSinceTide);
  }

  get tickMs() {
    return tickInterval(this.speed, this.pairsPlaced);
  }

  // ---- Player input ---------------------------------------------------------

  move(dx) {
    if (!this.playing) return false;
    const q = shifted(this.active, dx, 0);
    if (!fits(this.board, q)) return false;
    this.active = q;
    this.onAdjusted();
    this.emit('pearl_move');
    return true;
  }

  rotate(dir) {
    if (!this.playing) return false;
    const q = tryRotate(this.board, this.active, dir);
    if (!q) return false;
    this.active = q;
    this.onAdjusted();
    this.emit('pearl_rotate', { dir });
    return true;
  }

  setSoftDrop(on) {
    this.softDrop = on;
    if (on) this.fallAcc = 0; // start counting from now, so holding doesn't jump at once
  }

  // A single tap of Down: drop exactly one row (if there's room).
  softStep() {
    if (!this.playing) return false;
    const down = shifted(this.active, 0, 1);
    if (!fits(this.board, down)) return false;
    this.active = down;
    this.fallAcc = 0;
    this.lockTimer = 0;
    return true;
  }

  hardDrop() {
    if (!this.playing) return false;
    this.active = dropPosition(this.board, this.active);
    this.emit('pearl_hard_drop');
    this.lock();
    return true;
  }

  // Fire the held power-up. Returns true if it was used.
  usePowerUp() {
    if (!this.playing || !this.held) return false;
    const kind = this.held;
    const piece = kind === 'rainbow' || SINGLE_SPECIALS.has(kind);
    if (piece && this.queuedSpecial) return false;
    this.held = null;
    this.emit('powerup_used', { kind });

    if (piece) {
      this.queuedSpecial = kind; // shown in the next-pair preview
    } else if (kind === 'sweep') {
      this.startSweep();
    }
    this.checkAward();
    return true;
  }

  // Current Sweep: clear the whole bottom row, then let everything settle.
  // The falling pair is parked and comes back once the sweep has resolved.
  startSweep() {
    const row = this.board.cellsInRow(this.board.rows - 1);
    this.emit('powerup_sweep', { cells: row.map(({ x, y }) => ({ x, y, ...this.board.get(x, y) })) });
    if (row.length === 0) return;
    this.suspended = this.active;
    this.active = null;
    this.beginMove();
    this.chain = 1;
    this.clearing = row;
    this.powerClear = true;
    this.state = 'clearing';
    this.timer = 0;
  }

  checkAward() {
    if (this.charge >= CHARGE_FULL && !this.held) {
      this.charge = 0;
      this.held = POWERUPS[Math.floor(this.rng() * POWERUPS.length)];
      this.emit('powerup_charged', { kind: this.held });
    }
  }

  // Moving or rotating while grounded resets the lock delay (with a cap,
  // so the player cannot stall forever).
  onAdjusted() {
    if (!fits(this.board, shifted(this.active, 0, 1)) && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
  }

  // ---- Main update ----------------------------------------------------------

  update(dt) {
    switch (this.state) {
      case 'falling': return this.updateFalling(dt);
      case 'clearing': return this.updateClearing(dt);
      case 'settling': return this.updateSettling(dt);
      default: return undefined;
    }
  }

  updateFalling(dt) {
    if (!this.active) return;
    const interval = this.softDrop ? Math.min(SOFT_DROP_MS, this.tickMs) : this.tickMs;
    this.fallAcc += dt;
    while (this.fallAcc >= interval) {
      this.fallAcc -= interval;
      const down = shifted(this.active, 0, 1);
      if (!fits(this.board, down)) { this.fallAcc = 0; break; }
      this.active = down;
      this.lockTimer = 0;
    }
    if (!fits(this.board, shifted(this.active, 0, 1))) {
      this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY_MS) this.lock();
    }
  }

  spawn() {
    const special = this.queuedSpecial;
    const pair = special ? createSpecial(special) : createPair(this.next);
    if (!fits(this.board, pair)) {
      this.active = null;
      this.lose();
      return;
    }
    this.active = pair;
    this.pieceId++;
    if (special) this.queuedSpecial = null;
    else this.next = randomColors(this.rng);
    this.fallAcc = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
  }

  lock() {
    const pair = this.active;
    this.active = null;
    this.pairsPlaced++;
    this.pairsSinceTide++;
    this.beginMove();

    // Single power-up pieces never sit in the tank; they go off where they land.
    if (isSingle(pair)) {
      if (pair.y < 0) return this.lose();
      const cells = this.powerArea(pair.special, pair.x, pair.y);
      if (cells.length === 0) return this.finishMove();
      this.chain = 1;
      this.clearing = cells;
      this.powerClear = true;
      this.state = 'clearing';
      this.timer = 0;
      return;
    }

    if (!lockPair(this.board, pair)) {
      this.lose();
      return;
    }
    this.emit('pearl_land', { pair });
    if (pair.special === 'rainbow') this.emit('powerup_rainbow', { x: pair.x, y: pair.y });
    this.resolve();
  }

  // The cells a single power-up clears where it lands at (x, y), and its event.
  //   Bubble Bomb:    3x3 around it
  //   Lightning Eel:  its whole column
  //   Pufferfish:     its row and column
  //   Sea Star:       every piece of one colour in the 5x5 around it: the colour
  //                   it lands on, or (on the floor, a Rainbow Pearl or a
  //                   creature) the most common colour there. Creatures in the
  //                   area are freed too.
  powerArea(kind, x, y) {
    const b = this.board;
    if (kind === 'bomb') {
      this.emit('powerup_bomb', { x, y });
      return b.cellsAround(x, y, 1);
    }
    if (kind === 'eel') {
      this.emit('powerup_eel', { x, y });
      return b.cellsInColumn(x);
    }
    if (kind === 'puffer') {
      this.emit('powerup_puffer', { x, y });
      const cross = [...b.cellsInRow(y), ...b.cellsInColumn(x)];
      return cross.filter((p, i) => cross.findIndex((q) => q.x === p.x && q.y === p.y) === i);
    }
    if (kind === 'seastar') {
      const area = b.cellsAround(x, y, SEASTAR_RADIUS);
      const color = this.seastarColor(x, y, area);
      const cells = area.filter((p) => {
        const c = b.get(p.x, p.y);
        return c.kind === 'creature' || c.wild || (color !== null && c.color === color);
      });
      this.emit('powerup_seastar', { x, y, color });
      return color === null ? cells.filter((p) => b.get(p.x, p.y).kind === 'creature') : cells;
    }
    return [];
  }

  seastarColor(x, y, area) {
    const below = this.board.get(x, y + 1);
    if (below && below.kind !== 'creature' && !below.wild) return below.color;
    const counts = [0, 0, 0];
    for (const p of area) {
      const c = this.board.get(p.x, p.y);
      if (c.kind !== 'creature' && !c.wild) counts[c.color]++;
    }
    const most = Math.max(...counts);
    return most === 0 ? null : counts.indexOf(most);
  }

  trappedSpecies() {
    const out = [];
    for (const row of this.board.cells) for (const c of row) if (c?.kind === 'creature') out.push(c.species);
    return out;
  }

  beginMove() {
    this.chain = 0;
    this.moveBlobs = 0;
    this.fellThisMove = false;
  }

  // Look for matches. If any, start the clear animation; otherwise the move is over.
  resolve() {
    const matches = this.board.findMatches();
    if (matches.length === 0) {
      this.finishMove();
      return;
    }
    this.chain++;
    this.clearing = matches;
    this.powerClear = false;
    this.state = 'clearing';
    this.timer = 0;
  }

  updateClearing(dt) {
    this.timer += dt;
    if (this.timer < CLEAR_ANIM_MS) return;

    // Crusted blobs caught in a match lose their shell but stay (a power-up
    // smashes them outright). Trapped creatures touching the clear (or inside a
    // power-up's area) are freed. Everything else is cleared.
    const crack = [];
    const remove = [];
    for (const p of this.clearing) {
      const c = this.board.get(p.x, p.y);
      if (!c || c.kind === 'creature') continue;
      if (c.kind === 'blob' && c.crust && !this.powerClear) crack.push(p);
      else remove.push(p);
    }
    const snapshot = (list) => list.map(({ x, y }) => ({ x, y, ...this.board.get(x, y) }));
    const freed = snapshot(this.board.creaturesTouching(this.clearing));
    for (const f of freed) this.board.set(f.x, f.y, null);
    const cracked = snapshot(crack);
    for (const p of crack) this.board.get(p.x, p.y).crust = false;
    const cells = snapshot(remove);
    const { blobs, pearls } = this.board.clear(remove);

    const mult = SPEEDS[this.speed].scoreMult;
    const crackPoints = cracked.length * POINTS_PER_CRACK * this.chain * mult;
    const creaturePoints = POINTS_PER_CREATURE * mult;
    const points = blobs * POINTS_PER_BLOB * this.chain * mult + pearls * POINTS_PER_PEARL + crackPoints
      + freed.length * creaturePoints;
    this.score += points;
    this.blobsLeft -= blobs;
    this.moveBlobs += blobs;
    this.clearing = [];
    this.powerClear = false;
    this.charge = Math.min(CHARGE_FULL, this.charge + blobs + (blobs === 0 ? 1 : 0));

    const info = { cells, blobs, pearls, cracks: cracked.length, chain: this.chain, points };
    for (const f of freed) {
      const i = this.trapped.indexOf(f.species);
      if (i >= 0) this.trapped.splice(i, 1);
      this.rescued.push(f.species);
      this.emit('creature_freed', { x: f.x, y: f.y, species: f.species, points: creaturePoints });
    }
    if (cracked.length) this.emit('blob_crack', { cells: cracked, chain: this.chain, points: crackPoints });
    if (blobs > 0) this.emit('blob_clear', info);
    else if (cells.length) this.emit('match_clear', info);
    if (this.chain >= 2) this.emit('chain_combo', info);
    this.checkAward();

    this.state = 'settling';
    this.timer = 0;
  }

  updateSettling(dt) {
    this.timer += dt;
    while (this.timer >= FALL_STEP_MS) {
      this.timer -= FALL_STEP_MS;
      const moved = this.board.stepGravity();
      if (moved === 0) {
        this.resolve();
        return;
      }
      if (!this.fellThisMove) {
        this.fellThisMove = true;
        this.emit('pearls_fall');
      }
    }
  }

  // Danger is judged once a move has fully resolved (after clears and falls),
  // so a piece that locks high but clears straight away does not count.
  checkDanger() {
    const highestRow = this.board.highestRow();
    const change = this.danger.update(highestRow);
    if (change) this.emit(change === 'enter' ? 'danger_enter' : 'danger_leave', { highestRow });
  }

  finishMove() {
    this.checkDanger();
    if (this.moveBlobs >= 5) this.emit('callout_amazing', { blobs: this.moveBlobs });
    else if (this.moveBlobs >= 3) this.emit('callout_great', { blobs: this.moveBlobs });

    if (this.endless && this.pairsSinceTide >= tideEvery(this.tides)) {
      if (!this.riseTide()) return;
    }

    if (!this.endless && this.blobsLeft <= 0) {
      this.score += LEVEL_CLEAR_BONUS;
      this.state = 'won';
      this.emit('level_complete', { score: this.score });
      return;
    }
    this.state = 'falling';
    // After a Current Sweep, the parked pair carries on if it still has room.
    const parked = this.suspended;
    this.suspended = null;
    if (parked && fits(this.board, parked)) {
      this.active = parked;
      this.fallAcc = 0;
      this.lockTimer = 0;
      return;
    }
    this.spawn();
  }

  // Rising Tide: push everything up a row and add a new row of oil at the
  // bottom. If anything was already in the top row, the tank overflows.
  riseTide() {
    if (this.board.highestRow() === 0) {
      this.lose();
      return false;
    }
    // Now and then a creature is trapped in the new row (bonus points if freed).
    const creature = this.board.countCreatures() === 0 && this.rng() < TIDE_CREATURE_CHANCE
      ? CREATURE_ORDER[Math.floor(this.rng() * CREATURE_ORDER.length)] : null;
    fillBottomRow(this.board, this.rng, tideCrustChance(this.tides), true, creature);
    if (this.suspended) this.suspended = { ...this.suspended, y: this.suspended.y - 1 };
    this.tides++;
    this.pairsSinceTide = 0;
    this.blobsLeft = this.board.countBlobs();
    this.trapped = this.trappedSpecies();
    this.emit('tide_rises', { tides: this.tides });
    this.checkDanger();
    return true;
  }

  lose() {
    this.state = 'lost';
    this.emit('game_over', { score: this.score });
  }
}
