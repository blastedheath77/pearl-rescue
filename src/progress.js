// Saved progress (highest level unlocked, best stars per level), kept in this browser only.

import { MAX_LEVEL } from './game/levels.js';

const KEY = 'pearl-rescue:progress';

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

function write(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage blocked: progress just won't persist */
  }
}

export function loadUnlocked() {
  const n = read().unlocked;
  return Number.isInteger(n) ? Math.min(MAX_LEVEL, Math.max(1, n)) : 1;
}

export function saveUnlocked(n) {
  write({ ...read(), unlocked: Math.min(MAX_LEVEL, n) });
}

export function loadStars() {
  const s = read().stars;
  return s && typeof s === 'object' ? s : {};
}

// Keeps the best result per level. Returns the stars map.
export function saveStars(level, stars) {
  const data = read();
  const all = { ...(data.stars ?? {}) };
  all[level] = Math.max(all[level] ?? 0, stars);
  write({ ...data, stars: all });
  return all;
}
