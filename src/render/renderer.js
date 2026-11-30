// Canvas drawing for the tank: pearls, oil blobs, the falling pair,
// particles, landing squash, screen shake and the danger glow.

import { pairCells } from '../game/pieces.js';
import { CLEAR_ANIM_MS } from '../game/game.js';
import { SpriteCache, COLORS, BLOB_VARIANTS, WOBBLE_FRAMES, shade } from './sprites.js';
import { Particles } from './particles.js';
import { creatureImage } from './creatures.js';

const FREED_MS = 1600; // a freed creature swims up and out

export { COLORS };

const LINK_DIRS = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
const SQUASH_MS = 200;
const RADIUS = 0.42; // pearl radius as a fraction of the cell

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = new SpriteCache();
    this.particles = new Particles();
    this.floats = [];
    this.freedList = []; // creatures swimming up out of the tank
    this.zaps = []; // power-up flashes: { kind, x, y, age }
    this.squash = new Map(); // "x,y" -> time landed
    this.cell = 0;
    this.ox = 0;
    this.oy = 0;
    this.dangerGlow = 0;
    this.shakeAmt = 0;
    this.riseOffset = 0; // Rising Tide: locked pieces slide up from one row lower
    this.reducedMotion = false;
    this.disp = null; // smoothed on-screen positions of the falling pair
    this.w = 0;
    this.h = 0;
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  setReducedMotion(on) {
    this.reducedMotion = on;
    this.particles.scale = on ? 0.3 : 1;
    if (on) this.shakeAmt = 0;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    this.w = rect.width;
    this.h = rect.height;
  }

  // Cell size in CSS pixels, for touch gestures.
  get cellCss() {
    return this.cell;
  }

  // Board cell -> canvas CSS px centre.
  centre(x, y) {
    return [this.ox + (x + 0.5) * this.cell, this.oy + (y + 0.5) * this.cell];
  }

  reset() {
    this.floats = [];
    this.freedList = [];
    this.zaps = [];
    this.particles.list = [];
    this.squash.clear();
    this.disp = null;
    this.shakeAmt = 0;
    this.dangerGlow = 0;
  }

  // ---- Effects triggered by game events ---------------------------------------------

  addFloat(text, gx, gy, color = '#fff', size = 1) {
    this.floats.push({ text, gx, gy, color, size, age: 0 });
  }

  landed(cells) {
    const now = performance.now();
    for (const c of cells) this.squash.set(`${c.x},${c.y}`, now);
  }

  cleared(cells) {
    for (const c of cells) {
      const [x, y] = this.centre(c.x, c.y);
      const col = c.wild ? '#ffffff' : shade(COLORS[c.color] ?? '#ffffff', c.kind === 'blob' ? -0.3 : 0);
      this.particles.burst(x, y, col, this.cell, { drops: c.kind === 'blob' });
    }
  }

  // Crusted shells breaking: stone chips.
  cracked(cells) {
    for (const c of cells) {
      const [x, y] = this.centre(c.x, c.y);
      this.particles.burst(x, y, '#8a7a68', this.cell, { drops: true });
    }
    this.shake(2);
  }

  // A new row of oil has risen: slide everything up from a row lower.
  tideRose() {
    if (!this.reducedMotion) this.riseOffset = this.cell;
    this.squash.clear(); // cell positions moved
    this.shake(3);
  }

  // A trapped creature's bubble pops and it swims up and away.
  freed(gx, gy, species) {
    const [x, y] = this.centre(gx, gy);
    this.particles.ring(x, y, this.cell * 0.9);
    this.particles.burst(x, y, '#e8fbff', this.cell);
    this.freedList.push({ gx, gy, species, age: 0 });
  }

  // Lightning Eel / Pufferfish / Sea Star flashes.
  zap(kind, gx, gy) {
    this.zaps.push({ kind, gx, gy, age: 0 });
    const [x, y] = this.centre(gx, gy);
    if (kind === 'puffer') this.particles.ring(x, y, this.cell * 1.4);
    this.shake(kind === 'eel' ? 7 : 6);
  }

  bomb(gx, gy) {
    const [x, y] = this.centre(gx, gy);
    this.particles.ring(x, y, this.cell * 1.6);
    this.shake(8);
  }

  shake(amount) {
    if (!this.reducedMotion) this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  // ---- Frame ------------------------------------------------------------------------------

  draw(game, t, dt) {
    const { ctx } = this;
    if (this.w < 1 || this.h < 1) {
      this.resize();
      if (this.w < 1 || this.h < 1) return;
    }
    const board = game.board;
    const pad = 4;
    const cell = Math.floor(Math.min((this.w - pad * 2) / board.cols, (this.h - pad * 2) / board.rows) * 2) / 2;
    this.cell = cell;
    this.ox = Math.round((this.w - cell * board.cols) / 2);
    this.oy = Math.round((this.h - cell * board.rows) / 2);
    const { ox, oy } = this;
    const r = cell * RADIUS;
    const tw = cell * board.cols;
    const th = cell * board.rows;
    this.sprites.setSize(r, this.dpr);
    const S = this.sprites.sizeCss;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);

    // Screen shake.
    if (this.shakeAmt > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shakeAmt, (Math.random() - 0.5) * this.shakeAmt);
      this.shakeAmt *= Math.pow(0.86, dt / 16.7);
    } else {
      this.shakeAmt = 0;
    }

    // ---- Tank glass
    ctx.save();
    const glass = ctx.createLinearGradient(0, oy, 0, oy + th);
    glass.addColorStop(0, 'rgba(10, 40, 80, 0.55)');
    glass.addColorStop(1, 'rgba(6, 50, 70, 0.6)');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.roundRect(ox - 4, oy - 4, tw + 8, th + 8, cell * 0.6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 240, 255, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Glass reflection stripe.
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.roundRect(ox + 4, oy + 4, cell * 0.35, th - 8, cell * 0.2);
    ctx.fill();
    // Faint grid dots.
    ctx.fillStyle = 'rgba(170, 235, 255, 0.07)';
    for (let y = 0; y < board.rows; y++) {
      for (let x = 0; x < board.cols; x++) {
        ctx.fillRect(ox + (x + 0.5) * cell - 1, oy + (y + 0.5) * cell - 1, 2, 2);
      }
    }
    // Danger line.
    ctx.strokeStyle = 'rgba(255, 111, 145, 0.28)';
    ctx.setLineDash([cell * 0.18, cell * 0.18]);
    ctx.beginPath();
    ctx.moveTo(ox, oy + cell * 5);
    ctx.lineTo(ox + tw, oy + cell * 5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // ---- Danger glow
    const dTarget = game.inDanger && game.state !== 'won' ? 1 : 0;
    this.dangerGlow += (dTarget - this.dangerGlow) * Math.min(1, dt / 250);
    if (this.dangerGlow > 0.01) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 0.008);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 70, 90, ${0.95 * this.dangerGlow * pulse})`;
      ctx.shadowColor = 'rgba(255, 60, 80, 0.9)';
      ctx.shadowBlur = cell * 0.7 * pulse;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(ox - 4, oy - 4, tw + 8, th + 8, cell * 0.6);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(255, 70, 90, ${0.1 * this.dangerGlow * pulse})`;
      ctx.fillRect(ox, oy, tw, cell * 5);
      ctx.restore();
    }

    // ---- Locked pieces
    const clearing = new Set(game.clearing.map(({ x, y }) => y * board.cols + x));
    const clearT = game.state === 'clearing' ? Math.min(1, game.timer / CLEAR_ANIM_MS) : 0;
    const now = performance.now();
    const wobbleFrame = this.reducedMotion ? 0 : Math.floor(t / 90) % WOBBLE_FRAMES;
    this.riseOffset = Math.max(0, this.riseOffset - (cell * dt) / 220);
    const lift = ([px, py]) => [px, py + this.riseOffset];

    // Connectors between joined halves sit behind the pearls.
    for (let y = 0; y < board.rows; y++) {
      for (let x = 0; x < board.cols; x++) {
        const c = board.cells[y][x];
        if (!c || c.kind !== 'pearl' || (c.link !== 'R' && c.link !== 'D')) continue;
        const [dx, dy] = LINK_DIRS[c.link];
        const fade = clearing.has(y * board.cols + x) || clearing.has((y + dy) * board.cols + x + dx) ? 1 - clearT : 1;
        this.connector(lift(this.centre(x, y)), lift(this.centre(x + dx, y + dy)), r, fade, c.color, board.get(x + dx, y + dy)?.color);
      }
    }

    for (let y = 0; y < board.rows; y++) {
      for (let x = 0; x < board.cols; x++) {
        const c = board.cells[y][x];
        if (!c) continue;
        const [cx, cy] = this.centre(x, y);
        let sx = 1;
        let sy = 1;
        let alpha = 1;
        if (clearing.has(y * board.cols + x)) {
          const flash = Math.sin(clearT * Math.PI * 5) > 0;
          const k = 1 + 0.35 * clearT;
          sx = k;
          sy = k;
          alpha = (1 - clearT) * (flash ? 1 : 0.55);
        } else if (c.kind === 'pearl') {
          const landedAt = this.squash.get(`${x},${y}`);
          if (landedAt !== undefined) {
            const k = (now - landedAt) / SQUASH_MS;
            if (k >= 1) this.squash.delete(`${x},${y}`);
            else {
              const e = Math.sin(k * Math.PI) * (1 - k);
              sx = 1 + 0.22 * e;
              sy = 1 - 0.22 * e;
            }
          }
        }
        if (c.kind === 'creature') {
          const bob = this.reducedMotion ? 0 : Math.sin(t * 0.003 + x * 1.7 + y) * r * 0.08;
          this.stamp(this.sprites.creature(c.species), cx, cy + this.riseOffset + bob, S * sx, S * sy, alpha);
          continue;
        }
        let sprite;
        if (c.kind === 'blob') sprite = this.sprites.blob(c.color, (x * 7 + y * 3) % BLOB_VARIANTS, (wobbleFrame + x + y * 2) % WOBBLE_FRAMES);
        else if (c.wild) sprite = this.sprites.rainbow();
        else sprite = this.sprites.pearl(c.color);
        const ry = cy + this.riseOffset + (sy < 1 ? r * (1 - sy) : 0);
        this.stamp(sprite, cx, ry, S * sx, S * sy, alpha);
        if (c.crust) this.stamp(this.sprites.crust(), cx, ry, S * sx, S * sy, alpha);
      }
    }

    // ---- Falling pair (smoothly eased towards its grid position)
    if (game.active) {
      const cells = pairCells(game.active);
      if (!this.disp || this.disp.id !== game.pieceId || this.disp.cells.length !== cells.length) {
        this.disp = { id: game.pieceId, cells: cells.map((c) => ({ x: c.x, y: c.y })) };
      }
      const k = this.reducedMotion ? 1 : Math.min(1, dt / 45);
      this.disp.cells.forEach((d, i) => {
        d.x += (cells[i].x - d.x) * k;
        d.y += (cells[i].y - d.y) * k;
      });
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox - 4, oy - 4, tw + 8, th + 8);
      ctx.clip();
      const pts = this.disp.cells.map((d) => [ox + (d.x + 0.5) * cell, oy + (d.y + 0.5) * cell]);
      if (pts.length === 2) this.connector(pts[0], pts[1], r, 1, cells[0].color, cells[1].color);
      cells.forEach((c, i) => {
        const sprite = c.special ? this.sprites.special(c.special) : this.sprites.pearl(c.color);
        const pulse = c.special ? 1 + 0.06 * Math.sin(t * 0.012) : 1;
        this.stamp(sprite, pts[i][0], pts[i][1], S * pulse, S * pulse, 1);
      });
      ctx.restore();
    } else {
      this.disp = null;
    }

    // ---- Power-up flashes
    this.drawZaps(board, dt);

    // ---- Freed creatures swim up and out of the tank
    for (const f of this.freedList) {
      f.age += dt;
      const k = Math.min(1, f.age / FREED_MS);
      const img = creatureImage(f.species);
      if (!img.complete || !img.naturalWidth) continue;
      const [fx, fy] = this.centre(f.gx, f.gy);
      const size = cell * (1.2 + 0.5 * Math.sin(Math.min(1, k * 3) * Math.PI / 2));
      ctx.save();
      ctx.globalAlpha = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
      ctx.translate(fx + Math.sin(k * Math.PI * 4) * cell * 0.25, fy - k * k * cell * 5);
      ctx.rotate(Math.sin(k * Math.PI * 4) * 0.15);
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
    this.freedList = this.freedList.filter((f) => f.age < FREED_MS);

    // ---- Particles
    this.particles.update(dt);
    this.particles.draw(ctx);

    // ---- Floating text (chains, call-outs)
    for (const f of this.floats) {
      f.age += dt;
      const k = f.age / 1200;
      const [cx, cy] = this.centre(f.gx, f.gy);
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.55 : 1.15 - Math.min(0.15, (k - 0.15) * 0.5);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k * k);
      ctx.translate(cx, cy - k * cell * 1.6);
      ctx.scale(pop, pop);
      ctx.font = `900 ${Math.round(cell * 0.9 * f.size)}px Nunito, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = cell * 0.18;
      ctx.strokeStyle = 'rgba(6, 26, 51, 0.85)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    this.floats = this.floats.filter((f) => f.age < 1200);
  }

  drawZaps(board, dt) {
    const { ctx, cell, ox, oy } = this;
    for (const z of this.zaps) {
      z.age += dt;
      const k = Math.min(1, z.age / 450);
      const a = 1 - k;
      const [cx, cy] = this.centre(z.gx, z.gy);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (z.kind === 'eel' || z.kind === 'puffer') {
        // Lightning down the column (and, for the puffer, across the row).
        const bolt = (x0, y0, x1, y1) => {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          const n = 10;
          for (let i = 1; i < n; i++) {
            const tt = i / n;
            const j = (Math.random() - 0.5) * cell * 0.5;
            ctx.lineTo(x0 + (x1 - x0) * tt + (y1 !== y0 ? j : 0), y0 + (y1 - y0) * tt + (x1 !== x0 ? j : 0));
          }
          ctx.lineTo(x1, y1);
          ctx.stroke();
        };
        ctx.strokeStyle = z.kind === 'eel' ? `rgba(255,236,120,${a})` : `rgba(255,200,120,${a})`;
        ctx.shadowColor = z.kind === 'eel' ? '#ffe14d' : '#ffb020';
        ctx.shadowBlur = cell * 0.6;
        ctx.lineWidth = cell * 0.14;
        bolt(cx, oy, cx, oy + board.rows * cell);
        if (z.kind === 'puffer') bolt(ox, cy, ox + board.cols * cell, cy);
        ctx.fillStyle = z.kind === 'eel' ? `rgba(255,240,150,${0.18 * a})` : `rgba(255,190,90,${0.16 * a})`;
        ctx.fillRect(cx - cell / 2, oy, cell, board.rows * cell);
        if (z.kind === 'puffer') ctx.fillRect(ox, cy - cell / 2, board.cols * cell, cell);
      } else if (z.kind === 'seastar') {
        // A star burst over the 5x5 area.
        ctx.translate(cx, cy);
        ctx.rotate(k * 0.8);
        ctx.fillStyle = `rgba(255,170,120,${0.35 * a})`;
        ctx.beginPath();
        const R = cell * (1.2 + 1.5 * k);
        for (let i = 0; i < 10; i++) {
          const ang = -Math.PI / 2 + (i * Math.PI) / 5;
          const rad = i % 2 ? R * 0.42 : R;
          ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    this.zaps = this.zaps.filter((z) => z.age < 450);
  }

  stamp(sprite, cx, cy, w, h, alpha) {
    const { ctx } = this;
    if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);
    ctx.drawImage(sprite, cx - w / 2, cy - h / 2, w, h);
    if (alpha < 1) ctx.globalAlpha = 1;
  }

  connector([x1, y1], [x2, y2], r, alpha, c1, c2) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = 0.85 * alpha;
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, COLORS[c1] ? shade(COLORS[c1], 0.35) : '#fff');
    g.addColorStop(1, COLORS[c2] ? shade(COLORS[c2], 0.35) : '#fff');
    ctx.strokeStyle = g;
    ctx.lineWidth = r * 0.62;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }
}

// Small preview canvas for the next piece (a pair, or a power-up pearl).
const previewSprites = new SpriteCache();
export function drawNext(canvas, colors, special = null) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1) return;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  const r = Math.min(rect.width / 4.8, rect.height / 2.6);
  previewSprites.setSize(r, dpr);
  const S = previewSprites.sizeCss;
  const cy = rect.height / 2;
  if (special && special !== 'rainbow') {
    ctx.drawImage(previewSprites.special(special), rect.width / 2 - S / 2, cy - S / 2, S, S);
    return;
  }
  const x1 = rect.width / 2 - r * 1.05;
  const x2 = rect.width / 2 + r * 1.05;
  const g = ctx.createLinearGradient(x1, 0, x2, 0);
  g.addColorStop(0, special === 'rainbow' ? '#ffffff' : shade(COLORS[colors[0]], 0.35));
  g.addColorStop(1, special === 'rainbow' ? '#ffffff' : shade(COLORS[colors[1]], 0.35));
  ctx.strokeStyle = g;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = r * 0.62;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, cy);
  ctx.lineTo(x2, cy);
  ctx.stroke();
  ctx.globalAlpha = 1;
  const half = (c) => (special === 'rainbow' ? previewSprites.rainbow() : previewSprites.pearl(c));
  ctx.drawImage(half(colors[0]), x1 - S / 2, cy - S / 2, S, S);
  ctx.drawImage(half(colors[1]), x2 - S / 2, cy - S / 2, S, S);
}
