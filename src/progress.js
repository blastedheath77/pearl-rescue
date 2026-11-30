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

// Rising Tide (endless) opens once level 10 is cleared. Older saves that had
// got past level 10 (when there were 20 levels) count as having cleared it.
export function loadEndlessUnlocked() {
  const d = read();
  return d.endless === true || (Number.isInteger(d.unlocked) && d.unlocked > MAX_LEVEL);
}

export function saveEndlessUnlocked() {
  write({ ...read(), endless: true });
}

export function loadEndlessBest() {
  const n = read().endlessBest;
  return Number.isFinite(n) ? n : 0;
}

// Returns true if this is a new best.
export function saveEndlessBest(score) {
  const best = loadEndlessBest();
  if (score <= best) return false;
  write({ ...read(), endlessBest: score });
  return true;
}

// Sea creatures rescued from levels: { [level]: species }. Rising Tide
// creatures are bonus points only and aren't kept.
export function loadRescued() {
  const r = read().rescued;
  return r && typeof r === 'object' ? r : {};
}

// Returns the updated map.
export function saveRescued(level, species) {
  const data = read();
  const all = { ...(data.rescued ?? {}), [level]: species };
  write({ ...data, rescued: all });
  return all;
}
