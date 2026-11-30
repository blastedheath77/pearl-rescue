// Player settings: volumes, mute and reduced motion. Saved in this browser.

const KEY = 'pearl-rescue:settings';

const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const DEFAULTS = { master: 0.9, music: 0.8, sfx: 0.9, muted: false, reducedMotion: null, speed: 'medium' };

export function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    /* ignore */
  }
  const s = { ...DEFAULTS, ...saved };
  if (s.reducedMotion === null) s.reducedMotion = prefersReducedMotion();
  return s;
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

// Slider position (0..1) to gain: squared, so the slider feels even to the ear.
export const sliderToGain = (v) => v * v;
