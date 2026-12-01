# Pearl Rescue: progression rework (parts 1–3 done)

**Status, 30 Nov 2026:** parts 1, 2 and 3 are all built and tested (61 tests, 37 slots: 20 Core, 17 Extra), awaiting Andreas's review; not yet committed. What was built matches the plan below, with these details settled:
- Creatures are freed by any clear (or crack) orthogonally touching them, or by a power-up area covering them. Rescues save the moment they happen (`progress.rescued`), so a lost level still keeps the creature.
- Rising Tide creatures: 1 in 4 tides when none is on the board; bonus points only.
- Win card shows the creature: rescued now / already safe / still trapped.
- How to play has a 4th card about creatures. Debug overlay (backtick) has *Rescue all creatures*.
- Sea Star also takes Rainbow Pearls and frees creatures in its 5x5; if it lands on the floor with no colours nearby it clears nothing.

Still open (only if asked): Reset Everything safety improvements offered earlier.

## Future ideas: testing on a phone (saved 1 Dec 2026, not started)

Today a student tests on a phone by exporting the zip, copying it to the phone (OneDrive, email, Teams) and importing it in the phone's Sound Lab. Easier routes, in order of how much they remove:

1. **Send to phone by QR code.** A "Test on phone" button uploads the sound set and shows a QR code; the phone scans it and opens the game with those sounds loaded. Removes all file handling, but needs an online storage service (GitHub Pages can't store uploads): pick a provider, set a retention time (e.g. delete after 24 h), and check with college IT / data protection, since students' work would be stored by a third party.
2. **Direct PC-to-phone transfer (WebRTC).** Pair by QR code and send the files device to device, nothing stored. Still needs a public signalling service, and college Wi-Fi often blocks peer-to-peer links. Least reliable.
3. **Smaller wins on the current route:**
   - A **Share** button in the Sound Lab (Web Share API with the zip) to send it straight to Teams, Outlook or Phone Link from the Windows share menu.
   - **Android share target:** when the game is installed as an app, it appears in the phone's Share menu, so Share → Pearl Rescue on the zip imports it. Not possible on iPhone.

Ruled out: signing in to OneDrive from the phone (needs a Microsoft app registration that college IT would have to approve).

---

Original plan:

Written 30 Nov 2026 before compacting the conversation. Part 1 is finished but **not committed or pushed** (working tree on `main`, last commit `fd603fd`). Stop for Andreas's review after each part, as with every stage so far.

## State after part 1 (done, uncommitted)

- **10 levels** (`MAX_LEVEL = 10` in `src/game/levels.js`): `ZONES` = The Shallows 1–5, Kelp Forest 6–10; `zoneFor(level)`; `ENDLESS` = Rising Tide.
- **Crusted oil** (Kelp Forest): blob cell `{ kind: 'blob', color, crust: true }`; `crustShare(level)` (0.2 → 0.5); a match cracks the shell (`blob_crack` event, 50 pts × chain × speed), a second clear removes it; power-up clears (`game.powerClear = true`) smash outright. Partition logic is in `Game.updateClearing`.
- **Rising Tide** (`new Game({ mode: 'endless' })`): `generateEndlessStart` (3 rows), `fillBottomRow`, `tideEvery(tides)` (10 → 5 pairs), `tideCrustChance`; `Game.riseTide()` at `finishMove`; overflow = lose; `game.tideIn` getter; never wins.
- **Progress** (`src/progress.js`): `loadEndlessUnlocked / saveEndlessUnlocked` (old saves with unlocked > 10 count as unlocked), `loadEndlessBest / saveEndlessBest`.
- **UI** (`src/main.js`): `startGame({ mode, level })`, `startLevel`, `startEndless`, `restartCurrent`; `setZone(id)` toggles `#app.zone-shallows|zone-kelp|zone-tide`; `showZoneBanner` (`#zoneBanner` in tank-wrap, hidden after "Go!"); level select = zone sections + `.endless-tile`; HUD label `"Kelp Forest · 6"` / `"Rising Tide"`; blob pill becomes 🌊 tide countdown (`.blob-pill.tide`, `.soon`).
- **Renderer**: `sprites.crust()` overlay, `renderer.cracked(cells)` (stone chips), `renderer.tideRose()` (`riseOffset` slide).
- **Sound slots** added (Extra, Gameplay): `blob_crack`, `tide_rises` → 33 slots (20 Core, 13 Extra). Placeholders, `gameAudio.js` DIRECT set, event-tester buttons, brief notes all done.
- Tests: 49 passing (`npm test`). Brief up to date (`npm run brief`).

## Part 2: Trapped sea creatures + menu aquarium (next)

Andreas "really likes" this. Design agreed so far: creatures are trapped in the tank; rescued creatures join the **menu aquarium** permanently. No star unlocks anywhere.

### Proposed design (confirm small details only if unclear)
- **Cell type**: `{ kind: 'creature', species }`, trapped in a bubble among the blobs. Not matchable (no `color`), never falls (like blobs), pearls rest on it. Not counted in `countBlobs()`.
- **Freeing**: a creature is freed when a clear **touches it** (orthogonally adjacent to any cleared/cracked cell) or a power-up area covers it (bomb, sweep, and later eel/puffer/sea star). Freed → removed from the board, +500 pts (× speed mult), event `creature_freed { x, y, species }`, swims up out of the tank (renderer animation), float text "Crab rescued!".
  - Implement in `Game.updateClearing` (or when building the clear list in `resolve`/power-ups): find creature cells adjacent to the clear set; free them in the same step.
- **Win condition** unchanged (all blobs cleared). Rescue is optional; the win card says either "You rescued the crab! It's joined your aquarium" or "The crab is still trapped. Replay to rescue it".
- **Levels**: one creature per level from level 2 to 10 (level 1 = learn basics). Species cycle through 5: `crab, seahorse, turtle, jellyfish, octopus` (e.g. L2 crab, L3 seahorse, L4 turtle, L5 jellyfish, L6 octopus, L7 crab, …). Put the creature in the blob region but not in the top row of it; `generateLevel` places it after the blobs (keep no-ready-made-match rules).
- **Rising Tide**: occasionally (≈1 in 4 tides) a rising row carries a creature → bonus points only (no collection), or let it count toward the aquarium if simple.
- **Progress**: `progress.js` → `rescued: { [level]: species }` (or a list); `loadRescued()`, `saveRescued(level, species)`.
- **Level select**: small creature icon on each level bubble: silhouette (not yet rescued) / coloured (rescued). Level 1 has none.
- **Menu aquarium** (`src/render/fish.js`, `createAquarium`): rescued creatures swim among the fish (each rescued individual appears, cap ~9 on screen). Different motion per species if easy: jellyfish pulse and drift upward, crab scuttles along the bottom, seahorse bobs upright, turtle glides, octopus jets.
- **Art**: one SVG per species (shaded, same style as the menu fish: countershading, highlight, eyes; not cartoon-character lookalikes; see memory note on fish/blob look). Reuse the SVG strings for the in-tank sprite by loading them as `Image` (data URL) into the sprite cache; draw inside a translucent bubble.
- **Sound slots** (Extra tier, Gameplay): `creature_freed` ("Bubble pops and a sea creature swims free"). Maybe `creature_thanks`? Keep to one slot unless Andreas asks.
- **Renderer**: creature-in-bubble sprite (gentle bob/shimmer), freed animation (pop particles + creature rising and fading).
- **Debug/dev**: "Unlock all levels" stays; maybe a dev hook to mark all creatures rescued for testing the aquarium.
- **Tests** (`tests/game.test.js`): creature not matchable/doesn't fall; freed when adjacent clear; freed by bomb/sweep; not counted as blob; one creature per level 2–10 in generation; endless creature rows if implemented.
- **Docs**: How-to card text, `scripts/brief.mjs` NOTES for `creature_freed`, `npm run brief`, README counts (slots → 34), `tests/manifest.test.js` counts.

## Part 3: New power-ups (after part 2 review)

Chosen by Andreas: **Lightning Eel, Pufferfish, Sea Star** (alongside existing Bubble Bomb, Rainbow Pearl double, Current Sweep). Not chosen: Clam Pocket, Current Surge. No time-based power-ups (Tide Freeze was removed on purpose).

- **Pieces**: single special pieces like the bomb (`createSpecial(kind)`; `pairCells` returns one cell for `bomb|eel|puffer|seastar`; `tryRotate` returns null for single specials). Queue via `game.queuedSpecial` like bomb/rainbow; `POWERUPS` gets `'eel', 'puffer', 'seastar'`; `usePowerUp` handles them as queued specials.
- **Effects on landing** (in `Game.lock`, like the bomb; all set `powerClear = true`, chain = 1, free creatures in the area):
  - **Lightning Eel**: clears the whole column it lands in (`cellsInColumn(x)` new board helper). Event `powerup_eel { x }`. Visual: lightning bolt down the column.
  - **Pufferfish**: clears its row and column (cross). Event `powerup_puffer { x, y }`. Visual: puff ring + spines.
  - **Sea Star**: clears every piece of one colour within a 5×5 area (radius 2). Colour = the piece it lands on (cell below); if wild/floor/creature, the most common colour in the area. Event `powerup_seastar { x, y, color }`. Visual: star burst.
- **Sprites**: eel (electric yellow ribbon), pufferfish (round, spiky), sea star (five-armed, not the colour-blind star mark style), for the falling piece and the Next bubble (`drawNext` special branch). Power button icons: new SVG symbols in `index.html` (`#i-eel`, `#i-puffer`, `#i-seastar`); `POWER_INFO` in `main.js`.
- **Sound slots** (Power-ups group, Extra): `powerup_eel`, `powerup_puffer`, `powerup_seastar`. Placeholders, `gameAudio.js` DIRECT, event-tester buttons, brief notes.
- **How-to card 3** and brief: list the six power-ups.
- **Tests**: each power-up's area, crust smashing, creature freeing, sea star colour choice.

## After each part
1. `npm test`, `node scripts/brief.mjs --check`, `npx vite build`.
2. Browser check in the **built-in pane** (dev server: `npm run dev:phone` runs in the user's Terminal tab on port 5173; dev hooks `window.__game`, `__step(ms)`, `__audio`, `__state`). Never write test data into Andreas's real Chrome (memory note).
3. Stop for review; offer **Commit and push** (pushing `main` deploys to https://blastedheath77.github.io/pearl-rescue/ via GitHub Actions). Part 1 is still uncommitted.
