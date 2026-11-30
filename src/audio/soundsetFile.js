// The exported sound set: a zip with an audio/ folder (the student's original
// files, renamed to their slot IDs) and soundset.json (every slot's settings,
// the adaptive music settings, the project name and the export date).
//
// Pure functions (no DOM, no Web Audio), so the round trip can be tested in Node.

import JSZip from 'jszip';

export const FORMAT = 'pearl-rescue-soundset';
export const FORMAT_VERSION = 1;

const AUDIO_EXT = ['wav', 'mp3', 'ogg', 'oga', 'm4a', 'mp4', 'aac', 'flac'];

// Letters that don't decompose into a base letter plus an accent.
const TRANSLIT = { æ: 'ae', ø: 'o', œ: 'oe', ß: 'ss', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i' };

export function slugify(name) {
  const s = String(name ?? '')
    .toLowerCase()
    .replace(/[æøœßđðþłı]/g, (c) => TRANSLIT[c])
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'untitled';
}

export const zipFileName = (project) => `pearl-rescue-${slugify(project)}.zip`;

export function extOf(filename) {
  const m = /\.([a-z0-9]+)$/i.exec(filename ?? '');
  const ext = m ? m[1].toLowerCase() : '';
  return AUDIO_EXT.includes(ext) ? ext : 'wav';
}

// ---- Settings sanitising (anything read from a file is untrusted) ------------------

const clamp = (v, lo, hi, fallback) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : fallback);

export function cleanSlotSettings(raw, defaults) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    volumeDb: clamp(r.volumeDb, -24, 6, defaults.volumeDb),
    loop: typeof r.loop === 'boolean' ? r.loop : defaults.loop,
    pitchRandomCents: clamp(r.pitchRandomCents, 0, 200, defaults.pitchRandomCents),
    maxVoices: Math.round(clamp(r.maxVoices, 1, 16, defaults.maxVoices)),
    cooldownMs: clamp(r.cooldownMs, 0, 2000, defaults.cooldownMs),
    muted: typeof r.muted === 'boolean' ? r.muted : false,
  };
}

export function cleanAdaptive(raw, defaults) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    bpm: clamp(r.bpm, 40, 240, defaults.bpm),
    beatsPerBar: Math.round(clamp(r.beatsPerBar, 1, 12, defaults.beatsPerBar)),
    fadeInSec: clamp(r.fadeInSec, 0, 20, defaults.fadeInSec),
    fadeOutSec: clamp(r.fadeOutSec, 0, 20, defaults.fadeOutSec),
    quantiseToBar: typeof r.quantiseToBar === 'boolean' ? r.quantiseToBar : defaults.quantiseToBar,
  };
}

// ---- Export ------------------------------------------------------------------------------

// slots: { [slotId]: { source: 'student' | 'empty' | 'placeholder',
//                      record?: { name, type, size, data: ArrayBuffer | Uint8Array },
//                      settings } }
// Returns { json, files: [{ id, path, data }] }. Shared by the zip export and the
// project folder, which use the same layout.
export function buildSoundsetJson({ manifest, slots, adaptive, project = '', exportedAt = new Date() }) {
  const files = [];
  const json = {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    project: String(project ?? ''),
    exportedAt: exportedAt.toISOString(),
    app: { name: 'Pearl Rescue', slotCount: manifest.slots.length },
    adaptiveMusic: cleanAdaptive(adaptive, manifest.adaptiveMusic),
    slots: {},
  };
  for (const def of manifest.slots) {
    const s = slots[def.id] ?? { source: 'placeholder' };
    const entry = { tier: def.tier, source: s.source, settings: cleanSlotSettings(s.settings, def.defaults) };
    if (s.source === 'student' && s.record?.data) {
      const path = `audio/${slotFileName(def.id, s.record.name)}`;
      files.push({ id: def.id, path, data: s.record.data });
      Object.assign(entry, { file: path, originalName: s.record.name, type: s.record.type || '', size: s.record.data.byteLength ?? s.record.size });
    } else if (s.source === 'student') {
      entry.source = 'placeholder'; // nothing to save
    }
    json.slots[def.id] = entry;
  }
  return { json, files };
}

export async function buildSoundsetZip(options) {
  const zip = new JSZip();
  const { json, files } = buildSoundsetJson(options);
  for (const f of files) zip.file(f.path, f.data, { binary: true });
  zip.file('soundset.json', JSON.stringify(json, null, 2));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

// The file name a slot's audio gets in audio/: the slot ID plus the original extension.
export const slotFileName = (id, originalName) => `${id}.${extOf(originalName)}`;

// "blob_clear.wav" -> "blob_clear" if that is a slot and an audio extension; else null.
// Lets students save files straight into audio/ under a slot's name.
export function matchSlotFile(name, slotIds) {
  const m = /^([a-z0-9_]+)\.([a-z0-9]+)$/i.exec(name ?? '');
  if (!m) return null;
  const id = m[1].toLowerCase();
  return AUDIO_EXT.includes(m[2].toLowerCase()) && slotIds.has(id) ? id : null;
}

// Settings, project and adaptive music from a parsed soundset.json (folder or zip).
// Never throws; unknown or bad values fall back to the defaults.
export function readSoundsetMeta(json, manifest) {
  const ok = json?.format === FORMAT && json.formatVersion <= FORMAT_VERSION;
  const entries = ok && json.slots && typeof json.slots === 'object' ? json.slots : {};
  const slots = {};
  for (const def of manifest.slots) {
    const e = entries[def.id];
    slots[def.id] = {
      source: e?.source === 'student' || e?.source === 'empty' ? e.source : 'placeholder',
      settings: cleanSlotSettings(e?.settings, def.defaults),
      originalName: typeof e?.originalName === 'string' ? e.originalName.slice(0, 200) : null,
    };
  }
  return {
    ok,
    project: ok && typeof json.project === 'string' ? json.project.slice(0, 60) : '',
    exportedAt: ok && typeof json.exportedAt === 'string' ? json.exportedAt : null,
    adaptive: cleanAdaptive(ok ? json.adaptiveMusic : null, manifest.adaptiveMusic),
    slots,
  };
}

// ---- Import --------------------------------------------------------------------------------

// Reads and validates a sound set zip. Never throws for bad input; returns
//   { ok, errors: [..fatal], problems: [..per-slot], project, exportedAt, adaptive,
//     slots: { [id]: { source, record?, settings } } }
// Slots the file doesn't mention stay as placeholders.
export async function readSoundsetZip(data, manifest) {
  const result = { ok: false, errors: [], problems: [], project: '', exportedAt: null, adaptive: { ...manifest.adaptiveMusic }, slots: {} };
  let zip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    result.errors.push('This is not a zip file, or it is damaged.');
    return result;
  }
  // Allow the zip to have been re-zipped inside a folder.
  const jsonEntry = zip.file(/(^|\/)soundset\.json$/)[0];
  if (!jsonEntry) {
    result.errors.push('No soundset.json inside. Is this a Pearl Rescue export?');
    return result;
  }
  const root = jsonEntry.name.slice(0, jsonEntry.name.length - 'soundset.json'.length);
  let json;
  try {
    json = JSON.parse(await jsonEntry.async('string'));
  } catch {
    result.errors.push('soundset.json could not be read (it is not valid JSON).');
    return result;
  }
  if (json?.format !== FORMAT) {
    result.errors.push('soundset.json is not a Pearl Rescue sound set.');
    return result;
  }
  if (!(json.formatVersion <= FORMAT_VERSION)) {
    result.errors.push(`This sound set was made by a newer version of Pearl Rescue (format ${json.formatVersion}).`);
    return result;
  }

  result.project = typeof json.project === 'string' ? json.project.slice(0, 60) : '';
  result.exportedAt = typeof json.exportedAt === 'string' ? json.exportedAt : null;
  result.adaptive = cleanAdaptive(json.adaptiveMusic, manifest.adaptiveMusic);

  const known = new Map(manifest.slots.map((d) => [d.id, d]));
  const entries = json.slots && typeof json.slots === 'object' ? json.slots : {};
  for (const id of Object.keys(entries)) {
    if (!known.has(id)) result.problems.push(`"${id}" is not a slot in this game, so it was skipped.`);
  }

  for (const def of manifest.slots) {
    const e = entries[def.id];
    const settings = cleanSlotSettings(e?.settings, def.defaults);
    if (!e || (e.source !== 'student' && e.source !== 'empty')) {
      result.slots[def.id] = { source: 'placeholder', settings };
      continue;
    }
    if (e.source === 'empty') {
      result.slots[def.id] = { source: 'empty', settings };
      continue;
    }
    const path = typeof e.file === 'string' ? e.file : '';
    const fileEntry = path && !path.includes('..') ? zip.file(root + path) : null;
    if (!fileEntry) {
      result.problems.push(`${def.id}: its audio file (${path || 'none listed'}) is missing from the zip, so it keeps the placeholder.`);
      result.slots[def.id] = { source: 'placeholder', settings };
      continue;
    }
    const bytes = await fileEntry.async('uint8array');
    const name = typeof e.originalName === 'string' && e.originalName ? e.originalName.slice(0, 200) : path.split('/').pop();
    result.slots[def.id] = {
      source: 'student',
      settings,
      record: { name, type: typeof e.type === 'string' ? e.type : '', size: bytes.byteLength, data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) },
    };
  }
  result.ok = true;
  return result;
}
