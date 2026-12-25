import { clamp, lerp } from '../core/math';
import type { Network, Road } from '../world/network';
import { newPos, roadAt } from '../world/network';

/** One stretch of road. Ends are junction names or metres along the road. */
export interface Leg { road: string; from: string | number; to: string | number; /** Way round on closed roads. */ dir?: 1 | -1; }

/** A way to drive, sampled every STEP metres with its racing line. Lateral offsets are positive to the right. */
export interface Route {
  loop: boolean;
  n: number;
  length: number;
  x: Float32Array; y: Float32Array; z: Float32Array;
  tx: Float32Array; tz: Float32Array;
  hw: Float32Array;
  /** 1 on loose ground. */
  loose: Float32Array;
  /** Racing line: lateral offset, position and curvature (positive turns right). */
  u: Float32Array; lx: Float32Array; lz: Float32Array; k: Float32Array;
  /** Where the route leaves a road that goes on: position, direction of arrival and side of the turn. */
  joints: { x: number; y: number; z: number; tx: number; tz: number; hw: number; side: 1 | -1 }[];
  /** Road and distance along it below each sample. */
  road: Int16Array; rs: Float32Array;
}
export const STEP = 2;
const CORNER = 17;

interface P { x: number; y: number; z: number; hw: number; loose: number; road: number; rs: number; }

function legPoints(net: Network, leg: Leg): P[] {
  const r = net.roads.find((q) => q.def.id === leg.road);
  if (!r) throw new Error(`no road ${leg.road}`);
  const at = (v: string | number) => { if (typeof v === 'number') return v; const n = r.nodes.find((q) => q.id === v); if (!n) throw new Error(`${leg.road} does not pass ${v}`); return n.s; };
  const a = at(leg.from), b = at(leg.to), out: P[] = [], o = newPos();
  let len = b - a;
  if (r.loop) { const d = leg.dir ?? 1; len = (((d * (b - a)) % r.length) + r.length) % r.length; if (len < 1) len = r.length; len *= d; }
  const m = Math.max(2, Math.round(Math.abs(len) / STEP));
  for (let i = 0; i <= m; i++) { const s = a + (len * i) / m; roadAt(r, s, o); out.push({ x: o.x, y: o.y, z: o.z, hw: o.hw, loose: isLoose(r) ? 1 : 0, road: r.index, rs: r.loop ? ((s % r.length) + r.length) % r.length : s }); }
  return out;
}
const isLoose = (r: Road) => r.def.cls === 'gravel' || r.def.cls === 'dirt';

/** Joins two lists of points, rounding the corner where they meet at an angle. */
function join(a: P[], b: P[], joints: Route['joints']): P[] {
  const p = a.at(-1)!, q = b[0]!, a1 = a.at(-3)!, b1 = b[2]!, ax = p.x - a1.x, az = p.z - a1.z, bx = b1.x - q.x, bz = b1.z - q.z;
  const cos = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz));
  if (cos > 0.97) return [...a, ...b.slice(1)];
  const al = Math.hypot(ax, az); joints.push({ x: p.x, y: p.y, z: p.z, tx: ax / al, tz: az / al, hw: Math.max(p.hw, q.hw), side: ax * bz - az * bx > 0 ? 1 : -1 });
  const cut = Math.min(CORNER / STEP, a.length - 3, b.length - 3) | 0, s = a.at(-1 - cut)!, e = b[cut]!, m = Math.max(4, Math.round((CORNER * 1.7) / STEP)), mid: P[] = [];
  for (let i = 1; i < m; i++) { const t = i / m, f = (u: number, v: number, w: number) => (1 - t) ** 2 * u + 2 * t * (1 - t) * v + t * t * w, n = t < 0.5 ? s : e; mid.push({ x: f(s.x, p.x, e.x), y: lerp(s.y, e.y, t), z: f(s.z, p.z, e.z), hw: Math.min(s.hw, e.hw) * 0.92, loose: n.loose, road: n.road, rs: n.rs }); }
  return [...a.slice(0, -1 - cut), s, ...mid, ...b.slice(cut)];
}

/** `shift` moves the start line of a closed route along it, in metres from where the first leg begins. */
export function buildRoute(net: Network, legs: readonly Leg[], loop = false, shift = 0): Route {
  const joints: Route['joints'] = [];
  let pts = legPoints(net, legs[0]!);
  const first = pts[0]!;
  for (const l of legs.slice(1)) pts = join(pts, legPoints(net, l), joints);
  if (loop) {
    // Close the ring by joining the end to a copy of the start, then dropping the doubled part.
    if (Math.hypot(pts[0]!.x - pts.at(-1)!.x, pts[0]!.z - pts.at(-1)!.z) > 6) throw new Error('route does not close');
    const half = pts.length >> 1, c = join(pts.slice(half), pts.slice(0, half + 1), joints);
    pts = c.slice(0, -1);
    let at = 0, best = 1e18; pts.forEach((p, i) => { const d = (p.x - first.x) ** 2 + (p.z - first.z) ** 2; if (d < best) { best = d; at = i; } });
    at = (((at + Math.round(shift / STEP)) % pts.length) + pts.length) % pts.length;
    pts = [...pts.slice(at), ...pts.slice(0, at)];
  }
  // Even spacing.
  const src = loop ? [...pts, pts[0]!] : pts, cum = [0];
  for (let i = 1; i < src.length; i++) cum.push(cum[i - 1]! + Math.hypot(src[i]!.x - src[i - 1]!.x, src[i]!.z - src[i - 1]!.z));
  const L = cum.at(-1)!, m = Math.round(L / STEP), n = loop ? m : m + 1, F = () => new Float32Array(n);
  const r: Route = { joints, loop, n, length: n * STEP - (loop ? 0 : STEP), x: F(), y: F(), z: F(), tx: F(), tz: F(), hw: F(), loose: F(), u: F(), lx: F(), lz: F(), k: F(), road: new Int16Array(n), rs: F() };
  r.length = L;
  for (let i = 0, j = 0; i < n; i++) {
    const s = (i / m) * L;
    while (j < cum.length - 2 && cum[j + 1]! < s) j++;
    const a = src[j]!, b = src[j + 1]!, t = clamp((s - cum[j]!) / (cum[j + 1]! - cum[j]! || 1), 0, 1), q = t < 0.5 ? a : b;
    r.x[i] = lerp(a.x, b.x, t); r.y[i] = lerp(a.y, b.y, t); r.z[i] = lerp(a.z, b.z, t); r.hw[i] = lerp(a.hw, b.hw, t); r.loose[i] = q.loose; r.road[i] = q.road; r.rs[i] = q.rs;
  }
  for (let i = 0; i < n; i++) { const a = idx(r, i - 1), b = idx(r, i + 1), dx = r.x[b]! - r.x[a]!, dz = r.z[b]! - r.z[a]!, l = Math.hypot(dx, dz) || 1; r.tx[i] = dx / l; r.tz[i] = dz / l; }
  racingLine(r);
  return r;
}

/** Sample index with wrapping on closed routes and clamping on open ones. */
export const idx = (r: Route, i: number) => (r.loop ? ((i % r.n) + r.n) % r.n : i < 0 ? 0 : i >= r.n ? r.n - 1 : i);

/** Finds the line of least bending inside the road, coarse to fine. */
function racingLine(r: Route) {
  const { n } = r, room = (i: number) => Math.max(0.2, r.hw[i]! - 1.55), u = new Float64Array(n);
  const X = (i: number) => r.x[i]! - r.tz[i]! * u[i]!, Z = (i: number) => r.z[i]! + r.tx[i]! * u[i]!;
  for (const d of [24, 12, 6, 3, 1]) {
    // Knots every d samples, then straight-line fill between them.
    const ks: number[] = [];
    for (let i = 0; i < n; i += d) ks.push(i);
    if (!r.loop && ks.at(-1) !== n - 1) ks.push(n - 1);
    const m = ks.length, K = (j: number) => (r.loop ? ks[((j % m) + m) % m]! : ks[clamp(j, 0, m - 1)]!);
    for (let it = 0; it < (d === 1 ? 60 : 260); it++) for (let j = r.loop ? 0 : 1; j < (r.loop ? m : m - 1); j++) {
      const i = K(j), a = K(j - 1), b = K(j + 1), a2 = K(j - 2), b2 = K(j + 2);
      const gx = 6 * X(i) - 4 * (X(a) + X(b)) + X(a2) + X(b2), gz = 6 * Z(i) - 4 * (Z(a) + Z(b)) + Z(a2) + Z(b2);
      u[i] = clamp(u[i]! - ((gx * -r.tz[i]! + gz * r.tx[i]!) / 6) * 0.9, -room(i), room(i));
    }
    if (d > 1) for (let j = 0; j < (r.loop ? m : m - 1); j++) { const a = K(j), b = K(j + 1), len = ((b - a + n) % n) || 1; for (let k = 1; k < len; k++) { const i = (a + k) % n; u[i] = clamp(lerp(u[a]!, u[b]!, k / len), -room(i), room(i)); } }
  }
  for (let i = 0; i < n; i++) { r.u[i] = u[i]!; r.lx[i] = X(i); r.lz[i] = Z(i); }
  // Curvature over a few metres, so that single samples do not dominate.
  const w = 3, raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = idx(r, i - w), b = idx(r, i + w), ax = r.lx[i]! - r.lx[a]!, az = r.lz[i]! - r.lz[a]!, bx = r.lx[b]! - r.lx[i]!, bz = r.lz[b]! - r.lz[i]!, la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    raw[i] = la < 1 || lb < 1 ? 0 : (2 * Math.asin(clamp((ax * bz - az * bx) / (la * lb), -1, 1))) / (la + lb);
  }
  for (let i = 0; i < n; i++) r.k[i] = (raw[idx(r, i - 2)]! + 2 * raw[idx(r, i - 1)]! + 3 * raw[i]! + 2 * raw[idx(r, i + 1)]! + raw[idx(r, i + 2)]!) / 9;
}

/** Where a point is on a route. Keeps its place, so a route may cross itself. */
export class Tracker {
  i = 0;
  /** Metres from the start and to the right of the middle. */
  s = 0; u = 0;
  /** Height difference, to tell a bridge from the road below. */
  constructor(readonly r: Route) {}

  /** Starts again from anywhere. */
  find(x: number, z: number, y?: number) {
    let best = 1e18;
    for (let i = 0; i < this.r.n; i++) { const d = (this.r.x[i]! - x) ** 2 + (this.r.z[i]! - z) ** 2 + (y === undefined ? 0 : 4 * (this.r.y[i]! - y) ** 2); if (d < best) { best = d; this.i = i; } }
    this.update(x, z);
    return Math.sqrt(best);
  }
  update(x: number, z: number) {
    const r = this.r;
    let i = this.i, best = 1e18, bi = i;
    for (let k = -8; k <= 14; k++) { const j = idx(r, i + k), d = (r.x[j]! - x) ** 2 + (r.z[j]! - z) ** 2; if (d < best) { best = d; bi = j; } }
    i = this.i = bi;
    const dx = x - r.x[i]!, dz = z - r.z[i]!, along = dx * r.tx[i]! + dz * r.tz[i]!;
    this.s = clamp(i * (r.length / (r.loop ? r.n : r.n - 1)) + along, 0, r.length);
    this.u = -dx * r.tz[i]! + dz * r.tx[i]!;
  }
}
export const sampleS = (r: Route, s: number) => idx(r, Math.round(s / (r.length / (r.loop ? r.n : r.n - 1))));

/** Where the clock stops, in metres from the start. Open routes leave room to brake behind the line. */
export const finishAt = (r: Route, laps: number) => (r.loop ? laps * r.length : r.length - 90);
