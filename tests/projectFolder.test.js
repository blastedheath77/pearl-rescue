import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ProjectFolder } from '../src/audio/projectFolder.js';
import { matchSlotFile, buildSoundsetJson } from '../src/audio/soundsetFile.js';

const manifest = JSON.parse(readFileSync(new URL('../src/audio/manifest.json', import.meta.url)));
const ids = new Set(manifest.slots.map((s) => s.id));

// ---- A tiny in-memory stand-in for FileSystemDirectoryHandle -------------------------
let clock = 1000;
class MockFile {
  constructor(name, data) {
    this.kind = 'file';
    this.name = name;
    this.set(data);
  }
  set(data) {
    this.data = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
    this.lastModified = ++clock;
  }
  async getFile() {
    const { data, lastModified } = this;
    return { lastModified, size: data.byteLength, text: async () => new TextDecoder().decode(data), arrayBuffer: async () => data.slice().buffer, type: '' };
  }
  async createWritable() {
    let buf = new Uint8Array(0);
    return {
      write: async (d) => {
        buf = typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d instanceof ArrayBuffer ? d : d.buffer ?? d);
      },
      close: async () => this.set(buf),
    };
  }
}
class MockDir {
  constructor(name) {
    this.kind = 'directory';
    this.name = name;
    this.children = new Map();
  }
  async getDirectoryHandle(name, { create } = {}) {
    if (!this.children.has(name)) {
      if (!create) throw new Error('NotFound');
      this.children.set(name, new MockDir(name));
    }
    return this.children.get(name);
  }
  async getFileHandle(name, { create } = {}) {
    if (!this.children.has(name)) {
      if (!create) throw new Error('NotFound');
      this.children.set(name, new MockFile(name, new Uint8Array(0)));
    }
    return this.children.get(name);
  }
  async removeEntry(name) {
    this.children.delete(name);
  }
  async *entries() {
    for (const e of [...this.children.entries()]) yield e;
  }
  put(name, data) {
    this.children.set(name, new MockFile(name, data));
  }
}

const bytes = (n, seed = 0) => Uint8Array.from({ length: n }, (_, i) => (i + seed) & 255);

test('slot files are recognised by name; everything else is left alone', () => {
  assert.equal(matchSlotFile('blob_clear.wav', ids), 'blob_clear');
  assert.equal(matchSlotFile('Blob_Clear.WAV', ids), 'blob_clear');
  assert.equal(matchSlotFile('blob_clear final.wav', ids), null);
  assert.equal(matchSlotFile('blob_clear.txt', ids), null);
  assert.equal(matchSlotFile('not_a_slot.wav', ids), null);
});

test('writing a slot saves audio/<slot>.<ext> and replaces other versions of that slot', async () => {
  const root = new MockDir('Pearl Rescue – Jo');
  const audio = await root.getDirectoryHandle('audio', { create: true });
  audio.put('blob_clear.mp3', bytes(10));
  audio.put('my notes.txt', 'keep me');
  const pf = new ProjectFolder(root, manifest);
  await pf.writeSlotFile('blob_clear', { name: 'Splat FINAL.WAV', data: bytes(20).buffer });
  assert.deepEqual([...audio.children.keys()].sort(), ['blob_clear.wav', 'my notes.txt']);
  assert.equal(audio.children.get('blob_clear.wav').data.byteLength, 20);
  await pf.removeSlotFiles('blob_clear');
  assert.deepEqual([...audio.children.keys()], ['my notes.txt'], 'only the slot file is removed');
});

test('list reports stray files and picks the newest of duplicates', async () => {
  const root = new MockDir('p');
  const audio = await root.getDirectoryHandle('audio', { create: true });
  audio.put('pearl_land.wav', bytes(5));
  audio.put('pearl_land.mp3', bytes(7)); // newer
  audio.put('Untitled 3.wav', bytes(3));
  audio.put('.DS_Store', bytes(1));
  const { files, stray, duplicates } = await new ProjectFolder(root, manifest).list();
  assert.equal(files.pearl_land.name, 'pearl_land.mp3');
  assert.deepEqual(duplicates, ['pearl_land']);
  assert.deepEqual(stray, ['Untitled 3.wav']);
});

test('scan picks up a new or re-bounced file once it has settled, and ignores our own writes', async () => {
  const root = new MockDir('p');
  const pf = new ProjectFolder(root, manifest);
  await pf.writeSlotFile('ui_pause', { name: 'pause.wav', data: bytes(8).buffer });
  assert.deepEqual((await pf.scan()).changed, [], 'our own write is not a change');

  const audio = await root.getDirectoryHandle('audio');
  audio.put('blob_clear.wav', bytes(100)); // the DAW bounces a new file
  assert.equal((await pf.scan()).changed.length, 0, 'first sighting: wait for it to settle');
  const second = await pf.scan();
  assert.deepEqual(second.changed.map((c) => c.id), ['blob_clear']);
  assert.deepEqual((await pf.scan()).changed, [], 'reported once');

  audio.children.get('blob_clear.wav').set(bytes(120)); // re-bounced over the top
  await pf.scan();
  assert.deepEqual((await pf.scan()).changed.map((c) => c.id), ['blob_clear']);

  await audio.removeEntry('ui_pause.wav'); // deleted in Explorer
  assert.deepEqual((await pf.scan()).removed, ['ui_pause']);
});

test('a file still being written is not read until it stops changing', async () => {
  const root = new MockDir('p');
  const pf = new ProjectFolder(root, manifest);
  const audio = await root.getDirectoryHandle('audio', { create: true });
  audio.put('music_menu.wav', bytes(1000));
  await pf.scan();
  audio.children.get('music_menu.wav').set(bytes(2000)); // still growing
  assert.equal((await pf.scan()).changed.length, 0);
  assert.equal((await pf.scan()).changed.length, 1, 'reported after it stops changing');
});

test('soundset.json round-trips through the folder', async () => {
  const root = new MockDir('p');
  const pf = new ProjectFolder(root, manifest);
  const blob = manifest.slots.find((s) => s.id === 'blob_clear').defaults;
  const { json } = buildSoundsetJson({
    manifest,
    project: 'Jo Bloggs',
    adaptive: { ...manifest.adaptiveMusic, bpm: 92 },
    slots: { blob_clear: { source: 'student', record: { name: 'splat.wav', data: bytes(4).buffer }, settings: { ...blob, muted: true } }, pearl_move: { source: 'empty' } },
  });
  await pf.writeJson(json);
  const meta = await pf.readMeta();
  assert.ok(meta.ok);
  assert.equal(meta.project, 'Jo Bloggs');
  assert.equal(meta.adaptive.bpm, 92);
  assert.equal(meta.slots.blob_clear.settings.muted, true);
  assert.equal(meta.slots.blob_clear.originalName, 'splat.wav');
  assert.equal(meta.slots.pearl_move.source, 'empty');
  assert.equal((await new ProjectFolder(new MockDir('empty'), manifest).readMeta()).ok, false, 'no soundset.json yet');
});
