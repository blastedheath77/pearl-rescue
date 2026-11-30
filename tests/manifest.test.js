import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GENERATORS } from '../src/audio/placeholders.js';
import { starsFor } from '../src/game/levels.js';

const manifest = JSON.parse(readFileSync(new URL('../src/audio/manifest.json', import.meta.url)));

test('manifest has 31 unique slots: 20 Core, 11 Extra', () => {
  const ids = manifest.slots.map((s) => s.id);
  assert.equal(ids.length, 31);
  assert.equal(new Set(ids).size, 31);
  assert.equal(manifest.slots.filter((s) => s.tier === 'core').length, 20);
  assert.equal(manifest.slots.filter((s) => s.tier === 'extra').length, 11);
});

test('every slot belongs to a real category (no "Extras" group)', () => {
  assert.deepEqual(manifest.groups, ['Music & ambience', 'Stings', 'UI', 'Gameplay', 'Power-ups']);
  for (const s of manifest.slots) assert.ok(manifest.groups.includes(s.group), `${s.id} is in ${s.group}`);
});

test('every slot has valid defaults and a placeholder', () => {
  for (const s of manifest.slots) {
    const d = s.defaults;
    assert.ok(['music', 'sfx'].includes(s.bus), s.id);
    assert.ok(d.volumeDb >= -24 && d.volumeDb <= 6, `${s.id} volume`);
    assert.ok(d.pitchRandomCents >= 0 && d.pitchRandomCents <= 200, `${s.id} pitch`);
    assert.ok(d.maxVoices >= 1, `${s.id} voices`);
    assert.equal(typeof d.loop, 'boolean');
    assert.equal(d.muted, false, `${s.id} starts unmuted`);
    assert.ok(GENERATORS[s.id], `${s.id} has no placeholder`);
  }
  assert.equal(Object.keys(GENERATORS).length, manifest.slots.length);
});

test('base and tension placeholder stems are the same length', () => {
  assert.equal(GENERATORS.music_game_base[0], GENERATORS.music_game_tension[0]);
});

test('PRD default cooldowns and voices', () => {
  const get = (id) => manifest.slots.find((s) => s.id === id).defaults;
  assert.equal(get('pearl_move').cooldownMs, 40);
  assert.equal(get('score_tally').cooldownMs, 30);
  assert.equal(get('blob_clear').cooldownMs, 30);
  for (const s of manifest.slots) assert.equal(s.defaults.maxVoices, s.bus === 'music' || s.defaults.loop ? 1 : 4, s.id);
});

test('stars rise with score', () => {
  assert.equal(starsFor(1, 'slow', 900), 1);
  assert.equal(starsFor(1, 'slow', 1150), 2);
  assert.equal(starsFor(1, 'slow', 1500), 3);
});

import { buildBrief } from '../scripts/brief.mjs';

test('docs/SOUND_BRIEF.md matches the manifest (run `npm run brief` if this fails)', () => {
  const current = readFileSync(new URL('../docs/SOUND_BRIEF.md', import.meta.url), 'utf8');
  assert.equal(current, buildBrief(manifest));
});
