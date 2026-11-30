// Pre-rendered sprites for pearls and oil blobs.
//
// Drawing gradients for every cell every frame is too slow on phones, so each
// look is drawn once into a small offscreen canvas and then stamped with
// drawImage. Blobs get a few shape variants and a short wobble cycle.

import { creatureImage } from './creatures.js';

export const COLORS = ['#FF6F91', '#2EC4B6', '#FFC857']; // coral pink, sea-glass teal, sunlit gold

export const BLOB_VARIANTS = 4;
export const WOBBLE_FRAMES = 10;

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

// amt > 0 mixes towards white, amt < 0 towards a deep sea navy (keeps the hue reading).
export function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const target = amt >= 0 ? [255, 255, 255] : [12, 20, 48];
  const k = Math.abs(amt);
  const mix = (v, t) => Math.round(v + (t - v) * k);
  return `rgb(${mix(r, target[0])}, ${mix(g, target[1])}, ${mix(b, target[2])})`;
}

function makeCanvas(size) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

// Colour-blind shape marks: dot (pink), ring (teal), star (gold).
export function drawMark(ctx, color, cx, cy, r, alpha = 0.9) {
  ctx.save();
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = r * 0.17;
  ctx.beginPath();
  if (color === 0) {
    ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (color === 1) {
    ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.17 : r * 0.4;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPearlInto(ctx, color, c, r) {
  const base = COLORS[color];
  // Soft outer glow.
  const glow = ctx.createRadialGradient(c, c, r * 0.6, c, c, r * 1.35);
  glow.addColorStop(0, shade(base, 0.1).replace('rgb', 'rgba').replace(')', ', 0.45)'));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, c * 2, c * 2);
  // Glassy body.
  const g = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.05, c, c, r);
  g.addColorStop(0, shade(base, 0.6));
  g.addColorStop(0.35, shade(base, 0.12));
  g.addColorStop(0.8, base);
  g.addColorStop(1, shade(base, -0.25));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  // Inner glow rim at the bottom.
  ctx.strokeStyle = shade(base, 0.45).replace('rgb', 'rgba').replace(')', ', 0.6)');
  ctx.lineWidth = r * 0.12;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.8, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();
  // Highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.ellipse(c - r * 0.32, c - r * 0.42, r * 0.26, r * 0.15, -0.6, 0, Math.PI * 2);
  ctx.fill();
  drawMark(ctx, color, c, c + r * 0.06, r, 0.85);
}

function drawRainbowInto(ctx, c, r) {
  const g = ctx.createConicGradient ? ctx.createConicGradient(0, c, c) : null;
  if (g) {
    [COLORS[0], COLORS[2], COLORS[1], '#8fb8ff', COLORS[0]].forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = COLORS[2];
  }
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  const shine = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, 0, c, c, r);
  shine.addColorStop(0, 'rgba(255,255,255,0.85)');
  shine.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = r * 0.1;
  ctx.stroke();
}

function drawBombInto(ctx, c, r) {
  // A bubble bomb: a translucent bubble with a fizzing core.
  const g = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.05, c, c, r);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.4, 'rgba(160,230,255,0.55)');
  g.addColorStop(1, 'rgba(60,140,220,0.7)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = r * 0.1;
  ctx.stroke();
  ctx.fillStyle = '#0b2545';
  ctx.beginPath();
  ctx.arc(c, c + r * 0.05, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFC857';
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c + r * 0.25, c - r * 0.3);
  ctx.quadraticCurveTo(c + r * 0.55, c - r * 0.6, c + r * 0.4, c - r * 0.85);
  ctx.stroke();
}

// Shared bubble behind the power-up pieces: tint is an "r,g,b" string.
function bubbleBack(ctx, c, r, tint) {
  const g = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.05, c, c, r);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.45, `rgba(${tint},0.45)`);
  g.addColorStop(1, `rgba(${tint},0.75)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = r * 0.09;
  ctx.stroke();
}

function eyeAt(ctx, x, y, r) {
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b1630';
  ctx.beginPath();
  ctx.arc(x - r * 0.15, y + r * 0.1, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
}

// Lightning Eel: an electric-yellow ribbon with a spark.
function drawEelInto(ctx, c, r) {
  bubbleBack(ctx, c, r, '40,60,140');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(c - r * 0.55, c - r * 0.35);
    ctx.bezierCurveTo(c - r * 0.1, c - r * 0.75, c + r * 0.25, c + r * 0.05, c - r * 0.05, c + r * 0.25);
    ctx.bezierCurveTo(c - r * 0.3, c + r * 0.45, c + r * 0.2, c + r * 0.85, c + r * 0.6, c + r * 0.45);
  };
  path();
  ctx.strokeStyle = '#b07a00';
  ctx.lineWidth = r * 0.42;
  ctx.stroke();
  path();
  ctx.strokeStyle = '#FFE14D';
  ctx.lineWidth = r * 0.3;
  ctx.stroke();
  eyeAt(ctx, c - r * 0.5, c - r * 0.4, r * 0.11);
  // Spark
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.moveTo(c + r * 0.45, c - r * 0.6);
  ctx.lineTo(c + r * 0.28, c - r * 0.3);
  ctx.lineTo(c + r * 0.48, c - r * 0.3);
  ctx.lineTo(c + r * 0.3, c);
  ctx.stroke();
}

// Pufferfish: a round, spiky fish.
function drawPufferInto(ctx, c, r) {
  bubbleBack(ctx, c, r, '40,110,150');
  const R = r * 0.5;
  ctx.fillStyle = '#c98a10';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a - 0.16) * R, c + Math.sin(a - 0.16) * R);
    ctx.lineTo(c + Math.cos(a) * R * 1.45, c + Math.sin(a) * R * 1.45);
    ctx.lineTo(c + Math.cos(a + 0.16) * R, c + Math.sin(a + 0.16) * R);
    ctx.fill();
  }
  const g = ctx.createLinearGradient(0, c - R, 0, c + R);
  g.addColorStop(0, '#e89a1c');
  g.addColorStop(0.55, '#ffc857');
  g.addColorStop(1, '#fff1cc');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,100,10,0.5)';
  for (const [dx, dy] of [[0.1, -0.5], [0.4, -0.3], [-0.1, -0.2], [0.3, 0.05]]) {
    ctx.beginPath();
    ctx.arc(c + dx * R, c + dy * R, R * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  eyeAt(ctx, c - R * 0.45, c - R * 0.15, R * 0.24);
  ctx.strokeStyle = '#7a4a00';
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  ctx.arc(c - R * 0.72, c + R * 0.3, R * 0.14, 0, Math.PI * 2);
  ctx.stroke();
}

// Sea Star: five plump arms.
function drawSeastarInto(ctx, c, r) {
  bubbleBack(ctx, c, r, '120,50,110');
  const outer = r * 0.72;
  const inner = r * 0.32;
  const star = () => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 ? inner : outer;
      const x = c + Math.cos(a) * rad;
      const y = c + Math.sin(a) * rad + r * 0.04;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  star();
  ctx.strokeStyle = '#c4452a';
  ctx.lineWidth = r * 0.22;
  ctx.stroke();
  const g = ctx.createRadialGradient(c - r * 0.15, c - r * 0.2, r * 0.05, c, c, outer);
  g.addColorStop(0, '#ffd2a8');
  g.addColorStop(0.5, '#ff8a4c');
  g.addColorStop(1, '#e8553a');
  star();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = g;
  ctx.lineWidth = r * 0.14;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,240,220,0.85)';
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    for (const k of [0.3, 0.5]) {
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * outer * k, c + Math.sin(a) * outer * k + r * 0.04, r * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// A trapped creature: its picture inside a translucent bubble.
function drawCreatureInto(ctx, c, r, img) {
  const R = r * 1.02;
  const g = ctx.createRadialGradient(c - R * 0.3, c - R * 0.35, R * 0.1, c, c, R);
  g.addColorStop(0, 'rgba(230,250,255,0.28)');
  g.addColorStop(0.7, 'rgba(150,215,245,0.14)');
  g.addColorStop(1, 'rgba(200,240,255,0.42)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fill();
  if (img && img.complete && img.naturalWidth) {
    const S = R * 1.85;
    ctx.drawImage(img, c - S / 2, c - S / 2, S, S);
  }
  ctx.strokeStyle = 'rgba(225,250,255,0.75)';
  ctx.lineWidth = R * 0.07;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = R * 0.09;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c, c, R * 0.78, Math.PI * 1.1, Math.PI * 1.45);
  ctx.stroke();
}

// Deterministic per-variant random numbers, so a blob keeps its shape.
function variantRand(variant) {
  let s = 9301 + variant * 49297;
  return () => {
    s = (s * 233280 + 49297) % 2147483647;
    return s / 2147483647;
  };
}

// The splat: a lumpy body, tapered drips flung outwards, and stray droplets.
function splatShape(variant) {
  const rand = variantRand(variant);
  const n = 12;
  const body = [];
  for (let i = 0; i < n; i++) {
    body.push({ a: (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.3, rr: 0.7 + rand() * 0.16, phase: rand() * Math.PI * 2 });
  }
  // Mostly downward drips (oil runs down), plus one or two short side splashes.
  const drips = [];
  const nDown = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < nDown; i++) {
    drips.push({
      a: Math.PI * (0.2 + (0.6 * (i + rand() * 0.8)) / nDown), // spread across the lower half
      len: 1.0 + rand() * 0.38,
      w: 0.14 + rand() * 0.1,
      bulb: true,
      phase: rand() * Math.PI * 2,
    });
  }
  const nSide = 1 + Math.floor(rand() * 2);
  for (let i = 0; i < nSide; i++) {
    const side = rand() > 0.5 ? 0 : Math.PI;
    drips.push({ a: side + (rand() - 0.5) * 1.1 - (side ? -0.2 : 0.2), len: 0.88 + rand() * 0.14, w: 0.12 + rand() * 0.06, bulb: false, phase: rand() * Math.PI * 2 });
  }
  const drops = [];
  const nDrops = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < nDrops; i++) {
    drops.push({ a: rand() * Math.PI * 2, d: 1.12 + rand() * 0.16, r: 0.06 + rand() * 0.06, phase: rand() * 6 });
  }
  return { body, drips, drops };
}

function drawBlobInto(ctx, color, c, r, variant, frame) {
  const base = COLORS[color];
  const { body, drips, drops } = splatShape(variant);
  const t = (frame / WOBBLE_FRAMES) * Math.PI * 2;
  const cy = c + r * 0.03;

  const g = ctx.createRadialGradient(c - r * 0.25, cy - r * 0.3, r * 0.05, c, cy, r * 1.25);
  g.addColorStop(0, shade(base, 0.08));
  g.addColorStop(0.45, shade(base, -0.15));
  g.addColorStop(1, shade(base, -0.5));
  ctx.fillStyle = g;

  // Tapered drips (drawn first so the body overlaps their roots).
  for (const d of drips) {
    const len = r * d.len * (1 + 0.06 * Math.sin(t + d.phase));
    const a = d.a + 0.04 * Math.sin(t * 2 + d.phase);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const py = ca; // perpendicular
    const baseR = r * 0.6;
    const w = r * d.w;
    const tipX = c + ca * len;
    const tipY = cy + sa * len;
    ctx.beginPath();
    ctx.moveTo(c + ca * baseR + px * w, cy + sa * baseR + py * w);
    ctx.quadraticCurveTo(c + ca * len * 0.85 + px * w * 0.25, cy + sa * len * 0.85 + py * w * 0.25, tipX, tipY);
    ctx.quadraticCurveTo(c + ca * len * 0.85 - px * w * 0.25, cy + sa * len * 0.85 - py * w * 0.25, c + ca * baseR - px * w, cy + sa * baseR - py * w);
    ctx.closePath();
    ctx.fill();
    if (!d.bulb) continue;
    // Bulbous drip end.
    ctx.beginPath();
    ctx.arc(tipX - ca * r * 0.04, tipY - sa * r * 0.04, r * (0.05 + d.w * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }

  // Lumpy body.
  const xy = body.map((p) => {
    const rr = r * p.rr * (1 + 0.05 * Math.sin(t + p.phase));
    return [c + Math.cos(p.a) * rr, cy + Math.sin(p.a) * rr];
  });
  ctx.beginPath();
  for (let i = 0; i <= xy.length; i++) {
    const p0 = xy[i % xy.length];
    const p1 = xy[(i + 1) % xy.length];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(p0[0], p0[1], mx, my);
  }
  ctx.closePath();
  ctx.fill();

  // Stray droplets.
  ctx.fillStyle = shade(base, -0.3);
  for (const d of drops) {
    const dd = r * d.d * (1 + 0.04 * Math.sin(t + d.phase));
    ctx.beginPath();
    ctx.arc(c + Math.cos(d.a) * dd, cy + Math.sin(d.a) * dd, r * d.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Oily iridescent sheen.
  ctx.save();
  const sheen = ctx.createLinearGradient(c - r, cy - r, c + r * 0.4, cy + r * 0.2);
  sheen.addColorStop(0, 'rgba(255,140,200,0)');
  sheen.addColorStop(0.35, 'rgba(255,140,200,0.5)');
  sheen.addColorStop(0.55, 'rgba(120,255,230,0.45)');
  sheen.addColorStop(0.75, 'rgba(255,230,120,0.4)');
  sheen.addColorStop(1, 'rgba(255,230,120,0)');
  ctx.strokeStyle = sheen;
  ctx.lineWidth = r * 0.11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c, cy, r * 0.58, Math.PI * 1.05, Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();

  // Colour-blind mark on the forehead.
  drawMark(ctx, color, c, cy - r * 0.43, r * 0.5, 0.8);

  // Mean eyes: angry brows slanting down towards the middle.
  const ey = cy - r * 0.04;
  const look = Math.sin(t) * r * 0.03;
  for (const s of [-1, 1]) {
    const ex = c + s * r * 0.27;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, r * 0.14, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#10142a';
    ctx.beginPath();
    ctx.arc(ex + look - s * r * 0.02, ey + r * 0.02, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
    // Brow: high at the outside, low at the inside.
    ctx.strokeStyle = '#10142a';
    ctx.lineWidth = r * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex + s * r * 0.17, ey - r * 0.2);
    ctx.lineTo(ex - s * r * 0.13, ey - r * 0.08);
    ctx.stroke();
  }

  // Jagged, toothy grin.
  const my = cy + r * 0.25;
  const mw = r * 0.3;
  ctx.fillStyle = '#10142a';
  ctx.beginPath();
  ctx.moveTo(c - mw, my - r * 0.03);
  ctx.quadraticCurveTo(c, my + r * 0.04, c + mw, my - r * 0.03);
  ctx.quadraticCurveTo(c, my + r * 0.24, c - mw, my - r * 0.03);
  ctx.fill();
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) {
    const tx = c - mw * 0.7 + (i * mw * 1.4) / 3;
    ctx.beginPath();
    ctx.moveTo(tx - r * 0.05, my + r * 0.005);
    ctx.lineTo(tx + r * 0.05, my + r * 0.005);
    ctx.lineTo(tx, my + r * 0.08);
    ctx.closePath();
    ctx.fill();
  }
}

// Crusted oil: a rough rocky shell around the blob, leaving the face and the
// colour-blind mark visible through the middle.
function drawCrustInto(ctx, c, r) {
  const rand = variantRand(42);
  const outer = [];
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (1.06 + rand() * 0.14);
    outer.push([c + Math.cos(a) * rr, c + Math.sin(a) * rr * 0.96]);
  }
  ctx.save();
  ctx.beginPath();
  outer.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.ellipse(c, c + r * 0.02, r * 0.74, r * 0.72, 0, 0, Math.PI * 2, true); // the opening
  const g = ctx.createRadialGradient(c - r * 0.3, c - r * 0.4, r * 0.2, c, c, r * 1.2);
  g.addColorStop(0, '#9b8a76');
  g.addColorStop(0.6, '#6e5f50');
  g.addColorStop(1, '#3f362e');
  ctx.fillStyle = g;
  ctx.fill('evenodd');
  // Plate seams and cracks.
  ctx.strokeStyle = 'rgba(30, 24, 20, 0.6)';
  ctx.lineWidth = r * 0.06;
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r * 0.76, c + Math.sin(a) * r * 0.74);
    ctx.lineTo(c + Math.cos(a + 0.12) * r * 0.95, c + Math.sin(a + 0.12) * r * 0.92);
    ctx.lineTo(c + Math.cos(a + 0.05) * r * 1.1, c + Math.sin(a + 0.05) * r * 1.06);
    ctx.stroke();
  }
  // Barnacle bumps and highlights.
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    const d = r * (0.85 + rand() * 0.18);
    ctx.fillStyle = 'rgba(220, 210, 190, 0.55)';
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, r * (0.05 + rand() * 0.05), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.98, Math.PI * 1.1, Math.PI * 1.55);
  ctx.stroke();
  ctx.restore();
}

export class SpriteCache {
  constructor() {
    this.cache = new Map();
    this.px = 0;
  }

  // r: radius in CSS px; dpr: device pixel ratio. Rebuilds if the size changed.
  setSize(r, dpr) {
    const px = Math.ceil(r * 1.7 * dpr) * 2; // room for drips and droplets
    if (px === this.px) return;
    this.px = px;
    this.r = r;
    this.dpr = dpr;
    this.cache.clear();
  }

  get(key, draw) {
    let c = this.cache.get(key);
    if (!c) {
      c = makeCanvas(this.px);
      const ctx = c.getContext('2d');
      draw(ctx, this.px / 2, this.r * this.dpr);
      this.cache.set(key, c);
    }
    return c;
  }

  pearl(color) {
    return this.get(`p${color}`, (ctx, c, r) => drawPearlInto(ctx, color, c, r));
  }

  rainbow() {
    return this.get('rainbow', (ctx, c, r) => drawRainbowInto(ctx, c, r));
  }

  bomb() {
    return this.get('bomb', (ctx, c, r) => drawBombInto(ctx, c, r));
  }

  eel() {
    return this.get('eel', (ctx, c, r) => drawEelInto(ctx, c, r));
  }

  puffer() {
    return this.get('puffer', (ctx, c, r) => drawPufferInto(ctx, c, r));
  }

  seastar() {
    return this.get('seastar', (ctx, c, r) => drawSeastarInto(ctx, c, r));
  }

  // Any power-up piece by name.
  special(kind) {
    return ({ bomb: () => this.bomb(), rainbow: () => this.rainbow(), eel: () => this.eel(), puffer: () => this.puffer(), seastar: () => this.seastar() })[kind]?.() ?? this.bomb();
  }

  creature(species) {
    const img = creatureImage(species);
    const ready = img.complete && img.naturalWidth > 0;
    return this.get(`c${species}${ready ? '' : ':wait'}`, (ctx, c, r) => drawCreatureInto(ctx, c, r, img));
  }

  blob(color, variant, frame) {
    return this.get(`b${color}:${variant}:${frame}`, (ctx, c, r) => drawBlobInto(ctx, color, c, r, variant, frame));
  }

  crust() {
    return this.get('crust', (ctx, c, r) => drawCrustInto(ctx, c, r));
  }

  // Sprite edge length in CSS px.
  get sizeCss() {
    return this.px / this.dpr;
  }
}
