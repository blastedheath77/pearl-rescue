// Keyboard and touch controls. Translates raw input into game actions.
//
// `actions` = { move(dx), rotate(dir), softStep(), softDrop(on), hardDrop(), usePower(), pause(), pieceId(), active() }

const DAS_DELAY_MS = 170; // hold before auto-repeat starts
const DAS_REPEAT_MS = 50; // auto-repeat interval
const SOFT_HOLD_MS = 200; // hold Down this long before it keeps dropping

export function setupKeyboard(actions) {
  const held = new Map(); // dx -> { timer, repeat }

  const startRepeat = (dx) => {
    if (held.has(dx)) return;
    actions.move(dx);
    const entry = {};
    entry.timer = setTimeout(() => {
      entry.repeat = setInterval(() => actions.move(dx), DAS_REPEAT_MS);
    }, DAS_DELAY_MS);
    held.set(dx, entry);
  };
  const stopRepeat = (dx) => {
    const e = held.get(dx);
    if (!e) return;
    clearTimeout(e.timer);
    clearInterval(e.repeat);
    held.delete(dx);
  };
  // Down: a tap drops exactly one row; holding it then keeps dropping (soft drop).
  let softTimer = 0;
  const softStart = () => {
    if (softTimer) return;
    actions.softStep?.();
    softTimer = setTimeout(() => actions.softDrop(true), SOFT_HOLD_MS);
  };
  const softStop = () => {
    clearTimeout(softTimer);
    softTimer = 0;
    actions.softDrop(false);
  };

  const stopAll = () => {
    [...held.keys()].forEach(stopRepeat);
    softStop();
  };

  const LEFT = ['ArrowLeft', 'KeyA'];
  const RIGHT = ['ArrowRight', 'KeyD'];
  const DOWN = ['ArrowDown', 'KeyS'];

  window.addEventListener('keydown', (e) => {
    const c = e.code;
    if (c === 'Escape' || c === 'KeyP') {
      if (!e.repeat) actions.pause();
      e.preventDefault();
      return;
    }
    if (!actions.active()) return;
    if (LEFT.includes(c)) startRepeat(-1);
    else if (RIGHT.includes(c)) startRepeat(1);
    else if (DOWN.includes(c)) { if (!e.repeat) softStart(); }
    else if (c === 'ArrowUp' || c === 'KeyX') { if (!e.repeat) actions.rotate(1); }
    else if (c === 'KeyZ') { if (!e.repeat) actions.rotate(-1); }
    else if (c === 'Space') { if (!e.repeat) actions.hardDrop(); }
    else if (c === 'KeyE') { if (!e.repeat) actions.usePower?.(); }
    else return;
    e.preventDefault();
  });

  window.addEventListener('keyup', (e) => {
    const c = e.code;
    if (LEFT.includes(c)) stopRepeat(-1);
    else if (RIGHT.includes(c)) stopRepeat(1);
    else if (DOWN.includes(c)) softStop();
  });

  window.addEventListener('blur', stopAll);
  return { reset: stopAll };
}

// Touch / pointer on the tank:
//   tap = rotate clockwise, two-finger tap = rotate anticlockwise,
//   drag sideways = move one column per cell width,
//   drag down = soft drop, quick flick down = hard drop.
const TAP_MS = 300; // a touch shorter than this, that hardly moved, is a tap
const TWO_FINGER_GAP_MS = 250; // the second finger must land this soon after the first
const MOVE_SLOP_PX = 10;
const AXIS_DECIDE_CELLS = 0.5; // a drag picks sideways or downward after this far (in cells)

export function setupTouch(el, actions, getCellSize) {
  let g = null; // the gesture of the first finger
  const extra = new Map(); // other fingers: id -> { x0, y0, moved }
  let pendingCcw = null; // { piece } - fire when the last finger lifts

  const capture = (id) => {
    try {
      el.setPointerCapture(id);
    } catch {
      // Capture is a nicety (keeps tracking if the finger leaves the tank).
    }
  };

  el.addEventListener('pointerdown', (e) => {
    if (!actions.active()) return;
    capture(e.pointerId);
    if (g) {
      // A second finger: a quick two-finger tap rotates the other way.
      extra.set(e.pointerId, { x0: e.clientX, y0: e.clientY, moved: false });
      if (!g.moved && performance.now() - g.t0 < TWO_FINGER_GAP_MS) {
        g.multi = true;
        if (g.soft) {
          g.soft = false;
          actions.softDrop(false);
        }
      }
      return;
    }
    pendingCcw = null;
    g = {
      id: e.pointerId,
      x0: e.clientX, y0: e.clientY, t0: performance.now(),
      anchorX: e.clientX,
      axis: null, // 'x' (sideways drag) or 'y' (downward drag), decided early and then kept
      moved: false,
      multi: false,
      soft: false,
      piece: actions.pieceId(),
      samples: [{ y: e.clientY, t: performance.now() }],
    };
  });

  el.addEventListener('pointermove', (e) => {
    const other = extra.get(e.pointerId);
    if (other) {
      if (Math.abs(e.clientX - other.x0) > MOVE_SLOP_PX || Math.abs(e.clientY - other.y0) > MOVE_SLOP_PX) other.moved = true;
      return;
    }
    if (!g || e.pointerId !== g.id) return;
    const cell = Math.max(16, getCellSize());
    const now = performance.now();
    g.samples.push({ y: e.clientY, t: now });
    while (g.samples.length > 2 && now - g.samples[0].t > 100) g.samples.shift();

    const dxTotal = e.clientX - g.x0;
    const dyTotal = e.clientY - g.y0;
    if (Math.abs(dxTotal) > MOVE_SLOP_PX || Math.abs(dyTotal) > MOVE_SLOP_PX) g.moved = true;
    if (g.multi) return; // a two-finger touch never moves or drops the pair

    // Decide once what this drag is: once it reads as downward, it never steps
    // sideways (a slightly slanted swipe down used to nudge the pair a column).
    if (!g.axis && Math.hypot(dxTotal, dyTotal) > cell * AXIS_DECIDE_CELLS) {
      g.axis = dyTotal > 0 && dyTotal > Math.abs(dxTotal) * 0.8 ? 'y' : 'x';
      if (g.axis === 'x') g.anchorX = g.x0;
    }

    // Sideways: step one column for each cell width travelled.
    let dx = e.clientX - g.anchorX;
    while (g.axis === 'x' && Math.abs(dx) >= cell * 0.9) {
      const dir = Math.sign(dx);
      actions.move(dir);
      g.anchorX += dir * cell * 0.9;
      dx = e.clientX - g.anchorX;
    }

    // Downward drag that is mostly vertical: soft drop while held.
    const wantSoft = dyTotal > cell * 1.2 && dyTotal > Math.abs(dxTotal) * 1.5 && actions.pieceId() === g.piece;
    if (wantSoft !== g.soft) {
      g.soft = wantSoft;
      actions.softDrop(wantSoft);
    }
  });

  const twoFingerTapOk = () => !g.moved && [...extra.values()].every((o) => !o.moved) && performance.now() - g.t0 < TAP_MS * 1.5;

  const end = (e) => {
    // A second finger lifting.
    if (extra.has(e.pointerId)) {
      if (extra.get(e.pointerId).moved && g) g.moved = true;
      extra.delete(e.pointerId);
      if (!g && extra.size === 0 && pendingCcw) {
        if (actions.pieceId() === pendingCcw.piece) actions.rotate(-1);
        pendingCcw = null;
      }
      return;
    }
    if (!g || e.pointerId !== g.id) return;
    const now = performance.now();
    if (g.soft) actions.softDrop(false);
    const dxTotal = e.clientX - g.x0;
    const dyTotal = e.clientY - g.y0;
    if (e.type === 'pointerup') {
      if (g.multi) {
        if (twoFingerTapOk()) {
          // Rotate once both fingers are up (or now, if the other already lifted).
          if (extra.size === 0) actions.rotate(-1);
          else pendingCcw = { piece: g.piece };
        }
      } else if (!g.moved && now - g.t0 < TAP_MS) {
        actions.rotate(1);
      } else {
        const first = g.samples[0];
        const vy = (e.clientY - first.y) / Math.max(1, now - first.t); // px per ms
        const isFlick = vy > 1.1 && dyTotal > Math.abs(dxTotal) * 1.5;
        if (isFlick && actions.pieceId() === g.piece) actions.hardDrop();
      }
    }
    g = null;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
