# Pearl Rescue: Sound Brief

> Generated from `src/audio/manifest.json` by `npm run brief`. Do not edit by hand: change the manifest and run it again.

## What you are making

Pearl Rescue is a finished falling-block puzzle game. Every sound in it is a replaceable **slot**. Your job is to design the audio for those slots, load your files into the **Sound Lab**, and balance them by playing the game. The game itself never changes; only the audio does.

There are **37 slots**: **20 Core** and **17 Extra**.

- **Core slots (20)** must all be filled with your own files for submission.
- **Extra slots (17)** are stretch goals for students aiming higher, marked *Extra* in the tables. Your lecturer will tell you how they count towards your grade.

Any slot can be muted in the Sound Lab without removing the file, and any slot can be cleared to silence. An empty slot simply plays nothing.

## The slots

### Music & ambience

| # | Slot | Tier | Plays when | Loop | Design brief | How the game uses it |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `music_menu` | Core | Main menu, level select, how to play, settings | Yes | Calm, inviting underwater theme | Loops for as long as the menus are open. Crossfades (1 s) into the game music. |
| 2 | `music_game_base` | Core | Gameplay, from countdown end | Yes | Steady, focused groove that does not tire over many loops | Starts on "Go!" and loops for the whole level. The tension stem plays on top in sync. |
| 3 | `music_game_tension` | Core | Layered over base while in danger | Yes | Same BPM, key and length as base; adds urgency (percussion, pulses, stabs) | Starts at exactly the same moment as the base and loops with it, silent until danger. Must match the base exactly: same BPM, key, sample length and start point. |
| 4 | `ambience_reef` | Extra | Under all screens, quiet | Yes | Bubbles, distant whale or creaks; sits low in the mix | Loops quietly under every screen, all the time (SFX bus, so the SFX volume controls it). |

### Stings

| # | Slot | Tier | Plays when | Loop | Design brief | How the game uses it |
| --- | --- | --- | --- | --- | --- | --- |
| 5 | `sting_level_complete` | Core | Level cleared | No | 2 to 5 s celebratory flourish | The game music ducks 6 dB while it plays; the menu music follows it. |
| 6 | `sting_game_over` | Core | Tank overflows | No | 2 to 5 s failure cue, disappointing but not harsh | The game music ducks 6 dB while it plays; the menu music follows it. |

### UI

| # | Slot | Tier | Plays when | Loop | Design brief | How the game uses it |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | `ui_button_click` | Core | Any menu button pressed | No | Soft bubbly tap, very short | Every menu button. Plays a lot, so keep it short and soft. *(Default: random pitch ±50 c.)* |
| 8 | `ui_countdown_tick` | Core | Each of 3, 2, 1 | No | Clear, rhythmic tick | Plays three times, 0.6 s apart (one beat at 100 BPM). |
| 9 | `ui_countdown_go` | Core | "Go!" at countdown end | No | Brighter resolution of the tick | The game music starts at the same moment. |
| 10 | `ui_pause` | Core | Game paused | No | Muffled, "going underwater" whoosh | The music ducks 6 dB while paused. |
| 11 | `ui_tap_start` | Extra | "Tap to dive in" pressed | No | Splash or dive-in | – |
| 12 | `ui_back` | Extra | Back or close pressed | No | Reverse or lower version of click | *(Default: random pitch ±50 c.)* |
| 13 | `ui_level_locked` | Extra | Locked level tapped | No | Gentle "nope" | – |
| 14 | `ui_resume` | Extra | Resume from pause | No | Surfacing, the opposite of pause | – |
| 15 | `score_tally` | Extra | Each step of score count-up | No | Quick tick or coin-like blip | Plays 20 times in one second during the score count-up. *(Default: cooldown 30 ms.)* |
| 16 | `star_award` | Extra | Each star awarded | No | Rising three-note set (game pitches it per star) | Plays once per star; the game raises it to build a rising major chord (as recorded, +4, +7 semitones). |

### Gameplay

| # | Slot | Tier | Plays when | Loop | Design brief | How the game uses it |
| --- | --- | --- | --- | --- | --- | --- |
| 17 | `pearl_move` | Core | Pair moves one column | No | Tiny, subtle; plays very often | Plays on every column moved, repeating fast when a key is held (at most every 40 ms). *(Default: random pitch ±30 c, cooldown 40 ms.)* |
| 18 | `pearl_rotate` | Core | Pair rotates | No | Small glassy swish or click | *(Default: random pitch ±50 c.)* |
| 19 | `pearl_hard_drop` | Core | Pair hard-dropped | No | Fast downward whoosh | – |
| 20 | `pearl_land` | Core | Pair locks in place | No | Soft glassy thud; random pitch on | Plays on every lock, so it is heard hundreds of times a session. *(Default: random pitch ±100 c.)* |
| 21 | `match_clear` | Core | Line of 4+ clears (pearls only) | No | Satisfying chime or pop | Lines can be horizontal, vertical or diagonal, and same-colour pieces touching the line clear with it, so this can cover quite a few pearls at once. (If any blob goes too, blob_clear plays instead.) |
| 22 | `blob_clear` | Core | A blob is destroyed | No | Gloopy splat plus sparkle; the key reward sound | A big clear plays it up to 8 times, 45 ms apart. Keep the attack clean so the repeats rattle rather than smear. *(Default: random pitch ±50 c, cooldown 30 ms.)* |
| 23 | `chain_combo` | Core | Chain x2 and above | No | Rising accent; game raises pitch 2 semitones per chain step | The game raises it 2 semitones per chain step: ×2 as recorded, ×3 +2, ×4 +4, ×5 +6. |
| 24 | `danger_warning` | Core | Danger zone entered | No | Alert that cuts through the mix without being annoying | Plays once each time danger begins, as the tension layer starts to fade in. |
| 25 | `pearls_fall` | Extra | Loose pearls drop after a clear | No | Light tumbling or trickle | *(Default: random pitch ±50 c.)* |
| 26 | `callout_great` | Extra | 3+ blobs in one move | No | Voice or musical call-out "Great!" | – |
| 27 | `callout_amazing` | Extra | 5+ blobs in one move | No | Bigger call-out "Amazing!" | – |
| 28 | `blob_crack` | Extra | A crusted oil blob's shell cracks (Kelp Forest) | No | Brittle, crunchy crack: the shell breaks but the oil is still there | Kelp Forest levels and Rising Tide. A match only cracks the shell; the blob needs a second clear (power-ups smash it outright). Can play for several blobs at once. *(Default: random pitch ±80 c, cooldown 30 ms.)* |
| 29 | `tide_rises` | Extra | Rising Tide: a new row of oil pushes up from the bottom | No | Heavy, rumbling surge from below; should feel like pressure building | Rising Tide only: every few pairs (getting more frequent) the whole tank is pushed up a row. A good moment to build tension. |
| 30 | `creature_freed` | Extra | A trapped sea creature's bubble pops and it swims free | No | Joyful pop and a bright, rising flourish: a small reward moment that cuts through the clear sounds | Levels 2-10 each trap one creature (crab, seahorse, turtle, jellyfish, octopus); Rising Tide sometimes traps one too. Plays on top of the clear that freed it, so leave room in the mix. |

### Power-ups

| # | Slot | Tier | Plays when | Loop | Design brief | How the game uses it |
| --- | --- | --- | --- | --- | --- | --- |
| 31 | `powerup_charged` | Core | Power-up meter full | No | Bright "ready" shimmer | Plays when the charge meter fills (after 4 blobs, or fewer with pearl-only line clears helping). |
| 32 | `powerup_bomb` | Core | Bubble Bomb lands | No | Big underwater bubble burst | Followed straight away by blob_clear for whatever it destroys. |
| 33 | `powerup_rainbow` | Core | Rainbow Pearl placed | No | Magical, multi-tonal sparkle | – |
| 34 | `powerup_sweep` | Extra | Current Sweep fires | No | Rushing water across the tank | Followed straight away by blob_clear for the blobs in the bottom row. |
| 35 | `powerup_eel` | Extra | Lightning Eel lands and zaps its whole column | No | Electric crackle and zap, fast and bright; a vertical strike | Followed straight away by blob_clear (or match_clear) for whatever was in the column. |
| 36 | `powerup_puffer` | Extra | Pufferfish lands, puffs up and bursts across its row and column | No | Quick inflate then a spiky pop/burst | Followed straight away by blob_clear for its row and column: often the biggest single clear in the game. |
| 37 | `powerup_seastar` | Extra | Sea Star lands and clears one colour around it | No | Sparkling, magical shimmer: precise rather than explosive | Followed straight away by blob_clear for the pieces of one colour it picks out. |

## How the adaptive music works

During a level the game plays **two stems at once**: `music_game_base` and `music_game_tension`. They start at exactly the same moment and loop forever, so they stay locked together, but only if both files are exactly the same length.

- The tension stem is silent until the player is **in danger**: a piece sitting in the top 5 rows of the tank (the tank edge glows red).
- It then fades in (default **2 s**) and the one-shot `danger_warning` plays.
- When the top half of the tank is clear again, it fades out (default **3 s**).
- The gap between those two thresholds stops the layer flickering in and out.
- In the Sound Lab you can change the fade times, enter your BPM and beats per bar, and turn on **Quantise to bar** so fades start on the next bar line.

Bounce both stems from the **same DAW session**, with the same start point and length. The Sound Lab warns you if they differ.

## Audio file specs

| Item | Spec |
| --- | --- |
| Format | WAV 48 kHz 24-bit preferred; MP3 or OGG accepted (M4A and FLAC also load) |
| SFX length | Most under 1 s; power-ups and stings up to 5 s |
| SFX loudness | Peaks no higher than −3 dBFS; balance by ear in the game, not by meters alone |
| Music loops | Cut exactly on the bar, no silence at the start or end, 30 s to 2 min |
| Base and tension stems | Identical BPM, key, sample length and start point; bounced from the same DAW session |
| File size | Under 5 MB per slot |

## Using the Sound Lab

1. Open the game and press the **wave icon** (top right of the menu), or open `soundlab.html`. You can also open it from the pause menu mid-level.
2. Type your **name** (or your set's name) in *Project name*. It names your export.
3. **Drag a file onto a slot card** (or click the card to browse). The card shows its length, sample rate, peak level and a waveform, plus warnings (clipping, silence at loop edges, over 5 MB, stems that don't match).
4. Press **Play** to audition it with the game's settings. Adjust **volume**, **random pitch**, **loop**, **cooldown** and **voices** if needed.
5. Use the **Adaptive music test** to hear the tension layer come in and out, and the **Event tester** to fire chains, mass clears and power-ups against the music.
6. Keep the game open in another tab: every change is heard there **straight away**.
7. **Save your work outside the browser.** In Edge or Chrome, use **Connect project folder** and pick a folder in your OneDrive (e.g. *Pearl Rescue – your name*). Everything is then saved there automatically, and you can bounce files from your DAW straight into its `audio` folder, named after the slot (e.g. `blob_clear.wav`). In other browsers, use **Export zip** at the end of every session.

**Next session:** open the Sound Lab and click **Reconnect** (same computer) or **Connect project folder** and choose your folder again (another computer, or if the browser was cleared). Without a folder, **Import** your latest zip.

**On a phone:** the game plays in portrait. On an iPhone, the silent switch also mutes the game. Your sounds are not on the phone until you import your zip there.

## What to submit

1. **Your exported zip** (`pearl-rescue-<your-name>.zip`) with all 20 Core slots filled. It contains your audio files and `soundset.json` (all your settings).
2. **A screen recording** of 2 to 3 minutes of gameplay showing the danger layer entering and leaving, and at least two power-ups.
3. **Supporting evidence** as required by the unit: for example a short written or recorded rationale for your design choices, your adaptive music approach, and how you balanced the mix.
