# Pearl Rescue

A browser falling-block puzzle game whose every sound is a replaceable slot. Built as a teaching tool for the HNC (SCQF level 7) Audio for Multimedia unit: students play a finished game, then use the **Sound Lab** to load their own audio into 32 named slots (20 Core, 12 Extra), including a two-layer adaptive music system.

- Runs from static files: no server, no login, no install, no network calls after the first load.
- Works on college PCs and phones (current Chrome, Edge, Firefox and Safari).
- Full spec: [docs/PRD.md](docs/PRD.md) · Student brief: [docs/SOUND_BRIEF.md](docs/SOUND_BRIEF.md) · Acceptance results: [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173 (the game) and http://localhost:5173/soundlab.html (the Sound Lab).

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on this computer |
| `npm run dev:phone` | Same, but reachable from a phone on the same Wi-Fi |
| `npm test` | Rule, audio-manifest, sound set and brief tests |
| `npm run build` | Builds the static site into `dist/` |
| `npm run preview` | Serves the built `dist/` locally to check it |
| `npm run brief` | Regenerates `docs/SOUND_BRIEF.md` from the manifest |

## Deploying

`npm run build` produces a `dist/` folder of plain files (`index.html`, `soundlab.html`, `assets/`). All paths are relative, so it works from any static host and from any subfolder. Pick one:

**College web space or a shared drive web folder.** Copy the *contents* of `dist/` into a folder on the web space, then share the link to that folder's `index.html`. Nothing else is needed.

**Netlify.** Log in at app.netlify.com, choose *Add new site → Deploy manually*, and drag the `dist/` folder onto the page. You get a link like `https://something.netlify.app`.

**GitHub Pages.**
1. Put this project in a GitHub repository.
2. In the repository, open *Settings → Pages* and set *Source* to **GitHub Actions**.
3. Push to the `main` branch. The included workflow ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) runs the tests, builds, and publishes to `https://<user>.github.io/<repo>/`.

> Opening `dist/index.html` straight from the file system (`file://`) does **not** work: browsers block the game's modules there. Use any of the hosts above, or `npm run preview`.

### One link for the class, or a copy each?

Both work; the difference is only where sounds are saved.

- **One hosted link (recommended).** Everyone uses the same URL. Each student's sounds are saved in **their own browser on the computer they used**, so nobody sees anyone else's work. Students must **export their zip** to move to another computer or submit.
- **Each student runs their own copy** (`npm run dev`). Same storage rules, but every student needs Node.js installed.

Either way, the zip export is the only thing that travels between machines.

## Classroom workflow: Windows, Edge and OneDrive

Recommended set-up for a class on Windows PCs with Microsoft Edge:

1. **One link for everyone**, hosted over **https** (GitHub Pages, Netlify, or https college web space). Project folders need https; plain `http://` won't do.
2. **Each student makes a project folder** in their OneDrive, e.g. `OneDrive › Pearl Rescue – Jo Bloggs`.
3. **First lesson:** open the Sound Lab → **Connect project folder** → choose that folder. Edge asks once to allow editing it.
4. **While working:** every file dropped into the Lab, and every setting changed, is saved into the folder automatically (`audio/<slot_id>.<ext>` + `soundset.json`, the same layout as the export zip). OneDrive syncs it like any other file.
5. **Bouncing from a DAW:** export straight into the folder's `audio` subfolder, named after the slot (e.g. `blob_clear.wav`). The Lab notices within a few seconds and the open game tab plays it. Re-bounce over the same file to update it. Files with other names are listed as "not used" and never touched.
6. **Next lesson:** open the Sound Lab. On the same machine, click **Reconnect** (one permission click). On a different machine, or if Edge's data was wiped, click **Connect project folder** and choose the same folder; everything loads from it.
7. **Submitting:** use **Export zip**, or right-click the project folder → *Send to → Compressed (zipped) folder*. Both import in the Sound Lab.

What students need to know:
- The folder is the safe copy. The browser keeps a copy too, but college PCs may clear it.
- Reset everything in the Lab never deletes or empties the folder; it only disconnects it.
- Firefox, Safari and phones can't use project folders; they use Export / Import zip instead.
- If Edge says folder access is blocked, IT may have disabled it by policy ("File System Access API"); use the zip workflow.

## How the sound system works

Every audible event goes through one `AudioManager` (Web Audio API). Game code never refers to a file; it calls `audio.play('slot_id')`.

1. **[src/audio/manifest.json](src/audio/manifest.json)** lists all 32 slots: ID, tier, bus (music or SFX), when it plays, the design brief, and default settings (volume, loop, random pitch, voices, cooldown, mute). It is the single source of truth: the Sound Lab and the student brief are generated from it.
2. **Placeholders** ([src/audio/placeholders.js](src/audio/placeholders.js)) are synthesised in code, so every slot makes a sound on first run and the project ships with no audio files.
3. **Student files** are stored in the browser's IndexedDB by the Sound Lab ([src/audio/storage.js](src/audio/storage.js)). When the game loads it applies them over the placeholders, and a `BroadcastChannel` lets an open game tab hot-swap changes live.
4. **Mixer:** each voice → slot volume → mute → Music or SFX bus → Master → limiter → safety ceiling (so stacked sounds never clip). The browser compressor's automatic make-up gain is measured and removed, so the game plays files at the level they were made. Music ducks 6 dB while paused or while a sting plays; menu and game music crossfade over 1 s.
5. **Adaptive music** ([src/audio/adaptiveMusic.js](src/audio/adaptiveMusic.js)): `music_game_base` and `music_game_tension` start at the same AudioContext time and loop together. The tension stem fades in when a piece sits in the top 5 rows and out when the top half is clear (with optional quantise-to-bar).
6. **Which slot plays for which event** lives in one place, [src/audio/gameAudio.js](src/audio/gameAudio.js), shared by the game and the Sound Lab's event tester.

### Adding a new sound

1. Add an entry to `manifest.json` (copy an existing one and change the ID, tier, group, brief and defaults).
2. Add a placeholder generator for it in `placeholders.js` (the tests insist every slot has one).
3. Call `audio.play('your_new_slot')` where it should happen (usually in `src/audio/gameAudio.js`).
4. Run `npm run brief` to update the student brief, then `npm test`.

The Sound Lab picks up the new slot automatically.

## The Sound Lab

`soundlab.html` is a desktop-first page for loading, auditioning and tuning every slot. Highlights:

- Drag and drop (or browse) WAV, MP3, OGG, M4A or FLAC onto a slot card. Each card shows the waveform, length, real sample rate and bit depth, peak level, and warnings (over 5 MB, clipping, silence at loop edges, base/tension mismatch).
- Per-slot volume, random pitch, loop, cooldown, max voices and **mute** (silent in the game without removing the file).
- **Adaptive music test**: runs both stems and the real danger logic, with fade, BPM and quantise settings and a stem length check.
- **Event tester**: fires chains, mass clears, power-ups and endings with no gameplay, with an output peak meter.
- **Export zip**: `pearl-rescue-<project-name>.zip` containing `audio/<slot_id>.<ext>` (the original files, untouched) and `soundset.json` (all settings, adaptive settings, project name, export date).
- **Import**: drop a zip anywhere on the page (or use *Import…*). It is checked and every file decoded first; a preview shows exactly what will change before anything is replaced. A lecturer can import any student's zip, press *Open game* and play their set; the game menu shows the set's name.

## Testing on a phone

The game is built for phones (portrait). To try it on one:

1. **Open it on the phone.** With a computer and phone on the same Wi-Fi, run `npm run dev:phone`. Vite prints a `Network:` address such as `http://192.168.1.20:5173/`; type that into the phone's browser. College networks often block this; if so, use a hosted copy (see *Deploying*).
2. **Turn the sound on.** On an iPhone the silent switch also mutes the game. The game shows a reminder on iPhones.
3. **Hold it upright.** In landscape the game pauses and asks you to turn the phone.
4. **Bring your sounds.** Sounds are saved per browser, per device. Export your zip on the computer and import it in the Sound Lab on the phone.

**Touch controls**

| Action | Gesture |
| --- | --- |
| Move | Drag left or right (one column per cell width) |
| Rotate clockwise | Tap the tank |
| Rotate anticlockwise | Two-finger tap |
| Soft drop | Drag down and hold |
| Hard drop | Flick down |
| Power-up | Tap the round button, bottom right |
| Pause | ❚❚ button, top left |

Keyboard: ← → or A / D move, ↑ or X rotate, Z rotates anticlockwise, ↓ or S soft drop, Space hard drop, E power-up, Esc or P pause.

## For teaching and debugging

- Press the **backtick key** (`` ` ``) in the game for the audio debug overlay: it logs every slot as it fires (with pitch, cooldown and mute), shows which slots the game has triggered this session, lets you audition any slot, and shows the tension layer level. It also has an *Unlock all levels* button.
- From the pause menu, **Sound Lab** opens the editor in its own tab; the game pauses itself while you're away and your changes are live when you come back.

## Code map

```
index.html, soundlab.html     the two pages
src/main.js                   game boot, screens, settings, HUD, game loop
src/input.js                  keyboard and touch
src/game/                     board (matching, gravity), pieces, levels, power-ups, danger
src/render/                   canvas renderer, sprites, particles, menu fish
src/audio/                    AudioManager, adaptive music, manifest, placeholders,
                              storage, decoding, sound set zip format, event mapping
src/soundlab/                 Sound Lab page, export and import
src/styles/                   game and Sound Lab styles
scripts/brief.mjs             generates docs/SOUND_BRIEF.md
tests/                        node:test suites (npm test)
```
