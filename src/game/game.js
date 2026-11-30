// Game state machine: falling pair, locking, match/clear/gravity chains,
// scoring, win and game over. Pure logic: no DOM, no drawing, no audio.
//
// Every noteworthy moment is reported through `emit(name, data)`. Event names
// match the sound slot IDs in the PRD where they map one-to-one.

import {
  createPair, createSpecial, randomColors, fits, shifted, tryRotate, dropPosition, lockPair,
} from './pieces.js';
import { generateLevel, tickInterval, SPEEDS } from './levels.js';
import { DangerTracker } from './danger.js';

export const LOCK_DELAY_MS = 400;
export const MAX_LOCK_RESETS = 15;
export const SOFT_DROP_MS = 35;
export const CLEAR_ANIM_MS = 280;
export const FALL_STEP_MS = 70;

export const POINTS_PER_BLOB = 100;
export const POINTS_PER_PEARL = 10;
export const LEVEL_CLEAR_BONUS = 500;

// Power-ups: the charge meter fills as you clear. Each blob adds one segment and
// a pearls-only line clear adds one; full after 4. (The PRD said 6 blobs; Andreas
// asked for power-ups to come round more often.)
export const CHARGE_FULL = 4;
export const FREEZE_MS = 8000;
export const POWERUPS = ['bomb', 'rainbow', 'freeze', 'sweep'];

export class Game {
  constructor({ level = 1, speed = 'medium', rng = Math.random, emit = () => {}, board = null } = {}) {
    this.level = level;
    this.speed = speed;
    this.rng = rng;
    this.emit = emit;
    this.board = board ?? generateLevel(level, rng);
    this.score = 0;
    this.pairsPlaced = 0;
    this.blobsLeft = this.board.countBlobs();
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
    this.queuedSpecial = null; // 'bomb' | 'rainbow' replaces the next pair
    this.freezeMs = 0; // Tide Freeze time left
    this.suspended = null; // falling pair parked while Current Sweep resolves
    this.spawn();
  }

  get playing() {
    return this.state === 'falling' && this.active !== null;
  }

  get inDanger() {
    return this.danger.inDanger;
  }

  get frozen() {
    return this.freezeMs > 0;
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
    if ((kind === 'bomb' || kind === 'rainbow') && this.queuedSpecial) return false;
    this.held = null;
    this.emit('powerup_used', { kind });

    if (kind === 'bomb' || kind === 'rainbow') {
      this.queuedSpecial = kind; // shown in the next-pair preview
    } else if (kind === 'freeze') {
      this.freezeMs = FREEZE_MS;
      this.emit('powerup_freeze');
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
    if (this.freezeMs > 0 && this.state !== 'won' && this.state !== 'lost') {
      this.freezeMs = Math.max(0, this.freezeMs - dt);
      if (this.freezeMs === 0) this.emit('freeze_end');
    }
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
    // Tide Freeze stops the automatic fall; the player can still move, soft drop and hard drop.
    if (!this.frozen || this.softDrop) this.fallAcc += dt;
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
    this.beginMove();

    // Bubble Bomb: never sits in the tank; it bursts a 3x3 area where it lands.
    if (pair.special === 'bomb') {
      if (pair.y < 0) return this.lose();
      const cells = this.board.cellsAround(pair.x, pair.y, 1);
      this.emit('powerup_bomb', { x: pair.x, y: pair.y });
      if (cells.length === 0) return this.finishMove();
      this.chain = 1;
      this.clearing = cells;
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
    this.state = 'clearing';
    this.timer = 0;
  }

  updateClearing(dt) {
    this.timer += dt;
    if (this.timer < CLEAR_ANIM_MS) return;

    const cells = this.clearing.map(({ x, y }) => ({ x, y, ...this.board.get(x, y) }));
    const { blobs, pearls } = this.board.clear(this.clearing);
    const mult = SPEEDS[this.speed].scoreMult;
    const points = blobs * POINTS_PER_BLOB * this.chain * mult + pearls * POINTS_PER_PEARL;
    this.score += points;
    this.blobsLeft -= blobs;
    this.moveBlobs += blobs;
    this.clearing = [];
    this.charge = Math.min(CHARGE_FULL, this.charge + blobs + (blobs === 0 ? 1 : 0));

    const info = { cells, blobs, pearls, chain: this.chain, points };
    if (blobs > 0) this.emit('blob_clear', info);
    else this.emit('match_clear', info);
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

    if (this.blobsLeft <= 0) {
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

  lose() {
    this.state = 'lost';
    this.emit('game_over', { score: this.score });
  }
}
