// While the student is working in the Sound Lab, the game stays silent, so its
// music and sounds don't play over what they are auditioning.
//
// The Sound Lab says "active" when it is shown or clicked into, and "inactive"
// when its tab is hidden or closed. The game mutes on "active" and unmutes on
// "inactive", or as soon as the student comes back to the game window (which
// also covers the two pages side by side in separate windows).

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pearl-rescue-lab') : null;

// ---- Sound Lab side ----------------------------------------------------------

export function announceLab() {
  if (!channel) return;
  const send = (active) => channel.postMessage({ lab: active ? 'active' : 'inactive' });
  if (!document.hidden) send(true);
  document.addEventListener('visibilitychange', () => send(!document.hidden));
  window.addEventListener('focus', () => send(true));
  window.addEventListener('pagehide', () => send(false));
}

// ---- Game side ---------------------------------------------------------------

// onChange(muted) is called whenever the game should go quiet or come back.
export function followLab(onChange) {
  let muted = false;
  const setMuted = (m) => {
    if (m === muted) return;
    muted = m;
    onChange(m);
  };
  channel?.addEventListener('message', (e) => {
    if (e.data?.lab === 'active') setMuted(true);
    else if (e.data?.lab === 'inactive') setMuted(false);
  });
  const back = () => setMuted(false);
  // A closing tab's last message can be lost, so coming back counts too.
  window.addEventListener('focus', back);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) back(); });
  window.addEventListener('pointerdown', back, { capture: true, passive: true });
  window.addEventListener('keydown', back, { capture: true, passive: true });
  return { get muted() { return muted; } };
}
