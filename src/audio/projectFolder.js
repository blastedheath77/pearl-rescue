// A student's project folder (for example in OneDrive), using the File System
// Access API (Edge and Chrome on a computer). Same layout as the export zip:
//
//   <folder>/soundset.json          settings, adaptive music, project name
//   <folder>/audio/<slot_id>.<ext>  one audio file per filled slot
//
// The folder's audio files are the truth for which slots are filled: a file
// saved straight into audio/ under a slot's name (from a DAW, say) is used.
// Files with other names are never touched or deleted.
//
// Works on any object with the FileSystemDirectoryHandle shape, so the tests
// can use a mock folder.

import { matchSlotFile, slotFileName, readSoundsetMeta } from './soundsetFile.js';

export const folderSupported = () =>
  typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function' && window.isSecureContext;

const IGNORE = (name) => name.startsWith('.') || name.startsWith('~') || name.endsWith('.tmp');

async function collect(dir) {
  const out = [];
  for await (const [name, handle] of dir.entries()) out.push([name, handle]);
  return out;
}

export class ProjectFolder {
  constructor(handle, manifest) {
    this.handle = handle;
    this.manifest = manifest;
    this.ids = new Set(manifest.slots.map((s) => s.id));
    this.known = new Map(); // slotId -> { name, lastModified, size } as last seen or written
    this.pending = new Map(); // slotId -> { name, lastModified, size } seen once, waiting to settle
  }

  get name() {
    return this.handle.name;
  }

  // 'granted' | 'prompt' | 'denied'. request=true may show the browser prompt
  // (only allowed during a click).
  async permission(request = false) {
    if (typeof this.handle.queryPermission !== 'function') return 'granted';
    const opts = { mode: 'readwrite' };
    let p = await this.handle.queryPermission(opts);
    if (p !== 'granted' && request) p = await this.handle.requestPermission(opts);
    return p;
  }

  async audioDir(create) {
    try {
      return await this.handle.getDirectoryHandle('audio', { create });
    } catch {
      return null;
    }
  }

  // Slot files in audio/. If one slot has several (blob_clear.wav and .mp3),
  // the newest wins and the slot is listed in `duplicates`.
  async list() {
    const files = {};
    const stray = [];
    const duplicates = new Set();
    const dir = await this.audioDir(false);
    if (dir) {
      for (const [name, h] of await collect(dir)) {
        if (h.kind !== 'file' || IGNORE(name)) continue;
        const id = matchSlotFile(name, this.ids);
        if (!id) {
          stray.push(name);
          continue;
        }
        const file = await h.getFile();
        if (files[id]) {
          duplicates.add(id);
          if (file.lastModified <= files[id].lastModified) continue;
        }
        files[id] = { name, file, lastModified: file.lastModified, size: file.size };
      }
    }
    return { files, stray: stray.sort(), duplicates: [...duplicates] };
  }

  async readJson() {
    try {
      const fh = await this.handle.getFileHandle('soundset.json');
      return JSON.parse(await (await fh.getFile()).text());
    } catch {
      return null;
    }
  }

  async readMeta() {
    return readSoundsetMeta(await this.readJson(), this.manifest);
  }

  async writeJson(json) {
    const fh = await this.handle.getFileHandle('soundset.json', { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(json, null, 2));
    await w.close();
  }

  // Save a slot's audio as audio/<slot>.<ext>, removing any other version of that slot.
  async writeSlotFile(id, record) {
    const dir = await this.audioDir(true);
    const name = slotFileName(id, record.name);
    for (const [n, h] of await collect(dir)) {
      if (h.kind === 'file' && n !== name && matchSlotFile(n, this.ids) === id) await dir.removeEntry(n);
    }
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(record.data);
    await w.close();
    const f = await fh.getFile();
    this.known.set(id, { name, lastModified: f.lastModified, size: f.size });
    this.pending.delete(id);
    return name;
  }

  // Remove a slot's audio file(s) (the slot was cleared or reset).
  async removeSlotFiles(id) {
    const dir = await this.audioDir(false);
    if (dir) {
      for (const [n, h] of await collect(dir)) {
        if (h.kind === 'file' && matchSlotFile(n, this.ids) === id) await dir.removeEntry(n);
      }
    }
    this.known.delete(id);
    this.pending.delete(id);
  }

  // Treat the current listing as already seen (after loading from the folder).
  rememberListing(files) {
    this.known.clear();
    this.pending.clear();
    for (const [id, f] of Object.entries(files)) this.known.set(id, { name: f.name, lastModified: f.lastModified, size: f.size });
  }

  // What changed in audio/ since we last looked. A new or changed file is only
  // reported once it has stayed the same for two scans in a row, so a file that
  // a DAW is still writing is not read half-finished.
  async scan() {
    const { files, stray, duplicates } = await this.list();
    const changed = [];
    const removed = [];
    for (const [id, f] of Object.entries(files)) {
      const k = this.known.get(id);
      const same = (a) => a && a.name === f.name && a.lastModified === f.lastModified && a.size === f.size;
      if (same(k)) {
        this.pending.delete(id);
        continue;
      }
      if (same(this.pending.get(id))) {
        changed.push({ id, ...f });
        this.known.set(id, { name: f.name, lastModified: f.lastModified, size: f.size });
        this.pending.delete(id);
      } else {
        this.pending.set(id, { name: f.name, lastModified: f.lastModified, size: f.size });
      }
    }
    for (const id of [...this.known.keys()]) {
      if (!files[id]) {
        removed.push(id);
        this.known.delete(id);
      }
    }
    return { changed, removed, stray, duplicates };
  }
}
