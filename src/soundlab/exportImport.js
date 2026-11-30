// Zip export and import for the Sound Lab.
//
// Export: pearl-rescue-<project>.zip with audio/<slot>.<ext> (the original
// files, untouched) and soundset.json. Import: read and check a zip, decode
// every file, show what will change, and only then replace the current set.

import { buildSoundsetZip, readSoundsetZip, zipFileName } from '../audio/soundsetFile.js';
import { decodeAudio } from '../audio/decode.js';
import { replaceAll } from '../audio/storage.js';

// state: Map slotId -> { source, record? } from the Sound Lab
export async function exportSoundSet({ manifest, state, audio, adaptive, project }) {
  const slots = {};
  for (const def of manifest.slots) {
    const st = state.get(def.id);
    // A file that failed to decode is still the student's file: keep it in the export.
    const source = st.source === 'error' ? 'student' : st.source;
    slots[def.id] = { source, record: st.record, settings: audio.slots.get(def.id).settings };
  }
  const data = await buildSoundsetZip({ manifest, slots, adaptive: adaptive.settings, project });
  const name = zipFileName(project);
  download(new Blob([data], { type: 'application/zip' }), name);
  return { name, bytes: data.byteLength };
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

// Read a zip and decode every audio file in it, without changing anything.
// Returns the validated set, with { buffer, header } added to each student slot.
export async function prepareImport(file, manifest) {
  const set = await readSoundsetZip(await file.arrayBuffer(), manifest);
  if (!set.ok) return set;
  for (const def of manifest.slots) {
    const slot = set.slots[def.id];
    if (slot.source !== 'student') continue;
    try {
      const { buffer, header } = await decodeAudio(slot.record.data);
      Object.assign(slot, { buffer, header });
    } catch {
      set.problems.push(`${def.id}: ${slot.record.name} could not be decoded, so it keeps the placeholder.`);
      set.slots[def.id] = { source: 'placeholder', settings: slot.settings };
    }
  }
  return set;
}

// Write a prepared set to storage, replacing everything. Open game tabs update.
export async function commitImport(set, manifest) {
  const files = {};
  const settings = {};
  for (const def of manifest.slots) {
    const slot = set.slots[def.id];
    settings[def.id] = slot.settings;
    if (slot.source === 'student') {
      files[def.id] = { name: slot.record.name, type: slot.record.type, size: slot.record.size, data: slot.record.data, addedAt: Date.now() };
    } else if (slot.source === 'empty') {
      files[def.id] = { cleared: true };
    }
  }
  await replaceAll({ files, settings, adaptive: set.adaptive, project: set.project });
  return files;
}
