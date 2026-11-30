# Acceptance checks (PRD section 9)

Results from the build at the end of stage 6, 30 November 2026. Automated tests: `npm test` (33 tests at stage 6; 61 after the progression rework: 10 levels, Rising Tide, sea creatures, six power-ups).

| Check | Result | How it was checked |
| --- | --- | --- |
| Works with every slot empty (silent) and every slot filled | Pass | Every slot set to empty, a level played through with power-ups and pause: no errors, every sound reports "empty". Filled slots tested with student files throughout stages 5 and 6. |
| No audio before the first user tap | Pass | No AudioContext exists until the first tap or key press ("Tap to dive in"). |
| No console errors | Pass in Chrome | Game and Sound Lab, dev and production builds. Firefox, Safari and phones: see manual checks below. |
| 30 simultaneous blob clears do not clip or distort | Pass | Offline render through the real mixer: 30 clear events in 0.2 s over a loud music bed, with a full-scale noise file at +6 dB. Peak −0.65 dBFS, zero samples over 0 dBFS (limiter plus a soft-clip safety ceiling). |
| Music loops seamlessly given a correctly cut loop | Pass | Loops use the whole buffer sample-accurately. Base and tension stayed sample-locked for 10 minutes (62.5 loops): an inverted copy cancelled to exact silence. |
| Pause ducks music; resume restores it | Pass | Music bus ducks 6 dB while paused (also when the tab is hidden), restored on resume. |
| Colour-blind marks and reduced motion | Pass | Dot / ring / star on every pearl and blob; reduced motion removes shake, cuts particles, stills fish. |
| No network requests after first load | Pass | Production build: menus, settings and a level of play made no requests; the only origin ever contacted was the game's own. Fonts and libraries are bundled. |
| Export on one machine imports on another and plays identically | Pass | Round trip through the real Export and Import buttons: audio files byte-identical, all 32 slots' settings, mute, silent slots, adaptive settings and project name identical; an open game tab switched to the imported set live. Also covered by automated tests. |

## Project folder mode (added after stage 6)

| Check | Result | How it was checked |
| --- | --- | --- |
| Connecting an empty folder saves the set into it | Pass | Stand-in folder (the browser's private file system, same API as a real folder): `soundset.json` written. |
| Lab changes are saved to the folder | Pass | A dropped file appeared as `audio/blob_clear.wav`; its original name and mute were recorded in `soundset.json`. |
| A file saved into `audio/` under a slot's name is picked up | Pass | "DAW bounce" of `ui_pause.wav` loaded within one poll; a re-bounce over `blob_clear.wav` replaced it with the slot's settings kept; deleting a file reverted the slot. An open game tab followed every change. |
| Wrongly named files are reported and left alone | Pass | `Untitled 7.wav` listed as "not used"; never modified. |
| Wiped browser: reconnect restores everything from the folder | Pass | Reset everything (clears the browser, disconnects); folder untouched; connecting again restored files, mute and project name. |
| Connecting a folder that already has a set asks which wins | Pass | Dialog offered Cancel / Save the Lab's set / Load the folder's set. |
| Automated tests | Pass | `tests/projectFolder.test.js`: naming, replacing versions, stray/duplicate files, settle-before-read, soundset.json round trip. |

## Manual checks still to do (browsers not available to the automated tests)

Run these once on each: **Firefox**, **Safari (Mac)**, **iPhone (Safari)**, **Android (Chrome)**.

- [ ] Tap to dive in: menu music and bubbles start; no errors in the console.
- [ ] Play a level: move, rotate, drop, a chain, a power-up; win and lose screens.
- [ ] Danger: stack into the top 5 rows; the tension layer fades in and the edge glows red; clear it and the layer fades out.
- [ ] Sound Lab: drop a WAV and an MP3 onto two slots; the game tab hears them without reloading.
- [ ] Export a zip, then Import it on another device; the same set plays.
- [ ] Phones only: two-finger tap rotates anticlockwise; turning the phone sideways shows "Turn your phone upright"; on iPhone, the silent switch hint shows on the start screen.

**On a college Windows PC with Edge and OneDrive (project folders):** confirmed working by Andreas on two machines, 30 November 2026.

- [x] From the https link, Sound Lab → Connect project folder → pick a new OneDrive folder; Edge's prompt appears and the panel says "Saving here automatically".
- [x] Drop a file on a slot; it appears in the folder's `audio` subfolder in File Explorer, and OneDrive syncs it.
- [x] Export a file from your DAW into `audio` as `blob_clear.wav`; within a few seconds the Lab shows it and the game tab plays it.
- [x] Close Edge, reopen the Sound Lab: Reconnect works with one click (or the browser offers "Allow on every visit").
- [x] Log in on a different PC, connect the same OneDrive folder: the whole set loads.
