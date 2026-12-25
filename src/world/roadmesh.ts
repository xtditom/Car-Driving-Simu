import { clamp, lerp, smoothstep } from '../core/math';
import { CITY, type RoadClass } from '../data/roads';
import type { BoxCollider } from '../physics/world';
import { Surface } from '../physics/surfaces';
import type { DriveMesh } from './drivemesh';
import { ChunkedMesh, type MeshBuf } from './meshbuf';
import { newPos, offsetPoint, roadAt, type Arm, type Network, type Road } from './network';
import type { Terrain } from './terrain';
import { buildBridge, buildTunnel } from './structures';

type P3 = [number, number, number];

export const ROAD_STYLE: Record<RoadClass, number> = {
  highway: 0, country: 1, mountain: 2, avenue: 3, street: 4, dock: 5, access: 6, gravel: 7, dirt: 8, circuit: 9,
};
/** Bits in the marking mask of the `pave` layer. */
const MARK = { left: 1, centre: 2, right: 4 };

export interface Portal { x: number; y: number; z: number; tx: number; tz: number; half: number; length: number; height: number; }

/** All static road geometry by material layer, with the colliders that belong to it. */
export interface RoadGeometry {
  /** Asphalt. aux = half width, style, marking mask, per-road random. uv = lateral metres, metres along. */
  pave: ChunkedMesh;
  /** Gravel and dirt tracks. aux = half width, style, 0, random. */
  loose: ChunkedMesh;
  /** Verge between pavement and terrain. aux = opacity, desert share, 0, 0. */
  shoulder: ChunkedMesh;
  kerb: ChunkedMesh;
  /** City paving and kerb stones. */
  paving: ChunkedMesh;
  /** Painted decals. aux.x = kind. */
  decal: ChunkedMesh;
  /** Bridges, tunnel, walls. aux.x = kind, aux.y = glow. */
  concrete: ChunkedMesh;
  /** Galvanised guardrails and other metal. */
  rail: ChunkedMesh;
  boxes: BoxCollider[];
  portals: Portal[];
  /** Where guardrails stand: road, side, from, to. */
  railRuns: { road: number; side: -1 | 1; s0: number; s1: number }[];
}

export const newRoadGeometry = (): RoadGeometry => ({
  pave: new ChunkedMesh(), loose: new ChunkedMesh(), shoulder: new ChunkedMesh(), kerb: new ChunkedMesh(), paving: new ChunkedMesh(),
  decal: new ChunkedMesh(), concrete: new ChunkedMesh(), rail: new ChunkedMesh(), boxes: [], portals: [], railRuns: [],
});

export const isLoose = (r: Road) => r.def.cls === 'gravel' || r.def.cls === 'dirt';
const isCity = (r: Road) => r.def.cls === 'street' || r.def.cls === 'avenue';
const surfaceOf = (r: Road): Surface => (r.def.cls === 'gravel' ? Surface.Gravel : r.def.cls === 'dirt' ? Surface.Dirt : Surface.Asphalt);

/** Arc-length stations between two points: closer together in bends. */
export function stations(r: Road, s0: number, s1: number, max = 5): number[] {
  const out = [s0];
  const o = newPos();
  let s = s0;
  while (s < s1 - 0.05) {
    const k = Math.max(Math.abs(roadAt(r, s, o).curv), Math.abs(roadAt(r, s + 4, o).curv));
    s += clamp(Math.sqrt(0.2 / Math.max(k, 1e-4)), 1.8, max);
    out.push(s > s1 - 1 ? s1 : s);
  }
  return out;
}

const normalAt = (o: ReturnType<typeof newPos>): P3 => {
  // Along (t, grade) crossed with the banked side vector.
  const sb = Math.sin(o.bank);
  const ax = o.tx, ay = o.grade, az = o.tz, bx = -o.tz, by = -sb, bz = o.tx;
  const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
  const l = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1);
  return [nx / l, ny / l, nz / l];
};

export function buildRoadGeometry(net: Network, terrain: Terrain, drive: DriveMesh): RoadGeometry {
  const g = newRoadGeometry();
  for (const r of net.roads) {
    pavement(r, g, drive);
    edges(r, g, terrain, drive);
    if (r.bridge) buildBridge(r, r.bridge, g, drive, terrain);
    if (r.tunnel) buildTunnel(r, r.tunnel, g, drive);
  }
  for (const nd of net.nodes.values()) for (const arm of nd.arms) {
    pad(arm, g, terrain, drive);
    if (isCity(arm.road)) crossing(arm, g);
    else if (!isLoose(arm.road)) stopLine(arm, g);
  }
  cityBlocks(g, drive);
  return g;
}

/** Split a road into runs that are paved and share one set of markings. */
function spans(r: Road): { s0: number; s1: number; mask: number }[] {
  const br = new Set<number>([0, r.length]);
  for (const c of r.cuts) { br.add(c.s0); br.add(c.s1); }
  for (const o of r.openings) { br.add(o.s0); br.add(o.s1); }
  const cuts: { s0: number; s1: number }[] = [...r.cuts];
  if (r.loop) for (const c of r.cuts) { cuts.push({ s0: c.s0 + r.length, s1: c.s1 + r.length }, { s0: c.s0 - r.length, s1: c.s1 - r.length }); }
  const pts = [...br].map((s) => clamp(s, 0, r.length)).sort((a, b) => a - b);
  const out: { s0: number; s1: number; mask: number }[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const s0 = pts[i]!, s1 = pts[i + 1]!, m = (s0 + s1) / 2;
    if (s1 - s0 < 0.02 || cuts.some((c) => m > c.s0 && m < c.s1)) continue;
    let mask = MARK.left | MARK.centre | MARK.right;
    for (const o of r.openings) {
      if (m < o.s0 || m > o.s1) continue;
      if (isCity(r)) mask = 0;
      else mask &= ~(o.side < 0 ? MARK.left : MARK.right);
    }
    out.push({ s0, s1, mask });
  }
  return out;
}

function pavement(r: Road, g: RoadGeometry, drive: DriveMesh) {
  const layer = isLoose(r) ? g.loose : g.pave;
  const style = ROAD_STYLE[r.def.cls], surf = surfaceOf(r), seed = (r.index * 0.37) % 1;
  const o = newPos();
  for (const sp of spans(r)) {
    const st = stations(r, sp.s0, sp.s1);
    let prev: { p: P3[]; n: P3; s: number } | null = null;
    let buf: MeshBuf | null = null, last: number[] = [];
    for (const s of st) {
      roadAt(r, s, o);
      const n = normalAt(o);
      const p = [-1, 0, 1].map((k) => offsetPoint(o, k * o.hw) as P3);
      const b = layer.at(o.x, o.z);
      const emit = (m: MeshBuf, q: P3[], nn: P3, ss: number, hw: number) => q.map((v, i) => m.vert(v[0], v[1], v[2], nn[0], nn[1], nn[2], (i - 1) * hw, ss, hw, style, sp.mask, seed));
      if (prev) {
        if (b !== buf) { last = emit(b, prev.p, prev.n, prev.s, o.hw); buf = b; }
        const now = emit(b, p, n, s, o.hw);
        for (let i = 0; i < 2; i++) b.quad(last[i]!, last[i + 1]!, now[i + 1]!, now[i]!);
        for (let i = 0; i < 2; i++) drive.quad(prev.p[i]!, prev.p[i + 1]!, p[i + 1]!, p[i]!, surf, r.index, true);
        last = now;
      } else { buf = b; last = emit(b, p, n, s, o.hw); }
      prev = { p, n, s };
    }
  }
}

/** Runs along one side of a road that carry a normal verge (not a junction mouth, bridge or tunnel). */
function sideRuns(r: Road, side: -1 | 1): [number, number][] {
  const blocks: [number, number][] = r.cuts.map((c) => [c.s0, c.s1]);
  for (const o of r.openings) if (o.side === side) blocks.push([o.s0, o.s1]);
  if (r.bridge) blocks.push(r.bridge);
  if (r.tunnel) blocks.push(r.tunnel);
  if (r.loop) for (const [a, b] of [...blocks]) blocks.push([a + r.length, b + r.length], [a - r.length, b - r.length]);
  blocks.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let s = 0;
  for (const [a, b] of blocks) {
    if (a > s + 0.02) out.push([s, Math.min(a, r.length)]);
    s = Math.max(s, b);
    if (s >= r.length) break;
  }
  if (s < r.length - 0.02) out.push([s, r.length]);
  return out;
}

const inCity = (x: number, z: number) => x > CITY.x0 + 2 && x < CITY.x1 - 2 && z > CITY.z0 + 2 && z < CITY.z1 - 2;

interface EdgePoint { p: P3; out: [number, number]; s: number; sh: number; }

function edges(r: Road, g: RoadGeometry, terrain: Terrain, drive: DriveMesh) {
  const o = newPos();
  for (const side of [-1, 1] as const) {
    for (const [a, b] of sideRuns(r, side)) {
      const line: EdgePoint[] = [];
      const flush = () => { if (line.length > 1) verge(line, isCity(r), g, terrain, drive, r); line.length = 0; };
      for (const s of stations(r, a, b)) {
        roadAt(r, s, o);
        const probe = offsetPoint(o, side * (o.hw + 3));
        if (isCity(r) && inCity(probe[0], probe[2])) { flush(); continue; }
        line.push({ p: offsetPoint(o, side * o.hw) as P3, out: [-o.tz * side, o.tx * side], s, sh: r.cls.shoulder });
      }
      flush();
      if (r.def.cls === 'circuit') kerbs(r, side, a, b, g, drive);
      if (!isCity(r)) rails(r, side, a, b, g, terrain);
    }
  }
}

/**
 * Strip from a paved edge down to the terrain. In the city it is a kerb and footway, elsewhere a gravel verge.
 * It meets the terrain and then dives under it, so there is no step to fall off.
 */
function verge(line: EdgePoint[], city: boolean, g: RoadGeometry, terrain: Terrain, drive: DriveMesh, r: Road) {
  let prev: P3[] | null = null, buf: MeshBuf | null = null, last: number[] = [];
  const layer = city ? g.paving : g.shoulder;
  for (const e of line) {
    const at = (d: number, dy: number): P3 => [e.p[0] + e.out[0] * d, e.p[1] + dy, e.p[2] + e.out[1] * d];
    const ground = (d: number, dy = 0.015): P3 => {
      const q = at(d, 0);
      q[1] = terrain.heightAt(q[0], q[2]) + dy;
      return q;
    };
    const pts = city
      ? [at(0, -0.04), at(0.16, 0.13), at(5.4, 0.15), ground(6.2), ground(7, -0.3)]
      : [at(0, -0.004), at(e.sh, -0.05), ground(e.sh + 1.9), ground(e.sh + 2.7, -0.3)];
    const alpha = city ? [1, 1, 1, 1, 1] : [1, 1, 0, 0];
    const b = layer.at(e.p[0], e.p[2]);
    const cov = terrain.coverAt(e.p[0], e.p[2])[0];
    const emit = (m: MeshBuf, q: P3[]) => q.map((v, i) => {
      const w = q[Math.max(0, i - 1)]!, x = q[Math.min(q.length - 1, i + 1)]!;
      const dl = Math.hypot(x[0] - w[0], x[2] - w[2]) || 1, dy = x[1] - w[1];
      const l = Math.hypot(dl, dy);
      return m.vert(v[0], v[1], v[2], (-e.out[0] * dy) / l, dl / l, (-e.out[1] * dy) / l, v[0], v[2], alpha[i]!, cov, i, 0);
    });
    if (prev) {
      if (b !== buf) { last = emit(b, prev); buf = b; }
      const now = emit(b, pts);
      for (let i = 0; i + 1 < pts.length; i++) {
        const A = prev[i]!, B = prev[i + 1]!, C = pts[i + 1]!, D = pts[i]!;
        const up = (B[0] - A[0]) * (D[2] - A[2]) - (D[0] - A[0]) * (B[2] - A[2]) < 0;
        if (up) b.quad(last[i]!, last[i + 1]!, now[i + 1]!, now[i]!); else b.quad(last[i]!, now[i]!, now[i + 1]!, last[i + 1]!);
        const surf = city ? Surface.Concrete : cov > 0.5 ? Surface.Sand : Surface.Gravel;
        drive.quad(A, B, C, D, surf, r.index, city && i < 2);
      }
      last = now;
    } else { buf = b; last = emit(b, pts); }
    prev = pts;
  }
}

function kerbs(r: Road, side: -1 | 1, a: number, b: number, g: RoadGeometry, drive: DriveMesh) {
  const o = newPos();
  const curved = (s: number) => {
    for (let d = -14; d <= 14; d += 7) if (Math.abs(roadAt(r, s + d, o).curv) > 1 / 150) return true;
    return false;
  };
  let prev: P3[] | null = null, last: number[] = [], buf: MeshBuf | null = null;
  for (const s of stations(r, a, b, 3)) {
    if (!curved(s)) { prev = null; continue; }
    roadAt(r, s, o);
    const h = o.hw;
    const pts = ([[0, 0.004], [0.5, 0.05], [1.15, 0.03], [1.2, -0.06]] as const).map(([u, dy]) => { const q = offsetPoint(o, side * (h + u)) as P3; q[1] += dy; return q; });
    const m = g.kerb.at(o.x, o.z);
    const emit = (q: P3[]) => q.map((v, i) => m.vert(v[0], v[1], v[2], 0, 1, 0, i / 3, s, 0));
    if (prev) {
      if (m !== buf) { last = emit(prev); buf = m; }
      const now = emit(pts);
      for (let i = 0; i < 3; i++) {
        if (side > 0) m.quad(last[i]!, last[i + 1]!, now[i + 1]!, now[i]!); else m.quad(last[i]!, now[i]!, now[i + 1]!, last[i + 1]!);
        if (i < 2) drive.quad(prev[i]!, prev[i + 1]!, pts[i + 1]!, pts[i]!, Surface.Kerb, r.index, true);
      }
      last = now;
    } else { buf = m; last = emit(pts); }
    prev = pts;
  }
}

/** Guardrails appear by rule: wherever the ground beyond the verge drops away or water is close. */
function rails(r: Road, side: -1 | 1, a: number, b: number, g: RoadGeometry, terrain: Terrain) {
  if (isLoose(r) || r.def.cls === 'dock' || r.def.cls === 'access') return;
  const o = newPos();
  const off = r.cls.shoulder + (r.def.cls === 'circuit' ? 5.5 : 0.35);
  const step = 4;
  const count = Math.floor((b - a) / step);
  if (count < 6) return;
  const need: boolean[] = [];
  for (let i = 0; i <= count; i++) {
    roadAt(r, a + i * step, o);
    let drop = 0;
    for (const d of [7, 11, 16]) {
      const q = offsetPoint(o, side * (o.hw + d));
      drop = Math.max(drop, (o.y - terrain.heightAt(q[0], q[2])) / (d * 0.32 + 0.4));
    }
    // Outside of fast bends on the circuit and the pass always gets one.
    const outer = o.curv * side < 0 && Math.abs(o.curv) > (r.def.cls === 'circuit' ? 1 / 220 : 1 / 90);
    need.push(drop > 1 || (outer && (r.def.cls === 'circuit' || r.def.cls === 'mountain')));
  }
  const grow = need.map((_, i) => { for (let k = -4; k <= 4; k++) if (need[i + k]) return true; return false; });
  let i = 0;
  while (i <= count) {
    if (!grow[i]) { i++; continue; }
    let j = i;
    while (j < count && grow[j + 1]) j++;
    if (j - i >= 5) railRun(r, side, a + i * step, a + j * step, off, g, terrain);
    i = j + 1;
  }
}

function railRun(r: Road, side: -1 | 1, s0: number, s1: number, off: number, g: RoadGeometry, terrain: Terrain) {
  g.railRuns.push({ road: r.index, side, s0, s1 });
  const o = newPos();
  // W-beam profile: outward offset, height.
  const prof: [number, number][] = [[0.02, 0.42], [-0.05, 0.47], [-0.05, 0.53], [0.02, 0.58], [-0.05, 0.63], [-0.05, 0.69], [0.02, 0.74]];
  let prev: P3[] | null = null, last: number[] = [], buf: MeshBuf | null = null, pPrev: P3 | null = null, sp = s0;
  for (const s of stations(r, s0, s1, 4)) {
    roadAt(r, s, o);
    const u = side * (o.hw + off);
    const base = offsetPoint(o, u) as P3;
    base[1] = Math.max(terrain.heightAt(base[0], base[2]), base[1] - 0.35);
    const ox = -o.tz * side, oz = o.tx * side;
    const ends = Math.min(1, Math.min(s - s0, s1 - s) / 6);
    const pts = prof.map(([d, h]): P3 => [base[0] + ox * d, base[1] + h - (1 - ends) * 0.4, base[2] + oz * d]);
    const m = g.rail.at(o.x, o.z);
    const emit = (q: P3[]) => q.map((v, i) => m.vert(v[0], v[1], v[2], -ox * 0.94, i % 3 === 0 ? 0.3 : 0, -oz * 0.94, s, i / 6, 0, 0));
    if (prev) {
      if (m !== buf) { last = emit(prev); buf = m; }
      const now = emit(pts);
      for (let i = 0; i < 6; i++) m.quad(last[i]!, last[i + 1]!, now[i + 1]!, now[i]!);
      last = now;
      const q = pPrev!, dx = base[0] - q[0], dz = base[2] - q[2], l = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dx, -dz);
      g.boxes.push({
        x: (base[0] + q[0]) / 2 + ox * 0.6, y: (base[1] + q[1]) / 2 + 0.5, z: (base[2] + q[2]) / 2 + oz * 0.6, hx: 0.6, hy: 1.1, hz: l / 2 + 0.05,
        yaw, pitch: Math.atan2(base[1] - q[1], l), friction: 0.08,
      });
    } else { buf = m; last = emit(pts); }
    if (s - sp > 3.9 || s === s0) {
      sp = s;
      m.box(base[0] + ox * 0.12, base[1] + 0.2 - (1 - ends) * 0.3, base[2] + oz * 0.12, 0.05, 0.5, 0.07, Math.atan2(-o.tx, -o.tz), [1, 0, 0, 0]);
    }
    prev = pts; pPrev = base;
  }
}

/** Mouth where an attached road meets the edge of a main road: a Coons patch with rounded corners. */
function pad(arm: Arm, g: RoadGeometry, terrain: Terrain, drive: DriveMesh) {
  const { road: r, main } = arm;
  const o = newPos();
  const NU = 12, NV = 8;
  const M = (u: number): P3 => { roadAt(main, lerp(arm.mainS0, arm.mainS1, u), o); return offsetPoint(o, arm.side * o.hw) as P3; };
  roadAt(r, arm.s, o);
  const e = { ...o };
  const L = offsetPoint(e, -e.hw) as P3, R = offsetPoint(e, e.hw) as P3;
  const m0 = M(0), m1 = M(1);
  const d = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const flip = d(L, m0) + d(R, m1) > d(R, m0) + d(L, m1);
  const e0 = flip ? R : L, e1 = flip ? L : R;
  const E = (u: number): P3 => [lerp(e0[0], e1[0], u), lerp(e0[1], e1[1], u), lerp(e0[2], e1[2], u)];
  const corner = (m: P3, s: number, q: P3) => {
    roadAt(main, s, o);
    const det = o.tx * e.tz - o.tz * e.tx || 1e-6;
    const k = ((q[0] - m[0]) * e.tz - (q[2] - m[2]) * e.tx) / det;
    const c: P3 = [m[0] + o.tx * k, m[1], m[2] + o.tz * k];
    // The verge lies on the far side of the curve from the point where the two edges would cross.
    const land: [number, number] = [(m[0] + q[0]) / 2 - c[0], (m[2] + q[2]) / 2 - c[2]];
    const curve = (t: number): P3 => {
      const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), w = t * t, h = smoothstep(0, 1, t);
      return [a * m[0] + b * c[0] + w * q[0], lerp(m[1], q[1], h), a * m[2] + b * c[2] + w * q[2]];
    };
    return Object.assign(curve, { land });
  };
  const C0 = corner(m0, arm.mainS0, e0), C1 = corner(m1, arm.mainS1, e1);
  const pts: P3[][] = [];
  for (let j = 0; j <= NV; j++) {
    const v = j / NV, l = C0(v), q = C1(v), row: P3[] = [], hv = smoothstep(0, 1, v);
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, a = M(u), b = E(u);
      const f = (k: 0 | 2) => (1 - v) * a[k] + v * b[k] + (1 - u) * l[k] + u * q[k] - ((1 - u) * (1 - v) * m0[k] + u * (1 - v) * m1[k] + (1 - u) * v * e0[k] + u * v * e1[k]);
      row.push([f(0), lerp(a[1], b[1], hv), f(2)]);
    }
    pts.push(row);
  }
  const buf = (isLoose(r) ? g.loose : g.pave).at(e.x, e.z);
  const base = buf.verts, surf = surfaceOf(r), style = isLoose(r) ? ROAD_STYLE[r.def.cls] : 10;
  const at = (i: number, j: number) => pts[clamp(j, 0, NV)]![clamp(i, 0, NU)]!;
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const p = at(i, j), a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), q = at(i, j + 1);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = q[0] - c[0], vy = q[1] - c[1], vz = q[2] - c[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const k = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
    nx *= k; ny *= k; nz *= k;
    // Lateral coordinate runs across the arm so that loose tracks keep their ruts.
    buf.vert(p[0], p[1], p[2], nx, ny, nz, lerp(-e.hw, e.hw, flip ? 1 - i / NU : i / NU), j * 1.2 + r.index, e.hw, style, 0, 0.5);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const A = at(i, j), B = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1);
    const k = base + j * (NU + 1) + i, up = (B[0] - A[0]) * (D[2] - A[2]) - (D[0] - A[0]) * (B[2] - A[2]) < 0;
    if (up) buf.quad(k, k + 1, k + NU + 2, k + NU + 1); else buf.quad(k, k + NU + 1, k + NU + 2, k + 1);
    drive.quad(A, B, C, D, surf, r.index, true);
  }
  // Verge around both corners, unless a city block already fills them.
  for (const curve of [C0, C1]) {
    const mid = curve(0.5);
    const line: EdgePoint[] = [];
    let inner = false;
    for (let j = 0; j <= NV; j++) {
      const t = j / NV, p = curve(t), a = curve(Math.max(0, t - 0.05)), b = curve(Math.min(1, t + 0.05));
      let ox = b[2] - a[2], oz = -(b[0] - a[0]);
      const l = Math.hypot(ox, oz) || 1;
      ox /= l; oz /= l;
      if (curve.land[0] * ox + curve.land[1] * oz < 0) { ox = -ox; oz = -oz; }
      if (inCity(mid[0] + ox * 3, mid[2] + oz * 3)) inner = true;
      line.push({ p, out: [ox, oz], s: t, sh: lerp(main.cls.shoulder, r.cls.shoulder, t) });
    }
    if (!(inner && isCity(r))) verge(line, isCity(r) || isCity(main), g, terrain, drive, r);
  }
}

const DECAL = { zebra: 0, stop: 1 };

function decalQuad(r: Road, s: number, len: number, u0: number, u1: number, kind: number, g: RoadGeometry) {
  const o = newPos();
  const a = roadAt(r, s - len / 2, { ...o }), b = roadAt(r, s + len / 2, { ...o });
  const lift = (p: P3): P3 => [p[0], p[1] + 0.012, p[2]];
  const m = g.decal.at(a.x, a.z), w = u1 - u0;
  m.face(lift(offsetPoint(a, u0) as P3), lift(offsetPoint(a, u1) as P3), lift(offsetPoint(b, u1) as P3), lift(offsetPoint(b, u0) as P3), [0, 0, w, 0, w, len, 0, len], [kind, 0, 0, 0]);
}

function stopLine(arm: Arm, g: RoadGeometry) {
  const { road: r, dir } = arm;
  const hw = r.cls.hw, lane = dir < 0 ? [0.15, hw - 0.25] : [-hw + 0.25, -0.15];
  decalQuad(r, arm.s + dir * 0.6, 0.45, lane[0]!, lane[1]!, DECAL.stop, g);
}

function crossing(arm: Arm, g: RoadGeometry) {
  const { road: r, dir, main } = arm;
  const hw = r.cls.hw;
  decalQuad(r, arm.s + dir * 2, 3, -hw + 0.3, hw - 0.3, DECAL.zebra, g);
  const lane = dir < 0 ? [0.15, hw - 0.25] : [-hw + 0.25, -0.15];
  decalQuad(r, arm.s + dir * 4.6, 0.45, lane[0]!, lane[1]!, DECAL.stop, g);
  // The main road is crossed once per junction, so only one of its arms draws the bands.
  if (arm !== arm.node.arms[0] || !arm.node.signals) return;
  const mh = main.cls.hw;
  for (const [s, sg] of [[arm.mainS0 - 2, 1], [arm.mainS1 + 2, -1]] as const) {
    decalQuad(main, s, 3, -mh + 0.3, mh - 0.3, DECAL.zebra, g);
    const l = sg > 0 ? [0.15, mh - 0.25] : [-mh + 0.25, -0.15];
    decalQuad(main, s - sg * 2.6, 0.45, l[0]!, l[1]!, DECAL.stop, g);
  }
}

/** Raised city blocks between the streets, with kerbs that follow the same corner curves as the junction pads. */
function cityBlocks(g: RoadGeometry, drive: DriveMesh) {
  for (const b of cityBlockOutlines()) {
    const m = g.paving.at(b.cx, b.cz);
    const n = b.outline.length, y = CITY.y;
    const lo: number[] = [], hi: number[] = [];
    const top: P3[] = [];
    b.outline.forEach(([x, z]) => {
      const dx = b.cx - x, dz = b.cz - z, l = Math.hypot(dx, dz);
      const ix = x + (dx / l) * 0.2, iz = z + (dz / l) * 0.2;
      lo.push(m.vert(x, y - 0.08, z, -dx / l * 0.8, 0.6, -dz / l * 0.8, x, z, 1, 0, 0, 0));
      hi.push(m.vert(ix, y + 0.14, iz, 0, 1, 0, ix, iz, 1, 0, 1, 0));
      top.push([ix, y + 0.14, iz]);
    });
    const c: P3 = [b.cx, y + 0.14, b.cz];
    const mid = m.vert(b.cx, y + 0.14, b.cz, 0, 1, 0, b.cx, b.cz, 1, 0, 2, 0);
    const hi2 = top.map((p) => m.vert(p[0], p[1], p[2], 0, 1, 0, p[0], p[2], 1, 0, 2, 0));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [x0, z0] = b.outline[i]!, [x1, z1] = b.outline[j]!;
      m.quad(lo[i]!, lo[j]!, hi[j]!, hi[i]!);
      m.tri(hi2[i]!, hi2[j]!, mid);
      drive.quad([x0, y - 0.02, z0], [x1, y - 0.02, z1], top[j]!, top[i]!, Surface.Concrete, -1, true);
      drive.tri(top[i]!, top[j]!, c, Surface.Concrete, -1, true);
    }
  }
}

export interface CityBlock { cx: number; cz: number; x0: number; x1: number; z0: number; z1: number; outline: [number, number][]; }

/** Counter-clockwise seen from above, so that the paving faces up. */
export function cityBlockOutlines(): CityBlock[] {
  const hwX = (x: number) => (x === -680 ? 7.6 : 5), hwZ = (z: number) => (z === 240 ? 7.6 : 5);
  const out: CityBlock[] = [];
  for (let i = 0; i + 1 < CITY.xs.length; i++) for (let j = 0; j + 1 < CITY.zs.length; j++) {
    const x0 = CITY.xs[i]! + hwX(CITY.xs[i]!), x1 = CITY.xs[i + 1]! - hwX(CITY.xs[i + 1]!);
    const z0 = CITY.zs[j]! + hwZ(CITY.zs[j]!), z1 = CITY.zs[j + 1]! - hwZ(CITY.zs[j + 1]!);
    const o: [number, number][] = [];
    // Corners in order: north-west, south-west, south-east, north-east.
    const cs: [number, number, number, number, boolean][] = [
      [x0, z0, 1, 1, i === 0 && j === 0], [x0, z1, 1, -1, i === 0 && j === 3], [x1, z1, -1, -1, i === 3 && j === 3], [x1, z0, -1, 1, i === 3 && j === 0],
    ];
    cs.forEach(([x, z, sx, sz, big], k) => {
      const f = big ? 21 : 6, alongXFirst = k % 2 === 0;
      for (let q = 0; q <= 8; q++) {
        const t = q / 8;
        if (big) {
          const a = (t * Math.PI) / 2, u = 1 - Math.sin(a), v = 1 - Math.cos(a);
          o.push(alongXFirst ? [x + sx * f * u, z + sz * f * v] : [x + sx * f * v, z + sz * f * u]);
        } else {
          const u = (1 - t) * (1 - t), v = t * t;
          o.push(alongXFirst ? [x + sx * f * u, z + sz * f * v] : [x + sx * f * v, z + sz * f * u]);
        }
      }
    });
    out.push({ cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, x0, x1, z0, z1, outline: o });
  }
  return out;
}
