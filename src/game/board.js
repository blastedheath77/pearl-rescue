// The reef tank grid: cells, matching, clearing and gravity.
//
// A cell is null (empty) or an object:
//   { kind: 'pearl' | 'blob', color: 0 | 1 | 2, link: null | 'L' | 'R' | 'U' | 'D' }
// `link` points from a pearl half to its joined partner. A pearl with no link
// is a "loose pearl". Blobs never have a link and never fall.

export const COLS = 8;
export const ROWS = 16;
export const MATCH_LENGTH = 4;

export const DIRS = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
export const OPPOSITE = { L: 'R', R: 'L', U: 'D', D: 'U' };

export class Board {
  constructor(cols = COLS, rows = ROWS) {
    this.cols = cols;
    this.rows = rows;
    this.cells = Array.from({ length: rows }, () => Array(cols).fill(null));
  }

  inBounds(x, y) {
    return x >= 0 && x < this.cols && y >= 0 && y < this.rows;
  }

  get(x, y) {
    return this.inBounds(x, y) ? this.cells[y][x] : null;
  }

  set(x, y, cell) {
    if (this.inBounds(x, y)) this.cells[y][x] = cell;
  }

  // Free space for the falling pair. Rows above the top (y < 0) count as open
  // so a pair can rotate upright at the spawn row.
  isFree(x, y) {
    if (x < 0 || x >= this.cols || y >= this.rows) return false;
    if (y < 0) return true;
    return this.cells[y][x] === null;
  }

  countBlobs() {
    let n = 0;
    for (const row of this.cells) for (const c of row) if (c && c.kind === 'blob') n++;
    return n;
  }

  // Topmost row index containing any locked piece, or `rows` if empty.
  highestRow() {
    for (let y = 0; y < this.rows; y++) {
      if (this.cells[y].some(Boolean)) return y;
    }
    return this.rows;
  }

  // Every cell that is part of a horizontal or vertical run of
  // MATCH_LENGTH or more same-coloured pieces (pearls and blobs mix).
  // A Rainbow Pearl (wild: true) counts as every colour.
  findMatches(min = MATCH_LENGTH) {
    const hit = new Set();
    const counts = (cell, c) => cell && (cell.wild || cell.color === c);
    const scan = (len, cellAt, keyAt, c) => {
      let run = [];
      for (let i = 0; i <= len; i++) {
        const cell = i < len ? cellAt(i) : null;
        if (counts(cell, c)) {
          run.push(i);
          continue;
        }
        // A run needs at least one real piece of colour c (not only wildcards).
        if (run.length >= min && run.some((k) => !cellAt(k).wild)) run.forEach((k) => hit.add(keyAt(k)));
        run = [];
      }
    };
    for (let c = 0; c < 3; c++) {
      for (let y = 0; y < this.rows; y++) {
        scan(this.cols, (x) => this.cells[y][x], (x) => y * this.cols + x, c);
      }
      for (let x = 0; x < this.cols; x++) {
        scan(this.rows, (y) => this.cells[y][x], (y) => y * this.cols + x, c);
      }
    }
    return [...hit].map((k) => ({ x: k % this.cols, y: Math.floor(k / this.cols) }));
  }

  // Occupied cells within a square of the given radius (Bubble Bomb).
  cellsAround(cx, cy, radius = 1) {
    const out = [];
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) if (this.get(x, y)) out.push({ x, y });
    }
    return out;
  }

  // Occupied cells in one row (Current Sweep).
  cellsInRow(y) {
    const out = [];
    for (let x = 0; x < this.cols; x++) if (this.get(x, y)) out.push({ x, y });
    return out;
  }

  // Remove cells; any surviving partner becomes a loose pearl.
  clear(list) {
    let blobs = 0;
    let pearls = 0;
    for (const { x, y } of list) {
      const c = this.get(x, y);
      if (!c) continue;
      if (c.kind === 'blob') blobs++;
      else pearls++;
      if (c.link) {
        const [dx, dy] = DIRS[c.link];
        const partner = this.get(x + dx, y + dy);
        if (partner) partner.link = null;
      }
      this.cells[y][x] = null;
    }
    return { blobs, pearls };
  }

  // Drop every unsupported pearl (or joined pair) by one row.
  // Returns how many pieces moved; 0 means everything has settled.
  stepGravity() {
    let moved = 0;
    const g = this.cells;
    const move = (x, y) => {
      g[y + 1][x] = g[y][x];
      g[y][x] = null;
    };
    // Bottom-up so each piece moves at most one row per step.
    for (let y = this.rows - 2; y >= 0; y--) {
      for (let x = 0; x < this.cols; x++) {
        const c = g[y][x];
        if (!c || c.kind !== 'pearl') continue;
        if (!c.link) {
          if (!g[y + 1][x]) { move(x, y); moved++; }
        } else if (c.link === 'R') {
          // Left half of a horizontal pair: falls only if both halves are unsupported.
          if (!g[y + 1][x] && !g[y + 1][x + 1]) { move(x, y); move(x + 1, y); moved++; }
        } else if (c.link === 'U') {
          // Lower half of an upright pair carries its upper half with it.
          if (!g[y + 1][x]) { move(x, y); move(x, y - 1); moved++; }
        }
        // 'L' and 'D' halves are handled by their partner.
      }
    }
    return moved;
  }

  // Build a board from rows of text, for tests.
  //   .  empty      r g b  blobs (colour 0,1,2)     R G B  loose pearls
  // Joined pairs are not expressible here; use set() for those.
  static fromStrings(lines) {
    const b = new Board(lines[0].length, lines.length);
    const code = { r: 0, g: 1, b: 2 };
    lines.forEach((line, y) => {
      [...line].forEach((ch, x) => {
        const lower = ch.toLowerCase();
        if (!(lower in code)) return;
        b.cells[y][x] = { kind: ch === lower ? 'blob' : 'pearl', color: code[lower], link: null };
      });
    });
    return b;
  }
}
