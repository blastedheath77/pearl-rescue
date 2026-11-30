// Applies the stored sound set (student files, slot settings, adaptive music
// settings) to an AudioManager. Shared by the game and the Sound Lab.

import { loadAll, getFile, getSettings, getAdaptive } from './storage.js';
import { decodeAudio } from './decode.js';

// Put one stored file record into a slot.
//   no record        -> built-in placeholder
//   { cleared }      -> empty (silent)
//   file record      -> decoded student audio
// Returns { source, buffer?, header?, record?, error? }.
export async function applyFileRecord(audio, id, record, placeholders) {
  if (!record) {
    audio.setBuffer(id, placeholders[id] ?? null, 'placeholder');
    return { source: 'placeholder', buffer: placeholders[id] ?? null };
  }
  if (record.cleared) {
    audio.setBuffer(id, null);
    return { source: 'empty' };
  }
  try {
    const { buffer, header } = await decodeAudio(record.data);
    audio.setBuffer(id, buffer, 'student');
    return { source: 'student', buffer, header, record };
  } catch (error) {
    console.warn(`Could not decode the file for ${id} (${record.name}); using the placeholder`, error);
    audio.setBuffer(id, placeholders[id] ?? null, 'placeholder');
    return { source: 'error', error, record, buffer: placeholders[id] ?? null };
  }
}

export async function applyStoredSoundSet(audio, adaptive, placeholders) {
  const all = await loadAll();
  for (const [id, s] of Object.entries(all.settings)) if (audio.slots.has(id)) audio.setSettings(id, s);
  if (all.adaptive && adaptive) Object.assign(adaptive.settings, all.adaptive);
  const results = {};
  await Promise.all(
    Object.entries(all.files).map(async ([id, rec]) => {
      if (audio.slots.has(id)) results[id] = await applyFileRecord(audio, id, rec, placeholders);
    })
  );
  return { ...all, results };
}

export async function reloadFile(audio, id, placeholders) {
  return applyFileRecord(audio, id, await getFile(id), placeholders);
}

export async function reloadSettings(audio, id) {
  const slot = audio.slots.get(id);
  if (!slot) return;
  const saved = await getSettings(id);
  audio.setSettings(id, { ...slot.def.defaults, ...(saved ?? {}) });
}

export async function reloadAdaptive(adaptive, defaults) {
  const saved = await getAdaptive();
  Object.assign(adaptive.settings, defaults, saved ?? {});
}
