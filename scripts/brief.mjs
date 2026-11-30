// Generates docs/SOUND_BRIEF.md (the student brief) from src/audio/manifest.json,
// so the brief can never drift from the game.
//
//   npm run brief            write docs/SOUND_BRIEF.md
//   node scripts/brief.mjs --check   exit 1 if the file is out of date

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CHARGE_FULL } from '../src/game/game.js';


// How the game uses particular slots: things a sound designer needs to know.
const NOTES = {
  music_menu: 'Loops for as long as the menus are open. Crossfades (1 s) into the game music.',
  music_game_base: 'Starts on "Go!" and loops for the whole level. The tension stem plays on top in sync.',
  music_game_tension: 'Starts at exactly the same moment as the base and loops with it, silent until danger. Must match the base exactly: same BPM, key, sample length and start point.',
  sting_level_complete: 'The game music ducks 6 dB while it plays; the menu music follows it.',
  sting_game_over: 'The game music ducks 6 dB while it plays; the menu music follows it.',
  ui_button_click: 'Every menu button. Plays a lot, so keep it short and soft.',
  ui_countdown_tick: 'Plays three times, 0.6 s apart (one beat at 100 BPM).',
  ui_countdown_go: 'The game music starts at the same moment.',
  ui_pause: 'The music ducks 6 dB while paused.',
  pearl_move: 'Plays on every column moved, repeating fast when a key is held (at most every 40 ms).',
  pearl_land: 'Plays on every lock, so it is heard hundreds of times a session.',
  blob_clear: 'A big clear plays it up to 8 times, 45 ms apart. Keep the attack clean so the repeats rattle rather than smear.',
  match_clear: 'Lines can be horizontal, vertical or diagonal, and same-colour pieces touching the line clear with it, so this can cover quite a few pearls at once. (If any blob goes too, blob_clear plays instead.)',
  chain_combo: 'The game raises it 2 semitones per chain step: ×2 as recorded, ×3 +2, ×4 +4, ×5 +6.',
  danger_warning: 'Plays once each time danger begins, as the tension layer starts to fade in.',
  blob_crack: 'Kelp Forest levels and Rising Tide. A match only cracks the shell; the blob needs a second clear (power-ups smash it outright). Can play for several blobs at once.',
  tide_rises: 'Rising Tide only: every few pairs (getting more frequent) the whole tank is pushed up a row. A good moment to build tension.',
  powerup_charged: `Plays when the charge meter fills (after ${CHARGE_FULL} blobs, or fewer with pearl-only line clears helping).`,
  powerup_bomb: 'Followed straight away by blob_clear for whatever it destroys.',
  powerup_sweep: 'Followed straight away by blob_clear for the blobs in the bottom row.',
  powerup_eel: 'Followed straight away by blob_clear (or match_clear) for whatever was in the column.',
  powerup_puffer: 'Followed straight away by blob_clear for its row and column: often the biggest single clear in the game.',
  powerup_seastar: 'Followed straight away by blob_clear for the pieces of one colour it picks out.',
  creature_freed: 'Levels 2-10 each trap one creature (crab, seahorse, turtle, jellyfish, octopus); Rising Tide sometimes traps one too. Plays on top of the clear that freed it, so leave room in the mix.',
  ambience_reef: 'Loops quietly under every screen, all the time (SFX bus, so the SFX volume controls it).',
  score_tally: 'Plays 20 times in one second during the score count-up.',
  star_award: 'Plays once per star; the game raises it to build a rising major chord (as recorded, +4, +7 semitones).',
};

function settingsNote(d) {
  const bits = [];
  if (d.pitchRandomCents) bits.push(`random pitch ±${d.pitchRandomCents} c`);
  if (d.cooldownMs) bits.push(`cooldown ${d.cooldownMs} ms`);
  return bits.length ? ` *(Default: ${bits.join(', ')}.)*` : '';
}

const cell = (s) => String(s).replace(/\|/g, '\\|');

export function buildBrief(manifest) {
  const core = manifest.slots.filter((s) => s.tier === 'core').length;
  const extra = manifest.slots.length - core;
  const am = manifest.adaptiveMusic;
  const out = [];
  out.push('# Pearl Rescue: Sound Brief');
  out.push('');
  out.push('> Generated from `src/audio/manifest.json` by `npm run brief`. Do not edit by hand: change the manifest and run it again.');
  out.push('');
  out.push('## What you are making');
  out.push('');
  out.push('Pearl Rescue is a finished falling-block puzzle game. Every sound in it is a replaceable **slot**. Your job is to design the audio for those slots, load your files into the **Sound Lab**, and balance them by playing the game. The game itself never changes; only the audio does.');
  out.push('');
  out.push(`There are **${manifest.slots.length} slots**: **${core} Core** and **${extra} Extra**.`);
  out.push('');
  out.push(`- **Core slots (${core})** must all be filled with your own files for submission.`);
  out.push(`- **Extra slots (${extra})** are stretch goals for students aiming higher, marked *Extra* in the tables. Your lecturer will tell you how they count towards your grade.`);
  out.push('');
  out.push('Any slot can be muted in the Sound Lab without removing the file, and any slot can be cleared to silence. An empty slot simply plays nothing.');
  out.push('');
  out.push('## The slots');
  out.push('');
  let n = 1;
  for (const group of manifest.groups) {
    const defs = manifest.slots.filter((s) => s.group === group);
    if (!defs.length) continue;
    out.push(`### ${group}`);
    out.push('');
    out.push('| # | Slot | Tier | Plays when | Loop | Design brief | How the game uses it |');
    out.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const d of defs) {
      const note = (NOTES[d.id] ?? '') + settingsNote(d.defaults);
      out.push(`| ${n++} | \`${d.id}\` | ${d.tier === 'core' ? 'Core' : 'Extra'} | ${cell(d.playsWhen)} | ${d.defaults.loop ? 'Yes' : 'No'} | ${cell(d.brief)} | ${cell(note.trim()) || '–'} |`);
    }
    out.push('');
  }
  out.push('## How the adaptive music works');
  out.push('');
  out.push('During a level the game plays **two stems at once**: `music_game_base` and `music_game_tension`. They start at exactly the same moment and loop forever, so they stay locked together, but only if both files are exactly the same length.');
  out.push('');
  out.push('- The tension stem is silent until the player is **in danger**: a piece sitting in the top 5 rows of the tank (the tank edge glows red).');
  out.push(`- It then fades in (default **${am.fadeInSec} s**) and the one-shot \`danger_warning\` plays.`);
  out.push(`- When the top half of the tank is clear again, it fades out (default **${am.fadeOutSec} s**).`);
  out.push('- The gap between those two thresholds stops the layer flickering in and out.');
  out.push('- In the Sound Lab you can change the fade times, enter your BPM and beats per bar, and turn on **Quantise to bar** so fades start on the next bar line.');
  out.push('');
  out.push('Bounce both stems from the **same DAW session**, with the same start point and length. The Sound Lab warns you if they differ.');
  out.push('');
  out.push('## Audio file specs');
  out.push('');
  out.push('| Item | Spec |');
  out.push('| --- | --- |');
  out.push('| Format | WAV 48 kHz 24-bit preferred; MP3 or OGG accepted (M4A and FLAC also load) |');
  out.push('| SFX length | Most under 1 s; power-ups and stings up to 5 s |');
  out.push('| SFX loudness | Peaks no higher than −3 dBFS; balance by ear in the game, not by meters alone |');
  out.push('| Music loops | Cut exactly on the bar, no silence at the start or end, 30 s to 2 min |');
  out.push('| Base and tension stems | Identical BPM, key, sample length and start point; bounced from the same DAW session |');
  out.push('| File size | Under 5 MB per slot |');
  out.push('');
  out.push('## Using the Sound Lab');
  out.push('');
  out.push('1. Open the game and press the **wave icon** (top right of the menu), or open `soundlab.html`. You can also open it from the pause menu mid-level.');
  out.push('2. Type your **name** (or your set\'s name) in *Project name*. It names your export.');
  out.push('3. **Drag a file onto a slot card** (or click the card to browse). The card shows its length, sample rate, peak level and a waveform, plus warnings (clipping, silence at loop edges, over 5 MB, stems that don\'t match).');
  out.push('4. Press **Play** to audition it with the game\'s settings. Adjust **volume**, **random pitch**, **loop**, **cooldown** and **voices** if needed.');
  out.push('5. Use the **Adaptive music test** to hear the tension layer come in and out, and the **Event tester** to fire chains, mass clears and power-ups against the music.');
  out.push('6. Keep the game open in another tab: every change is heard there **straight away**.');
  out.push('7. **Save your work outside the browser.** In Edge or Chrome, use **Connect project folder** and pick a folder in your OneDrive (e.g. *Pearl Rescue – your name*). Everything is then saved there automatically, and you can bounce files from your DAW straight into its `audio` folder, named after the slot (e.g. `blob_clear.wav`). In other browsers, use **Export zip** at the end of every session.');
  out.push('');
  out.push('**Next session:** open the Sound Lab and click **Reconnect** (same computer) or **Connect project folder** and choose your folder again (another computer, or if the browser was cleared). Without a folder, **Import** your latest zip.');
  out.push('');
  out.push('**On a phone:** the game plays in portrait. On an iPhone, the silent switch also mutes the game. Your sounds are not on the phone until you import your zip there.');
  out.push('');
  out.push('## What to submit');
  out.push('');
  out.push(`1. **Your exported zip** (\`pearl-rescue-<your-name>.zip\`) with all ${core} Core slots filled. It contains your audio files and \`soundset.json\` (all your settings).`);
  out.push('2. **A screen recording** of 2 to 3 minutes of gameplay showing the danger layer entering and leaving, and at least two power-ups.');
  out.push('3. **Supporting evidence** as required by the unit: for example a short written or recorded rationale for your design choices, your adaptive music approach, and how you balanced the mix.');
  out.push('');
  return out.join('\n');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const manifest = JSON.parse(readFileSync(`${root}src/audio/manifest.json`, 'utf8'));
  const target = `${root}docs/SOUND_BRIEF.md`;
  const text = buildBrief(manifest);
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(target, 'utf8');
    } catch {
      /* missing */
    }
    if (current !== text) {
      console.error('docs/SOUND_BRIEF.md is out of date. Run: npm run brief');
      process.exit(1);
    }
    console.log('docs/SOUND_BRIEF.md is up to date.');
  } else {
    writeFileSync(target, text);
    console.log(`Wrote ${target}`);
  }
}
