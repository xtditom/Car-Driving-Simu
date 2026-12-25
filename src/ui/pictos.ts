import type { EventMode } from '../data/events';
import type { Medal } from '../game/profile';
import { h, svg } from './dom';

/** Road-sign pictograms in a 24 unit box, drawn as strokes. The same outlines go on the map and on the signs in the county. */
export const PICTO: Record<EventMode, string> = {
  circuit: 'M6 9.6C6 6.2 9 5 11.4 6.4S16 8.2 17.6 7.6 21 10 19.4 13 15.2 14 13.6 16 8.6 19.6 6.6 17 6 12.6 6 9.6Z',
  sprint: 'M5 19.6c8.4 0 1.6-8.8 9.4-8.8M14.4 13V4.4h6l-1.7 2.2 1.7 2.2h-6M5 19.7v-.1',
  trial: 'M12 20.4a6.9 6.9 0 1 0 0-13.8 6.9 6.9 0 0 0 0 13.8ZM12 13.6V10M10 3.6h4M12 3.8v2.6M17.6 7.6l1.3-1.3',
  drift: 'M4.6 20.4c0-3.8 3.6-4.6 3.8-8M11.4 20.4c0-3.8 3.6-4.2 3.9-7.2M6.9 9.6l1.7-5 9.3 2.2-.7 5.2Z',
  trap: 'M3.6 8.8h11v8.6h-11ZM9.1 15.4a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6ZM17.6 10l3-1.6M17.6 13.1h3.2M17.6 16.2l3 1.6',
};
export const MEDAL_COLOR = ['transparent', '#c5814d', '#d3dadb', '#f7b500'] as const;

/** Yellow diamond with the pictogram of an event kind. */
export const picto = (m: EventMode) => h('i.picto', svg(`viewBox="0 0 24 24" aria-hidden="true"><path d="${PICTO[m]}" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`));
export const medalDot = (m: Medal, title = '') => h('i.medal' + (m ? '.has' : ''), { title, style: { background: MEDAL_COLOR[m] } });

const paths = new Map<EventMode, Path2D>();
/** The same diamond on a canvas, centred, `s` units from centre to corner. */
export function drawPicto(g: CanvasRenderingContext2D, m: EventMode, x: number, y: number, s: number, o: { fill?: string; ink?: string; ring?: string; alpha?: number } = {}) {
  let p = paths.get(m); if (!p) paths.set(m, (p = new Path2D(PICTO[m])));
  g.save(); g.translate(x, y); g.globalAlpha = o.alpha ?? 1;
  const q = s * 0.707, r = s * 0.2, box = (k: number) => { g.save(); g.rotate(Math.PI / 4); g.beginPath(); g.roundRect(-q * k, -q * k, q * 2 * k, q * 2 * k, r); g.restore(); };
  g.fillStyle = o.ring ?? '#15191c'; box(1.13); g.fill(); g.fillStyle = o.fill ?? '#f7b500'; box(1); g.fill();
  const k = (s * 1.12) / 24; g.scale(k, k); g.translate(-12.3, -12.2); g.strokeStyle = o.ink ?? '#15191c'; g.lineWidth = 2.5; g.lineCap = g.lineJoin = 'round'; g.stroke(p); g.restore();
}
