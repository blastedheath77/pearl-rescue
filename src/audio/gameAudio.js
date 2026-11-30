// Game events -> sound slots. The one place that decides which slot plays for
// each thing that happens in the game. Used by the game itself and by the
// Sound Lab's event tester, so both always sound the same.

// Events whose name is also the slot ID.
const DIRECT = new Set([
  'pearl_move', 'pearl_rotate', 'pearl_hard_drop', 'pearl_land',
  'match_clear', 'pearls_fall', 'callout_great', 'callout_amazing',
  'powerup_charged', 'powerup_bomb', 'powerup_rainbow', 'powerup_sweep',
  'blob_crack', 'tide_rises', 'creature_freed',
  'powerup_eel', 'powerup_puffer', 'powerup_seastar',
]);

export const TALLY_STEPS = 20;
export const TALLY_STEP_MS = 50;
export const STAR_GAP_MS = 400;
export const STAR_CENTS = [0, 400, 700]; // rising major triad, one note per star

export function playGameEvent(audio, adaptive, name, data = {}) {
  if (DIRECT.has(name)) audio.play(name);

  switch (name) {
    case 'danger_enter':
      audio.play('danger_warning');
      adaptive?.setDanger(true);
      break;
    case 'danger_leave':
      adaptive?.setDanger(false);
      break;
    case 'blob_clear': {
      // One trigger per blob, a few ms apart, so a mass clear rattles instead of
      // phasing. Cooldown and voice limits keep big clears under control.
      const n = Math.min(data.blobs ?? 1, 8);
      for (let i = 0; i < n; i++) audio.play('blob_clear', { delay: i * 0.045 });
      break;
    }
    case 'chain_combo':
      audio.play('chain_combo', { pitchCents: ((data.chain ?? 2) - 2) * 200 }); // +2 semitones per chain step
      break;
    default:
  }
}

// Win or lose sting; `after` runs when it finishes (menu music takes over then).
export function playEndSting(audio, won, after) {
  return audio.playSting(won ? 'sting_level_complete' : 'sting_game_over', after);
}

// Results-screen sounds on their own (the Sound Lab uses this; the game times
// the same sounds alongside its animations).
export function playResultsSounds(audio, stars, startDelaySec = 0) {
  for (let i = 1; i <= TALLY_STEPS; i++) audio.play('score_tally', { delay: startDelaySec + (i * TALLY_STEP_MS) / 1000 });
  const starsStart = startDelaySec + (TALLY_STEPS * TALLY_STEP_MS + 300) / 1000;
  for (let s = 0; s < stars; s++) audio.play('star_award', { delay: starsStart + (s * STAR_GAP_MS) / 1000, pitchCents: STAR_CENTS[s] });
}
