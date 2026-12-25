import * as THREE from 'three';

export type V3 = [number, number, number];

/** What a triangle is made of. Colour is linear rgb. light: see LIGHT. rim marks parts coloured by the owner or drawn with a pattern: see TAG. */
export interface Mat { c: V3; metal: number; rough: number; light?: number; rim?: number; }
export const LIGHT = { none: 0, head: 1, drl: 2, tail: 3, brake: 4, reverse: 5, left: 6, right: 7, glow: 8 } as const;

export const TAG = { rim: 1, caliper: 2, carbon: 3 } as const;

export const M = {
  black: { c: [0.012, 0.012, 0.013], metal: 0, rough: 0.72 } as Mat,
  gloss: { c: [0.008, 0.008, 0.009], metal: 0, rough: 0.12 } as Mat,
  rubber: { c: [0.016, 0.016, 0.017], metal: 0, rough: 0.88 } as Mat,
  gap: { c: [0.002, 0.002, 0.002], metal: 0, rough: 0.95 } as Mat,
  chrome: { c: [0.78, 0.79, 0.8], metal: 1, rough: 0.12 } as Mat,
  steel: { c: [0.42, 0.43, 0.44], metal: 0.9, rough: 0.42 } as Mat,
  disc: { c: [0.36, 0.35, 0.34], metal: 0.9, rough: 0.36 } as Mat,
  carbon: { c: [0.016, 0.0165, 0.018], metal: 0, rough: 0.3, rim: TAG.carbon } as Mat,
  under: { c: [0.01, 0.01, 0.01], metal: 0, rough: 0.95 } as Mat,
  silver: { c: [0.5, 0.51, 0.52], metal: 0.8, rough: 0.35 } as Mat,
  cloth: { c: [0.03, 0.031, 0.034], metal: 0, rough: 0.92 } as Mat,
  tan: { c: [0.2, 0.105, 0.05], metal: 0, rough: 0.7 } as Mat,
  head: { c: [1, 0.97, 0.9], metal: 0, rough: 0.2, light: LIGHT.head } as Mat,
  drl: { c: [0.9, 0.96, 1], metal: 0, rough: 0.2, light: LIGHT.drl } as Mat,
  tail: { c: [0.55, 0.012, 0.01], metal: 0, rough: 0.16, light: LIGHT.tail } as Mat,
  brake: { c: [0.6, 0.014, 0.01], metal: 0, rough: 0.16, light: LIGHT.brake } as Mat,
  reverse: { c: [0.75, 0.75, 0.72], metal: 0, rough: 0.2, light: LIGHT.reverse } as Mat,
  amber: { c: [0.8, 0.26, 0.02], metal: 0, rough: 0.2, light: LIGHT.left } as Mat,
  rim: { c: [1, 1, 1], metal: 0.85, rough: 0.28, rim: 1 } as Mat,
};

/** Triangle soup with material attributes. Normals are found at the end, split at creases. */
export class Soup {
  p: number[] = [];
  m: Mat[] = [];
  /** Emit every triangle mirrored across x = 0 as well. */
  mirror = false;
  /** Offset applied to everything added. */
  o: V3 = [0, 0, 0];

  /** Shading normals known from the surface itself; they win over averaged triangle normals. */
  private known = new Map<string, V3>();
  guide(p: V3, n: V3) {
    const [ox, oy, oz] = this.o, set = (x: number, k: number) => { const key = posKey(x, p[1] + oy, p[2] + oz); if (!this.known.has(key)) this.known.set(key, [n[0] * k, n[1], n[2]]); };
    set(p[0] + ox, 1); if (this.mirror) set(-p[0] - ox, -1);
  }

  tri(a: V3, b: V3, c: V3, m: Mat) {
    const [ox, oy, oz] = this.o;
    this.p.push(a[0] + ox, a[1] + oy, a[2] + oz, b[0] + ox, b[1] + oy, b[2] + oz, c[0] + ox, c[1] + oy, c[2] + oz);
    this.m.push(m);
    if (this.mirror) {
      const k = m.light === LIGHT.left ? { ...m, light: LIGHT.right } : m;
      this.p.push(-a[0] - ox, a[1] + oy, a[2] + oz, -c[0] - ox, c[1] + oy, c[2] + oz, -b[0] - ox, b[1] + oy, b[2] + oz);
      this.m.push(k);
    }
  }
  quad(a: V3, b: V3, c: V3, d: V3, m: Mat) { this.tri(a, b, c, m); this.tri(a, c, d, m); }

  /** Rows of points; faces look toward (row direction) x (column direction). */
  grid(rows: V3[][], m: Mat | ((i: number, j: number) => Mat | null), flip = false, closeCols = false) {
    for (let j = 0; j + 1 < rows.length; j++) {
      const a = rows[j]!, b = rows[j + 1]!, n = a.length;
      for (let i = 0; i < (closeCols ? n : n - 1); i++) {
        const k = (i + 1) % n, mm = typeof m === 'function' ? m(i, j) : m;
        if (!mm) continue;
        if (flip) this.quad(a[i]!, b[i]!, b[k]!, a[k]!, mm); else this.quad(a[i]!, a[k]!, b[k]!, b[i]!, mm);
      }
    }
  }

  /** Box with softened top edges. */
  box(c: V3, h: V3, m: Mat, bevel = 0) {
    const [x, y, z] = c, [a, b, d] = h, e = bevel;
    const P = (sx: number, sy: number, sz: number, ix: number, iy: number, iz: number): V3 => [x + sx * (a - ix * e), y + sy * (b - iy * e), z + sz * (d - iz * e)];
    for (const s of [-1, 1]) {
      const f = (q: V3[]) => (s > 0 ? this.quad(q[0]!, q[1]!, q[2]!, q[3]!, m) : this.quad(q[3]!, q[2]!, q[1]!, q[0]!, m));
      f([P(s, -1, 1, 0, 1, 1), P(s, -1, -1, 0, 1, 1), P(s, 1, -1, 0, 1, 1), P(s, 1, 1, 0, 1, 1)]);
      f([P(-1, s, 1, 1, 0, 1), P(1, s, 1, 1, 0, 1), P(1, s, -1, 1, 0, 1), P(-1, s, -1, 1, 0, 1)]);
      f([P(-1, -1, s, 1, 1, 0), P(1, -1, s, 1, 1, 0), P(1, 1, s, 1, 1, 0), P(-1, 1, s, 1, 1, 0)]);
    }
    if (e > 0) {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const q: V3[] = [P(sx, sy, 1, 0, 1, 1), P(sx, sy, -1, 0, 1, 1), P(sx, sy, -1, 1, 0, 1), P(sx, sy, 1, 1, 0, 1)];
        if (sx * sy > 0) this.quad(q[0]!, q[1]!, q[2]!, q[3]!, m); else this.quad(q[3]!, q[2]!, q[1]!, q[0]!, m);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const q: V3[] = [P(sx, 1, sz, 0, 1, 1), P(sx, -1, sz, 0, 1, 1), P(sx, -1, sz, 1, 1, 0), P(sx, 1, sz, 1, 1, 0)];
        if (sx * sz > 0) this.quad(q[3]!, q[2]!, q[1]!, q[0]!, m); else this.quad(q[0]!, q[1]!, q[2]!, q[3]!, m);
      }
      for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const q: V3[] = [P(1, sy, sz, 1, 0, 1), P(-1, sy, sz, 1, 0, 1), P(-1, sy, sz, 1, 1, 0), P(1, sy, sz, 1, 1, 0)];
        if (sy * sz > 0) this.quad(q[0]!, q[1]!, q[2]!, q[3]!, m); else this.quad(q[3]!, q[2]!, q[1]!, q[0]!, m);
      }
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const q = [P(sx, sy, sz, 0, 1, 1), P(sx, sy, sz, 1, 0, 1), P(sx, sy, sz, 1, 1, 0)];
        if (sx * sy * sz > 0) this.tri(q[0]!, q[1]!, q[2]!, m); else this.tri(q[2]!, q[1]!, q[0]!, m);
      }
    }
  }

  /** Tube along a path. */
  tube(path: V3[], r: number | ((t: number) => number), m: Mat, n = 8, caps = true) {
    const rows: V3[][] = [];
    let u: V3 = [0, 1, 0];
    path.forEach((p, i) => {
      const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!;
      const t = norm(sub(b, a));
      if (i === 0 && Math.abs(t[1]) > 0.9) u = [1, 0, 0];
      const s = norm(cross(t, u));
      u = norm(cross(s, t));
      const rr = typeof r === 'number' ? r : r(i / (path.length - 1));
      rows.push(Array.from({ length: n }, (_, k) => { const g = (k / n) * Math.PI * 2, c = Math.cos(g) * rr, d = Math.sin(g) * rr; return [p[0] + s[0] * c + u[0] * d, p[1] + s[1] * c + u[1] * d, p[2] + s[2] * c + u[2] * d] as V3; }));
    });
    this.grid(rows, m, false, true);
    if (caps) for (const [row, p, f] of [[rows[0]!, path[0]!, true], [rows.at(-1)!, path.at(-1)!, false]] as const) {
      for (let k = 0; k < n; k++) { const a = row[k]!, b = row[(k + 1) % n]!; if (f) this.tri(p, b, a, m); else this.tri(p, a, b, m); }
    }
  }

  /** Surface of revolution about the x axis. Profile is [x, radius]. */
  lathe(c: V3, prof: [number, number][], m: Mat | ((i: number) => Mat), n = 28, start = 0, sweep = Math.PI * 2) {
    const rows = prof.map(([x, r]) => Array.from({ length: n + 1 }, (_, k) => { const g = start + (k / n) * sweep; return [c[0] + x, c[1] + Math.cos(g) * r, c[2] + Math.sin(g) * r] as V3; }));
    this.grid(rows, typeof m === 'function' ? (_i, j) => m(j) : m, false);
  }

  get count() { return this.m.length; }

  /** Weld, split at creases, index. */
  geometry(creaseDeg = 38): THREE.BufferGeometry {
    const n = this.m.length, P = this.p;
    const fn = new Float32Array(n * 3), area = new Float32Array(n), ang = new Float32Array(n * 3);
    const buckets = new Map<string, number[]>();
    const keyOf = (i: number) => posKey(P[i]!, P[i + 1]!, P[i + 2]!);
    const keys: string[] = new Array(n * 3);
    for (let t = 0; t < n; t++) {
      const o = t * 9;
      const ax = P[o + 3]! - P[o]!, ay = P[o + 4]! - P[o + 1]!, az = P[o + 5]! - P[o + 2]!, bx = P[o + 6]! - P[o]!, by = P[o + 7]! - P[o + 1]!, bz = P[o + 8]! - P[o + 2]!;
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z);
      area[t] = l;
      if (l > 1e-12) { fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l; }
      for (let k = 0; k < 3; k++) {
        // Weight by the corner angle, so slivers do not bend the shading.
        const i0 = o + k * 3, i1 = o + ((k + 1) % 3) * 3, i2 = o + ((k + 2) % 3) * 3;
        const ux = P[i1]! - P[i0]!, uy = P[i1 + 1]! - P[i0 + 1]!, uz = P[i1 + 2]! - P[i0 + 2]!, vx = P[i2]! - P[i0]!, vy = P[i2 + 1]! - P[i0 + 1]!, vz = P[i2 + 2]! - P[i0 + 2]!;
        ang[t * 3 + k] = l > 1e-10 ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) || 1)))) : 0;
        const key = (keys[t * 3 + k] = keyOf(o + k * 3));
        const b = buckets.get(key);
        if (b) b.push(t * 3 + k); else buckets.set(key, [t * 3 + k]);
      }
    }
    const cos = Math.cos((creaseDeg * Math.PI) / 180);
    const pos: number[] = [], nor: number[] = [], col: number[] = [], aux: number[] = [], idx: number[] = [];
    const seen = new Map<string, number>();
    for (let t = 0; t < n; t++) {
      if (area[t]! < 1e-10) continue;
      const m = this.m[t]!;
      for (let k = 0; k < 3; k++) {
        let x = 0, y = 0, z = 0;
        const fx = fn[t * 3]!, fy = fn[t * 3 + 1]!, fz = fn[t * 3 + 2]!;
        const g = this.known.get(keys[t * 3 + k]!);
        // Rims and lips meet the surface at an angle and keep their own shading.
        if (g && g[0] * fx + g[1] * fy + g[2] * fz > 0.55) { x = g[0]; y = g[1]; z = g[2]; } else for (const corner of buckets.get(keys[t * 3 + k]!)!) {
          const q = (corner / 3) | 0, wq = ang[corner]!;
          const qx = fn[q * 3]!, qy = fn[q * 3 + 1]!, qz = fn[q * 3 + 2]!;
          if (qx * fx + qy * fy + qz * fz >= cos) { x += qx * wq; y += qy * wq; z += qz * wq; }
        }
        const l = Math.hypot(x, y, z) || 1;
        x /= l; y /= l; z /= l;
        const id = `${keys[t * 3 + k]}|${Math.round(x * 60)},${Math.round(y * 60)},${Math.round(z * 60)}|${m.c[0]},${m.c[1]},${m.rough},${m.light ?? 0},${m.rim ?? 0}`;
        let v = seen.get(id);
        if (v === undefined) {
          v = pos.length / 3;
          seen.set(id, v);
          const o = t * 9 + k * 3;
          pos.push(P[o]!, P[o + 1]!, P[o + 2]!);
          nor.push(x, y, z);
          col.push(m.c[0], m.c[1], m.c[2]);
          aux.push(m.metal, m.rough, m.light ?? 0, m.rim ?? 0);
        }
        idx.push(v);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
}

const posKey = (x: number, y: number, z: number) => `${Math.round(x * 4000)},${Math.round(y * 4000)},${Math.round(z * 4000)}`;

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add3 = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
