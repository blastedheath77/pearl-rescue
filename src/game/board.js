// The reef tank grid: cells, matching, clearing and gravity.
//
// A cell is null (empty) or an object:
//   { kind: 'pearl' | 'blob', color: 0 | 1 | 2, link: null | 'L' | 'R' | 'U' | 'D' }
//   { kind: 'creature', species }   a sea creature trapped in a bubble
// `link` points from a pearl half to its joined partner. A pearl with no link
// is a "loose pearl". Blobs and creatures never have a link and never fall.
// Creatures have no colour, so they never match; a clear next to one frees it.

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

  // Every cell to clear after a move:
  //   1. any line of MATCH_LENGTH or more same-coloured pieces (pearls and blobs
  //      mix), horizontal, vertical or diagonal. A Rainbow Pearl (wild) counts as
  //      every colour, but a line needs at least one real piece of its colour;
  //   2. plus, with spread on, every pearl or oil blob of that colour directly
  //      touching a matched piece (up, down, left or right). A touching Rainbow
  //      Pearl goes too. One ring only: no chain reaction from the extras.
  findMatches(min = MATCH_LENGTH, { spread = true } = {}) {
    const hit = new Map(); // key -> set of colours it was matched as
    const key = (x, y) => y * this.cols + x;
    const counts = (cell, c) => cell && (cell.wild || cell.color === c);
    const LINES = [[1, 0], [0, 1], [1, 1], [1, -1]];

    for (let c = 0; c < 3; c++) {
      for (const [dx, dy] of LINES) {
        for (let y0 = 0; y0 < this.rows; y0++) {
          for (let x0 = 0; x0 < this.cols; x0++) {
            // Start each line at its first cell (the one before it is off the board).
            if (this.inBounds(x0 - dx, y0 - dy)) continue;
            let run = [];
            for (let x = x0, y = y0; ; x += dx, y += dy) {
              const inside = this.inBounds(x, y);
              const cell = inside ? this.cells[y][x] : null;
              if (counts(cell, c)) {
                run.push([x, y]);
                continue;
              }
              if (run.length >= min && run.some(([rx, ry]) => !this.cells[ry][rx].wild)) {
                for (const [rx, ry] of run) {
                  const k = key(rx, ry);
                  if (!hit.has(k)) hit.set(k, new Set());
                  hit.get(k).add(c);
                }
              }
              run = [];
              if (!inside) break;
            }
          }
        }
      }
    }

    if (spread) {
      const extra = new Set();
      for (const [k, colours] of hit) {
        const x = k % this.cols;
        const y = Math.floor(k / this.cols);
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          const n = this.get(nx, ny);
          const nk = key(nx, ny);
          if (!n || hit.has(nk)) continue;
          if (n.wild || [...colours].some((c) => n.color === c)) extra.add(nk);
        }
      }
      for (const k of extra) hit.set(k, new Set());
    }

    return [...hit.keys()].map((k) => ({ x: k % this.cols, y: Math.floor(k / this.cols) }));
  }

  // Occupied cells within a square of the given radius (Bubble Bomb).
  cellsAround(cx, cy, radius = 1) {
    const out = [];
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) if (this.get(x, y)) out.push({ x, y });
    }
    return out;
  }

  // Occupied cells in one column (Lightning Eel).
  cellsInColumn(x) {
    const out = [];
    for (let y = 0; y < this.rows; y++) if (this.get(x, y)) out.push({ x, y });
    return out;
  }

  // Trapped creatures directly touching (up, down, left, right) any of the cells.
  creaturesTouching(list) {
    const seen = new Set();
    const out = [];
    for (const { x, y } of list) {
      for (const [nx, ny] of [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const k = ny * this.cols + nx;
        if (this.get(nx, ny)?.kind === 'creature' && !seen.has(k)) {
          seen.add(k);
          out.push({ x: nx, y: ny });
        }
      }
    }
    return out;
  }

  countCreatures() {
    let n = 0;
    for (const row of this.cells) for (const c of row) if (c && c.kind === 'creature') n++;
    return n;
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
      else if (c.kind === 'pearl') pearls++;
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
  //   c  a trapped creature (a crab)
  // Joined pairs are not expressible here; use set() for those.
  static fromStrings(lines) {
    const b = new Board(lines[0].length, lines.length);
    const code = { r: 0, g: 1, b: 2 };
    lines.forEach((line, y) => {
      [...line].forEach((ch, x) => {
        if (ch === 'c') {
          b.cells[y][x] = { kind: 'creature', species: 'crab' };
          return;
        }
        const lower = ch.toLowerCase();
        if (!(lower in code)) return;
        b.cells[y][x] = { kind: ch === lower ? 'blob' : 'pearl', color: code[lower], link: null };
      });
    });
    return b;
  }
}
