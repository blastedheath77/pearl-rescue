// Sound Lab: load, audition and tune audio for every slot. Changes are saved in
// this browser (IndexedDB) and heard in an open game tab straight away.

import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import '../styles/soundlab.css';

import manifest from '../audio/manifest.json';
import { AudioManager } from '../audio/AudioManager.js';
import { AdaptiveMusic } from '../audio/adaptiveMusic.js';
import { renderPlaceholders } from '../audio/placeholders.js';
import { applyStoredSoundSet } from '../audio/soundSet.js';
import * as storage from '../audio/storage.js';
import { decodeAudio, analyse, waveformPeaks, ACCEPT, MAX_BYTES } from '../audio/decode.js';
import { playGameEvent, playEndSting, playResultsSounds } from '../audio/gameAudio.js';
import { DangerTracker } from '../game/danger.js';
import { ROWS } from '../game/board.js';
import { openOrFocus, GAME_TAB, LAB_TAB } from '../openTab.js';
import { exportSoundSet, prepareImport, commitImport } from './exportImport.js';
import { createFolderSync } from './folderSync.js';
import { announceLab } from '../labPresence.js';

// Name this tab so the game's Sound Lab buttons find it instead of opening another.
window.name = LAB_TAB;
// Tell the game to go quiet while this page is in use.
announceLab();

const $ = (id) => document.getElementById(id);
const GROUPS = manifest.groups; // category order, from the manifest
const ACCEPTED_EXT = ['wav', 'mp3', 'ogg', 'oga', 'm4a', 'mp4', 'aac', 'flac'];

const audio = new AudioManager(manifest);
const adaptive = new AdaptiveMusic(audio, manifest.adaptiveMusic);
let placeholders = {};

// Per-slot view state: { source, buffer, header, record, analysis }
const state = new Map();
const cards = new Map();
let category = 'all'; // 'all' or a group name
let status = 'any'; // 'any' | 'student' | 'placeholder' | 'unfilled'

// Status filters: which slots each one shows.
const STATUS_FILTERS = [
  { value: 'any', label: 'Any status', test: () => true },
  { value: 'student', label: 'Your files', test: (st) => st.source === 'student' },
  { value: 'placeholder', label: 'Placeholders', test: (st) => st.source === 'placeholder' || st.source === 'error' },
  { value: 'unfilled', label: 'Still to fill', test: (st) => st.source !== 'student' },
];
let folderSync = null; // project folder sync (Edge / Chrome), set up at boot

if (import.meta.env.DEV) Object.assign(window, { __audio: audio, __adaptive: adaptive, __state: state });

// Audio may only start after a user gesture.
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });

// ---- Helpers --------------------------------------------------------------------

let toastTimer = 0;
function toast(text, bad = false) {
  const t = $('toast');
  t.textContent = text;
  t.classList.toggle('bad', bad);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtSec = (s) => (s >= 10 ? `${s.toFixed(1)} s` : `${s.toFixed(2)} s`);
const fmtDb = (db) => (Number.isFinite(db) ? `${db > 0 ? '+' : db < 0 ? '−' : ''}${Math.abs(db).toFixed(1)} dB` : '−∞ dB');
const fmtRate = (r) => (r ? `${(r / 1000).toFixed(r % 1000 ? 1 : 0)} kHz` : null);
const fmtMb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;

function debounce(fn, ms) {
  let t = 0;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
const saveSettingsSoon = new Map();
function queueSettingsSave(id) {
  folderSync?.settingsChanged();
  if (!saveSettingsSoon.has(id)) saveSettingsSoon.set(id, debounce(() => storage.saveSettings(id, audio.slots.get(id).settings), 250));
  saveSettingsSoon.get(id)();
}

// ---- Warnings -------------------------------------------------------------------

function warningsFor(id) {
  const st = state.get(id);
  const def = audio.slots.get(id).def;
  const out = [];
  if (st.source === 'error') out.push(['bad', `This file could not be decoded (${esc(st.record?.name ?? '')}). Try exporting it from your DAW as WAV.`]);
  if (st.source !== 'student' || !st.analysis) return out;
  const a = st.analysis;
  const isMusicLoop = def.defaults.loop && def.bus === 'music';
  if (st.record?.size > MAX_BYTES) out.push(['warn', `File is ${fmtMb(st.record.size)}: over the 5 MB limit. Shorten it or use a compressed format.`]);
  if (a.peak >= 0.999) out.push(['bad', 'Clips: the file peaks at 0 dBFS. Leave headroom (aim for −3 dBFS peaks).']);
  else if (a.peakDb > -3 && def.bus === 'sfx') out.push(['info', `Peaks at ${fmtDb(a.peakDb)}FS, above the −3 dBFS spec.`]);
  if (isMusicLoop) {
    if (a.leadingSilence > 0.01) out.push(['warn', `Loop starts with ${fmtSec(a.leadingSilence)} of silence. It will gap every time it loops.`]);
    if (a.trailingSilence > 0.01) out.push(['warn', `Loop ends with ${fmtSec(a.trailingSilence)} of silence. It will gap every time it loops.`]);
    if (a.duration < 30 || a.duration > 120) out.push(['info', `Loop is ${fmtSec(a.duration)} long; the spec asks for 30 s to 2 min.`]);
  } else if (def.bus === 'sfx' && !def.defaults.loop && a.duration > 5) {
    out.push(['info', `${fmtSec(a.duration)} is long for a sound effect (spec: most under 1 s, up to 5 s).`]);
  }
  if (id === 'music_game_base' || id === 'music_game_tension') {
    const other = state.get(id === 'music_game_base' ? 'music_game_tension' : 'music_game_base');
    if (other?.buffer && st.buffer) {
      if (other.buffer.numberOfChannels !== st.buffer.numberOfChannels) {
        out.push(['warn', `Base and tension differ: one is mono, the other stereo. Bounce both the same way.`]);
      }
      if (Math.abs(other.buffer.duration - st.buffer.duration) > 0.001) {
        out.push(['bad', `Base and tension are different lengths (${fmtSec(state.get('music_game_base').buffer.duration)} vs ${fmtSec(state.get('music_game_tension').buffer.duration)}). They will drift out of sync.`]);
      }
    }
  }
  return out;
}

// ---- Slot cards ------------------------------------------------------------------

function buildGroups() {
  const host = $('groups');
  host.replaceChildren();
  for (const group of GROUPS) {
    const defs = manifest.slots.filter((s) => s.group === group);
    const details = document.createElement('details');
    details.className = 'group';
    details.open = true;
    details.dataset.group = group;
    details.innerHTML = `<summary><h2>${group}</h2><span class="count"></span></summary><div class="cards"></div>`;
    const grid = details.querySelector('.cards');
    for (const def of defs) {
      const card = document.createElement('article');
      card.className = 'slot';
      card.dataset.id = def.id;
      grid.appendChild(card);
      cards.set(def.id, card);
      renderCard(def.id);
    }
    host.appendChild(details);
  }
  refreshSummary();
}

function renderCard(id) {
  const card = cards.get(id);
  const slot = audio.slots.get(id);
  const def = slot.def;
  const st = state.get(id);
  const s = slot.settings;
  const statusText = { student: 'Your file', placeholder: 'Placeholder', empty: 'Empty', error: 'Placeholder' }[st.source];
  card.className = `slot ${st.source === 'error' ? 'placeholder' : st.source}${s.muted ? ' muted' : ''}`;

  let info;
  if (st.source === 'empty') info = 'Empty: this slot is silent in the game.';
  else if (st.buffer) {
    const a = st.analysis ?? analyse(st.buffer);
    const parts = [];
    if (st.source === 'student') parts.push(`<b>${esc(st.record.name)}</b>`);
    else parts.push('Built-in placeholder');
    parts.push(fmtSec(a.duration));
    const rate = fmtRate(st.header?.sampleRate ?? (st.source === 'student' ? null : st.buffer.sampleRate));
    if (rate) parts.push(rate);
    if (st.header?.bitDepth) parts.push(`${st.header.bitDepth}-bit`);
    parts.push(a.channels === 1 ? 'mono' : a.channels === 2 ? 'stereo' : `${a.channels} ch`);
    parts.push(`peak ${fmtDb(a.peakDb)}FS`);
    if (st.source === 'student' && st.header?.format) parts.push(st.header.format);
    info = parts.join(' · ');
  } else info = '';

  const warnings = warningsFor(id)
    .map(([kind, text]) => `<li class="${kind}">${kind === 'bad' ? '⛔' : kind === 'warn' ? '⚠️' : 'ℹ️'} <span>${text}</span></li>`)
    .join('');

  card.innerHTML = `
    <div class="slot-top">
      <span class="slot-id">${id}</span>
      <span class="tier ${def.tier}">${def.tier}</span>
      <span class="status ${st.source}">${statusText}</span>
      <button type="button" class="mute-btn" aria-pressed="${s.muted}" title="${s.muted ? 'Muted: silent in the game, but your file is kept. Click to unmute.' : 'Mute this slot in the game without removing the file'}">${s.muted ? '🔇 Muted' : '🔊'}</button>
    </div>
    ${s.muted ? '<p class="muted-note">Muted: this slot is silent in the game. Your file and settings are kept, and Play still lets you hear it.</p>' : ''}
    <p class="when">Plays when: ${esc(def.playsWhen)}</p>
    <p class="brief">${esc(def.brief)}</p>
    <div class="drop ${st.buffer ? 'has-audio' : ''}" tabindex="0" role="button" aria-label="Drop an audio file for ${id}, or press to browse">
      <canvas></canvas>
      <span class="drop-label">${st.source === 'student' ? 'Drop a new file to replace, or click to browse' : 'Drop audio here or click to browse<br><small>WAV, MP3, OGG, M4A, FLAC</small>'}</span>
      <i class="playhead"></i>
    </div>
    ${warnings ? `<ul class="warnings">${warnings}</ul>` : ''}
    <div class="controls">
      <label for="${id}-vol">Volume</label>
      <div class="val"><input type="range" id="${id}-vol" min="-24" max="6" step="0.5" value="${s.volumeDb}" data-k="volumeDb" /><output>${fmtDb(s.volumeDb)}</output></div>
    </div>
    <div class="slot-actions">
      <button type="button" class="btn small play" ${st.buffer ? '' : 'disabled'}>▶ Play</button>
      <button type="button" class="btn small" data-act="replace">${st.source === 'student' ? 'Replace' : 'Choose file'}</button>
      <button type="button" class="btn small" data-act="clear" ${st.source === 'empty' ? 'disabled' : ''}>Clear</button>
      <button type="button" class="btn small" data-act="reset" ${st.source === 'placeholder' ? 'disabled' : ''}>Reset to placeholder</button>
    </div>
    <details class="advanced"${openAdvanced.has(id) ? ' open' : ''}>
      <summary>File details and advanced settings <span class="changed" ${advancedChanged(id) ? '' : 'hidden'}>· changed</span></summary>
      <div class="file-info">${info}</div>
      <div class="controls">
        <label for="${id}-pitch">Random pitch</label>
        <div class="val"><input type="range" id="${id}-pitch" min="0" max="200" step="5" value="${s.pitchRandomCents}" data-k="pitchRandomCents" /><output>±${s.pitchRandomCents} c</output></div>
        <span></span>
        <div class="pair">
          <label><input type="checkbox" data-k="loop" ${s.loop ? 'checked' : ''} /> Loop</label>
          <label>Cooldown <input type="number" min="0" max="2000" step="5" value="${s.cooldownMs}" data-k="cooldownMs" /> ms</label>
          <label>Voices <input type="number" min="1" max="16" step="1" value="${s.maxVoices}" data-k="maxVoices" /></label>
        </div>
      </div>
      <button type="button" class="link" data-act="defaults" title="Put volume, pitch, loop, cooldown and voices back to the defaults">Default settings</button>
    </details>`;

  bindCard(id, card);
  requestAnimationFrame(() => drawWave(id));
  applyFilter();
}

// Which cards have their advanced section open (kept when a card re-renders).
const openAdvanced = new Set();

// True if any hidden setting differs from the slot's default, so the closed
// section can say so instead of hiding a surprise.
function advancedChanged(id) {
  const slot = audio.slots.get(id);
  const s = slot.settings;
  const d = slot.def.defaults;
  return s.pitchRandomCents !== d.pitchRandomCents || s.loop !== d.loop || s.cooldownMs !== d.cooldownMs || s.maxVoices !== d.maxVoices;
}

function bindCard(id, card) {
  const adv = card.querySelector('.advanced');
  adv.addEventListener('toggle', () => (adv.open ? openAdvanced.add(id) : openAdvanced.delete(id)));

  const drop = card.querySelector('.drop');
  drop.addEventListener('click', () => pickFile(id));
  drop.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pickFile(id)));
  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const file = e.dataTransfer?.files?.[0];
    if (file) loadFile(id, file);
  });

  card.querySelectorAll('[data-k]').forEach((input) => {
    input.addEventListener('input', () => {
      const k = input.dataset.k;
      let v;
      if (input.type === 'checkbox') v = input.checked;
      else v = Number(input.value);
      if (k === 'maxVoices') v = Math.max(1, Math.min(16, Math.round(v || 1)));
      if (k === 'cooldownMs') v = Math.max(0, Math.min(2000, v || 0));
      audio.setSettings(id, { [k]: v });
      if (id === 'music_game_tension') adaptive.refreshTensionVolume();
      const out = input.parentElement.querySelector('output');
      if (out) out.textContent = k === 'volumeDb' ? fmtDb(v) : `±${v} c`;
      card.querySelector('.advanced .changed').hidden = !advancedChanged(id);
      queueSettingsSave(id);
    });
  });

  card.querySelector('.play').addEventListener('click', () => togglePreview(id));
  card.querySelector('.mute-btn').addEventListener('click', () => {
    const muted = !audio.slots.get(id).settings.muted;
    audio.setSettings(id, { muted });
    queueSettingsSave(id);
    renderCard(id);
  });
  card.querySelector('[data-act="replace"]').addEventListener('click', () => pickFile(id));
  card.querySelector('[data-act="clear"]').addEventListener('click', () => clearSlot(id));
  card.querySelector('[data-act="reset"]').addEventListener('click', () => resetSlot(id));
  card.querySelector('[data-act="defaults"]').addEventListener('click', () => {
    audio.resetSettings(id);
    storage.saveSettings(id, audio.slots.get(id).settings);
    folderSync?.settingsChanged();
    if (id === 'music_game_tension') adaptive.refreshTensionVolume();
    renderCard(id);
  });
}

function drawWave(id) {
  const card = cards.get(id);
  const canvas = card?.querySelector('canvas');
  if (!canvas) return;
  const st = state.get(id);
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 1) return;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  if (!st.buffer) {
    ctx.strokeStyle = 'rgba(170,235,255,0.15)';
    ctx.beginPath();
    ctx.moveTo(8, mid);
    ctx.lineTo(w - 8, mid);
    ctx.stroke();
    return;
  }
  const cols = Math.floor(w);
  const peaks = waveformPeaks(st.buffer, cols);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  const col = st.source === 'student' ? ['#5fe0d3', '#2EC4B6'] : ['rgba(234,246,255,0.55)', 'rgba(234,246,255,0.3)'];
  grad.addColorStop(0, col[0]);
  grad.addColorStop(1, col[1]);
  ctx.fillStyle = grad;
  for (let x = 0; x < cols; x++) {
    const min = peaks[x * 2];
    const max = peaks[x * 2 + 1];
    const y1 = mid - max * (mid - 4);
    const y2 = mid - min * (mid - 4);
    ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
  }
  // Clip marker: 0 dBFS lines in red if the file touches them.
  if (st.analysis?.peak >= 0.999) {
    ctx.fillStyle = 'rgba(255,111,125,0.8)';
    ctx.fillRect(0, 3, w, 1);
    ctx.fillRect(0, h - 4, w, 1);
  }
}

// ---- Preview -----------------------------------------------------------------------

const previews = new Map(); // id -> { voice, raf }

function togglePreview(id) {
  audio.unlock();
  const btn = cards.get(id).querySelector('.play');
  const cur = previews.get(id);
  if (cur && !cur.voice.ended) {
    cur.voice.stop(0.05);
    return;
  }
  const voice = audio.play(id, { logAs: 'preview', ignoreMute: true }); // auditioning works even when muted
  if (!voice) return;
  btn.textContent = '■ Stop';
  btn.classList.add('playing');
  const head = cards.get(id).querySelector('.playhead');
  const dur = state.get(id).buffer.duration;
  const entry = { voice };
  previews.set(id, entry);
  const rate = voice.source.playbackRate.value;
  const tick = () => {
    if (voice.ended) return;
    const t = Math.max(0, audio.ctx.currentTime - voice.startTime) * rate;
    const pos = voice.source.loop ? (t % dur) / dur : Math.min(1, t / dur);
    head.style.display = 'block';
    head.style.left = `${pos * 100}%`;
    entry.raf = requestAnimationFrame(tick);
  };
  tick();
  const done = () => {
    cancelAnimationFrame(entry.raf);
    const card = cards.get(id);
    const b = card.querySelector('.play');
    b.textContent = '▶ Play';
    b.classList.remove('playing');
    card.querySelector('.playhead').style.display = 'none';
    if (previews.get(id) === entry) previews.delete(id);
  };
  const prev = voice.onended;
  voice.onended = () => {
    prev?.();
    done();
  };
  const origStop = voice.stop;
  voice.stop = (f) => {
    origStop(f);
    done();
  };
}

// ---- Loading, clearing, resetting ------------------------------------------------------

let pickTarget = null;
const picker = $('filePicker');
picker.accept = ACCEPT;
function pickFile(id) {
  pickTarget = id;
  picker.value = '';
  picker.click();
}
picker.addEventListener('change', () => {
  const f = picker.files?.[0];
  if (f && pickTarget) loadFile(pickTarget, f);
});

async function loadFile(id, file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'zip') return startImport(file); // a whole sound set dropped on a card
  if (!ACCEPTED_EXT.includes(ext) && !file.type.startsWith('audio/')) {
    toast(`${file.name} is not an audio file. Use WAV, MP3, OGG, M4A or FLAC.`, true);
    return;
  }
  stopPreview(id);
  try {
    const data = await file.arrayBuffer();
    const { buffer, header } = await decodeAudio(data);
    const record = { name: file.name, type: file.type, size: file.size, data, addedAt: Date.now() };
    await storage.saveFileRecord(id, record); // also tells an open game tab
    audio.setBuffer(id, buffer, 'student');
    state.set(id, { source: 'student', buffer, header, record, analysis: analyse(buffer) });
    afterSlotChange(id);
    folderSync?.slotFileChanged(id);
    toast(`${file.name} → ${id}${file.size > MAX_BYTES ? ' (over 5 MB: see the warning)' : ''}`);
  } catch (err) {
    console.warn(err);
    toast(`Could not read ${file.name}. Try exporting it from your DAW as WAV.`, true);
  }
}

async function clearSlot(id) {
  if (state.get(id).source === 'student' && !confirm(`Remove your file from ${id}? The slot will be silent in the game.`)) return;
  stopPreview(id);
  await storage.markEmpty(id);
  audio.setBuffer(id, null);
  state.set(id, { source: 'empty', buffer: null });
  afterSlotChange(id);
  folderSync?.slotFileChanged(id);
}

async function resetSlot(id) {
  if (state.get(id).source === 'student' && !confirm(`Replace your file in ${id} with the built-in placeholder?`)) return;
  stopPreview(id);
  await storage.resetToPlaceholder(id);
  const buffer = placeholders[id] ?? null;
  audio.setBuffer(id, buffer, 'placeholder');
  state.set(id, { source: 'placeholder', buffer, analysis: buffer ? analyse(buffer) : null });
  afterSlotChange(id);
  folderSync?.slotFileChanged(id);
}

function stopPreview(id) {
  const p = previews.get(id);
  if (p && !p.voice.ended) p.voice.stop(0.03);
}

function afterSlotChange(id) {
  renderCard(id);
  // Base and tension warn about each other.
  if (id === 'music_game_base') renderCard('music_game_tension');
  if (id === 'music_game_tension') renderCard('music_game_base');
  if ((id === 'music_game_base' || id === 'music_game_tension') && adaptive.playing) adaptive.restart();
  refreshSummary();
  renderLengthCheck();
}

// ---- Export and import ----------------------------------------------------------------

$('exportBtn').addEventListener('click', async () => {
  const project = $('projectName').value.trim();
  const core = manifest.slots.filter((s) => s.tier === 'core');
  const filled = core.filter((s) => state.get(s.id)?.source === 'student').length;
  // Every zip must carry a name, so submissions never collide as "untitled".
  if (!project) {
    const field = $('projectName');
    field.classList.remove('needed');
    void field.offsetWidth; // restart the shake
    field.classList.add('needed');
    field.focus();
    toast('Type your name (or your sound set\'s name) in Project name first. It names your zip.', true);
    return;
  }
  if (filled < core.length && !confirm(`Only ${filled} of ${core.length} Core slots have your own files. Export anyway?`)) return;
  try {
    const { name, bytes } = await exportSoundSet({ manifest, state, audio, adaptive, project });
    toast(`Saved ${name} (${fmtMb(bytes)}). Keep it safe: it is your whole sound set.`);
  } catch (err) {
    console.error(err);
    toast('Export failed. See the console for details.', true);
  }
});

const zipPicker = $('zipPicker');
$('importBtn').addEventListener('click', () => {
  zipPicker.value = '';
  zipPicker.click();
});
zipPicker.addEventListener('change', () => zipPicker.files?.[0] && startImport(zipPicker.files[0]));

// Drop a zip anywhere on the page (slot cards handle audio files themselves).
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  dragDepth++;
  if (!e.target.closest?.('.drop')) document.body.classList.add('drop-zip');
});
window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.toggle('drop-zip', !e.target.closest?.('.drop'));
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) document.body.classList.remove('drop-zip');
});
window.addEventListener('drop', (e) => {
  dragDepth = 0;
  document.body.classList.remove('drop-zip');
  if (e.defaultPrevented || !hasFiles(e)) return; // a slot card took it
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (!file) return;
  if (/\.zip$/i.test(file.name)) startImport(file);
  else toast('Drop audio files onto a slot card, or a Pearl Rescue zip anywhere to import it.');
});

let pendingImport = null;

async function startImport(file) {
  toast(`Reading ${file.name}…`);
  let set;
  try {
    set = await prepareImport(file, manifest);
  } catch (err) {
    console.error(err);
    set = { ok: false, errors: ['Something went wrong reading this file.'], problems: [] };
  }
  pendingImport = set.ok ? set : null;
  showImportDialog(set, file.name);
}

function showImportDialog(set, fileName) {
  const body = $('importBody');
  const actions = $('importActions');
  if (!set.ok) {
    body.innerHTML = `<h2>Can't import ${esc(fileName)}</h2>
      <ul class="errors">${set.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
    actions.innerHTML = '<button class="btn primary" value="close">Close</button>';
    $('importDialog').showModal();
    return;
  }
  const groups = { student: [], empty: [], placeholder: [] };
  for (const def of manifest.slots) groups[set.slots[def.id].source].push(def);
  const coreFilled = groups.student.filter((d) => d.tier === 'core').length;
  const when = set.exportedAt ? new Date(set.exportedAt).toLocaleString() : 'unknown date';
  const chips = (defs) => `<div class="chips">${defs.map((d) => `<span class="chip">${d.id}</span>`).join('')}</div>`;
  body.innerHTML = `
    <h2>Import “${esc(set.project || 'Untitled')}”?</h2>
    <p class="meta">${esc(fileName)} · exported ${esc(when)} · ${coreFilled} / 20 Core slots filled</p>
    <h3>Your files (${groups.student.length})</h3>
    ${groups.student.length ? `<ul>${groups.student.map((d) => `<li><code>${d.id}</code><span>${esc(set.slots[d.id].record.name)}${set.slots[d.id].settings.muted ? ' · muted' : ''}</span></li>`).join('')}</ul>` : '<p class="meta">None</p>'}
    ${groups.empty.length ? `<h3>Silent (${groups.empty.length})</h3>${chips(groups.empty)}` : ''}
    ${groups.placeholder.length ? `<h3>Built-in placeholder (${groups.placeholder.length})</h3>${chips(groups.placeholder)}` : ''}
    ${set.problems.length ? `<h3>Problems (${set.problems.length})</h3><ul class="problems">${set.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    <div class="warn-box">This replaces every sound and setting currently in this browser${folderSync?.info().status === 'connected' ? ` <b>and in your project folder “${esc(folderSync.info().name)}”</b>` : ''}. Export your own set first if you want to keep it.</div>`;
  actions.innerHTML = '<button class="btn" value="cancel">Cancel</button><button class="btn primary" value="import" id="confirmImport">Replace my sounds</button>';
  $('importDialog').showModal();
}

$('importDialog').addEventListener('close', async () => {
  if ($('importDialog').returnValue !== 'import' || !pendingImport) return;
  const set = pendingImport;
  pendingImport = null;
  try {
    await commitImport(set, manifest);
    applyImportedSet(set);
    await folderSync?.wholeSetReplaced();
    toast(`Imported “${set.project || 'Untitled'}”. An open game tab now plays this set.`);
  } catch (err) {
    console.error(err);
    toast('Import failed while saving. Nothing usable was lost from the zip; try again.', true);
  }
});

function applyImportedSet(set) {
  for (const id of previews.keys()) stopPreview(id);
  if (amPlaying()) {
    audio.setMusicHandle(null, 0.3);
    amHandle = null;
    paintAmButton();
  }
  for (const def of manifest.slots) {
    const slot = set.slots[def.id];
    audio.setSettings(def.id, slot.settings);
    if (slot.source === 'student') {
      audio.setBuffer(def.id, slot.buffer, 'student');
      state.set(def.id, { source: 'student', buffer: slot.buffer, header: slot.header, record: slot.record, analysis: analyse(slot.buffer) });
    } else if (slot.source === 'empty') {
      audio.setBuffer(def.id, null);
      state.set(def.id, { source: 'empty', buffer: null });
    } else {
      const buffer = placeholders[def.id] ?? null;
      audio.setBuffer(def.id, buffer, 'placeholder');
      state.set(def.id, { source: 'placeholder', buffer, analysis: buffer ? analyse(buffer) : null });
    }
    renderCard(def.id);
  }
  Object.assign(adaptive.settings, set.adaptive);
  paintAdaptiveFields();
  $('projectName').value = set.project;
  refreshSummary();
  renderLengthCheck();
}

$('resetAllBtn').addEventListener('click', async () => {
  if (!confirm('Reset everything? This removes all your files and settings from this browser and puts every slot back to its placeholder. Export first if you want to keep them.')) return;
  for (const id of previews.keys()) stopPreview(id);
  await storage.clearAll();
  await folderSync?.disconnect({ quiet: true }); // the folder's files are left untouched
  for (const id of audio.slots.keys()) {
    audio.resetSettings(id);
    audio.setBuffer(id, placeholders[id] ?? null, 'placeholder');
    state.set(id, { source: 'placeholder', buffer: placeholders[id], analysis: placeholders[id] ? analyse(placeholders[id]) : null });
    renderCard(id);
  }
  Object.assign(adaptive.settings, manifest.adaptiveMusic);
  paintAdaptiveFields();
  $('projectName').value = '';
  refreshSummary();
  renderLengthCheck();
  toast('Everything in the Lab is back to the built-in placeholders. Any project folder was disconnected, not emptied.');
});

// ---- Summary, filter ----------------------------------------------------------------------

function refreshSummary() {
  paintStatusCounts();
  const core = manifest.slots.filter((s) => s.tier === 'core');
  const filled = core.filter((s) => state.get(s.id)?.source === 'student').length;
  $('coreText').textContent = `${filled} / ${core.length} Core slots filled`;
  $('coreBar').style.width = `${(filled / core.length) * 100}%`;
  document.querySelector('.progress').classList.toggle('done', filled === core.length);
  document.querySelectorAll('.group').forEach((g) => {
    const defs = manifest.slots.filter((s) => s.group === g.dataset.group);
    const n = defs.filter((s) => state.get(s.id)?.source === 'student').length;
    g.querySelector('.count').textContent = `${n} / ${defs.length} with your files`;
  });
}

function applyFilter() {
  for (const [id, card] of cards) {
    const def = audio.slots.get(id).def;
    const st = state.get(id);
    const show = (category === 'all' || def.group === category) && STATUS_FILTERS.find((f) => f.value === status).test(st);
    card.classList.toggle('hidden', !show);
  }
  document.querySelectorAll('.group').forEach((g) => {
    g.classList.toggle('hidden', !g.querySelector('.slot:not(.hidden)'));
  });
  $('noMatches').hidden = !!document.querySelector('.slot:not(.hidden)');
}

// Category buttons (All, then one per group) and the "Still to fill" toggle.
(function buildFilters() {
  const host = $('categoryFilter');
  for (const value of ['all', ...GROUPS]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.category = value;
    b.setAttribute('role', 'radio');
    b.textContent = value === 'all' ? 'All' : value;
    b.addEventListener('click', () => {
      category = value;
      host.querySelectorAll('button').forEach((o) => {
        o.classList.toggle('on', o === b);
        o.setAttribute('aria-checked', String(o === b));
      });
      applyFilter();
    });
    host.appendChild(b);
  }
  host.firstChild.classList.add('on');
  host.firstChild.setAttribute('aria-checked', 'true');

  const statusHost = $('statusFilter');
  for (const f of STATUS_FILTERS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.status = f.value;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(f.value === status));
    b.classList.toggle('on', f.value === status);
    b.innerHTML = `${f.label}${f.value === 'any' ? '' : ' <span class="n"></span>'}`;
    b.addEventListener('click', () => {
      status = f.value;
      statusHost.querySelectorAll('button').forEach((o) => {
        o.classList.toggle('on', o === b);
        o.setAttribute('aria-checked', String(o === b));
      });
      applyFilter();
    });
    statusHost.appendChild(b);
  }
})();

// Counts on the status buttons, e.g. "Your files 3".
function paintStatusCounts() {
  for (const f of STATUS_FILTERS) {
    const el = document.querySelector(`#statusFilter [data-status="${f.value}"] .n`);
    if (el) el.textContent = [...state.values()].filter(f.test).length;
  }
}

// ---- Project name, open game ------------------------------------------------------------

const saveProjectSoon = debounce((v) => storage.saveProject(v), 300);
$('projectName').addEventListener('input', (e) => {
  saveProjectSoon(e.target.value.trim());
  folderSync?.settingsChanged();
  if (e.target.value.trim()) e.target.classList.remove('needed');
});
$('openGameBtn').addEventListener('click', () => openOrFocus('index.html', GAME_TAB));

// ---- Adaptive music test panel ------------------------------------------------------------

const tracker = new DangerTracker();
let amHandle = null;

function amPlaying() {
  return adaptive.playing && amHandle && !amHandle.ended;
}

function paintAmButton() {
  $('amPlay').textContent = amPlaying() ? '■ Stop stems' : '▶ Start both stems';
}

$('amPlay').addEventListener('click', () => {
  audio.unlock();
  if (amPlaying()) {
    audio.setMusicHandle(null, 0.5);
    amHandle = null;
  } else {
    amHandle = adaptive.start(0.3);
    if (tracker.inDanger) adaptive.setDanger(true);
  }
  paintAmButton();
});

// Stack height -> the row of the topmost piece -> the real danger tracker.
function applyHeight(pct) {
  $('amHeight').value = pct;
  $('amHeightOut').textContent = `${pct}%`;
  const filled = Math.round((pct / 100) * ROWS);
  const change = tracker.update(ROWS - filled);
  if (change) playGameEvent(audio, adaptive, change === 'enter' ? 'danger_enter' : 'danger_leave');
  $('amDanger').checked = tracker.inDanger;
  $('amState').textContent = tracker.inDanger ? 'DANGER' : 'Safe';
  $('amState').classList.toggle('danger', tracker.inDanger);
}
$('amHeight').addEventListener('input', (e) => {
  audio.unlock();
  applyHeight(Number(e.target.value));
});
$('amDanger').addEventListener('change', (e) => {
  audio.unlock();
  applyHeight(e.target.checked ? 80 : 25);
});

const AM_FIELDS = { amBpm: 'bpm', amBeats: 'beatsPerBar', amFadeIn: 'fadeInSec', amFadeOut: 'fadeOutSec' };
const saveAdaptiveSoon = debounce(() => {
  storage.saveAdaptive({ ...adaptive.settings });
  folderSync?.settingsChanged();
}, 250);
function paintAdaptiveFields() {
  for (const [el, k] of Object.entries(AM_FIELDS)) $(el).value = adaptive.settings[k];
  $('amQuantise').checked = !!adaptive.settings.quantiseToBar;
}
for (const [el, k] of Object.entries(AM_FIELDS)) {
  $(el).addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (!Number.isFinite(v) || v < Number(e.target.min)) return;
    adaptive.settings[k] = v;
    saveAdaptiveSoon();
  });
}
$('amQuantise').addEventListener('change', (e) => {
  adaptive.settings.quantiseToBar = e.target.checked;
  saveAdaptiveSoon();
});

function renderLengthCheck() {
  const b = state.get('music_game_base')?.buffer;
  const t = state.get('music_game_tension')?.buffer;
  const row = (label, buf) => `<div class="row"><span>${label}</span><b>${buf ? `${buf.duration.toFixed(3)} s · ${buf.numberOfChannels === 1 ? 'mono' : 'stereo'}` : 'empty'}</b></div>`;
  let verdict;
  if (!b || !t) verdict = '<span class="bad">⚠ One stem is empty, so the layer cannot be tested.</span>';
  else if (Math.abs(b.duration - t.duration) > 0.001) verdict = `<span class="bad">⛔ Lengths differ by ${Math.abs(b.duration - t.duration).toFixed(3)} s: the stems will drift apart.</span>`;
  else if (b.numberOfChannels !== t.numberOfChannels) verdict = '<span class="bad">⚠ Same length, but one is mono and one is stereo.</span>';
  else verdict = '<span class="ok">✓ Same length: the stems stay in sync.</span>';
  $('lengthCheck').innerHTML = `${row('Base stem', b)}${row('Tension stem', t)}${verdict}`;
}

// ---- Event tester -------------------------------------------------------------------------------

const fire = (name, data) => playGameEvent(audio, adaptive, name, data);
const later = (sec, fn) => setTimeout(fn, sec * 1000);

function chain(n) {
  for (let step = 1; step <= n; step++) {
    later((step - 1) * 0.45, () => {
      fire('blob_clear', { blobs: 1 });
      if (step >= 2) fire('chain_combo', { chain: step });
      if (step < n) later(0.2, () => fire('pearls_fall'));
    });
  }
}

const EVENTS = [
  ['Clears'],
  ['Pearl line clear', () => fire('match_clear')],
  ['Single blob clear', () => fire('blob_clear', { blobs: 1 })],
  ['Chain ×2', () => chain(2)],
  ['Chain ×3', () => chain(3)],
  ['Chain ×4', () => chain(4)],
  ['Chain ×5', () => chain(5)],
  ['Mass clear (8 blobs)', () => { fire('blob_clear', { blobs: 8 }); later(0.4, () => fire('callout_amazing')); }],
  ['Crusted shell cracks', () => fire('blob_crack')],
  ['Rising Tide row', () => fire('tide_rises')],
  ['Creature rescued', () => { fire('match_clear'); later(0.05, () => fire('creature_freed')); }],
  ['"Great!" (3 blobs)', () => { fire('blob_clear', { blobs: 3 }); later(0.3, () => fire('callout_great')); }],
  ['Power-ups'],
  ['Meter full', () => fire('powerup_charged')],
  ['Bubble Bomb', () => { fire('powerup_bomb'); later(0.15, () => fire('blob_clear', { blobs: 4 })); }],
  ['Rainbow Pearl', () => { fire('pearl_land', {}); fire('powerup_rainbow'); }],
  ['Current Sweep', () => { fire('powerup_sweep'); later(0.3, () => fire('blob_clear', { blobs: 5 })); }],
  ['Lightning Eel', () => { fire('powerup_eel'); later(0.15, () => fire('blob_clear', { blobs: 4 })); }],
  ['Pufferfish', () => { fire('powerup_puffer'); later(0.3, () => fire('blob_clear', { blobs: 6 })); }],
  ['Sea Star', () => { fire('powerup_seastar'); later(0.15, () => fire('blob_clear', { blobs: 3 })); }],
  ['Pieces and UI'],
  ['Move ×6 (fast)', () => { for (let i = 0; i < 6; i++) later(i * 0.05, () => fire('pearl_move')); }],
  ['Rotate', () => fire('pearl_rotate')],
  ['Hard drop + land', () => { fire('pearl_hard_drop'); later(0.12, () => fire('pearl_land', {})); }],
  ['Countdown', () => { [0, 0.6, 1.2].forEach((t) => later(t, () => audio.play('ui_countdown_tick'))); later(1.8, () => audio.play('ui_countdown_go')); }],
  ['Pause → resume', () => { audio.play('ui_pause'); audio.setDuck('pause', true); later(1.5, () => { audio.play('ui_resume'); audio.setDuck('pause', false); }); }],
  ['Danger warning', () => audio.play('danger_warning')],
  ['Endings'],
  ['Level complete', () => { playEndSting(audio, true); playResultsSounds(audio, 3, 0.7); }],
  ['Game over', () => playEndSting(audio, false)],
];

function buildEvents() {
  const host = $('events');
  for (const [label, fn] of EVENTS) {
    if (!fn) {
      const h = document.createElement('h3');
      h.textContent = label;
      host.appendChild(h);
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = label;
    b.addEventListener('click', () => {
      audio.unlock();
      fn();
    });
    host.appendChild(b);
  }
}

// ---- Meters ----------------------------------------------------------------------------

let analyser = null;
let analyserData = null;
let outPeakHold = 0;
function meters() {
  const level = adaptive.tensionLevel();
  $('amMeter').style.width = `${Math.round(level * 100)}%`;
  $('amMeterOut').textContent = `${Math.round(level * 100)}%`;
  if (audio.ctx && !analyser) {
    analyser = audio.ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyserData = new Float32Array(analyser.fftSize);
    audio.ceiling.connect(analyser); // measure what actually reaches the speakers
  }
  if (analyser) {
    analyser.getFloatTimeDomainData(analyserData);
    let peak = 0;
    for (const v of analyserData) peak = Math.max(peak, Math.abs(v));
    outPeakHold = Math.max(peak, outPeakHold * 0.95);
    const db = outPeakHold > 0 ? 20 * Math.log10(outPeakHold) : -Infinity;
    const pct = Number.isFinite(db) ? Math.max(0, Math.min(100, ((db + 48) / 48) * 100)) : 0;
    $('outMeter').style.width = `${pct}%`;
    $('outMeterOut').textContent = Number.isFinite(db) && db > -60 ? `${db.toFixed(1)}` : '–∞';
  }
  if (amHandle && amHandle.ended) {
    amHandle = null;
    paintAmButton();
  }
  requestAnimationFrame(meters);
}

// ---- Project folder (OneDrive etc.) ------------------------------------------------------

// A small choice dialog, reusing the import dialog. Resolves to the clicked value.
function choose({ title, html, buttons }) {
  return new Promise((resolve) => {
    const dialog = $('importDialog');
    pendingImport = null;
    $('importBody').innerHTML = `<h2>${esc(title)}</h2>${html}`;
    $('importActions').innerHTML = buttons
      .map((b) => `<button class="btn${b.primary ? ' primary' : ''}" value="${b.value}">${esc(b.label)}</button>`)
      .join('');
    dialog.addEventListener('close', () => resolve(dialog.returnValue || 'cancel'), { once: true });
    dialog.showModal();
  });
}

function paintFolder({ status, name, lastSaved, stray, duplicates }) {
  const body = $('folderBody');
  const note = $('storageNote');
  const saving = status === 'connected';
  note.classList.toggle('saving', saving);
  note.firstChild.textContent = saving
    ? `Saving to your project folder “${name}” as you work, and in this browser. `
    : 'Your sounds are saved in this browser on this computer only. Connect a project folder or Export a zip to keep a copy. Drop a Pearl Rescue zip anywhere on this page to import it. ';

  if (status === 'unsupported') {
    body.innerHTML = `<p class="small">Project folders need <b>Edge or Chrome on a computer</b>, with the game opened from an https link (or localhost). Here, use <b>Export zip</b> to save your work.</p>`;
    return;
  }
  if (status === 'none') {
    body.innerHTML = `
      <p class="small">Keep your sound set in a folder you own, for example in <b>OneDrive</b>. Every change is saved there automatically, and files you bounce from your DAW into its <b>audio</b> folder are picked up live.</p>
      <button type="button" class="btn primary wide" id="folderConnect">📁 Connect project folder…</button>
      <p class="small">Tip: make a new folder such as <b>OneDrive › Pearl Rescue – your name</b>.</p>`;
    $('folderConnect').addEventListener('click', () => folderSync.connect());
    return;
  }
  if (status === 'needs-permission') {
    body.innerHTML = `
      <div class="where warn"><i class="dot"></i><span>${esc(name ?? 'Project folder')}</span></div>
      <p class="small">The browser needs your permission again to save there (one click each visit).</p>
      <div class="row">
        <button type="button" class="btn primary" id="folderReconnect">Reconnect</button>
        <button type="button" class="btn ghost" id="folderForget">Use a different folder</button>
      </div>`;
    $('folderReconnect').addEventListener('click', () => folderSync.reconnect());
    $('folderForget').addEventListener('click', async () => {
      await folderSync.disconnect({ quiet: true });
      folderSync.connect();
    });
    return;
  }
  // connected
  const when = lastSaved ? lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '–';
  body.innerHTML = `
    <div class="where"><i class="dot"></i><span>${esc(name)}</span></div>
    <p class="small">Saving here automatically · last saved <b>${when}</b><br>
      Watching <b>audio/</b>: save a file named after a slot (e.g. <b>blob_clear.wav</b>) and it is used straight away.</p>
    ${stray.length ? `<p class="stray">Not used (rename to a slot ID to use them): ${stray.slice(0, 8).map(esc).join(', ')}${stray.length > 8 ? '…' : ''}</p>` : ''}
    ${duplicates.length ? `<p class="stray">More than one file for: ${duplicates.map(esc).join(', ')}. Using the newest.</p>` : ''}
    <div class="row">
      <button type="button" class="btn small" id="folderSwitch">Change folder…</button>
      <button type="button" class="btn small ghost" id="folderDisconnect">Disconnect</button>
    </div>`;
  $('folderSwitch').addEventListener('click', () => folderSync.connect());
  $('folderDisconnect').addEventListener('click', () => folderSync.disconnect());
}

function setupFolderSync() {
  folderSync = createFolderSync({
    manifest,
    audio,
    adaptive,
    state,
    getPlaceholders: () => placeholders,
    decodeAudio,
    analyse,
    storage,
    commitSet: (set) => commitImport(set, manifest),
    applySet: applyImportedSet,
    afterSlotChange,
    getProject: () => $('projectName').value.trim(),
    toast,
    choose,
    paint: paintFolder,
  });
  if (import.meta.env.DEV) window.__folderSync = folderSync;
  return folderSync.init();
}

// ---- Boot -------------------------------------------------------------------------------

async function boot() {
  placeholders = await renderPlaceholders();
  for (const [id, buffer] of Object.entries(placeholders)) audio.setBuffer(id, buffer, 'placeholder');
  const stored = await applyStoredSoundSet(audio, adaptive, placeholders);

  for (const def of manifest.slots) {
    const r = stored.results[def.id];
    if (!r || r.source === 'placeholder') state.set(def.id, { source: 'placeholder', buffer: placeholders[def.id], analysis: analyse(placeholders[def.id]) });
    else if (r.source === 'empty') state.set(def.id, { source: 'empty', buffer: null });
    else if (r.source === 'error') state.set(def.id, { source: 'error', buffer: r.buffer, record: r.record, analysis: r.buffer ? analyse(r.buffer) : null });
    else state.set(def.id, { source: 'student', buffer: r.buffer, header: r.header, record: r.record, analysis: analyse(r.buffer) });
  }

  $('projectName').value = stored.project ?? '';
  paintAdaptiveFields();
  buildGroups();
  buildEvents();
  renderLengthCheck();
  applyHeight(25);
  await setupFolderSync();
  $('loading').hidden = true;
  requestAnimationFrame(meters);
  window.addEventListener('resize', debounce(() => { for (const id of cards.keys()) drawWave(id); }, 150));
}

boot().catch((err) => {
  console.error(err);
  $('loading').textContent = 'Something went wrong loading the sounds. See the console.';
});
