import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { buildSoundsetZip, readSoundsetZip, zipFileName, slugify, extOf, FORMAT } from '../src/audio/soundsetFile.js';

const manifest = JSON.parse(readFileSync(new URL('../src/audio/manifest.json', import.meta.url)));
const defaults = (id) => manifest.slots.find((s) => s.id === id).defaults;
const bytes = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255).buffer;

function sampleSet() {
  return {
    music_game_base: { source: 'student', record: { name: 'Base Loop.WAV', type: 'audio/wav', data: bytes(5000, 1) }, settings: { ...defaults('music_game_base'), volumeDb: -9 } },
    blob_clear: { source: 'student', record: { name: 'splat.mp3', type: 'audio/mpeg', data: bytes(1200, 7) }, settings: { ...defaults('blob_clear'), pitchRandomCents: 120, muted: true } },
    pearl_move: { source: 'empty', settings: defaults('pearl_move') },
  };
}

test('zip name comes from the project name', () => {
  assert.equal(zipFileName('Jo Bloggs – Set 2!'), 'pearl-rescue-jo-bloggs-set-2.zip');
  assert.equal(zipFileName(''), 'pearl-rescue-untitled.zip');
  assert.equal(slugify('Ægir Øresund Straße'), 'aegir-oresund-strasse');
  assert.equal(extOf('A.WAV'), 'wav');
  assert.equal(extOf('noext'), 'wav');
});

test('export lays out audio/<slot>.<ext> and soundset.json', async () => {
  const data = await buildSoundsetZip({ manifest, slots: sampleSet(), adaptive: { ...manifest.adaptiveMusic, bpm: 120 }, project: 'Test set', exportedAt: new Date('2026-12-01T10:00:00Z') });
  const zip = await JSZip.loadAsync(data);
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort();
  assert.deepEqual(names, ['audio/blob_clear.mp3', 'audio/music_game_base.wav', 'soundset.json']);
  const json = JSON.parse(await zip.file('soundset.json').async('string'));
  assert.equal(json.format, FORMAT);
  assert.equal(json.project, 'Test set');
  assert.equal(json.exportedAt, '2026-12-01T10:00:00.000Z');
  assert.equal(Object.keys(json.slots).length, manifest.slots.length);
  assert.equal(json.slots.pearl_move.source, 'empty');
  assert.equal(json.slots.music_menu.source, 'placeholder');
  assert.equal(json.slots.blob_clear.originalName, 'splat.mp3');
  assert.equal(json.adaptiveMusic.bpm, 120);
});

test('round trip: every file is byte-identical and every setting matches', async () => {
  const set = sampleSet();
  const adaptive = { bpm: 96, beatsPerBar: 3, fadeInSec: 1.5, fadeOutSec: 4, quantiseToBar: true };
  const data = await buildSoundsetZip({ manifest, slots: set, adaptive, project: 'Round trip' });
  const back = await readSoundsetZip(data, manifest);
  assert.ok(back.ok, back.errors.join());
  assert.deepEqual(back.problems, []);
  assert.equal(back.project, 'Round trip');
  assert.deepEqual(back.adaptive, adaptive);
  for (const def of manifest.slots) {
    const want = set[def.id] ?? { source: 'placeholder', settings: def.defaults };
    const got = back.slots[def.id];
    assert.equal(got.source, want.source, def.id);
    assert.deepEqual(got.settings, { ...def.defaults, muted: false, ...want.settings }, `${def.id} settings`);
    if (want.source === 'student') {
      assert.equal(got.record.name, want.record.name);
      assert.deepEqual(new Uint8Array(got.record.data), new Uint8Array(want.record.data), `${def.id} bytes`);
    }
  }
});

test('import rejects things that are not sound sets', async () => {
  assert.equal((await readSoundsetZip(new Uint8Array([1, 2, 3]), manifest)).ok, false);
  const z = new JSZip();
  z.file('readme.txt', 'hi');
  const r = await readSoundsetZip(await z.generateAsync({ type: 'uint8array' }), manifest);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /soundset\.json/);
  const newer = new JSZip();
  newer.file('soundset.json', JSON.stringify({ format: FORMAT, formatVersion: 99, slots: {} }));
  assert.match((await readSoundsetZip(await newer.generateAsync({ type: 'uint8array' }), manifest)).errors[0], /newer version/);
});

test('import skips unknown slots and missing files, clamps bad settings, and finds a nested folder', async () => {
  const z = new JSZip();
  z.file('My Set/soundset.json', JSON.stringify({
    format: FORMAT,
    formatVersion: 1,
    project: 'Nested',
    slots: {
      blob_clear: { source: 'student', file: 'audio/blob_clear.wav', settings: { volumeDb: 99, maxVoices: -3, loop: 'yes' } },
      pearl_land: { source: 'student', file: 'audio/pearl_land.wav' },
      not_a_slot: { source: 'student', file: 'audio/x.wav' },
      evil: { source: 'student', file: '../../etc/passwd' },
    },
  }));
  z.file('My Set/audio/blob_clear.wav', new Uint8Array([9, 9, 9]));
  const r = await readSoundsetZip(await z.generateAsync({ type: 'uint8array' }), manifest);
  assert.ok(r.ok);
  assert.equal(r.slots.blob_clear.source, 'student');
  assert.deepEqual([...new Uint8Array(r.slots.blob_clear.record.data)], [9, 9, 9]);
  assert.equal(r.slots.blob_clear.settings.volumeDb, 6);
  assert.equal(r.slots.blob_clear.settings.maxVoices, 1);
  assert.equal(r.slots.blob_clear.settings.loop, false);
  assert.equal(r.slots.pearl_land.source, 'placeholder');
  assert.ok(r.problems.some((p) => p.includes('pearl_land')));
  assert.ok(r.problems.some((p) => p.includes('not_a_slot')));
  assert.ok(r.problems.some((p) => p.includes('evil')));
});
