// Lightweight particle system: sparkles, bubbles and oil droplets.
// Positions are in canvas CSS pixels. Capped so mass clears stay smooth.

const MAX = 260;

export class Particles {
  constructor() {
    this.list = [];
    this.scale = 1; // 1 normally, lower for reduced motion
  }

  add(p) {
    if (this.list.length < MAX) this.list.push(p);
  }

  count(n) {
    return Math.max(1, Math.round(n * this.scale));
  }

  // Sparkle burst plus a few bubbles (a cleared pearl or blob).
  burst(x, y, color, size, { drops = false } = {}) {
    for (let i = 0, n = this.count(7); i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.05 + Math.random() * 0.12) * size;
      this.add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 420 + Math.random() * 250, size: size * (0.06 + Math.random() * 0.06), color: '#fff' });
    }
    for (let i = 0, n = this.count(3); i < n; i++) {
      this.add({ kind: 'bubble', x: x + (Math.random() - 0.5) * size * 0.6, y, vx: 0, vy: -(0.02 + Math.random() * 0.03) * size, life: 0, max: 900 + Math.random() * 600, size: size * (0.06 + Math.random() * 0.08), phase: Math.random() * 6 });
    }
    if (drops) {
      // Oil splatter flung outwards.
      for (let i = 0, n = this.count(6); i < n; i++) {
        const a = -Math.PI * (0.1 + Math.random() * 0.8);
        const v = (0.08 + Math.random() * 0.1) * size;
        this.add({ kind: 'drop', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 500 + Math.random() * 300, size: size * (0.05 + Math.random() * 0.07), color });
      }
    }
  }

  // Big ring of bubbles (Bubble Bomb).
  ring(x, y, size) {
    for (let i = 0, n = this.count(22); i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const v = (0.12 + Math.random() * 0.08) * size;
      this.add({ kind: 'bubble', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 700 + Math.random() * 400, size: size * (0.08 + Math.random() * 0.1), phase: Math.random() * 6, drag: true });
    }
  }

  update(dt) {
    const k = dt / 16.7;
    for (const p of this.list) {
      p.life += dt;
      p.x += p.vx * k * 0.25;
      p.y += p.vy * k * 0.25;
      if (p.kind === 'drop') p.vy += 0.35 * k;
      if (p.kind === 'spark') { p.vx *= 0.93; p.vy *= 0.93; }
      if (p.drag) { p.vx *= 0.92; p.vy = p.vy * 0.92 - 0.04 * k; }
      if (p.kind === 'bubble') p.x += Math.sin(p.life * 0.008 + p.phase) * 0.3;
    }
    this.list = this.list.filter((p) => p.life < p.max);
  }

  draw(ctx) {
    for (const p of this.list) {
      const t = p.life / p.max;
      const a = 1 - t;
      if (p.kind === 'spark') {
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        const s = p.size * (1 - t * 0.5);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 2);
        ctx.lineTo(p.x + s * 0.5, p.y - s * 0.5);
        ctx.lineTo(p.x + s * 2, p.y);
        ctx.lineTo(p.x + s * 0.5, p.y + s * 0.5);
        ctx.lineTo(p.x, p.y + s * 2);
        ctx.lineTo(p.x - s * 0.5, p.y + s * 0.5);
        ctx.lineTo(p.x - s * 2, p.y);
        ctx.lineTo(p.x - s * 0.5, p.y - s * 0.5);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'bubble') {
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = 'rgba(220,250,255,0.9)';
        ctx.lineWidth = Math.max(1, p.size * 0.18);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}
