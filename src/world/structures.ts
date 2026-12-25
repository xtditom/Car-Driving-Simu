import { clamp } from '../core/math';
import { HARBOR } from '../data/roads';
import { Surface } from '../physics/surfaces';
import type { DriveMesh } from './drivemesh';
import { newPos, offsetPoint, roadAt, type Road, type RoadPos } from './network';
import type { RoadGeometry } from './roadmesh';
import type { Terrain } from './terrain';

type P3 = [number, number, number];
/** Values of aux.x in the concrete layer. */
export const CONCRETE = { plain: 0, tile: 1, lamp: 2, steel: 3 };

const up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];

function boxAlong(g: RoadGeometry, a: P3, b: P3, half: number, hy: number, y: number) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
  g.boxes.push({
    x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 + y, z: (a[2] + b[2]) / 2, hx: half, hy, hz: l / 2 + 0.1,
    yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(b[1] - a[1], l), friction: 0.08,
  });
}

/** Even stations, so that parapets, cables and lamps line up. */
const steps = (s0: number, s1: number, d: number) => { const n = Math.max(1, Math.round((s1 - s0) / d)); return Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n); };

export function buildBridge(r: Road, [s0, s1]: [number, number], g: RoadGeometry, drive: DriveMesh, terrain: Terrain) {
  const o: RoadPos = newPos(), q: RoadPos = newPos();
  const st = steps(s0, s1, 5);
  const deck = 1.5;
  for (let i = 0; i + 1 < st.length; i++) {
    roadAt(r, st[i]!, o); roadAt(r, st[i + 1]!, q);
    const m = g.concrete.at(o.x, o.z);
    for (const side of [-1, 1] as const) {
      const P = (c: RoadPos, u: number, h: number) => up(offsetPoint(c, side * (c.hw + u)) as P3, h);
      const f = (a: P3, b: P3, c: P3, d: P3, aux = [0, 0, 0, 0]) => (side > 0 ? m.face(a, b, c, d, undefined, aux) : m.face(b, a, d, c, undefined, aux));
      // Footway, parapet inside face, top and outside face down to the soffit.
      f(P(o, 0, 0), P(o, 1.3, 0.16), P(q, 1.3, 0.16), P(q, 0, 0));
      f(P(o, 1.3, 0.16), P(o, 1.3, 0.85), P(q, 1.3, 0.85), P(q, 1.3, 0.16));
      f(P(o, 1.3, 0.85), P(o, 1.65, 0.85), P(q, 1.65, 0.85), P(q, 1.3, 0.85));
      f(P(o, 1.65, 0.85), P(o, 1.65, -deck), P(q, 1.65, -deck), P(q, 1.65, 0.85));
      drive.quad(P(o, 0, 0), P(o, 1.3, 0.16), P(q, 1.3, 0.16), P(q, 0, 0), Surface.Concrete, r.index, true);
      boxAlong(g, P(o, 1.95, 0), P(q, 1.95, 0), 0.65, 1.3, 0.6);
      // Handrail.
      m.tube(P(o, 1.45, 1.15), P(q, 1.45, 1.15), 0.05, 0.05, 5, [CONCRETE.steel, 0, 0, 0]);
      m.tube(P(o, 1.45, 0.85), P(o, 1.45, 1.15), 0.04, 0.04, 4, [CONCRETE.steel, 0, 0, 0]);
    }
    const w = o.hw + 1.65, w2 = q.hw + 1.65;
    m.face(up(offsetPoint(o, w) as P3, -deck), up(offsetPoint(o, -w) as P3, -deck), up(offsetPoint(q, -w2) as P3, -deck), up(offsetPoint(q, w2) as P3, -deck));
  }
  // Suspension towers, cables and hangers.
  const len = s1 - s0, tA = s0 + len * 0.24, tB = s0 + len * 0.76, H = 38;
  const cableY = (s: number) => {
    if (s < tA) return H * ((s - s0) / (tA - s0)) ** 1.35 + 0.8;
    if (s > tB) return H * ((s1 - s) / (s1 - tB)) ** 1.35 + 0.8;
    const t = ((s - tA) / (tB - tA)) * 2 - 1;
    return 4 + (H - 4) * t * t;
  };
  const steel = [CONCRETE.steel, 0, 0, 0];
  for (const t of [tA, tB]) {
    roadAt(r, t, o);
    const yaw = Math.atan2(-o.tx, -o.tz);
    const m = g.concrete.at(o.x, o.z);
    const mid = offsetPoint(o, 0);
    for (const side of [-1, 1]) {
      const b = offsetPoint(o, side * (o.hw + 3));
      const bed = Math.min(terrain.heightAt(b[0], b[2]), -3) - 2;
      m.box(b[0], (bed + 3) / 2, b[2], 3.2, (3 - bed) / 2, 4.2, yaw);
      m.box(b[0], (o.y + 3) / 2 + 1, b[2], 1.5, (o.y - 1) / 2, 2.1, yaw);
      m.box(b[0], o.y + H / 2 + 0.5, b[2], 1.15, H / 2 + 0.5, 1.6, yaw);
      m.box(b[0], o.y + H + 1.6, b[2], 1.5, 0.7, 2, yaw);
      g.boxes.push({ x: b[0], y: o.y + 4, z: b[2], hx: 1.2, hy: 6, hz: 1.7, yaw });
    }
    for (const h of [14, 25, 36]) m.box(mid[0], o.y + h, mid[2], o.hw + 3, 1, 1.1, yaw, undefined, true);
    m.box(mid[0], o.y - 2.6, mid[2], o.hw + 3, 1.1, 1.8, yaw, undefined, true);
  }
  const cs = steps(s0 - 12, s1 + 12, 7);
  for (const side of [-1, 1]) {
    let prev: P3 | null = null;
    for (const s of cs) {
      const c = clamp(s, s0, s1);
      roadAt(r, s, o);
      const h = s < s0 || s > s1 ? -1 : cableY(c);
      const p = up(offsetPoint(o, side * (o.hw + 1.9)) as P3, h);
      const m = g.concrete.at(o.x, o.z);
      if (prev) m.tube(prev, p, 0.24, 0.24, 7, steel);
      if (h > 2) m.tube(up(offsetPoint(o, side * (o.hw + 1.75)) as P3, 0.7), p, 0.045, 0.045, 4, steel);
      prev = p;
    }
  }
}

export function buildTunnel(r: Road, [s0, s1]: [number, number], g: RoadGeometry, drive: DriveMesh) {
  const o = newPos(), q = newPos();
  const hw = r.cls.hw, W = hw + 1.5, wall = 3.4, crown = 7.6;
  // Half section from the kerb up to the crown.
  const sec: [number, number][] = [[W, 0.16], [W, 1.6], [W, wall]];
  for (let i = 1; i <= 7; i++) { const a = (i / 7) * (Math.PI / 2); sec.push([W * Math.cos(a), wall + (crown - wall) * Math.sin(a)]); }
  const full: [number, number][] = [...sec.map(([u, h]): [number, number] => [u, h]), ...sec.slice(0, -1).reverse().map(([u, h]): [number, number] => [-u, h])];
  const st = steps(s0, s1, 6);
  const at = (c: RoadPos, u: number, h: number) => up(offsetPoint(c, u) as P3, h);
  for (let i = 0; i + 1 < st.length; i++) {
    roadAt(r, st[i]!, o); roadAt(r, st[i + 1]!, q);
    const m = g.concrete.at(o.x, o.z);
    const v0 = st[i]!, v1 = st[i + 1]!;
    let cum = 0;
    for (let k = 0; k + 1 < full.length; k++) {
      const [ua, ha] = full[k]!, [ub, hb] = full[k + 1]!;
      const d = Math.hypot(ub - ua, hb - ha);
      const tile = Math.min(ha, hb) < wall - 0.1 ? CONCRETE.tile : CONCRETE.plain;
      m.face(at(o, ua, ha), at(o, ub, hb), at(q, ub, hb), at(q, ua, ha), [v0, cum, v0, cum + d, v1, cum + d, v1, cum], [tile, 0, 0, 1]);
      cum += d;
    }
    for (const side of [-1, 1] as const) {
      const a = at(o, side * hw, 0), b = at(o, side * (hw + 0.12), 0.16), c = at(o, side * W, 0.16), a2 = at(q, side * hw, 0), b2 = at(q, side * (hw + 0.12), 0.16), c2 = at(q, side * W, 0.16);
      const f = (p: P3, k: P3, l: P3, n: P3) => (side > 0 ? m.face(p, k, l, n, undefined, [0, 0, 0, 1]) : m.face(k, p, n, l, undefined, [0, 0, 0, 1]));
      f(a, b, b2, a2); f(b, c, c2, b2);
      drive.quad(a, b, b2, a2, Surface.Concrete, r.index, true);
      drive.quad(b, c, c2, b2, Surface.Concrete, r.index, true);
      boxAlong(g, at(o, side * (W + 0.7), 0), at(q, side * (W + 0.7), 0), 0.75, 3, 2.5);
      // Lamp strips, broken into units.
      if (i % 2 === 0) {
        const l0 = at(o, side * 4.6, 6.35), l1 = at(q, side * 4.6, 6.35);
        const w = 0.22;
        const ox = -o.tz * w, oz = o.tx * w;
        m.face([l0[0] + ox, l0[1], l0[2] + oz], [l0[0] - ox, l0[1], l0[2] - oz], [l1[0] - ox, l1[1], l1[2] - oz], [l1[0] + ox, l1[1], l1[2] + oz], undefined, [CONCRETE.lamp, 1, 0, 1]);
      }
    }
  }
  // Portals: a headwall around the bore, and a volume in which the terrain is not drawn.
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
    roadAt(r, s, o);
    const m = g.concrete.at(o.x, o.z);
    const face = (pts: P3[]) => { const [a, b, c, d] = pts as [P3, P3, P3, P3]; if (dir > 0) m.face(a, b, c, d); else m.face(b, a, d, c); };
    const X = W + 8, top = 12.5;
    const lift = (u: number, h: number, out = 0): P3 => { const p = at(o, u, h); return [p[0] + o.tx * dir * out, p[1], p[2] + o.tz * dir * out]; };
    const ring: [number, number][] = [[W, -3], ...full, [-W, -3]];
    const outer = (u: number, h: number): [number, number] => {
      if (h <= wall) return [u > 0 ? X : -X, h];
      const a = Math.atan2((h - wall) / (crown - wall), u / W);
      const c = Math.cos(a), sn = Math.sin(a), k = Math.min(X / Math.max(Math.abs(c), 1e-3), (top - wall) / Math.max(sn, 1e-3));
      return [c * k, wall + sn * k];
    };
    for (let k = 0; k + 1 < ring.length; k++) {
      const a = ring[k]!, b = ring[k + 1]!, A = outer(...a), B = outer(...b);
      // Seen from outside, in front of the bore.
      face([lift(b[0], b[1], 0.5), lift(a[0], a[1], 0.5), lift(A[0], A[1], 0.5), lift(B[0], B[1], 0.5)]);
      // Lip of the arch, and coping along the outer edge.
      face([lift(a[0], a[1], 0.5), lift(b[0], b[1], 0.5), lift(b[0], b[1], -0.2), lift(a[0], a[1], -0.2)]);
      face([lift(B[0], B[1], 0.5), lift(A[0], A[1], 0.5), lift(A[0], A[1], -7), lift(B[0], B[1], -7)]);
    }
    const c = lift(0, top + 0.5, 0.3);
    m.box(c[0], c[1], c[2], X + 0.6, 0.55, 0.9, Math.atan2(-o.tx, -o.tz), undefined, true);
    for (const side of [-1, 1]) boxAlong(g, lift(side * (W + 4.6), 0, 0.4), lift(side * (W + 4.6), 0, -2), 4, 5, 3);
    g.portals.push({ x: o.x, y: o.y, z: o.z, tx: -o.tx * dir, tz: -o.tz * dir, half: W + 0.4, length: 26, height: crown + 0.6 });
  }
}

/** Quay wall along the harbour front. */
export function buildQuay(g: RoadGeometry, drive: DriveMesh) {
  const x0 = HARBOR.x0 - 6, x1 = HARBOR.x0 + 8, y = HARBOR.y + 0.14;
  const z0 = HARBOR.z0 - 4, z1 = HARBOR.z1 + 4;
  for (let z = z0; z < z1; z += 24) {
    const e = Math.min(z + 24, z1), m = g.concrete.at((x0 + x1) / 2, (z + e) / 2);
    m.box((x0 + x1) / 2, y - 5, (z + e) / 2, (x1 - x0) / 2, 5, (e - z) / 2);
    // Bollards and a low steel edge.
    m.box(x0 + 0.25, y + 0.12, (z + e) / 2, 0.25, 0.12, (e - z) / 2, 0, [CONCRETE.steel, 0, 0, 0]);
    for (const b of [z + 6, z + 18]) if (b < e) { m.tube([x0 + 1.2, y, b], [x0 + 1.2, y + 0.55, b], 0.22, 0.2, 8, [CONCRETE.steel, 0, 0, 0]); m.tube([x0 + 1.2, y + 0.55, b], [x0 + 1.2, y + 0.7, b], 0.34, 0.3, 8, [CONCRETE.steel, 0, 0, 0]); }
    drive.quad([x0, y, z], [x0, y, e], [x1, y, e], [x1, y, z], Surface.Concrete, -1, true);
  }
  g.boxes.push({ x: x0 - 0.4, y: y + 0.4, z: (z0 + z1) / 2, hx: 0.6, hy: 0.7, hz: (z1 - z0) / 2, yaw: 0 });
}
