import { CARS } from '../data/cars';
import { cleanSetup, type Styling } from '../data/setup';
import type { Vehicle } from '../physics/vehicle';
import type { Route } from './route';
import { Tracker } from './route';
import { store } from './store';

const RATE = 15;
const key = (id: string) => `merrow.ghost.${id}`;

export interface GhostRun { car: string; style: Styling; time: number; data: Int16Array; }

/** Writes down where the car is, 15 times a second, 7 numbers each. */
export class GhostRecorder {
  private out: number[] = [];
  private next = 0;
  step(t: number, v: Vehicle) {
    if (t < this.next || this.out.length > RATE * 7 * 420) return;
    this.next += 1 / RATE;
    const p = v.pose, q = (n: number) => Math.max(-32767, Math.min(32767, Math.round(n)));
    this.out.push(q(p.x * 16), q(p.y * 64), q(p.z * 16), q(p.qx * 32000), q(p.qy * 32000), q(p.qz * 32000), q(p.qw * 32000));
  }
  finish(car: string, style: Styling, time: number): GhostRun { return { car, style, time, data: Int16Array.from(this.out) }; }
}

export function saveGhost(id: string, g: GhostRun): boolean {
  const b = new Uint8Array(g.data.buffer); let s = '';
  for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096));
  return store.set(key(id), JSON.stringify({ v: 1, car: g.car, style: g.style, time: Math.round(g.time * 1000) / 1000, data: btoa(s) }));
}
export function loadGhost(id: string): GhostRun | null {
  try {
    const r = store.json(key(id)) as { v?: number; car?: string; style?: Styling; time?: number; data?: string } | null;
    if (!r || r.v !== 1 || typeof r.data !== 'string' || typeof r.car !== 'string' || typeof r.time !== 'number' || !CARS.some((c) => c.id === r.car)) return null;
    const s = atob(r.data), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    if (b.length < 28 || b.length % 14) return null;
    return { car: r.car, style: cleanSetup(r.car, { style: r.style }).style, time: r.time, data: new Int16Array(b.buffer) };
  } catch { return null; }
}
export const dropGhost = (id: string) => store.remove(key(id));

export interface GhostPose { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; }

/** Plays a run back and knows when it reached each point of the route. */
export class GhostPlayer {
  readonly n: number;
  private at: Float32Array;
  constructor(readonly run: GhostRun, r: Route, laps: number) {
    this.n = run.data.length / 7;
    this.at = new Float32Array(this.n);
    const t = new Tracker(r); let lap = r.loop ? -1 : 0, was = 0;
    t.find(run.data[0]! / 16, run.data[2]! / 16);
    for (let i = 0; i < this.n; i++) {
      was = t.s; t.update(run.data[i * 7]! / 16, run.data[i * 7 + 2]! / 16);
      if (r.loop) { if (was > r.length * 0.75 && t.s < r.length * 0.25) lap++; else if (was < r.length * 0.25 && t.s > r.length * 0.75) lap--; }
      this.at[i] = Math.max(i ? this.at[i - 1]! : -1e9, lap * r.length + t.s);
    }
    void laps;
  }
  pose(time: number, o: GhostPose): GhostPose {
    const f = Math.min(Math.max(0, time * RATE), this.n - 1.001), i = Math.floor(f), t = f - i, d = this.run.data, a = i * 7, b = a + 7;
    const m = (k: number, s: number) => (d[a + k]! + (d[b + k]! - d[a + k]!) * t) / s;
    const flip = d[a + 3]! * d[b + 3]! + d[a + 4]! * d[b + 4]! + d[a + 5]! * d[b + 5]! + d[a + 6]! * d[b + 6]! < 0 ? -1 : 1, q = (k: number) => d[a + k]! + (d[b + k]! * flip - d[a + k]!) * t;
    o.x = m(0, 16); o.y = m(1, 64); o.z = m(2, 16);
    const x = q(3), y = q(4), z = q(5), w = q(6), l = Math.hypot(x, y, z, w) || 1;
    o.qx = x / l; o.qy = y / l; o.qz = z / l; o.qw = w / l;
    return o;
  }
  /** Seconds the ghost needed to get this far. */
  timeAt(progress: number): number {
    let a = 0, b = this.n - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.at[m]! < progress) a = m; else b = m; }
    const d = this.at[b]! - this.at[a]!;
    return (a + (d > 0 ? Math.min(1, Math.max(0, (progress - this.at[a]!) / d)) : 0)) / RATE;
  }
  get done() { return this.run.time; }
}
