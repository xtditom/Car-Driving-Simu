import { clamp, lerp, smoothCurve, smoothstep } from '../core/math';
import { ROAD_CLASS, ROADS, type ClassInfo, type RoadDef } from '../data/roads';
import { naturalHeight } from './natural';

/** One road, sampled every metre. Right-hand side is positive lateral offset. */
export interface Road {
  index: number;
  def: RoadDef;
  cls: ClassInfo;
  loop: boolean;
  /** Number of samples; sample i sits at i * step metres. */
  n: number;
  step: number;
  length: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
  curv: Float32Array;
  bank: Float32Array;
  hw: Float32Array;
  /** Breaks in this road's edge where others attach. side is -1 left or 1 right. */
  openings: { side: -1 | 1; s0: number; s1: number; arm: Arm }[];
  /** Ranges that are not paved because a main road runs there. m0..m1 is the part under the main road itself. */
  cuts: { s0: number; s1: number; m0: number; m1: number }[];
  nodes: { id: string; s: number; main: boolean }[];
  bridge: [number, number] | null;
  tunnel: [number, number] | null;
}

export interface Arm {
  node: JunctionNode;
  road: Road;
  /** Direction along the road that leads away from the node. */
  dir: 1 | -1;
  /** Where the arm's pavement starts. */
  s: number;
  main: Road;
  side: -1 | 1;
  mainS0: number;
  mainS1: number;
}

export interface JunctionNode {
  id: string;
  x: number;
  z: number;
  y: number;
  main: Road | null;
  mainS: number;
  arms: Arm[];
  roads: { road: Road; s: number }[];
  signals: boolean;
}

export interface RoadPos { x: number; y: number; z: number; tx: number; tz: number; bank: number; hw: number; curv: number; grade: number; }
export const newPos = (): RoadPos => ({ x: 0, y: 0, z: 0, tx: 0, tz: -1, bank: 0, hw: 4, curv: 0, grade: 0 });

export const wrapS = (r: Road, s: number) => (r.loop ? ((s % r.length) + r.length) % r.length : clamp(s, 0, r.length));

export function roadAt(r: Road, s: number, o: RoadPos): RoadPos {
  const f = wrapS(r, s) / r.step;
  let i = Math.floor(f);
  if (i >= r.n - 1) i = r.loop ? r.n - 1 : r.n - 2;
  const t = f - i, j = r.loop ? (i + 1) % r.n : i + 1;
  o.x = lerp(r.x[i]!, r.x[j]!, t); o.y = lerp(r.y[i]!, r.y[j]!, t); o.z = lerp(r.z[i]!, r.z[j]!, t);
  const tx = lerp(r.tx[i]!, r.tx[j]!, t), tz = lerp(r.tz[i]!, r.tz[j]!, t), l = Math.hypot(tx, tz) || 1;
  o.tx = tx / l; o.tz = tz / l;
  o.bank = lerp(r.bank[i]!, r.bank[j]!, t);
  o.hw = lerp(r.hw[i]!, r.hw[j]!, t);
  o.curv = lerp(r.curv[i]!, r.curv[j]!, t);
  o.grade = (r.y[j]! - r.y[i]!) / r.step;
  return o;
}

/** World point at lateral offset u (positive right) with banking applied. */
export function offsetPoint(o: RoadPos, u: number): [number, number, number] {
  return [o.x - o.tz * u, o.y - Math.sin(o.bank) * u, o.z + o.tx * u];
}

function sampleSpline(def: RoadDef): { x: number[]; z: number[]; cp: number[] } {
  const P = def.pts.map((q): [number, number] => [q.x, q.z]);
  const n = P.length;
  const at = (i: number): [number, number] => {
    if (def.loop) return P[((i % n) + n) % n]!;
    if (i < 0) return def.before ?? [2 * P[0]![0] - P[1]![0], 2 * P[0]![1] - P[1]![1]];
    if (i >= n) return def.after ?? [2 * P[n - 1]![0] - P[n - 2]![0], 2 * P[n - 1]![1] - P[n - 2]![1]];
    return P[i]!;
  };
  // Dense centripetal Catmull-Rom, then resample to even spacing.
  const xs: number[] = [], zs: number[] = [], cpAt: number[] = [];
  const segs = def.loop ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const d = (a: [number, number], b: [number, number]) => Math.max(Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])), 1e-3);
    const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const m = Math.max(8, Math.ceil(Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) * 2));
    cpAt.push(xs.length);
    for (let k = 0; k < m; k++) {
      const t = lerp(t1, t2, k / m);
      const e = (c: 0 | 1) => {
        const a1 = ((t1 - t) * p0[c] + t * p1[c]) / t1;
        const a2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1);
        const a3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + t * a2) / t2;
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        return ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
      };
      xs.push(e(0)); zs.push(e(1));
    }
  }
  const end = at(segs);
  cpAt.push(xs.length);
  xs.push(end[0]); zs.push(end[1]);
  const cum = [0];
  for (let i = 1; i < xs.length; i++) cum.push(cum[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!));
  const len = cum.at(-1)!;
  const count = Math.max(4, Math.round(len));
  const ox: number[] = [], oz: number[] = [];
  let j = 0;
  const total = def.loop ? count : count + 1;
  for (let i = 0; i < total; i++) {
    const s = (i / count) * len;
    while (j < cum.length - 2 && cum[j + 1]! < s) j++;
    const t = (s - cum[j]!) / (cum[j + 1]! - cum[j]! || 1);
    ox.push(lerp(xs[j]!, xs[j + 1]!, t)); oz.push(lerp(zs[j]!, zs[j + 1]!, t));
  }
  return { x: ox, z: oz, cp: cpAt.map((i) => cum[i]!) };
}

function gaussian(src: ArrayLike<number>, sigma: number, loop: boolean): Float32Array {
  const n = src.length, r = Math.ceil(sigma * 2.6);
  const w = Array.from({ length: r + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0, ws = 0;
    for (let k = -r; k <= r; k++) {
      let j = i + k;
      if (loop) j = ((j % n) + n) % n;
      else if (j < 0 || j >= n) continue;
      const q = w[Math.abs(k)]!;
      sum += src[j]! * q; ws += q;
    }
    out[i] = sum / ws;
  }
  return out;
}

export interface Network { roads: Road[]; nodes: Map<string, JunctionNode>; }

export function buildNetwork(defs: readonly RoadDef[] = ROADS): Network {
  const nodes = new Map<string, JunctionNode>();
  const roads = defs.map((def, index): Road => {
    const cls = ROAD_CLASS[def.cls];
    const { x, z, cp } = sampleSpline(def);
    const n = x.length;
    const segs = def.loop ? n : n - 1;
    const length = cp.at(-1)!;
    const step = length / segs;
    const tx = new Float32Array(n), tz = new Float32Array(n), raw = new Float32Array(n);
    const id = (i: number) => (def.loop ? ((i % n) + n) % n : clamp(i, 0, n - 1));
    for (let i = 0; i < n; i++) {
      const a = id(i - 1), b = id(i + 1);
      const dx = x[b]! - x[a]!, dz = z[b]! - z[a]!, l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
    }
    for (let i = 0; i < n; i++) {
      const a = id(i - 2), b = id(i + 2);
      raw[i] = (tx[a]! * tz[b]! - tz[a]! * tx[b]!) / (4 * step);
    }
    const curv = gaussian(raw, 5, !!def.loop);
    const hw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * step;
      let w = cls.hw;
      if (def.startHw) w = lerp(def.startHw, w, smoothstep(0, 60, s));
      if (def.endHw) w = lerp(def.endHw, w, smoothstep(0, 60, length - s));
      hw[i] = w;
    }
    const road: Road = {
      index, def, cls, loop: !!def.loop, n, step, length,
      x: Float32Array.from(x), y: new Float32Array(n), z: Float32Array.from(z), tx, tz, curv, bank: new Float32Array(n), hw,
      openings: [], cuts: [], nodes: [],
      bridge: def.bridge ? [cp[def.bridge[0]]!, cp[def.bridge[1]]!] : null,
      tunnel: def.tunnel ? [cp[def.tunnel[0]]!, cp[def.tunnel[1]]!] : null,
    };
    def.pts.forEach((q, i) => {
      if (!q.node) return;
      let nd = nodes.get(q.node);
      if (!nd) nodes.set(q.node, (nd = { id: q.node, x: q.x, z: q.z, y: 0, main: null, mainS: 0, arms: [], roads: [], signals: false }));
      if (Math.hypot(nd.x - q.x, nd.z - q.z) > 0.5) throw new Error(`node ${q.node} is at two places`);
      nd.roads.push({ road, s: cp[i]! });
      road.nodes.push({ id: q.node, s: cp[i]!, main: false });
    });
    return road;
  });

  const prio = (r: Road) => r.def.priority ?? r.cls.priority;
  const interior = (r: Road, s: number) => r.loop || (s > 1 && s < r.length - 1);
  for (const nd of nodes.values()) {
    const through = nd.roads.filter((q) => interior(q.road, q.s)).sort((a, b) => prio(b.road) - prio(a.road) || a.road.index - b.road.index);
    if (through.length) {
      nd.main = through[0]!.road;
      nd.mainS = through[0]!.s;
      nd.main.nodes.find((q) => q.id === nd.id)!.main = true;
    } else if (nd.roads.length > 2) throw new Error(`node ${nd.id} has no road running through it`);
  }

  // Heights and arms, main roads before the roads that attach to them.
  const done = new Set<Road>();
  const pending = [...roads];
  while (pending.length) {
    const i = pending.findIndex((r) => r.nodes.every((q) => { const nd = nodes.get(q.id)!; return !nd.main || nd.main === r || done.has(nd.main); }));
    if (i < 0) throw new Error('circular junction priorities');
    const r = pending.splice(i, 1)[0]!;
    profile(r, nodes, interior);
    done.add(r);
  }
  for (const nd of nodes.values()) {
    if (nd.main) nd.y = nd.main.y[Math.min(nd.main.n - 1, Math.round(nd.mainS / nd.main.step))]!;
    else nd.y = nd.roads[0]!.road.y[nd.roads[0]!.s < 1 ? 0 : nd.roads[0]!.road.n - 1]!;
    nd.signals = nd.id.startsWith('c') && nd.id.includes('_') && nd.arms.length === 2 && nd.id !== 'cir_s';
  }
  return { roads, nodes };
}

function profile(r: Road, nodes: Map<string, JunctionNode>, interior: (r: Road, s: number) => boolean) {
  const { def, cls, n, step } = r;
  // Banking comes first because attached roads need the height of the banked edge.
  const kv = (cls.limit / 3.6) ** 2 / 9.81;
  for (let i = 0; i < n; i++) r.bank[i] = clamp(r.curv[i]! * kv * cls.bank * 0.25, -cls.bankMax, cls.bankMax);
  r.bank.set(gaussian(r.bank, 14, r.loop));

  const known: [number, number][] = [];
  const cum: number[] = [];
  {
    // Arc length of each control point, found by nearest sample.
    let from = 0;
    for (const q of def.pts) {
      let best = 1e9, bi = from;
      for (let i = from; i < n; i++) {
        const d = Math.hypot(r.x[i]! - q.x, r.z[i]! - q.z);
        if (d < best) { best = d; bi = i; }
        if (best < 2 && d > best + 40) break;
      }
      cum.push(bi * step);
      from = bi;
    }
  }
  def.pts.forEach((q, i) => { if (q.y !== undefined) known.push([cum[i]!, q.y]); });
  const allGiven = def.pts.every((q) => q.y !== undefined || q.node) && known.length > 1 && def.pts.filter((q) => q.y === undefined).length < 2;
  let y: Float32Array;
  if (allGiven) {
    if (r.loop) { known.push([r.length + known[0]![0], known[0]![1]]); known.unshift([known.at(-2)![0] - r.length, known.at(-2)![1]]); }
    y = Float32Array.from({ length: n }, (_, i) => smoothCurve(known, i * step));
    y = gaussian(y, Math.min(cls.smooth * 0.4, 16), r.loop);
  } else {
    const nat = Float32Array.from({ length: n }, (_, i) => Math.max(naturalHeight(r.x[i]!, r.z[i]!), 2.5));
    y = gaussian(nat, cls.smooth, r.loop);
    if (known.length) {
      const off = known.map(([s, v]): [number, number] => [s, v - y[Math.min(n - 1, Math.round(s / step))]!]);
      for (let i = 0; i < n; i++) y[i]! += smoothCurve(off, i * step);
    }
    y = gaussian(y, cls.smooth * 0.35, r.loop);
  }
  r.y.set(y);

  // Attach to main roads.
  const a = newPos(), b = newPos();
  for (const q of r.nodes) {
    const nd = nodes.get(q.id)!;
    if (nd.main === r) continue;
    if (!nd.main) {
      // End-to-end joint: pin the height.
      const given = def.pts.find((k) => k.node === q.id)!.y!;
      pin(r, q.s < 1 ? 0 : r.length, 10, given);
      continue;
    }
    const main = nd.main;
    const dirs: (1 | -1)[] = interior(r, q.s) ? [1, -1] : [q.s < 1 ? 1 : -1];
    let cut0 = q.s, cut1 = q.s, m0 = q.s, m1 = q.s;
    for (const dir of dirs) {
      roadAt(main, nd.mainS, a);
      roadAt(r, q.s + dir * (a.hw + 6), b);
      const ax = b.tx * dir, az = b.tz * dir;
      const side = (-a.tz * ax + a.tx * az) > 0 ? 1 : -1;
      const along = ax * a.tx + az * a.tz;
      const sin = Math.max(0.35, Math.sqrt(1 - along * along));
      const f = Math.min(main.cls.fillet, r.cls.fillet + 2);
      const hwM = r.cls.hw;
      const reach = a.hw / sin + (hwM * Math.abs(along)) / sin + f;
      const s = q.s + dir * reach;
      const shift = (a.hw * along) / sin;
      const half = hwM / sin + f;
      const arm: Arm = { node: nd, road: r, dir, s, main, side, mainS0: nd.mainS + shift - half, mainS1: nd.mainS + shift + half };
      nd.arms.push(arm);
      main.openings.push({ side, s0: arm.mainS0, s1: arm.mainS1, arm });
      const e = roadAt(main, nd.mainS + shift, a);
      const edge = e.y - Math.sin(e.bank) * side * e.hw;
      pin(r, s, 4, edge, dir, reach);
      if (dir > 0) { cut1 = s; m1 = q.s + a.hw / sin; } else { cut0 = s; m0 = q.s - a.hw / sin; }
    }
    r.cuts.push({ s0: cut0, s1: cut1, m0, m1 });
  }
}

/** Shift the profile so that it passes through `h` around s, easing the offset out along the road. */
function pin(r: Road, s: number, flat: number, h: number, dir = 0, inner = 0) {
  const at = clamp(Math.round(s / r.step), 0, r.n - 1);
  const d = h - r.y[at]!;
  const reach = clamp(Math.abs(d) * 26, 40, 170);
  for (let i = 0; i < r.n; i++) {
    let q = i * r.step - s;
    if (r.loop) q = ((q + r.length * 1.5) % r.length) - r.length / 2;
    if (dir && q * dir < -inner) continue;
    const w = 1 - smoothstep(flat, reach, Math.abs(q));
    if (w <= 0) continue;
    r.y[i]! += d * w;
    r.bank[i]! *= 1 - (1 - smoothstep(4, 45, Math.abs(q)));
  }
  // Flatten the grade right at the pin so the surfaces meet without a kink.
  const y0 = r.y[at]!;
  for (let i = 0; i < r.n; i++) {
    const q = Math.abs(i * r.step - s);
    if (q > flat + 14 || (dir && (i * r.step - s) * dir < 0)) continue;
    r.y[i] = lerp(y0, r.y[i]!, smoothstep(0, flat + 14, q));
  }
  if (dir) for (let i = 0; i < r.n; i++) { const q = (i * r.step - s) * dir; if (q < 0 && q > -inner) r.y[i] = h; }
}
