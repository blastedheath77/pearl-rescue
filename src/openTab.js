// Open a page in its named tab, or bring that tab to the front if it is already
// open, without reloading it. (A plain window.open(url, name) would reload an
// existing tab: losing a level in progress, or stopping the Sound Lab's music.)

export const GAME_TAB = 'pearl-rescue-game';
export const LAB_TAB = 'pearl-rescue-soundlab';

export function openOrFocus(url, name) {
  const absolute = new URL(url, window.location.href).href;
  let w = null;
  try {
    w = window.open('', name); // finds the existing tab, or opens a blank one
  } catch {
    w = null;
  }
  if (!w) return window.open(absolute, name);
  try {
    if (w.location.href === 'about:blank') w.location.href = absolute;
  } catch {
    /* not readable: leave it */
  }
  w.focus();
  return w;
}
