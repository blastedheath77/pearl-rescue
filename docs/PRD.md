# Pearl Rescue - Product Requirements Document

Nov 30, 2026 · @Andreas

## 1. Overview

Pearl Rescue is a browser-based falling-block puzzle game, styled as a mobile app, whose every sound is a replaceable slot. It is built as a teaching tool for the HNC (SCQF level 7) Audio for Multimedia unit at New College Lanarkshire, as the non-linear alternative to linear sound-to-picture work.

Students play a finished game, then use a built-in **Sound Lab** page to load their own audio into 32 named sound slots (20 Core, 12 Extra), including a two-layer adaptive music system. The game itself never changes; only the audio does.

**Goals**

- A complete, polished, fun game with menu, gameplay, power-ups, pause, win and lose states.
- Every audible event routed through a named slot in a single manifest.
- A Sound Lab where non-coders can drag in audio, preview it, adjust it and hear it in game instantly.
- One adaptive music behaviour: a tension layer that fades in when the player is in danger and out when they recover.
- Runs from static files on college PCs and phones with no server, no login and no install.
- Students can export their sound set as a single zip for submission, and the lecturer can import it to mark.

**Non-goals**

- No online multiplayer, accounts, leaderboards or analytics.
- No in-browser audio editing (trimming, EQ, effects). Students do that in their DAW.
- No procedural or generative audio. All sounds are student-supplied files.
- No app store build. Browser only, though it should feel at home on a phone screen.

## 2. Theme and visual style

The player is a reef guardian clearing oil spills from a coral reef by dropping glowing dual-coloured pearl capsules onto them. It borrows the Dr. Mario structure (pills versus viruses) but must look modern, soft and fresh, never retro or pixel-art.

**Game objects**

| Dr. Mario equivalent | Pearl Rescue object | Look |
| --- | --- | --- |
| Pill capsule | Pearl pair | Two joined glossy pearls, each half one of 3 colours |
| Virus | Oil blob | Dark, slightly iridescent blob tinted with one of the 3 colours, gently wobbling, with two small eyes |
| Bottle | Reef tank | Tall rounded glass well framed by coral, kelp and light rays |
| Pill half | Loose pearl | A single pearl left behind when its partner is cleared; falls under gravity |

**Colours**: coral pink (#FF6F91), sea-glass teal (#2EC4B6) and sunlit gold (#FFC857). Each must also carry a distinct shape mark (dot, ring, star) inside the pearl for colour-blind players.

**Style rules**

- Deep ocean gradient background (navy to teal) with slow caustic light ripples and drifting bubbles.
- Pearls are glassy with a soft highlight and gentle inner glow. Rounded corners everywhere.
- Clean, bold sans-serif UI font (for example Nunito or Poppins, loaded locally, not from a CDN).
- Juice on every action: squash on landing, sparkle burst and bubbles when blobs clear, screen shake on large combos, smooth eased transitions between screens.
- Small animated fish or turtle that swims across the menu, and cheers on level complete.
- No hard black outlines, no pixel fonts, no chiptune-style visuals.

## 3. Gameplay rules

The player clears every oil blob in the tank by lining up 4 or more same-coloured pieces (pearl halves and blobs) in a row or column.

**Core rules**

1. The tank is a grid 8 columns wide by 16 rows tall. Oil blobs are placed in the lower part at level start.
2. A pearl pair spawns at the top centre and falls one row per tick. The next pair is shown in a preview bubble.
3. The player moves the pair left and right, rotates it clockwise or anticlockwise (with wall kicks), soft-drops it, or hard-drops it.
4. When the pair lands it locks after a short delay (about 0.4 s, reset by moving).
5. Any line of 4 or more same-coloured cells, horizontal or vertical, clears. Lines can mix pearls and blobs.
6. Unsupported loose pearls then fall. If they create new matches, that is a chain (combo x2, x3 and so on). Blobs never fall.
7. Level complete when no blobs remain. Game over when a new pair cannot spawn because the entry is blocked.

**Danger zone**: the top 30 percent of the tank (rows 1 to 5). When any locked piece sits in it, the game is in danger (drives adaptive music, see section 5). The tank edge glows red and pulses while in danger.

**Controls**

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Left / right arrow, A / D | Swipe or drag left / right |
| Rotate | Up arrow, X (clockwise), Z (anticlockwise) | Tap the tank |
| Soft drop | Down arrow, S | Drag down |
| Hard drop | Space | Flick down |
| Use power-up | E | Tap the power-up button |
| Pause | Esc, P | Pause button |

**Levels and speed**: 20 levels. Level 1 has 4 blobs; each level adds 4 (max 72). Speed options Slow, Medium, Fast set the starting tick; speed also rises by 5 percent every 10 pairs placed. Progress (highest level unlocked) is saved locally.

**Scoring**: 100 points per blob cleared, multiplied by the chain number, multiplied by speed (1, 1.5, 2). 10 points per pearl cleared. Bonus 500 for clearing the level.

**Power-ups**: a power-up charge meter fills as blobs are cleared (full after 6 blobs). When full, a power-up is awarded at random and shown in a button; only one can be held.

| Power-up | Effect |
| --- | --- |
| Bubble Bomb | Next pair is a single bomb pearl that clears a 3x3 area where it lands |
| Rainbow Pearl | Next pair is a wildcard pearl that matches any colour |
| Tide Freeze | Stops falling for 8 seconds while the player can still move and place |
| Current Sweep | Clears the whole bottom row |

**Combos and feedback**: chains of 2 or more show a big floating "x2" text. Clearing 3 or more blobs in one move triggers a "Great!" call-out; 5 or more triggers "Amazing!".

## 4. Screens and flow

The game renders inside a phone-shaped frame (about 390 x 844 px, rounded corners, notch, status bar) centred on a desktop page. On an actual phone the frame is dropped and the game fills the screen.

| Screen | Contents | Goes to |
| --- | --- | --- |
| Tap to start | Logo, "Tap to dive in" prompt. Required so the browser allows audio | Main menu |
| Main menu | Play, Level select, Settings, How to play, Sound Lab link. Menu music plays | Any listed |
| Level select | Grid of 20 level bubbles (locked ones dimmed), speed choice Slow / Medium / Fast | Gameplay |
| How to play | 3 short illustrated cards, swipeable | Main menu |
| Settings | Master, music and SFX volume sliders, mute, reduced motion toggle | Previous screen |
| Gameplay | Tank, next-pair preview, score, level, blobs remaining, power-up meter and button, pause button | Pause, Level complete, Game over |
| Pause | Dimmed overlay: Resume, Restart, Settings, Quit to menu. Music ducks | Gameplay or Main menu |
| Level complete | Score tally, stars (1 to 3 by score), Next level, Menu. Victory sting then menu music | Gameplay or Main menu |
| Game over | Final score, Retry, Menu. Fail sting | Gameplay or Main menu |

A 3, 2, 1 countdown plays before each level starts. A small "Sound Lab" icon is always reachable from the main menu so students can jump between editing and testing.

## 5. Audio system

All sound goes through one `AudioManager` built on the Web Audio API; game code only ever calls `audio.play('slot_id')`, never a file path.

**Mixer graph**: each slot's source feeds a per-slot gain, then a bus (Music or SFX), then the Master gain, then a light limiter (DynamicsCompressorNode) to stop clipping when many sounds stack.

**AudioManager requirements**

- Decode every slot into an AudioBuffer at load, so playback is instant with no file fetch at trigger time.
- Per-slot settings from the manifest: volume (dB, -24 to +6), loop on/off, random pitch variation (0 to 200 cents), max simultaneous voices, and cooldown in ms.
- Voice limiting: if a slot is already at max voices, stop the oldest instance first.
- Music slots loop sample-accurately using the buffer's loop points, so a correctly cut loop is seamless.
- Crossfade between music tracks (menu to game) over 1 second.
- Duck the Music bus by 6 dB while paused and while a victory or fail sting plays.
- Silent fallback: if a slot has no file, nothing plays and no error is thrown, but the Sound Lab marks it as empty.
- Resume the AudioContext on the first tap or key press.

**Adaptive music (one layer)**

- `music_game_base` and `music_game_tension` are started at exactly the same AudioContext time and loop forever, so they stay phase-locked.
- The tension layer's gain sits at 0 until danger begins.
- **Enter danger**: any locked piece reaches the danger zone (top 5 rows). Tension gain ramps to its set volume.
- **Leave danger**: the tallest piece drops below row 8 (the top half is clear). Tension gain ramps back to 0.
- The gap between the two thresholds (hysteresis) stops the layer flickering in and out.
- Fade times: 2 s in, 3 s out by default, adjustable in the Sound Lab. Fades use linear ramps on the gain AudioParam.
- Optional setting "Quantise to bar": the fade starts at the next bar line, calculated from a BPM and beats-per-bar the student enters in the Sound Lab.
- When danger begins, the one-shot `danger_warning` also plays once.
- If the tension stem is a different length from the base, the Sound Lab shows a warning, since they will drift out of sync.

## 6. Sound slot list

The game has 32 sound slots: 20 Core slots every student must fill, and 12 Extra slots for students aiming higher. This table is the single source of truth for `manifest.json` and should also be generated as the student brief.

| # | Slot ID | Tier | Bus | Plays when | Loop | Design brief |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | music\_menu | Core | Music | Main menu, level select, how to play, settings | Yes | Calm, inviting underwater theme |
| 2 | music\_game\_base | Core | Music | Gameplay, from countdown end | Yes | Steady, focused groove that does not tire over many loops |
| 3 | music\_game\_tension | Core | Music | Layered over base while in danger | Yes | Same BPM, key and length as base; adds urgency (percussion, pulses, stabs) |
| 4 | sting\_level\_complete | Core | Music | Level cleared | No | 2 to 5 s celebratory flourish |
| 5 | sting\_game\_over | Core | Music | Tank overflows | No | 2 to 5 s failure cue, disappointing but not harsh |
| 6 | ui\_button\_click | Core | SFX | Any menu button pressed | No | Soft bubbly tap, very short |
| 7 | ui\_countdown\_tick | Core | SFX | Each of 3, 2, 1 | No | Clear, rhythmic tick |
| 8 | ui\_countdown\_go | Core | SFX | "Go!" at countdown end | No | Brighter resolution of the tick |
| 9 | ui\_pause | Core | SFX | Game paused | No | Muffled, "going underwater" whoosh |
| 10 | pearl\_move | Core | SFX | Pair moves one column | No | Tiny, subtle; plays very often |
| 11 | pearl\_rotate | Core | SFX | Pair rotates | No | Small glassy swish or click |
| 12 | pearl\_hard\_drop | Core | SFX | Pair hard-dropped | No | Fast downward whoosh |
| 13 | pearl\_land | Core | SFX | Pair locks in place | No | Soft glassy thud; random pitch on |
| 14 | match\_clear | Core | SFX | Line of 4+ clears (pearls only) | No | Satisfying chime or pop |
| 15 | blob\_clear | Core | SFX | A blob is destroyed | No | Gloopy splat plus sparkle; the key reward sound |
| 16 | chain\_combo | Core | SFX | Chain x2 and above | No | Rising accent; game raises pitch 2 semitones per chain step |
| 17 | danger\_warning | Core | SFX | Danger zone entered | No | Alert that cuts through the mix without being annoying |
| 18 | powerup\_charged | Core | SFX | Power-up meter full | No | Bright "ready" shimmer |
| 19 | powerup\_bomb | Core | SFX | Bubble Bomb lands | No | Big underwater bubble burst |
| 20 | powerup\_rainbow | Core | SFX | Rainbow Pearl placed | No | Magical, multi-tonal sparkle |
| 21 | ui\_tap\_start | Extra | SFX | "Tap to dive in" pressed | No | Splash or dive-in |
| 22 | ui\_back | Extra | SFX | Back or close pressed | No | Reverse or lower version of click |
| 23 | ui\_level\_locked | Extra | SFX | Locked level tapped | No | Gentle "nope" |
| 24 | ui\_resume | Extra | SFX | Resume from pause | No | Surfacing, the opposite of pause |
| 25 | pearls\_fall | Extra | SFX | Loose pearls drop after a clear | No | Light tumbling or trickle |
| 26 | callout\_great | Extra | SFX | 3+ blobs in one move | No | Voice or musical call-out "Great!" |
| 27 | callout\_amazing | Extra | SFX | 5+ blobs in one move | No | Bigger call-out "Amazing!" |
| 28 | powerup\_freeze | Extra | SFX | Tide Freeze starts | No | Icy, time-stopping sweep |
| 29 | powerup\_sweep | Extra | SFX | Current Sweep fires | No | Rushing water across the tank |
| 30 | ambience\_reef | Extra | SFX | Under all screens, quiet | Yes | Bubbles, distant whale or creaks; sits low in the mix |
| 31 | score\_tally | Extra | SFX | Each step of score count-up | No | Quick tick or coin-like blip |
| 32 | star\_award | Extra | SFX | Each star awarded | No | Rising three-note set (game pitches it per star) |

Default cooldowns: pearl\_move 40 ms, score\_tally 30 ms, blob\_clear 30 ms (so mass clears do not phase). Default max voices: 4 for SFX, 1 for music and stings.

## 7. Sound Lab (back end)

The Sound Lab is a separate desktop-first page (`soundlab.html`) where students load, audition and tune audio for every slot, with changes heard in the game straight away.

**Layout**

- Header: project name field (student name or set name), Core progress bar ("14 / 20 Core slots filled"), Export and Import buttons, Open Game button.
- Slots grouped in collapsible sections: Music, Stings, UI, Gameplay, Power-ups, Extras.
- Filter toggle: show all, show empty only, show Core only.

**Each slot card shows**

- Slot ID, tier badge, "plays when" text and design brief from the manifest.
- Drop zone (drag and drop or click to browse). Accepts WAV, MP3, OGG, M4A, FLAC.
- Filename, duration, sample rate, channels and peak level once loaded, plus a small waveform.
- Play / stop preview, using the same AudioManager settings as the game.
- Controls: volume (dB slider), loop toggle, random pitch range, cooldown, max voices.
- Replace and Clear buttons. A "Reset to placeholder" button restores the built-in beep.
- Warnings: file over 5 MB, clip peaks at 0 dBFS, music loop that has leading or trailing silence, mono vs stereo mismatch between base and tension.

**Adaptive music test panel**

- Start / stop both stems together.
- A "Danger" toggle and a stack-height slider (0 to 100 percent) that trigger the real enter and leave logic, with a meter showing the tension gain.
- Fields for BPM, beats per bar, fade-in time, fade-out time, and the quantise-to-bar option.
- Length check: shows both stem durations and flags a mismatch.

**Event tester**

Buttons that fire game events with no gameplay: single clear, chain x2 to x5, mass clear of 8 blobs, each power-up, level complete, game over. This lets students judge stacking, phasing and loudness balance quickly.

**Storage**

- Audio files and settings are stored in the browser with IndexedDB, keyed by slot ID. Nothing is uploaded anywhere.
- The game and Sound Lab share the same origin and storage, so the game reads the latest files on load. If both are open, the game listens on a BroadcastChannel and hot-swaps changed slots without a reload.
- A clear note in the Sound Lab: "Your sounds are saved in this browser on this computer only. Export to keep a copy."

**Export and import**

- Export creates `pearl-rescue-<project-name>.zip` containing an `audio/` folder (original files renamed to slot IDs, for example `audio/blob_clear.wav`) and `soundset.json` (all slot settings, adaptive music settings, project name, export date).
- Import accepts that zip, validates it, shows which slots it will fill, and replaces the current set after confirmation.
- A lecturer can import any student's zip to play and mark their set.

## 8. Technical architecture

Build it as a static web app in plain JavaScript (ES modules) with Vite, rendering the game on an HTML Canvas, and deploy the built folder to any static host (GitHub Pages, Netlify, or the college web space).

**Stack decisions**

- Vite for dev server and build. No framework needed; a small screen-state manager is enough.
- Canvas 2D for the tank and pieces; HTML/CSS for menus and overlays so they are crisp and accessible.
- Web Audio API directly (no Howler or Tone.js) so the audio code is readable for teaching.
- IndexedDB through the small `idb-keyval` library for slot storage.
- JSZip for export and import.
- Placeholder sounds generated in code with an OfflineAudioContext (simple synth blips, a two-layer placeholder loop at 100 BPM), so the repo ships with no binary audio and every slot works on first run.
- Fonts and libraries bundled locally; no runtime CDN calls, so it works on locked-down college networks.
- Must work in current Chrome, Edge, Firefox and Safari (desktop and iOS / Android).

**Suggested file structure**

```
pearl-rescue/
  index.html            game entry
  soundlab.html         Sound Lab entry
  src/
    main.js             boot, tap-to-start, screen manager
    screens/            menu, levelSelect, howTo, settings, game, pause, results
    game/
      board.js          grid, matching, gravity, chains
      pieces.js         pearl pairs, rotation, wall kicks
      levels.js         blob layouts and speed curve
      powerups.js
      danger.js         danger zone state with hysteresis
    audio/
      AudioManager.js   buses, voices, cooldowns, crossfades, ducking
      adaptiveMusic.js  base + tension layer control
      manifest.json     all 32 slots and default settings
      placeholders.js   synthesised default sounds
      storage.js        IndexedDB read / write, BroadcastChannel
    soundlab/
      soundlab.js       slot cards, waveform, test panels
      exportImport.js   zip export and import
    render/             canvas drawing, particles, tweens
    styles/
  docs/
    SOUND_BRIEF.md      generated from manifest.json for students
  README.md             setup, deploy, how slots work
```

**Manifest entry shape**

```json
{
  "id": "blob_clear",
  "tier": "core",
  "bus": "sfx",
  "group": "Gameplay",
  "playsWhen": "A blob is destroyed",
  "brief": "Gloopy splat plus sparkle; the key reward sound",
  "defaults": { "volumeDb": 0, "loop": false, "pitchRandomCents": 50, "maxVoices": 4, "cooldownMs": 30 }
}
```

Game code must never reference audio files directly. Adding a new sound in future means adding a manifest entry and one `audio.play()` call.

## 9. Build plan and acceptance criteria

Build in 6 stages and stop for review after each one; every stage must leave the game runnable.

1. **Playable core.** Board, pearl pairs, controls (keyboard and touch), matching, gravity, chains, blobs, level win and game over. Plain shapes are fine.
   - Done when: a level can be won and lost on desktop and phone, and chains score correctly.
2. **Audio foundation.** AudioManager, manifest with all 32 slots, synthesised placeholders, every game event wired to its slot.
   - Done when: every row in section 6 makes a sound at the right moment, and a debug overlay (toggle with the backtick key) logs each slot as it fires.
3. **Adaptive music.** Base and tension layers, danger detection with hysteresis, fades, optional bar quantise, danger visuals.
   - Done when: stacking into the top 5 rows brings the layer in, clearing below row 8 takes it out, with no flicker and no drift after 10 minutes.
4. **Screens and polish.** All screens in section 4, phone frame, ocean theme, particles, tweens, power-ups, score, stars, saved progress, settings.
   - Done when: it looks like a modern mobile game, not a prototype, and runs at 60 fps on a mid-range phone.
5. **Sound Lab.** Slot cards, drag and drop, preview, settings, warnings, adaptive test panel, event tester, IndexedDB storage, live hot-swap.
   - Done when: a student can replace every slot without touching code, and the change is heard in an open game tab immediately and after a reload.
6. **Export, import and docs.** Zip export and import, generated `SOUND_BRIEF.md`, README with deploy steps.
   - Done when: a set exported on one machine imports on another and plays identically.

**Overall acceptance checks**

- [ ] Works with every slot empty (silent) and every slot filled.
- [ ] No audio plays before the first user tap, and no console errors on any browser listed.
- [ ] 30 simultaneous blob clears do not clip or distort.
- [ ] Music loops seamlessly when given a correctly cut loop.
- [ ] Pause ducks music; resume restores it.
- [ ] Colour-blind shape marks visible on all pearls and blobs; reduced motion setting removes shake and heavy particles.
- [ ] No network requests after first load.

## 10. Student deliverables and audio specs

Students submit one exported Pearl Rescue zip with all 20 Core slots filled, plus their usual supporting evidence for the unit.

**Audio file specs (shown in the Sound Lab and in SOUND\_BRIEF.md)**

| Item | Spec |
| --- | --- |
| Format | WAV 48 kHz 24-bit preferred; MP3 or OGG accepted |
| SFX length | Most under 1 s; power-ups and stings up to 5 s |
| SFX loudness | Peaks no higher than -3 dBFS; balance by ear in the game, not by meters alone |
| Music loops | Cut exactly on the bar, no silence at the start or end, 30 s to 2 min |
| Base and tension stems | Identical BPM, key, sample length and start point; bounced from the same DAW session |
| File size | Under 5 MB per slot |

**Submission contents**

- The exported zip (audio files plus `soundset.json`).
- A screen recording of 2 to 3 minutes of gameplay showing the danger layer entering and leaving, and at least two power-ups.
- Supporting evidence as required by the unit (for example a short written or recorded rationale for design choices, the adaptive music approach, and how the mix was balanced).

**Open questions for Andreas**

- Should Extra slots be required for higher grades, or purely optional?
- Will the game be hosted centrally (one link for the class) or will each student run their own copy?
