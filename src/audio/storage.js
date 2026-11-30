// Sound set storage: the student's audio files and slot settings live in this
// browser's IndexedDB (nothing is uploaded anywhere). The game and the Sound Lab
// share the same origin, so they share this storage. A BroadcastChannel tells an
// open game tab when something changed, so it can hot-swap without a reload.
//
// Keys:
//   file:<slotId>      { name, type, size, data: ArrayBuffer, addedAt }  - a student file
//                      { cleared: true }                                 - deliberately silent
//                      (no key)                                          - built-in placeholder
//   settings:<slotId>  { volumeDb, loop, pitchRandomCents, maxVoices, cooldownMs }
//   adaptive           { bpm, beatsPerBar, fadeInSec, fadeOutSec, quantiseToBar }
//   project            "project name"

import { createStore, get, set, setMany, del, entries, clear } from 'idb-keyval';

const store = createStore('pearl-rescue', 'soundset');
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pearl-rescue') : null;

export async function loadAll() {
  const out = { files: {}, settings: {}, adaptive: null, project: '' };
  try {
    for (const [key, value] of await entries(store)) {
      if (key.startsWith('file:')) out.files[key.slice(5)] = value;
      else if (key.startsWith('settings:')) out.settings[key.slice(9)] = value;
      else if (key === 'adaptive') out.adaptive = value;
      else if (key === 'project') out.project = value;
    }
  } catch (err) {
    console.warn('Sound set storage unavailable; using built-in sounds', err);
  }
  return out;
}

export const getFile = (id) => get(`file:${id}`, store);
export const getSettings = (id) => get(`settings:${id}`, store);
export const getAdaptive = () => get('adaptive', store);
export const getProject = () => get('project', store);

export async function saveFile(id, file) {
  const data = await file.arrayBuffer();
  const record = { name: file.name, type: file.type, size: file.size, data, addedAt: Date.now() };
  await set(`file:${id}`, record, store);
  broadcast({ type: 'file', id });
  return record;
}

export async function saveFileRecord(id, record) {
  await set(`file:${id}`, record, store);
  broadcast({ type: 'file', id });
}

export async function markEmpty(id) {
  await set(`file:${id}`, { cleared: true }, store);
  broadcast({ type: 'file', id });
}

export async function resetToPlaceholder(id) {
  await del(`file:${id}`, store);
  broadcast({ type: 'file', id });
}

export async function saveSettings(id, settings) {
  await set(`settings:${id}`, settings, store);
  broadcast({ type: 'settings', id });
}

export async function saveAdaptive(settings) {
  await set('adaptive', settings, store);
  broadcast({ type: 'adaptive' });
}

export async function saveProject(name) {
  await set('project', name, store);
  broadcast({ type: 'project' });
}

// Replace the whole sound set in one go (import). Open game tabs reload it once.
//   files:    { [slotId]: fileRecord | { cleared: true } }  (placeholder slots left out)
//   settings: { [slotId]: settings }
export async function replaceAll({ files = {}, settings = {}, adaptive = null, project = '' }) {
  await clear(store);
  const items = [];
  for (const [id, rec] of Object.entries(files)) items.push([`file:${id}`, rec]);
  for (const [id, s] of Object.entries(settings)) items.push([`settings:${id}`, s]);
  if (adaptive) items.push(['adaptive', adaptive]);
  items.push(['project', project]);
  await setMany(items, store);
  broadcast({ type: 'all' });
}

export async function clearAll() {
  await clear(store);
  broadcast({ type: 'all' });
}

export function broadcast(msg) {
  channel?.postMessage(msg);
}

export function onChange(fn) {
  channel?.addEventListener('message', (e) => fn(e.data));
}
