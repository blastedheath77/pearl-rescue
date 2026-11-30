// Built-in placeholder sounds, synthesised in code with an OfflineAudioContext.
// The repo ships with no audio files, and every slot makes a sound on first run.
// They are deliberately simple "beeps" so students can hear what to replace.

const SR = 44100;
const BPM = 100;
const BEAT = 60 / BPM; // 0.6 s
const LOOP_SEC = BEAT * 16; // 4 bars of 4/4 = 9.6 s, identical for base and tension stems

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---- Tiny synth toolkit -----------------------------------------------------------

let seed = 12345;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

const noiseCache = new WeakMap();
function noiseBuffer(ctx) {
  if (!noiseCache.has(ctx)) {
    const b = ctx.createBuffer(1, SR * 2, SR);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return noiseCache.get(ctx);
}

function envelope(ctx, t, attack, peak, dur) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}

function panned(ctx, node, out, pan) {
  if (!pan) return node.connect(out);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  node.connect(p).connect(out);
}

function tone(ctx, out, { t = 0, f, f2, dur, type = 'sine', a = 0.004, peak = 0.4, pan = 0, lp }) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = envelope(ctx, t, a, peak, dur);
  if (lp) {
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = lp;
    o.connect(filt).connect(g);
  } else {
    o.connect(g);
  }
  panned(ctx, g, out, pan);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function bell(ctx, out, { t = 0, f, dur = 0.6, peak = 0.3, pan = 0 }) {
  tone(ctx, out, { t, f, dur, peak, pan });
  tone(ctx, out, { t, f: f * 2.01, dur: dur * 0.6, peak: peak * 0.4, pan });
  tone(ctx, out, { t, f: f * 3.03, dur: dur * 0.3, peak: peak * 0.2, pan });
}

function noise(ctx, out, { t = 0, dur, peak = 0.3, type = 'bandpass', f = 1000, f2, q = 1, a = 0.005, pan = 0 }) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const filt = ctx.createBiquadFilter();
  filt.type = type;
  filt.Q.value = q;
  filt.frequency.setValueAtTime(f, t);
  if (f2) filt.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = envelope(ctx, t, a, peak, dur);
  src.connect(filt).connect(g);
  panned(ctx, g, out, pan);
  src.start(t, rand());
  src.stop(t + dur + 0.02);
}

function arp(ctx, out, notes, { t = 0, step = 0.08, dur = 0.3, peak = 0.3, type = 'triangle' } = {}) {
  notes.forEach((m, i) => tone(ctx, out, { t: t + i * step, f: mtof(m), dur, peak, type }));
}

// ---- Music loops (100 BPM, 4 bars, 9.6 s) ------------------------------------------------

// Chord tones (MIDI) per bar.
const MENU_CHORDS = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 64]]; // Cmaj7 Am7 Fmaj7 G6
const GAME_ROOTS = [45, 41, 48, 43]; // A F C G
const GAME_CHORDS = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];

function musicMenu(ctx, out) {
  MENU_CHORDS.forEach((chord, bar) => {
    const t0 = bar * BEAT * 4;
    chord.forEach((m, i) => tone(ctx, out, { t: t0, f: mtof(m - 12), dur: BEAT * 4 - 0.1, a: 0.4, peak: 0.07, type: 'triangle', pan: (i - 1.5) * 0.3 }));
    for (let i = 0; i < 8; i++) {
      const m = chord[[0, 1, 2, 3, 2, 1, 2, 3][i]] + 12;
      tone(ctx, out, { t: t0 + i * BEAT / 2, f: mtof(m), dur: 0.28, peak: 0.12, pan: i % 2 ? 0.3 : -0.3 });
    }
  });
}

function drums(ctx, out, t, i) {
  tone(ctx, out, { t, f: 120, f2: 45, dur: 0.25, peak: 0.7 }); // kick
  if (i % 2 === 1) noise(ctx, out, { t, dur: 0.14, peak: 0.25, f: 1800, q: 0.8 }); // snare on 2 and 4
  noise(ctx, out, { t: t + BEAT / 2, dur: 0.05, peak: 0.12, type: 'highpass', f: 7000 }); // offbeat hat
}

function musicGameBase(ctx, out) {
  GAME_ROOTS.forEach((root, bar) => {
    const t0 = bar * BEAT * 4;
    for (let b = 0; b < 4; b++) drums(ctx, out, t0 + b * BEAT, b);
    for (let i = 0; i < 8; i++) {
      tone(ctx, out, { t: t0 + i * BEAT / 2, f: mtof(root + (i % 4 === 3 ? 12 : 0)), dur: 0.26, peak: 0.35, type: 'triangle' });
    }
    GAME_CHORDS[bar].forEach((m) => tone(ctx, out, { t: t0, f: mtof(m), dur: 1.0, a: 0.02, peak: 0.06 }));
  });
}

function musicGameTension(ctx, out) {
  GAME_ROOTS.forEach((root, bar) => {
    const t0 = bar * BEAT * 4;
    for (let i = 0; i < 16; i++) {
      const t = t0 + i * BEAT / 4;
      noise(ctx, out, { t, dur: 0.04, peak: i % 4 === 0 ? 0.12 : 0.06, type: 'highpass', f: 9000 });
      tone(ctx, out, { t, f: mtof(root + 12), dur: 0.12, peak: 0.1, type: 'sawtooth', lp: 1400 });
    }
    // Stab on beat 3 and a tom fill on beat 4.
    GAME_CHORDS[bar].forEach((m) => tone(ctx, out, { t: t0 + BEAT * 2, f: mtof(m + 12), dur: 0.18, peak: 0.07, type: 'square', lp: 2500 }));
    [0, 1, 2].forEach((k) => tone(ctx, out, { t: t0 + BEAT * 3 + k * BEAT / 3, f: 200 - k * 30, f2: 90, dur: 0.18, peak: 0.35 }));
  });
}

function ambience(ctx, out) {
  // Steady low rumble (noise is stationary, so the loop seam is inaudible).
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 350;
  const g = ctx.createGain();
  g.gain.value = 0.25;
  src.connect(lp).connect(g).connect(out);
  src.start(0);
  for (let i = 0; i < 14; i++) {
    const t = 0.2 + rand() * 7.4;
    tone(ctx, out, { t, f: 300 + rand() * 300, f2: 900 + rand() * 600, dur: 0.07, peak: 0.08, pan: rand() * 1.6 - 0.8 });
  }
  tone(ctx, out, { t: 3, f: 140, f2: 95, dur: 2.5, a: 0.8, peak: 0.05 }); // distant whale-ish groan
}

// ---- Slot generators: [duration in seconds, build function] ---------------------------

export const GENERATORS = {
  music_menu: [LOOP_SEC, musicMenu],
  music_game_base: [LOOP_SEC, musicGameBase],
  music_game_tension: [LOOP_SEC, musicGameTension],
  sting_level_complete: [3, (c, o) => {
    arp(c, o, [72, 76, 79, 84], { step: 0.12, dur: 0.4, peak: 0.3 });
    [72, 76, 79, 84].forEach((m) => bell(c, o, { t: 0.5, f: mtof(m), dur: 2.4, peak: 0.15 }));
  }],
  sting_game_over: [2.8, (c, o) => {
    [67, 64, 60].forEach((m, i) => tone(c, o, { t: i * 0.35, f: mtof(m), f2: mtof(m - 0.4), dur: 0.5, peak: 0.3, type: 'triangle' }));
    tone(c, o, { t: 1.05, f: mtof(55), f2: mtof(53), dur: 1.7, a: 0.02, peak: 0.3, type: 'triangle' });
    tone(c, o, { t: 1.05, f: mtof(43), dur: 1.7, a: 0.02, peak: 0.2 });
  }],
  ui_button_click: [0.1, (c, o) => tone(c, o, { f: 900, f2: 600, dur: 0.07, peak: 0.5 })],
  ui_countdown_tick: [0.15, (c, o) => tone(c, o, { f: 880, dur: 0.1, a: 0.002, peak: 0.5 })],
  ui_countdown_go: [0.5, (c, o) => { tone(c, o, { f: 1320, dur: 0.4, peak: 0.4 }); tone(c, o, { f: 1760, dur: 0.4, peak: 0.25 }); }],
  ui_pause: [0.45, (c, o) => noise(c, o, { dur: 0.4, peak: 0.5, type: 'lowpass', f: 3000, f2: 250, q: 2, a: 0.02 })],
  pearl_move: [0.05, (c, o) => tone(c, o, { f: 1200, dur: 0.03, a: 0.001, peak: 0.4 })],
  pearl_rotate: [0.08, (c, o) => tone(c, o, { f: 1500, f2: 2300, dur: 0.06, peak: 0.35, type: 'triangle' })],
  pearl_hard_drop: [0.22, (c, o) => noise(c, o, { dur: 0.2, peak: 0.6, f: 3500, f2: 300, q: 1.5, a: 0.01 })],
  pearl_land: [0.16, (c, o) => { tone(c, o, { f: 320, f2: 170, dur: 0.13, peak: 0.6 }); noise(c, o, { dur: 0.03, peak: 0.2, f: 4000 }); }],
  match_clear: [0.4, (c, o) => { bell(c, o, { f: mtof(84), dur: 0.35, peak: 0.3 }); bell(c, o, { t: 0.05, f: mtof(91), dur: 0.3, peak: 0.2 }); }],
  blob_clear: [0.35, (c, o) => {
    tone(c, o, { f: 420, f2: 110, dur: 0.16, peak: 0.6 });
    noise(c, o, { dur: 0.1, peak: 0.25, type: 'lowpass', f: 900 });
    tone(c, o, { t: 0.06, f: 2600, dur: 0.12, peak: 0.12, pan: -0.3 });
    tone(c, o, { t: 0.1, f: 3300, dur: 0.15, peak: 0.1, pan: 0.3 });
  }],
  chain_combo: [0.25, (c, o) => tone(c, o, { f: 660, f2: 990, dur: 0.2, peak: 0.45, type: 'triangle' })],
  danger_warning: [0.4, (c, o) => {
    tone(c, o, { f: 880, dur: 0.13, peak: 0.3, type: 'square', lp: 2500 });
    tone(c, o, { t: 0.18, f: 660, dur: 0.15, peak: 0.3, type: 'square', lp: 2500 });
  }],
  powerup_charged: [0.6, (c, o) => arp(c, o, [79, 83, 86, 91], { step: 0.06, dur: 0.3, peak: 0.25, type: 'sine' })],
  powerup_bomb: [0.8, (c, o) => {
    noise(c, o, { dur: 0.7, peak: 0.7, type: 'lowpass', f: 1200, f2: 80, q: 3 });
    tone(c, o, { f: 130, f2: 40, dur: 0.6, peak: 0.6 });
    for (let i = 0; i < 6; i++) tone(c, o, { t: 0.1 + i * 0.07, f: 300 + i * 80, f2: 900 + i * 100, dur: 0.06, peak: 0.12 });
  }],
  powerup_rainbow: [0.9, (c, o) => {
    [84, 86, 88, 91, 93, 96].forEach((m, i) => bell(c, o, { t: i * 0.07, f: mtof(m), dur: 0.45, peak: 0.15, pan: (i - 2.5) * 0.25 }));
    noise(c, o, { dur: 0.7, peak: 0.08, type: 'highpass', f: 8000, a: 0.1 });
  }],
  ui_tap_start: [0.6, (c, o) => {
    noise(c, o, { dur: 0.5, peak: 0.5, f: 2500, f2: 300, q: 1.2, a: 0.01 });
    tone(c, o, { f: 600, f2: 140, dur: 0.35, peak: 0.35 });
  }],
  ui_back: [0.1, (c, o) => tone(c, o, { f: 600, f2: 380, dur: 0.08, peak: 0.5 })],
  ui_level_locked: [0.3, (c, o) => {
    tone(c, o, { f: 220, dur: 0.1, peak: 0.35, type: 'triangle' });
    tone(c, o, { t: 0.13, f: 175, dur: 0.14, peak: 0.35, type: 'triangle' });
  }],
  ui_resume: [0.45, (c, o) => noise(c, o, { dur: 0.4, peak: 0.5, type: 'lowpass', f: 250, f2: 3000, q: 2, a: 0.05 })],
  pearls_fall: [0.4, (c, o) => {
    for (let i = 0; i < 6; i++) tone(c, o, { t: rand() * 0.28, f: 1800 + rand() * 1500, dur: 0.04, a: 0.001, peak: 0.3, pan: rand() - 0.5 });
  }],
  callout_great: [0.5, (c, o) => arp(c, o, [72, 79], { step: 0.14, dur: 0.3, peak: 0.4 })],
  callout_amazing: [0.8, (c, o) => {
    arp(c, o, [72, 76, 79], { step: 0.1, dur: 0.25, peak: 0.35 });
    bell(c, o, { t: 0.3, f: mtof(84), dur: 0.5, peak: 0.3 });
  }],
  powerup_sweep: [0.9, (c, o) => {
    noise(c, o, { dur: 0.45, peak: 0.5, f: 300, f2: 2500, q: 1.5, a: 0.2, pan: -0.6 });
    noise(c, o, { t: 0.4, dur: 0.45, peak: 0.5, f: 2500, f2: 300, q: 1.5, pan: 0.6 });
  }],
  blob_crack: [0.3, (c, o) => {
    noise(c, o, { dur: 0.08, peak: 0.6, f: 3200, q: 2, a: 0.001 });
    for (let i = 0; i < 4; i++) noise(c, o, { t: 0.02 + i * 0.03, dur: 0.04, peak: 0.35, type: 'highpass', f: 2500 + rand() * 2500, a: 0.001 });
    tone(c, o, { f: 220, f2: 140, dur: 0.12, peak: 0.25 });
  }],
  tide_rises: [1.4, (c, o) => {
    noise(c, o, { dur: 1.3, peak: 0.55, type: 'lowpass', f: 120, f2: 900, q: 1.5, a: 0.5 });
    tone(c, o, { f: 50, f2: 90, dur: 1.2, a: 0.4, peak: 0.5 });
    tone(c, o, { t: 0.2, f: 100, f2: 180, dur: 1.0, a: 0.4, peak: 0.2, type: 'triangle' });
  }],
  creature_freed: [1.0, (c, o) => {
    noise(c, o, { dur: 0.06, peak: 0.5, type: 'highpass', f: 2000, a: 0.001 });
    tone(c, o, { f: 500, f2: 1400, dur: 0.12, peak: 0.35 });
    arp(c, o, [76, 79, 84, 88], { step: 0.09, dur: 0.35, peak: 0.22, type: 'sine' });
    for (let i = 0; i < 5; i++) tone(c, o, { t: 0.3 + i * 0.08, f: 700 + i * 220, f2: 1400 + i * 300, dur: 0.07, peak: 0.1, pan: (i - 2) * 0.3 });
  }],
  powerup_eel: [0.9, (c, o) => {
    for (let i = 0; i < 8; i++) noise(c, o, { t: i * 0.05 + rand() * 0.03, dur: 0.05, peak: 0.45, type: 'bandpass', f: 1500 + rand() * 4000, q: 4, a: 0.001 });
    tone(c, o, { f: 120, dur: 0.7, peak: 0.25, type: 'sawtooth', lp: 1800 });
    tone(c, o, { f: 2400, f2: 300, dur: 0.5, peak: 0.12, type: 'square', lp: 5000 });
  }],
  powerup_puffer: [0.8, (c, o) => {
    noise(c, o, { dur: 0.35, peak: 0.45, type: 'lowpass', f: 300, f2: 2400, q: 2, a: 0.25 });
    tone(c, o, { f: 180, f2: 420, dur: 0.3, a: 0.2, peak: 0.3, type: 'triangle' });
    noise(c, o, { t: 0.33, dur: 0.4, peak: 0.6, type: 'lowpass', f: 2000, f2: 120, q: 3, a: 0.002 });
    tone(c, o, { t: 0.33, f: 140, f2: 50, dur: 0.4, peak: 0.45 });
  }],
  powerup_seastar: [0.9, (c, o) => {
    [88, 91, 95, 100, 103].forEach((m, i) => bell(c, o, { t: i * 0.05, f: mtof(m), dur: 0.5, peak: 0.14, pan: (i - 2) * 0.35 }));
    tone(c, o, { f: 300, f2: 900, dur: 0.25, peak: 0.25, type: 'triangle' });
    noise(c, o, { dur: 0.6, peak: 0.08, type: 'highpass', f: 7000, a: 0.05 });
  }],
  ambience_reef: [8, ambience],
  score_tally: [0.05, (c, o) => tone(c, o, { f: 1800, dur: 0.035, a: 0.001, peak: 0.4, type: 'square', lp: 4000 })],
  star_award: [0.6, (c, o) => bell(c, o, { f: mtof(84), dur: 0.55, peak: 0.4 })],
};

// Render one placeholder, normalised to -1 dBFS peak so slot volumes start comparable.
async function renderOne(id) {
  const [dur, build] = GENERATORS[id];
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new OfflineCtx(2, Math.round(dur * SR), SR);
  build(ctx, ctx.destination);
  const buffer = await ctx.startRendering();
  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    for (const v of buffer.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  }
  if (peak > 0) {
    const k = 0.89 / peak;
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const d = buffer.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] *= k;
    }
  }
  return buffer;
}

// Render every placeholder. Returns { slotId: AudioBuffer }.
export async function renderPlaceholders(ids = Object.keys(GENERATORS)) {
  seed = 12345;
  const out = {};
  for (const id of ids) out[id] = await renderOne(id);
  return out;
}
