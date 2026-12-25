/** Moves focus around a screen with arrows or a gamepad by where things are, not by document order. */
type Dir = 'up' | 'down' | 'left' | 'right';
const PICK = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]';

export const focusables = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(PICK)].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');

export function moveFocus(root: HTMLElement, dir: Dir): boolean {
  const list = focusables(root), cur = document.activeElement as HTMLElement | null;
  if (!list.length) return false;
  if (!cur || !list.includes(cur)) { (root.querySelector<HTMLElement>('[data-first]') ?? list[0]!).focus(); return true; }
  if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
    const step = (+cur.max - +cur.min) / 20, unit = +cur.step || 1;
    cur.value = String(+cur.value + (dir === 'right' ? 1 : -1) * Math.max(unit, Math.round(step / unit) * unit));
    cur.dispatchEvent(new Event('input', { bubbles: true })); return true;
  }
  const a = cur.getBoundingClientRect(), vert = dir === 'up' || dir === 'down', sg = dir === 'down' || dir === 'right' ? 1 : -1, ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null, score = 1e9;
  for (const e of list) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const along = vert ? (sg > 0 ? b.top - a.bottom : a.top - b.bottom) : sg > 0 ? b.left - a.right : a.left - b.right, main = vert ? (by - ay) * sg : (bx - ax) * sg;
    if (main < 2 || along < -Math.min(vert ? a.height : a.width, vert ? b.height : b.width) * 0.6) continue;
    // Distance across counts only where the two do not overlap.
    const gap = vert ? Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right)) : Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)), s = Math.max(0, along) + gap * 2.4 + Math.abs(vert ? bx - ax : by - ay) * 0.12;
    if (s < score) { score = s; best = e; }
  }
  if (!best) return false;
  best.focus(); best.scrollIntoView({ block: 'nearest' });
  return true;
}
