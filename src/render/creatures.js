// Sea creature art: one shaded SVG per species (same style as the menu fish:
// gradient body, soft highlight, simple eyes). Used three ways: in the menu
// aquarium, on the level-select bubbles, and (as an Image) inside the tank.
//
// Every drawing sits in a 100 x 100 box, facing left where it has a front.

let uid = 0;

const eye = (x, y, r = 4.2) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" />
  <circle cx="${x - r * 0.2}" cy="${y + r * 0.1}" r="${r * 0.6}" fill="#0b1630" />
  <circle cx="${x - r * 0.4}" cy="${y - r * 0.25}" r="${r * 0.22}" fill="#fff" />`;

const shine = (id) => `<radialGradient id="${id}h" cx="0.32" cy="0.25" r="0.65">
  <stop offset="0" stop-color="#fff" stop-opacity="0.6" />
  <stop offset="0.55" stop-color="#fff" stop-opacity="0.1" />
  <stop offset="1" stop-color="#fff" stop-opacity="0" />
</radialGradient>`;

const body = (id, top, mid, low) => `<linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="${top}" /><stop offset="0.5" stop-color="${mid}" /><stop offset="1" stop-color="${low}" />
</linearGradient>`;

const ART = {
  crab(id) {
    const shell = 'M20 56 C 20 36, 80 36, 80 56 C 80 68, 66 74, 50 74 C 34 74, 20 68, 20 56 Z';
    const leg = (d) => `<path d="${d}" stroke="#b5321e" stroke-width="4" stroke-linecap="round" fill="none" />`;
    return `<defs>${body(id, '#e8553a', '#ff7a4d', '#ffc29e')}${shine(id)}</defs>
  <g class="legs">
    ${leg('M26 64 C 16 66, 10 72, 8 80')}${leg('M30 69 C 22 74, 18 80, 17 87')}${leg('M36 72 C 32 78, 30 84, 30 90')}
    ${leg('M74 64 C 84 66, 90 72, 92 80')}${leg('M70 69 C 78 74, 82 80, 83 87')}${leg('M64 72 C 68 78, 70 84, 70 90')}
  </g>
  <g class="claw-l"><path d="M28 50 C 20 44, 16 36, 16 30" stroke="#d2452c" stroke-width="5" stroke-linecap="round" fill="none" />
    <path d="M16 31 C 4 26, 6 10, 16 12 C 12 18, 16 22, 22 22 C 24 28, 22 32, 16 31 Z" fill="url(#${id}b)" stroke="#b5321e" stroke-width="1.2" /></g>
  <g class="claw-r"><path d="M72 50 C 80 44, 84 36, 84 30" stroke="#d2452c" stroke-width="5" stroke-linecap="round" fill="none" />
    <path d="M84 31 C 96 26, 94 10, 84 12 C 88 18, 84 22, 78 22 C 76 28, 78 32, 84 31 Z" fill="url(#${id}b)" stroke="#b5321e" stroke-width="1.2" /></g>
  <path d="M40 44 L 38 32 M60 44 L 62 32" stroke="#d2452c" stroke-width="3.2" stroke-linecap="round" />
  <path d="${shell}" fill="url(#${id}b)" />
  <path d="${shell}" fill="url(#${id}h)" />
  <path d="M34 66 C 44 70, 56 70, 66 66" stroke="#b5321e" stroke-opacity="0.5" stroke-width="1.6" fill="none" stroke-linecap="round" />
  <circle cx="38" cy="54" r="2" fill="#ffd9c0" opacity="0.7" /><circle cx="62" cy="54" r="2" fill="#ffd9c0" opacity="0.7" /><circle cx="50" cy="50" r="2.4" fill="#ffd9c0" opacity="0.6" />
  ${eye(38, 30, 4.4)}${eye(62, 30, 4.4)}`;
  },

  seahorse(id) {
    const shape = 'M58 14 C 70 12, 76 22, 72 30 C 70 34, 66 36, 64 40 C 74 46, 76 60, 66 70 C 60 76, 52 76, 50 84 C 49 90, 54 94, 59 92 C 63 90, 62 85, 58 85 C 52 86, 52 94, 58 96 C 46 98, 40 88, 44 80 C 48 72, 54 68, 52 58 C 50 50, 44 46, 46 36 C 47 30, 46 28, 42 28 L 32 28 C 27 28, 27 21, 32 21 L 42 20 C 46 16, 52 14, 58 14 Z';
    return `<defs>${body(id, '#e0a020', '#ffc857', '#fff0c4')}${shine(id)}</defs>
  <g class="fin"><path d="M70 46 C 82 44, 88 52, 84 62 C 80 58, 76 56, 70 56 Z" fill="#ffb020" opacity="0.8" /></g>
  <path d="${shape}" fill="url(#${id}b)" />
  <path d="${shape}" fill="url(#${id}h)" />
  <path d="M56 44 C 62 46, 64 50, 62 54 M56 54 C 62 56, 63 60, 60 64 M50 64 C 55 66, 56 70, 53 73" stroke="#c98a10" stroke-opacity="0.6" stroke-width="1.8" fill="none" stroke-linecap="round" />
  <path d="M60 14 L 62 6 L 66 13 L 70 8 L 70 16" fill="#f0b030" />
  ${eye(56, 24, 4.4)}`;
  },

  turtle(id) {
    const shell = 'M18 58 C 18 34, 40 24, 56 24 C 74 24, 86 38, 86 58 Z';
    return `<defs>${body(id, '#2f7d4f', '#4caf6e', '#a8e0a0')}${shine(id)}
    <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc66a" /><stop offset="1" stop-color="#d8eeb0" /></linearGradient></defs>
  <g class="flipper-back"><path d="M70 60 C 80 64, 90 72, 94 80 C 84 80, 74 74, 66 64 Z" fill="url(#${id}s)" /></g>
  <g class="flipper-front"><path d="M32 60 C 24 66, 12 72, 4 74 C 10 64, 20 58, 30 56 Z" fill="url(#${id}s)" /></g>
  <path d="M20 54 C 12 50, 4 50, 2 44 C 2 36, 14 34, 22 42 Z" fill="url(#${id}s)" />
  <path d="${shell}" fill="url(#${id}b)" />
  <g fill="none" stroke="#1f5c38" stroke-opacity="0.55" stroke-width="1.8">
    <path d="M44 36 L 56 30 L 68 36 L 68 48 L 56 54 L 44 48 Z" />
    <path d="M44 36 L 32 40 L 26 54 M44 48 L 32 56 M68 36 L 78 42 L 82 56 M68 48 L 78 58 M56 30 L 56 25 M56 54 L 56 58" />
  </g>
  <path d="${shell}" fill="url(#${id}h)" />
  <path d="M16 58 L 88 58 C 86 64, 20 64, 16 58 Z" fill="#e8f2c8" />
  ${eye(8, 41, 3.2)}
  <path d="M2 46 C 4 47, 6 47, 8 46" stroke="#0b1630" stroke-opacity="0.5" stroke-width="1.2" fill="none" />`;
  },

  jellyfish(id) {
    const bell = 'M16 50 C 16 22, 34 10, 50 10 C 66 10, 84 22, 84 50 C 76 54, 70 50, 64 54 C 58 50, 50 56, 50 56 C 50 56, 42 50, 36 54 C 30 50, 24 54, 16 50 Z';
    const tent = (x, d) => `<path d="M${x} 52 ${d}" stroke="#d79bff" stroke-opacity="0.75" stroke-width="2.6" fill="none" stroke-linecap="round" />`;
    return `<defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c58cff" stop-opacity="0.95" /><stop offset="0.6" stop-color="#ff9fd8" stop-opacity="0.85" /><stop offset="1" stop-color="#ffd6f2" stop-opacity="0.7" /></linearGradient>${shine(id)}</defs>
  <g class="tentacles">
    ${tent(26, 'C 22 64, 30 72, 24 84 C 20 92, 26 96, 24 98')}
    ${tent(38, 'C 34 66, 42 76, 36 88 C 34 94, 38 96, 38 98')}
    ${tent(50, 'C 46 66, 54 76, 50 90')}
    ${tent(62, 'C 66 66, 58 76, 64 88 C 66 94, 62 96, 62 98')}
    ${tent(74, 'C 78 64, 70 72, 76 84 C 80 92, 74 96, 76 98')}
    <path d="M44 52 C 42 62, 48 70, 46 80 M56 52 C 58 62, 52 70, 54 80" stroke="#ffc6ee" stroke-width="5" stroke-opacity="0.4" fill="none" stroke-linecap="round" />
  </g>
  <path d="${bell}" fill="url(#${id}b)" />
  <path d="M26 44 C 30 30, 40 22, 50 22 C 60 22, 70 30, 74 44" stroke="#fff" stroke-opacity="0.35" stroke-width="2" fill="none" />
  <path d="${bell}" fill="url(#${id}h)" />
  ${eye(40, 38, 3.6)}${eye(60, 38, 3.6)}`;
  },

  octopus(id) {
    const head = 'M22 52 C 18 26, 34 8, 52 8 C 70 8, 84 24, 80 50 C 78 60, 68 64, 50 64 C 34 64, 24 60, 22 52 Z';
    const arm = (d) => `<path d="${d}" stroke="url(#${id}a)" stroke-width="8" stroke-linecap="round" fill="none" />`;
    return `<defs>${body(id, '#7a4bc9', '#a073f0', '#e2d2ff')}${shine(id)}
    <linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9468e6" /><stop offset="1" stop-color="#c7aef8" /></linearGradient></defs>
  <g class="arms">
    ${arm('M30 58 C 20 68, 10 70, 8 82 C 7 90, 14 92, 16 86')}
    ${arm('M38 62 C 34 74, 26 82, 30 92 C 32 96, 38 94, 36 88')}
    ${arm('M48 64 C 48 76, 44 84, 50 94')}
    ${arm('M58 63 C 62 76, 70 80, 68 92 C 67 96, 61 95, 63 89')}
    ${arm('M70 58 C 80 66, 90 70, 92 82 C 93 90, 86 92, 84 86')}
  </g>
  <path d="${head}" fill="url(#${id}b)" />
  <path d="${head}" fill="url(#${id}h)" />
  <circle cx="38" cy="22" r="2.4" fill="#e6d8ff" opacity="0.6" /><circle cx="66" cy="28" r="2" fill="#e6d8ff" opacity="0.6" /><circle cx="58" cy="16" r="1.6" fill="#e6d8ff" opacity="0.6" />
  ${eye(40, 44, 5)}${eye(62, 44, 5)}
  <path d="M46 54 C 49 56, 53 56, 56 54" stroke="#4a2b8a" stroke-opacity="0.6" stroke-width="1.6" fill="none" stroke-linecap="round" />`;
  },
};

export function creatureSVG(species) {
  const id = `cr${++uid}`;
  const draw = ART[species] ?? ART.crab;
  return `<svg viewBox="0 0 100 100" aria-hidden="true" class="creature-art ${species}">${draw(id)}</svg>`;
}

// Images for drawing into canvases (loaded once, on first request).
const images = new Map();
export function creatureImage(species) {
  let img = images.get(species);
  if (!img) {
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(creatureSVG(species).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" '))}`;
    images.set(species, img);
  }
  return img;
}
