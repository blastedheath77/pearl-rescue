// Menu fish: shaded SVG fish that swim by at different depths.
//
// Depth sells the 3D: far fish are smaller, slower, fainter and tinted towards
// the water colour; near fish are big, quick and crisp. Each fish has a beating
// tail, fluttering fins and a gentle bob. Only CSS transforms and opacity are
// animated, so it stays cheap on phones.

import { creatureSVG } from './creatures.js';

const SPECIES = [
  { name: 'coral', back: '#d9482f', body: '#ff8a4c', belly: '#ffe2c4', fin: '#ff6f3c', spots: '#ffd2b0' },
  { name: 'gold', back: '#d99a1c', body: '#ffc857', belly: '#fff3cf', fin: '#ffb020', stripe: null },
  { name: 'azure', back: '#1f4fbf', body: '#3d7cf0', belly: '#bfe0ff', fin: '#9fd8ff', stripe: '#16337f' },
  { name: 'teal', back: '#14857c', body: '#2ec4b6', belly: '#d6fff9', fin: '#7ee8dd', stripe: null },
  { name: 'pink', back: '#c23f6a', body: '#ff6f91', belly: '#ffe0ea', fin: '#ff9bb3', stripe: '#ffffff' },
  { name: 'violet', back: '#5b3fa8', body: '#8d6cf0', belly: '#e6ddff', fin: '#ffc857', stripe: null },
];

const WATER = [27, 79, 122]; // far fish fade towards this blue

function mix(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v + (WATER[i] - v) * amt));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

let uid = 0;

// An SVG fish facing left (head at x≈8). haze 0..1 tints it towards the water.
export function fishSVG(sp = SPECIES[0], haze = 0) {
  const id = `f${++uid}`;
  const c = (k) => (sp[k] ? mix(sp[k], haze) : null);
  const body = 'M8 36 C 16 14, 54 6, 80 21 C 89 26, 94 31, 96 36 C 94 41, 89 46, 80 51 C 54 66, 16 58, 8 36 Z';
  const stripes = sp.stripe
    ? `<g clip-path="url(#${id}c)" opacity="0.9">
         <path d="M30 4 C 26 24, 26 48, 30 70 L 40 70 C 36 48, 36 24, 40 4 Z" fill="${c('stripe')}" />
         <path d="M58 4 C 54 24, 54 48, 58 70 L 66 70 C 62 48, 62 24, 66 4 Z" fill="${c('stripe')}" />
       </g>`
    : '';
  const spots = sp.spots
    ? `<g clip-path="url(#${id}c)" fill="${c('spots')}" opacity="0.75">
         <circle cx="40" cy="24" r="3" /><circle cx="52" cy="20" r="2.4" /><circle cx="62" cy="27" r="2.8" />
         <circle cx="46" cy="33" r="2.2" /><circle cx="70" cy="21" r="2" /><circle cx="56" cy="36" r="2" /><circle cx="74" cy="31" r="2.4" />
       </g>`
    : '';
  return `<svg viewBox="0 0 124 72" aria-hidden="true">
  <defs>
    <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${c('back')}" />
      <stop offset="0.45" stop-color="${c('body')}" />
      <stop offset="0.9" stop-color="${c('belly')}" />
    </linearGradient>
    <radialGradient id="${id}h" cx="0.32" cy="0.28" r="0.6">
      <stop offset="0" stop-color="#fff" stop-opacity="0.65" />
      <stop offset="0.5" stop-color="#fff" stop-opacity="0.12" />
      <stop offset="1" stop-color="#fff" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${c('fin')}" stop-opacity="0.95" />
      <stop offset="1" stop-color="${c('fin')}" stop-opacity="0.45" />
    </linearGradient>
    <radialGradient id="${id}s" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#000" stop-opacity="0.28" />
      <stop offset="1" stop-color="#000" stop-opacity="0" />
    </radialGradient>
    <clipPath id="${id}c"><path d="${body}" /></clipPath>
  </defs>
  <ellipse cx="54" cy="64" rx="38" ry="5" fill="url(#${id}s)" />
  <g class="fin-back"><path d="M38 14 C 46 -2, 66 0, 76 18 C 64 14, 50 14, 38 14 Z" fill="url(#${id}f)" /></g>
  <g class="tail"><path d="M90 36 C 100 28, 108 18, 120 12 C 114 26, 114 46, 120 60 C 108 54, 100 44, 90 36 Z" fill="url(#${id}f)" />
    <path d="M96 36 L 116 20 M96 36 L 116 52 M96 36 L 118 36" stroke="${c('back')}" stroke-opacity="0.35" stroke-width="1.4" fill="none" /></g>
  <path d="M44 56 C 52 66, 64 66, 70 56 Z" fill="url(#${id}f)" opacity="0.8" />
  <path d="${body}" fill="url(#${id}b)" />
  ${stripes}${spots}
  <path d="${body}" fill="url(#${id}h)" />
  <path d="M30 22 C 36 30, 36 42, 30 50" fill="none" stroke="${c('back')}" stroke-opacity="0.45" stroke-width="2" stroke-linecap="round" />
  <g class="fin-side"><path d="M38 40 C 46 38, 54 42, 56 50 C 48 50, 42 47, 38 40 Z" fill="url(#${id}f)" /></g>
  <circle cx="21" cy="31" r="6.2" fill="#fff" />
  <circle cx="19.5" cy="31.5" r="3.6" fill="#0b1630" />
  <circle cx="18.2" cy="30" r="1.3" fill="#fff" />
  <path d="M9 39 C 11 41, 14 41, 16 39.5" fill="none" stroke="#0b1630" stroke-opacity="0.6" stroke-width="1.4" stroke-linecap="round" />
</svg>`;
}

const MAX_CRITTERS = 9;

// Spawns fish into `host` while running. Rescued sea creatures (from
// getCreatures(): a list of species) live there too, each with its own way of
// moving. Returns { start, stop, clear, refresh }.
export function createAquarium(host, { reducedMotion = () => false, getCreatures = () => [] } = {}) {
  let timer = 0;
  let running = false;
  const live = new Set();
  let critters = []; // { species, el, anim, wait }

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // One trip across the screen for a creature, then a short rest and another.
  function moveCritter(c, first = false) {
    if (!running || !c.el.isConnected) return;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w < 10) return;
    const size = c.size;
    const slow = reducedMotion() ? 2 : 1;
    const goRight = Math.random() < 0.5;
    const fromX = goRight ? -size - 10 : w + 10;
    const toX = goRight ? w + 10 : -size - 10;
    c.el.querySelector('.flip').classList.toggle('right', goRight && c.species !== 'jellyfish');
    let frames;
    let duration;
    switch (c.species) {
      case 'crab': { // scuttles along the bottom, stopping now and then
        const y = h - size * 0.9 - rand(0, 14);
        const stopAt = rand(0.3, 0.6);
        const midX = fromX + (toX - fromX) * stopAt;
        frames = [
          { transform: `translate(${fromX}px, ${y}px)`, offset: 0 },
          { transform: `translate(${midX}px, ${y}px)`, offset: 0.45 },
          { transform: `translate(${midX}px, ${y}px)`, offset: 0.6 },
          { transform: `translate(${toX}px, ${y}px)`, offset: 1 },
        ];
        duration = rand(16000, 22000);
        break;
      }
      case 'jellyfish': { // drifts up from the bottom, swaying
        const x = rand(0.1, 0.8) * w;
        const sway = rand(20, 50);
        frames = [0, 0.25, 0.5, 0.75, 1].map((k, i) => ({
          transform: `translate(${x + (i % 2 ? sway : -sway) * (i ? 1 : 0)}px, ${h + 10 - k * (h + size + 20)}px)`,
          offset: k,
        }));
        duration = rand(26000, 34000);
        break;
      }
      case 'octopus': { // jets along in bursts
        const y0 = rand(0.3, 0.85) * h;
        const n = 5;
        frames = [];
        for (let i = 0; i <= n; i++) {
          frames.push({
            transform: `translate(${fromX + ((toX - fromX) * i) / n}px, ${y0 - i * rand(10, 30)}px)`,
            offset: i / n,
            easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)',
          });
        }
        duration = rand(14000, 20000);
        break;
      }
      default: { // seahorse and turtle glide across at mid depth
        const y0 = rand(0.15, 0.7) * h;
        const y1 = y0 + rand(-0.1, 0.1) * h;
        frames = [{ transform: `translate(${fromX}px, ${y0}px)` }, { transform: `translate(${toX}px, ${y1}px)` }];
        duration = c.species === 'seahorse' ? rand(30000, 38000) : rand(22000, 28000);
      }
    }
    c.anim = c.el.animate(frames, { duration: duration * slow, easing: 'linear', fill: 'forwards' });
    if (first) c.anim.currentTime = rand(0.1, 0.6) * duration * slow;
    c.anim.onfinish = () => {
      c.wait = setTimeout(() => moveCritter(c), rand(2000, 9000));
    };
  }

  function syncCritters() {
    const want = getCreatures().slice(0, MAX_CRITTERS);
    // Keep existing creatures that are still wanted; add the new ones.
    const keep = [];
    const pool = [...critters];
    for (const species of want) {
      const i = pool.findIndex((c) => c.species === species);
      if (i >= 0) keep.push(pool.splice(i, 1)[0]);
      else {
        const size = { crab: 58, seahorse: 64, turtle: 92, jellyfish: 70, octopus: 80 }[species] ?? 64;
        const el = document.createElement('div');
        el.className = `critter ${species}`;
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.zIndex = '6';
        el.innerHTML = `<div class="inner"><div class="flip">${creatureSVG(species)}</div></div>`;
        el.style.transform = 'translate(-200px, -200px)';
        host.appendChild(el);
        const c = { species, el, size, anim: null, wait: 0 };
        keep.push(c);
        if (running) moveCritter(c, true);
      }
    }
    for (const c of pool) {
      clearTimeout(c.wait);
      c.anim?.cancel();
      c.el.remove();
    }
    critters = keep;
  }

  function spawn({ depth = rand(0.25, 1), species = pick(SPECIES), y = null, progress = 0, schoolOffset = null } = {}) {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w < 10) return;
    const size = 46 + 110 * depth; // px wide
    const goRight = schoolOffset ? schoolOffset.goRight : Math.random() < 0.5;
    const top = y ?? rand(0.06, 0.9) * h;
    const slow = reducedMotion() ? 2.2 : 1;
    const duration = (26000 - 15000 * depth) * rand(0.85, 1.15) * slow; // near fish cross faster
    const drift = rand(-0.12, 0.12) * h;

    const el = document.createElement('div');
    el.className = 'fishy';
    el.style.width = `${size}px`;
    el.style.height = `${size * 0.58}px`;
    el.style.top = `${top}px`;
    el.style.zIndex = String(Math.round(depth * 10));
    el.style.opacity = String(0.3 + 0.7 * depth);
    el.style.setProperty('--wag', `${rand(0.32, 0.5) / (0.6 + depth * 0.4)}s`);
    el.style.setProperty('--bob', `${rand(2.2, 3.6)}s`);
    el.innerHTML = `<div class="bob"><div class="face${goRight ? ' right' : ''}">${fishSVG(species, (1 - depth) * 0.6)}</div></div>`;
    host.appendChild(el);
    live.add(el);

    const from = goRight ? -size - 20 : w + 20;
    const to = goRight ? w + 20 : -size - 20;
    const anim = el.animate(
      [{ transform: `translate(${from}px, 0)` }, { transform: `translate(${to}px, ${drift}px)` }],
      { duration, easing: 'linear', fill: 'forwards' }
    );
    anim.currentTime = progress * duration;
    anim.onfinish = () => {
      el.remove();
      live.delete(el);
    };
    return { goRight };
  }

  // A loose school of small, distant fish travelling together.
  function school() {
    const species = pick(SPECIES);
    const depth = rand(0.25, 0.45);
    const y = rand(0.15, 0.8) * host.clientHeight;
    const goRight = Math.random() < 0.5;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      // Spread out in height and time, so they read as a loose group, not a clump.
      setTimeout(() => running && spawn({
        species,
        depth: depth + rand(-0.06, 0.06),
        y: y + (i - (n - 1) / 2) * rand(26, 44) + rand(-8, 8),
        schoolOffset: { goRight },
      }), i * rand(380, 900));
    }
  }

  function loop() {
    if (!running) return;
    const max = reducedMotion() ? 2 : 7;
    if (live.size < max) {
      if (!reducedMotion() && Math.random() < 0.18) school();
      else spawn();
    }
    timer = setTimeout(loop, reducedMotion() ? rand(5000, 9000) : rand(1400, 3600));
  }

  return {
    start() {
      if (running) return;
      running = true;
      syncCritters();
      for (const c of critters) {
        if (c.anim) c.anim.play();
        else moveCritter(c, true);
      }
      // Begin with a few fish already mid-way, so the screen is never empty.
      const n = reducedMotion() ? 1 : 3;
      for (let i = 0; i < n; i++) spawn({ progress: rand(0.15, 0.75) });
      timer = setTimeout(loop, 1200);
    },
    stop() {
      running = false;
      clearTimeout(timer);
      for (const c of critters) {
        if (c.anim?.playState === 'running') c.anim.pause();
      }
    },
    // Call when the rescued list changes.
    refresh() {
      syncCritters();
    },
    clear() {
      for (const el of live) el.remove();
      live.clear();
    },
  };
}

export { SPECIES };
