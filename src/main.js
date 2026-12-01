// Boot, screens, settings, audio wiring and the game loop.

import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './styles/main.css';

import { Game, CHARGE_FULL } from './game/game.js';
import { MAX_LEVEL, SPEEDS, starsFor, ZONES, ENDLESS, zoneFor, CREATURES, creatureFor } from './game/levels.js';
import { pairCells } from './game/pieces.js';
import { Renderer, drawNext } from './render/renderer.js';
import { setupKeyboard, setupTouch } from './input.js';
import { AudioManager } from './audio/AudioManager.js';
import { AdaptiveMusic } from './audio/adaptiveMusic.js';
import { renderPlaceholders } from './audio/placeholders.js';
import { playGameEvent, playEndSting, TALLY_STEPS, TALLY_STEP_MS, STAR_GAP_MS, STAR_CENTS } from './audio/gameAudio.js';
import { applyStoredSoundSet, reloadFile, reloadSettings, reloadAdaptive } from './audio/soundSet.js';
import { onChange as onSoundSetChange, getProject } from './audio/storage.js';
import { followLab } from './labPresence.js';
import manifest from './audio/manifest.json';
import { loadUnlocked, saveUnlocked, loadStars, saveStars, loadEndlessUnlocked, saveEndlessUnlocked, loadEndlessBest, saveEndlessBest, loadRescued, saveRescued } from './progress.js';
import { loadSettings, saveSettings, sliderToGain } from './settings.js';
import { setupDebug } from './debug.js';
import { openOrFocus, GAME_TAB, LAB_TAB } from './openTab.js';
import { createAquarium, fishSVG, SPECIES } from './render/fish.js';
import { creatureSVG } from './render/creatures.js';

// Name this tab so the Sound Lab's "Open game" finds it instead of reloading it.
window.name = GAME_TAB;

const $ = (id) => document.getElementById(id);

const POWER_INFO = {
  bomb: { name: 'Bubble Bomb', icon: 'i-bomb' },
  rainbow: { name: 'Rainbow Pearl', icon: 'i-rainbow' },
  sweep: { name: 'Current Sweep', icon: 'i-sweep' },
  eel: { name: 'Lightning Eel', icon: 'i-eel' },
  puffer: { name: 'Pufferfish', icon: 'i-puffer' },
  seastar: { name: 'Sea Star', icon: 'i-seastar' },
};

// ---- Phone frame ------------------------------------------------------------
// On a desktop the game sits in a phone-shaped frame scaled to fit the window.
// On a real phone the frame is dropped and the game fills the screen.

const device = $('device');
function fitFrame() {
  const framed = window.innerWidth >= 600 && window.innerHeight >= 500;
  document.body.classList.toggle('framed', framed);
  if (framed) {
    const scale = Math.min(1, (window.innerHeight - 32) / 868, (window.innerWidth - 32) / 414);
    device.style.transform = `scale(${scale})`;
  } else {
    device.style.transform = '';
  }
  lastNextKey = '';
}
window.addEventListener('resize', fitFrame);

function tickClock() {
  const d = new Date();
  $('sbTime').textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
tickClock();
setInterval(tickClock, 15000);

// Drifting bubbles in the backdrop.
(function makeBubbles() {
  const host = $('bubbles');
  for (let i = 0; i < 14; i++) {
    const b = document.createElement('i');
    const size = 4 + Math.random() * 12;
    b.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${9 + Math.random() * 10}s;animation-delay:${-Math.random() * 18}s`;
    host.appendChild(b);
  }
})();

// ---- Audio ------------------------------------------------------------------

const audio = new AudioManager(manifest);
const adaptive = new AdaptiveMusic(audio, manifest.adaptiveMusic);
// Built-in placeholders first, then whatever the student saved in the Sound Lab.
let placeholders = {};
const soundsReady = renderPlaceholders()
  .then(async (buffers) => {
    placeholders = buffers;
    for (const [id, buffer] of Object.entries(buffers)) audio.setBuffer(id, buffer, 'placeholder');
    const stored = await applyStoredSoundSet(audio, adaptive, placeholders);
    showSetName(stored.project);
  })
  .catch((err) => console.error('Sounds failed to load', err));

// The menu names the loaded sound set (handy when a lecturer imports a student's zip).
// With no student sounds at all, it points the way to the Sound Lab instead.
let setName = '';
function showSetName(name = setName) {
  setName = name ?? '';
  const el = document.getElementById('setName');
  const hasOwn = [...audio.slots.values()].some((s) => s.source === 'student');
  if (setName) el.innerHTML = 'Sound set: <b></b>';
  else if (!hasOwn) el.innerHTML = 'Built-in sounds · open the <b>Sound Lab</b> (top right) to load yours';
  el.hidden = !setName && hasOwn;
  if (setName) el.querySelector('b').textContent = setName;
}

// Live hot-swap: the Sound Lab announces every change on a BroadcastChannel.
onSoundSetChange(async (msg) => {
  await soundsReady;
  if (msg.type === 'file') {
    await reloadFile(audio, msg.id, placeholders);
    restartLoopIfPlaying(msg.id);
    showSetName();
  } else if (msg.type === 'settings') {
    await reloadSettings(audio, msg.id);
    if (msg.id === 'music_game_tension') adaptive.refreshTensionVolume();
  } else if (msg.type === 'adaptive') {
    await reloadAdaptive(adaptive, manifest.adaptiveMusic);
  } else if (msg.type === 'project') {
    showSetName(await getProject());
  } else if (msg.type === 'all') {
    for (const id of audio.slots.keys()) {
      audio.setBuffer(id, placeholders[id] ?? null, 'placeholder');
      audio.resetSettings(id);
    }
    const stored = await applyStoredSoundSet(audio, adaptive, placeholders);
    showSetName(stored.project);
    Object.assign(adaptive.settings, manifest.adaptiveMusic, stored.adaptive ?? {});
    for (const id of audio.slots.keys()) restartLoopIfPlaying(id);
  }
});

// A replaced music or ambience file should be heard now, not on the next loop start.
function restartLoopIfPlaying(id) {
  const cur = audio.currentMusic;
  if (cur && !cur.ended) {
    if (cur.id === 'music_game' && (id === 'music_game_base' || id === 'music_game_tension')) adaptive.restart();
    else if (cur.id === id) {
      audio.playMusic(null, 0.3);
      audio.playMusic(id, 0.3);
    }
  }
  if (id === 'ambience_reef' && started) {
    audio.stop(id, 0.3);
    audio.play(id);
  }
}
if (import.meta.env.DEV) Object.assign(window, { __audio: audio, __adaptive: adaptive });

// Keep the AudioContext running: resume on any gesture (e.g. after iOS suspends it).
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => {
    const first = !audio.ctx;
    audio.unlock();
    if (first) applySettings();
  }, { capture: true, passive: true });
}

// Every button click makes a sound. A button can choose another slot with
// data-sound="slot_id", or opt out with data-sound="none" (it plays its own).
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const slot = b.dataset.sound ?? (b.hasAttribute('data-back') ? 'ui_back' : 'ui_button_click');
  if (slot !== 'none') audio.play(slot);
});

// ---- State ------------------------------------------------------------------

const renderer = new Renderer($('tank'));
if (import.meta.env.DEV) window.__renderer = renderer;
const settings = loadSettings();
let game = null;
let paused = false;
let countdown = null; // { step, t } while the 3-2-1 runs
let unlocked = loadUnlocked();
let endlessUnlocked = loadEndlessUnlocked();
let starsByLevel = loadStars();
let rescuedByLevel = loadRescued();
let selectedLevel = unlocked;
let lastNextKey = '';
let lastScore = -1;
let lastHud = '';
let started = false;

// Silent while the student is in the Sound Lab; a level in progress pauses too.
const lab = followLab((muted) => {
  if (muted && game && !paused && current === 'game') togglePause({ quiet: true });
  applySettings();
});

// ---- Settings ---------------------------------------------------------------

function applySettings() {
  const m = settings.muted || lab.muted ? 0 : sliderToGain(settings.master);
  audio.setVolume('master', m);
  audio.setVolume('music', sliderToGain(settings.music));
  audio.setVolume('sfx', sliderToGain(settings.sfx));
  document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion);
  renderer.setReducedMotion(settings.reducedMotion);
}

document.querySelectorAll('[data-setting]').forEach((input) => {
  const key = input.dataset.setting;
  const paint = () => input.type === 'range' && input.style.setProperty('--fill', `${input.value}%`);
  if (input.type === 'range') input.value = Math.round(settings[key] * 100);
  else input.checked = !!settings[key];
  paint();
  input.addEventListener('input', () => {
    settings[key] = input.type === 'range' ? input.value / 100 : input.checked;
    paint();
    applySettings();
    saveSettings(settings);
  });
  if (input.type === 'checkbox') input.addEventListener('change', () => audio.play('ui_button_click'));
});
applySettings();

// ---- Screens ----------------------------------------------------------------

const SCREENS = ['tap', 'menu', 'levels', 'howto', 'settings', 'game'];
let current = 'tap';
const history = [];
let settingsFromPause = false;

// Fish swim by on the main menu only (stopped elsewhere to save battery).
const aquarium = createAquarium($('aquarium'), {
  reducedMotion: () => settings.reducedMotion,
  getCreatures: () => Object.keys(rescuedByLevel).sort((a, b) => a - b).map((l) => rescuedByLevel[l]),
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) aquarium.stop();
  else if (current === 'menu') aquarium.start();
});
$('cheerFish').innerHTML = fishSVG(SPECIES[0]);

function showScreen(name) {
  current = name;
  if (name === 'menu') aquarium.start();
  else aquarium.stop();
  for (const s of SCREENS) $(s).classList.toggle('active', s === name);
  if (name === 'levels') buildLevelGrid();
  if (name === 'menu') $('playLevel').textContent = `Level ${selectedLevel} · ${SPEEDS[settings.speed].label}`;
}

function go(name) {
  history.push(current);
  showScreen(name);
}

function back() {
  if (current === 'settings' && settingsFromPause) {
    settingsFromPause = false;
    showScreen('game');
    showPause();
    return;
  }
  showScreen(history.pop() ?? 'menu');
}

document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', back));

let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
const openSoundLab = () => openOrFocus('soundlab.html', LAB_TAB);
$('soundLabBtn').addEventListener('click', openSoundLab);

// ---- Tap to start -----------------------------------------------------------

soundsReady.then(() => {
  $('tapPrompt').textContent = 'Tap to dive in';
  $('tapPrompt').classList.add('ready');
});

async function diveIn(e) {
  if (started) return;
  if (e.type === 'keydown' && (e.code === 'Backquote' || e.key === '`')) return;
  started = true;
  audio.unlock();
  applySettings();
  await soundsReady;
  audio.play('ui_tap_start');
  audio.play('ambience_reef');
  audio.playMusic('music_menu');
  showScreen('menu');
}
$('tap').addEventListener('pointerdown', diveIn);
window.addEventListener('keydown', (e) => current === 'tap' && diveIn(e));

// ---- Main menu and level select ---------------------------------------------

$('playBtn').addEventListener('click', () => startLevel(selectedLevel));

function paintSpeed() {
  document.querySelectorAll('[data-speed]').forEach((o) => {
    const on = o.dataset.speed === settings.speed;
    o.classList.toggle('on', on);
    o.setAttribute('aria-checked', String(on));
  });
}
paintSpeed();
document.querySelectorAll('[data-speed]').forEach((b) =>
  b.addEventListener('click', () => {
    settings.speed = b.dataset.speed;
    saveSettings(settings);
    paintSpeed();
  })
);

function shakeButton(b) {
  b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300 });
}

// Level select: one section per zone, then the Rising Tide tile.
function buildLevelGrid() {
  const host = $('levelGrid');
  host.replaceChildren();
  for (const zone of ZONES) {
    const section = document.createElement('section');
    section.className = `zone-block zone-${zone.id}`;
    section.innerHTML = `<h3>${zone.name}<small>Levels ${zone.from}–${zone.to}</small></h3><div class="level-row"></div>`;
    const row = section.querySelector('.level-row');
    for (let n = zone.from; n <= zone.to; n++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lvl';
      b.dataset.sound = 'none';
      const locked = n > unlocked;
      // Each level from 2 traps a creature: shown in colour once rescued.
      const species = creatureFor(n);
      const saved = species && rescuedByLevel[n] === species;
      const badge = species ? `<span class="cr${saved ? '' : ' missing'}">${creatureSVG(species)}</span>` : '';
      const creatureLabel = species ? `, ${CREATURES[species].toLowerCase()} ${saved ? 'rescued' : 'still trapped'}` : '';
      if (locked) {
        b.classList.add('locked');
        b.innerHTML = `<svg><use href="#i-lock" /></svg>${badge}`;
        b.setAttribute('aria-label', `Level ${n}, locked${creatureLabel}`);
      } else {
        const st = starsByLevel[n] ?? 0;
        b.innerHTML = `${n}<span class="s"><b>${'★'.repeat(st)}</b>${'★'.repeat(3 - st)}</span>${badge}`;
        b.setAttribute('aria-label', `Level ${n}, ${st} stars${creatureLabel}`);
        if (n === selectedLevel) b.classList.add('current');
      }
      b.addEventListener('click', () => {
        if (locked) {
          audio.play('ui_level_locked');
          shakeButton(b);
          return;
        }
        audio.play('ui_button_click');
        startLevel(n);
      });
      row.appendChild(b);
    }
    host.appendChild(section);
  }

  const tide = document.createElement('button');
  tide.type = 'button';
  tide.className = `endless-tile${endlessUnlocked ? '' : ' locked'}`;
  tide.dataset.sound = 'none';
  const best = loadEndlessBest();
  tide.innerHTML = endlessUnlocked
    ? `<span class="t">🌊 ${ENDLESS.name}</span><span class="d">Endless · ${best ? `Best ${best.toLocaleString()}` : 'How long can you last?'}</span>`
    : `<span class="t"><svg><use href="#i-lock" /></svg> ${ENDLESS.name}</span><span class="d">Clear level ${MAX_LEVEL} to unlock</span>`;
  tide.addEventListener('click', () => {
    if (!endlessUnlocked) {
      audio.play('ui_level_locked');
      shakeButton(tide);
      return;
    }
    audio.play('ui_button_click');
    startEndless();
  });
  host.appendChild(tide);
}

// ---- How to play cards -------------------------------------------------------

$('howCreatures').innerHTML = ['crab', 'turtle', 'jellyfish'].map((sp) => `<span>${creatureSVG(sp)}</span>`).join('');
const howCards = $('howCards');
const howDots = [...$('howDots').children];
let howAt = 0; // current card; follows swipes, and Next sets it directly

function paintHow() {
  howDots.forEach((d, k) => d.classList.toggle('on', k === howAt));
  $('howNext').textContent = howAt === howDots.length - 1 ? 'Got it!' : 'Next';
}

function showHowCard(i, smooth = true) {
  howAt = i;
  paintHow();
  howCards.scrollTo({ left: i * howCards.clientWidth, behavior: smooth && !settings.reducedMotion ? 'smooth' : 'auto' });
}

let howScrollTimer = 0;
howCards.addEventListener('scroll', () => {
  // Only trust the scroll position once a swipe has settled.
  clearTimeout(howScrollTimer);
  howScrollTimer = setTimeout(() => {
    howAt = Math.round(howCards.scrollLeft / Math.max(1, howCards.clientWidth));
    paintHow();
  }, 120);
}, { passive: true });

$('howNext').addEventListener('click', () => {
  if (howAt >= howDots.length - 1) {
    back();
    setTimeout(() => showHowCard(0, false), 500);
  } else {
    showHowCard(howAt + 1);
  }
});

// ---- Overlay -------------------------------------------------------------------

const ui = {
  overlay: $('overlay'),
  ovTitle: $('ovTitle'),
  ovStars: $('ovStars'),
  ovText: $('ovText'),
  ovCreature: $('ovCreature'),
  ovButtons: $('ovButtons'),
  cheerFish: $('cheerFish'),
};

// buttons: [label, onClick, primary?, sound?]
function showOverlay(title, text, buttons, { stars = false, cheer = false } = {}) {
  ui.ovTitle.textContent = title;
  ui.ovText.textContent = text;
  ui.ovStars.hidden = !stars;
  ui.cheerFish.hidden = !cheer;
  ui.ovCreature.hidden = true;
  ui.ovStars.querySelectorAll('span').forEach((s) => s.classList.remove('on'));
  ui.ovButtons.replaceChildren(
    ...buttons.map(([label, fn, primary, sound]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = primary ? 'btn primary' : 'btn';
      b.textContent = label;
      if (sound) b.dataset.sound = sound;
      b.addEventListener('click', fn);
      return b;
    })
  );
  ui.overlay.hidden = false;
}

function hideOverlay() {
  ui.overlay.hidden = true;
}

// ---- Game events -> sounds and visual effects ----------------------------------
// The game logic only reports what happened. playGameEvent (shared with the
// Sound Lab's event tester) decides which slot plays; this adds the visuals.

function onGameEvent(name, data) {
  playGameEvent(audio, adaptive, name, data);

  switch (name) {
    case 'pearl_land':
      renderer.landed(pairCells(data.pair));
      break;
    case 'match_clear':
    case 'blob_clear': {
      renderer.cleared(data.cells);
      if (data.blobs >= 4 || data.chain >= 3) renderer.shake(4 + Math.min(8, data.blobs + data.chain * 2));
      break;
    }
    case 'chain_combo': {
      const c = data.cells[0];
      renderer.addFloat(`x${data.chain}`, c.x, c.y, '#FFC857', 1.3 + data.chain * 0.1);
      break;
    }
    case 'callout_great':
      renderer.addFloat('Great!', 3.5, 6.5, '#2EC4B6', 1.6);
      break;
    case 'callout_amazing':
      renderer.addFloat('Amazing!', 3.5, 6.5, '#FF6F91', 1.8);
      renderer.shake(10);
      break;
    case 'powerup_charged':
      $('powerBtn').classList.remove('pop');
      void $('powerBtn').offsetWidth;
      $('powerBtn').classList.add('pop');
      break;
    case 'powerup_used':
      renderer.addFloat(POWER_INFO[data.kind].name, 3.5, 3, '#ffffff', 0.75);
      break;
    case 'powerup_bomb':
      renderer.bomb(data.x, data.y);
      break;
    case 'powerup_eel':
    case 'powerup_puffer':
    case 'powerup_seastar':
      renderer.zap(name.slice(8), data.x, data.y);
      break;
    case 'creature_freed': {
      renderer.freed(data.x, data.y, data.species);
      renderer.addFloat(`${CREATURES[data.species]} rescued!`, 3.5, Math.max(2, data.y - 1), '#9ff5e8', 0.8);
      // A level's own creature joins the aquarium (Rising Tide ones are bonus points).
      if (!game.endless && data.species === creatureFor(game.level) && rescuedByLevel[game.level] !== data.species) {
        rescuedByLevel = saveRescued(game.level, data.species);
        aquarium.refresh();
      }
      break;
    }
    case 'powerup_rainbow':
      renderer.addFloat('✦', data.x, data.y, '#ffffff', 1.2);
      break;
    case 'powerup_sweep':
      renderer.shake(6);
      break;
    case 'blob_crack':
      renderer.cracked(data.cells);
      break;
    case 'tide_rises':
      renderer.tideRose();
      renderer.addFloat('The tide rises!', 3.5, 12, '#9fd8ff', 0.8);
      break;
    case 'level_complete':
    case 'game_over':
      endLevel(name === 'level_complete');
      break;
    default:
  }
}

function endLevel(won) {
  const ended = game;
  if (ended.endless) {
    ended.newBest = saveEndlessBest(ended.score);
  } else if (won) {
    if (ended.level === MAX_LEVEL && !endlessUnlocked) {
      endlessUnlocked = true;
      ended.unlockedEndless = true;
      saveEndlessUnlocked();
    }
    if (ended.level >= unlocked && ended.level < MAX_LEVEL) {
      unlocked = ended.level + 1;
      saveUnlocked(unlocked);
    }
    starsByLevel = saveStars(ended.level, starsFor(ended.level, ended.speed, ended.score));
    selectedLevel = Math.min(MAX_LEVEL, ended.level + 1 <= unlocked ? ended.level + 1 : ended.level);
  }
  // The sting ducks the game music, then the menu music takes over.
  playEndSting(audio, won, () => {
    if (game === ended) audio.playMusic('music_menu');
  });
  setTimeout(() => {
    if (game !== ended) return;
    if (won) showWin();
    else showLose();
  }, 700);
}

// ---- Level flow -------------------------------------------------------------

const COUNTDOWN_STEP_MS = 600; // one beat at 100 BPM

function startLevel(level) {
  selectedLevel = level;
  startGame({ mode: 'level', level });
}

function startEndless() {
  startGame({ mode: 'endless' });
}

const restartCurrent = () => (game.endless ? startEndless() : startLevel(game.level));

// Zone look (tank colours) and the banner shown during the countdown.
function setZone(id) {
  for (const z of ['shallows', 'kelp', 'tide']) $('app').classList.toggle(`zone-${z}`, z === id);
}

function showZoneBanner(g) {
  const el = $('zoneBanner');
  const zone = g.endless ? ENDLESS : zoneFor(g.level);
  const firstOfZone = g.endless || g.level === zone.from;
  el.innerHTML = `<b>${zone.name}</b><span>${g.endless ? 'Endless' : `Level ${g.level}`}</span>${firstOfZone ? `<small>${zone.intro}</small>` : ''}`;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

function startGame({ mode, level }) {
  keyboard.reset();
  game = new Game({ mode, level, speed: settings.speed, emit: onGameEvent });
  setZone(game.endless ? 'tide' : zoneFor(game.level).id);
  showZoneBanner(game);
  renderer.reset();
  paused = false;
  audio.setDuck('pause', false);
  lastNextKey = '';
  lastScore = -1;
  lastHud = '';
  hideOverlay();
  history.length = 0;
  history.push('menu');
  showScreen('game');
  audio.playMusic(null); // fade out whatever was playing; game music starts on "Go!"
  countdown = { step: 3, t: 0 };
  showCountdown('3');
  audio.play('ui_countdown_tick');
  if (import.meta.env.DEV) window.__game = game;
}

function showCountdown(text) {
  const el = $('countdown');
  el.textContent = text;
  el.classList.remove('pop');
  void el.offsetWidth;
  if (text) el.classList.add('pop');
}

function updateCountdown(dt) {
  countdown.t += dt;
  if (countdown.t < COUNTDOWN_STEP_MS) return;
  countdown.t -= COUNTDOWN_STEP_MS;
  countdown.step--;
  if (countdown.step > 0) {
    showCountdown(String(countdown.step));
    audio.play('ui_countdown_tick');
  } else if (countdown.step === 0) {
    showCountdown('Go!');
    audio.play('ui_countdown_go');
    adaptive.start(0.05); // base + tension stems, phase-locked; tension silent until danger
  } else {
    showCountdown('');
    $('zoneBanner').hidden = true;
    countdown = null;
  }
}

function showWin() {
  const g = game;
  const hasNext = g.level < MAX_LEVEL;
  const toTide = g.level === MAX_LEVEL;
  showOverlay(toTide ? 'The reef is saved!' : 'Reef cleared!', `Level ${g.level} · Score 0`, [
    ...(hasNext ? [['Next level', () => startLevel(g.level + 1), true]] : []),
    ...(toTide ? [[`${ENDLESS.name} ▶`, startEndless, true]] : []),
    ['Retry', () => startLevel(g.level)],
    ['Menu', quitToMenu, false, 'ui_back'],
  ], { stars: true, cheer: true });

  // Score count-up with a tally tick per step, then the stars one by one.
  const steps = TALLY_STEPS;
  const stars = starsFor(g.level, g.speed, g.score);
  for (let i = 1; i <= steps; i++) {
    setTimeout(() => {
      if (game !== g) return;
      ui.ovText.textContent = `Level ${g.level} · Score ${Math.round((g.score * i) / steps).toLocaleString()}`
        + (i === steps && g.unlockedEndless ? `. You've unlocked ${ENDLESS.name}: the endless mode.` : '');
      audio.play('score_tally');
    }, i * TALLY_STEP_MS);
  }
  // Did they rescue this level's creature?
  const species = creatureFor(g.level);
  if (species) {
    const name = CREATURES[species].toLowerCase();
    const freedNow = g.rescued.includes(species);
    const safeBefore = !freedNow && rescuedByLevel[g.level] === species;
    ui.ovCreature.className = `ov-creature ${freedNow || safeBefore ? 'saved' : 'trapped'}`;
    ui.ovCreature.innerHTML = `<span class="pic">${creatureSVG(species)}</span><span></span>`;
    ui.ovCreature.lastChild.textContent = freedNow ? `You rescued the ${name}! It's joined your aquarium.`
      : safeBefore ? `The ${name} is safe in your aquarium.`
        : `The ${name} is still trapped. Replay to rescue it.`;
    ui.ovCreature.hidden = false;
  }
  for (let s = 0; s < stars; s++) {
    setTimeout(() => {
      if (game !== g) return;
      ui.ovStars.children[s].classList.add('on');
      audio.play('star_award', { pitchCents: STAR_CENTS[s] }); // rising major triad
    }, steps * TALLY_STEP_MS + 300 + s * STAR_GAP_MS);
  }
}

function showLose() {
  if (game.endless) {
    const best = loadEndlessBest();
    showOverlay('The tide won', `Score ${game.score.toLocaleString()} · ${game.tides} tide${game.tides === 1 ? '' : 's'} survived${game.newBest ? ' · New best!' : ` · Best ${best.toLocaleString()}`}`, [
      ['Try again', startEndless, true],
      ['Menu', quitToMenu, false, 'ui_back'],
    ]);
    return;
  }
  showOverlay('Tank overflowed', `Final score ${game.score.toLocaleString()}`, [
    ['Retry', () => startLevel(game.level), true],
    ['Menu', quitToMenu, false, 'ui_back'],
  ]);
}

function showPause() {
  showOverlay('Paused', '', [
    ['Resume', () => togglePause(), true, 'none'],
    ['Restart', restartCurrent],
    ['Settings', () => { hideOverlay(); settingsFromPause = true; go('settings'); }],
    // Edit sounds mid-level: changes are heard here as soon as you come back.
    ['Sound Lab', openSoundLab],
    ['Quit to menu', quitToMenu, false, 'ui_back'],
  ]);
}

// quiet: pause without the pause sound (used when the tab is hidden).
function togglePause({ quiet = false } = {}) {
  if (!game || current !== 'game' || game.state === 'won' || game.state === 'lost') return;
  paused = !paused;
  audio.setDuck('pause', paused);
  if (paused) {
    keyboard.reset();
    if (!quiet) audio.play('ui_pause');
    showPause();
  } else {
    audio.play('ui_resume');
    hideOverlay();
  }
}

function quitToMenu() {
  game = null;
  paused = false;
  countdown = null;
  settingsFromPause = false;
  showCountdown('');
  audio.setDuck('pause', false);
  audio.playMusic('music_menu');
  hideOverlay();
  setZone(null);
  history.length = 0;
  showScreen('menu');
}

function usePower() {
  if (!actions.active()) return;
  if (!game.usePowerUp()) audio.play('ui_level_locked');
}

$('pauseBtn').addEventListener('click', () => togglePause());

// Turning a phone sideways shows the "turn upright" note; pause underneath it.
const landscapePhone = window.matchMedia('(orientation: landscape) and (max-height: 520px) and (pointer: coarse)');
landscapePhone.addEventListener?.('change', (e) => {
  if (e.matches && game && !paused && current === 'game') togglePause({ quiet: true });
});

// iPhones mute web audio when the ringer switch is on silent, so say so.
// (iPads report themselves as a Mac with a touchscreen.)
const isIOS = !/Android/.test(navigator.userAgent)
  && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
if (isIOS) document.querySelectorAll('[data-ios-hint]').forEach((el) => { el.hidden = false; });

// Switching to another tab (the Sound Lab, say) pauses the game and ducks the
// music, exactly like pressing Esc. Coming back shows the pause card.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !paused && current === 'game') togglePause({ quiet: true });
});
$('powerBtn').addEventListener('click', usePower);

const actions = {
  active: () => !!game && !paused && !countdown && current === 'game' && game.playing,
  pieceId: () => game?.pieceId ?? -1,
  move: (dx) => actions.active() && game.move(dx),
  rotate: (dir) => actions.active() && game.rotate(dir),
  softStep: () => actions.active() && game.softStep(),
  softDrop: (on) => game?.setSoftDrop(on),
  hardDrop: () => actions.active() && game.hardDrop(),
  usePower,
  pause: () => togglePause(),
};

const keyboard = setupKeyboard(actions);
setupTouch($('tankWrap'), actions, () => renderer.cellCss);

setupDebug(audio, manifest, {
  adaptive,
  getDanger: () => !!game?.inDanger,
  onUnlockAll: () => {
    unlocked = MAX_LEVEL;
    saveUnlocked(unlocked);
    endlessUnlocked = true;
    saveEndlessUnlocked();
    if (current === 'levels') buildLevelGrid();
  },
  onRescueAll: () => {
    for (let n = 2; n <= MAX_LEVEL; n++) rescuedByLevel = saveRescued(n, creatureFor(n));
    aquarium.refresh();
    if (current === 'levels') buildLevelGrid();
  },
});

// ---- HUD ------------------------------------------------------------------------

const hud = {
  score: $('score'),
  level: $('levelLabel'),
  pill: document.querySelector('.blob-pill'),
  blobs: $('blobs'),
  meter: (() => {
    // One segment per unit of charge, built from the game's constant.
    const el = $('chargeMeter');
    const segs = Array.from({ length: CHARGE_FULL }, () => document.createElement('i'));
    el.prepend(...segs);
    return segs;
  })(),
  meterEl: $('chargeMeter'),
  power: $('powerBtn'),
  powerIcon: $('powerIcon').querySelector('use'),
  powerName: $('powerName'),
  next: $('nextCanvas'),
};

function updateHud() {
  if (game.score !== lastScore) {
    if (lastScore >= 0) {
      hud.score.classList.remove('bump');
      void hud.score.offsetWidth;
      hud.score.classList.add('bump');
    }
    hud.score.textContent = game.score.toLocaleString();
    lastScore = game.score;
  }
  const key = `${game.level}|${game.blobsLeft}|${game.charge}|${game.held}|${game.queuedSpecial}|${game.endless ? game.tideIn : ''}`;
  if (key !== lastHud) {
    lastHud = key;
    hud.level.textContent = game.endless ? ENDLESS.name : `${zoneFor(game.level).name} · ${game.level}`;
    // Levels: blobs left. Rising Tide: pairs until the next row rises.
    hud.blobs.textContent = game.endless ? game.tideIn : game.blobsLeft;
    hud.pill.classList.toggle('tide', game.endless);
    hud.pill.classList.toggle('soon', game.endless && game.tideIn <= 2);
    hud.pill.title = game.endless ? 'Pairs until the tide rises' : 'Oil blobs left';
    const filled = game.held ? CHARGE_FULL : game.charge;
    hud.meter.forEach((m, i) => m.classList.toggle('on', i < filled));
    hud.meterEl.classList.toggle('full', !!game.held);
    hud.power.disabled = !game.held;
    if (game.held) {
      hud.powerIcon.setAttribute('href', `#${POWER_INFO[game.held].icon}`);
      hud.powerName.textContent = POWER_INFO[game.held].name;
    } else {
      hud.powerName.textContent = '';
    }
  }
  const nextKey = `${game.next.join()}|${game.queuedSpecial}`;
  if (nextKey !== lastNextKey) {
    drawNext(hud.next, game.next, game.queuedSpecial);
    lastNextKey = nextKey;
  }
}

// ---- Loop -------------------------------------------------------------------

let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  tick(dt, now);
  requestAnimationFrame(frame);
}

function tick(dt, now) {
  if (!game) return;
  if (!paused) {
    if (countdown) updateCountdown(dt);
    else game.update(dt);
  }
  if (current === 'game' || current === 'settings') {
    renderer.draw(game, now, paused ? 0 : dt);
    updateHud();
  }
}

fitFrame();
requestAnimationFrame(frame);

// Dev-only: advance the loop by hand (for testing when the tab is in the background).
if (import.meta.env.DEV) window.__step = (ms) => { for (let t = 0; t < ms; t += 16) tick(16, performance.now()); };
