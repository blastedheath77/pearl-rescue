// Danger zone state with hysteresis. Drives the adaptive music.
//
//   Enter danger: any locked piece sits in the top 5 rows (rows 0-4, the top ~30%).
//   Leave danger: the tallest piece is below row 8, i.e. the whole top half is clear.
//
// The gap between the two thresholds (rows 5-7) is the hysteresis: a stack
// hovering around one line cannot flick the music in and out.

export const DANGER_ROWS = 5; // rows 0..4
export const SAFE_ROW = 8; // tallest piece at row 8 or lower = safe

export class DangerTracker {
  constructor() {
    this.inDanger = false;
  }

  // highestRow: index of the topmost locked piece (board.rows if empty).
  // Returns 'enter', 'leave' or null.
  update(highestRow) {
    if (!this.inDanger && highestRow < DANGER_ROWS) {
      this.inDanger = true;
      return 'enter';
    }
    if (this.inDanger && highestRow >= SAFE_ROW) {
      this.inDanger = false;
      return 'leave';
    }
    return null;
  }
}
