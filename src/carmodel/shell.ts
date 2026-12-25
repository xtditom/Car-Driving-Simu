import { clamp, lerp, smoothCurve, smoothstep } from '../core/math';
import { add3, M, norm, Soup, sub, cross, type Mat, type V3 } from './soup';

export type Prof = [number, number][];

/**
 * Numeric description of one body. u runs from -1 at the tail to 1 at the nose; heights are metres above
 * the ground; widths are shares of half the car width.
 */
export interface BodyDef {
  /** Distance from front axle to nose. */
  ohF: number;
  /** Centre line of the lower body: tail, deck, cowl, bonnet, nose. */
  top: Prof;
  /** Plan view half width. */
  plan: Prof;
  sill: Prof;
  /** Section squareness: 2.4 round, 7 boxy. */
  n: number;
  /** Height of the widest point as share between sill and top. */
  mid: number;
  tuck: number;
  /** Body-side line: height, depth in metres, sharpness. */
  crease: [number, number];
  /** Hollow along the doors, metres. */
  scallop: number;
  /** Rounding of nose and tail: depth in metres, plan exponent, side exponent, height the face closes toward. */
  nose: [number, number, number, number];
  tail: [number, number, number, number];
  /** Wheel arch bulge front and rear, metres. */
  flare: [number, number];
  /** Gap between tyre and arch. */
  archGap: number;
  /** How far the middle of bonnet and rear deck sits below the fenders, metres. */
  dip?: [number, number];
}

export interface Frame { wb: number; width: number; length: number; rF: number; rR: number; }

/** The lower body as a function: half width at any station and height, plus projections onto it. */
export class Shell {
  readonly lF: number;
  readonly lR: number;
  readonly hw: number;
  /** Extra height over the wheels so that the arch always fits under the fender. */
  private raise: [number, number];
  constructor(readonly d: BodyDef, readonly f: Frame) {
    this.lF = f.wb / 2 + d.ohF;
    this.lR = this.lF - f.length;
    this.hw = f.width / 2;
    const need = (c: number, r: number) => Math.max(0, r * 2 + d.archGap + 0.05 - smoothCurve(d.top, this.u(c)));
    this.raise = [need(f.wb / 2, f.rF), need(-f.wb / 2, f.rR)];
  }
  private bump(l: number, front: boolean) { const q = (l - (front ? 1 : -1) * this.f.wb / 2) / (front ? (l > this.f.wb / 2 ? 0.82 : 1.0) : 1.0); return Math.abs(q) < 1 ? (1 - q * q) ** 2 : 0; }
  /** Depth of the valley between the fenders. */
  valley(l: number, x: number) {
    const [a, b] = this.d.dip ?? [0.015, 0], v = (a + this.raise[0]) * this.bump(l, true) + (b + this.raise[1]) * this.bump(l, false);
    return v * smoothstep(0.78, 0.25, Math.abs(x) / this.hw);
  }
  l(u: number) { return this.lR + ((u + 1) / 2) * this.f.length; }
  u(l: number) { return ((l - this.lR) / this.f.length) * 2 - 1; }

  /** Shrink factors of the section near nose and tail. */
  private ends(l: number): [number, number, number, number] {
    const { nose, tail } = this.d;
    const a = (l - (this.lF - nose[0])) / nose[0], b = (this.lR + tail[0] - l) / tail[0];
    const q = a > 0 ? nose : b > 0 ? tail : null;
    if (!q) return [1, 1, 0, 1];
    const t = Math.min(0.975, a > 0 ? a : b);
    // The lower half closes later than the upper half, so bumpers reach down to the sill.
    const low = q[2] * 2.6;
    return [Math.pow(1 - Math.pow(t, q[1]), 1 / q[1]), Math.pow(1 - Math.pow(t, q[2]), 1 / q[2]), q[3], Math.pow(1 - Math.pow(t, low), 1 / low)];
  }

  private sect(l: number) {
    const u = this.u(l), d = this.d;
    const yS = smoothCurve(d.sill, u), yT = smoothCurve(d.top, u) + this.raise[0] * this.bump(l, true) + this.raise[1] * this.bump(l, false), W = smoothCurve(d.plan, u) * this.hw;
    return { yS, yT, yM: lerp(yS, yT, d.mid), W };
  }

  /** Half width before nose and tail rounding, at unrounded height y. */
  private w0(l: number, y: number, s: { yS: number; yT: number; yM: number; W: number }): number {
    const d = this.d;
    let w: number, t = 0;
    if (y < s.yM) { const q = (s.yM - y) / (s.yM - s.yS); w = s.W * (1 - d.tuck * q * q); } else {
      t = clamp((y - s.yM) / (s.yT - s.yM), 0, 1);
      w = s.W * Math.pow(Math.max(0, 1 - Math.pow(t, d.n)), 1 / d.n);
    }
    const keep = smoothstep(1, 0.72, t);
    const half = this.f.wb / 2;
    for (const [c, r, fl] of [[half, this.f.rF, d.flare[0]], [-half, this.f.rR, d.flare[1]]] as const) {
      const q = Math.abs(l - c) / (r * 1.75);
      if (q < 1) w += fl * (1 - q * q) ** 2 * (y < r ? 1 : Math.exp(-(((y - r) / (r * 1.05)) ** 2))) * keep;
    }
    const inner = smoothstep(half - this.f.rF * 0.6, half - this.f.rF * 1.6, Math.abs(l));
    if (d.scallop) { const c = lerp(s.yS, s.yM, 0.62); w -= d.scallop * inner * Math.exp(-(((y - c) / 0.14) ** 2)); }
    if (d.crease[1]) { const q = (y - d.crease[0]) / 0.05; w += d.crease[1] * Math.exp(-q * q) * keep * smoothstep(1, 0.86, Math.abs(this.u(l))); }
    return Math.max(0, w);
  }

  /** Half width of the plan view, before any section shaping. */
  planW(l: number) { return smoothCurve(this.d.plan, this.u(l)) * this.hw; }
  bottom(l: number) { const s = this.sect(l), [, , yc, lo] = this.ends(l); return yc + (s.yS - yc) * lo; }
  topC(l: number) { const s = this.sect(l), [, sh, yc] = this.ends(l); return yc + (s.yT - yc) * sh; }

  /** Half width at station l and height y. */
  W(l: number, y: number): number {
    const s = this.sect(l), [sw, sh, yc, low] = this.ends(l);
    if (sh < 1e-4) return 0;
    const q = yc + (y - yc) / (y < yc ? low : sh);
    if (q > s.yT || q < s.yS) return 0;
    return this.w0(l, q, s) * sw;
  }

  /** Height of the upper surface above lateral position x. */
  topY(l: number, x: number): number {
    const s = this.sect(l), [, sh, yc] = this.ends(l);
    let lo = Math.max(yc, yc + (s.yM - yc) * sh), hi = yc + (s.yT - yc) * sh;
    const v = this.valley(l, x);
    if (Math.abs(x) < 1e-3) return hi - v;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (this.W(l, m) > Math.abs(x)) lo = m; else hi = m; }
    return lo - v;
  }

  /** Station where a ray along the car from the front (dir 1) or rear (-1) meets the body. */
  endL(x: number, y: number, dir: 1 | -1): number {
    const tip = dir > 0 ? this.lF : this.lR;
    const inside = (l: number) => this.W(l, y) > Math.abs(x);
    let a = tip, b = tip;
    for (let i = 1; i <= 60; i++) { b = tip - dir * 0.03 * i; if (inside(b)) break; a = b; if (i === 60) return b; }
    for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (inside(m)) b = m; else a = m; }
    return (a + b) / 2;
  }

  /** Point on the body from a view. front/rear take (x, y); side takes (l, y); top takes (l, x). z is backward. */
  project(view: View, a: number, b: number): V3 {
    switch (view) {
      case 'front': case 'rear': {
        // Points beyond the silhouette slide back onto it.
        const dir = view === 'front' ? 1 : -1, m = Math.max(0, this.W((dir > 0 ? this.lF : this.lR) - dir * 0.42, b) - 0.004), x = clamp(a, -m, m);
        return [x, b, -this.endL(x, b, dir)];
      }
      case 'side': return [this.W(a, b), b, -a];
      case 'top': return [b, this.topY(a, b), -a];
    }
  }
}
export type View = 'front' | 'rear' | 'side' | 'top';

export function lerpPath(p: [number, number][], t: number): [number, number] {
  if (p.length === 1) return p[0]!;
  const len: number[] = [0];
  for (let i = 1; i < p.length; i++) len.push(len[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]));
  const s = t * len.at(-1)!;
  let i = 1;
  while (i < p.length - 1 && len[i]! < s) i++;
  const k = (s - len[i - 1]!) / (len[i]! - len[i - 1]! || 1);
  return [lerp(p[i - 1]![0], p[i]![0], k), lerp(p[i - 1]![1], p[i]![1], k)];
}

/**
 * A panel laid onto the body: the area between two outlines in a 2D view, projected and lifted by `off`.
 * A rim closes the gap down to the skin.
 */
export function patch(s: Soup, sh: Shell, view: View, low: [number, number][], up: [number, number][], m: Mat, off: number, na = 8, nb = 4, inset = 0) {
  const rows: V3[][] = [];
  for (let j = 0; j <= nb; j++) {
    const row: V3[] = [];
    for (let i = 0; i <= na; i++) {
      const ti = lerp(inset, 1 - inset, i / na), a = lerpPath(low, ti), b = lerpPath(up, ti), t = lerp(inset, 1 - inset, j / nb);
      row.push(sh.project(view, lerp(a[0], b[0], t), lerp(a[1], b[1], t)));
    }
    rows.push(row);
  }
  layPanel(s, rows, m, off, view === 'front' ? [0, 0, -1] : view === 'rear' ? [0, 0, 1] : view === 'side' ? [1, 0, 0] : [0, 1, 0]);
}

/** Offsets a grid along its normals, orients it toward `face` and adds a rim. */
export function layPanel(s: Soup, rows: V3[][], m: Mat, off: number, face: V3) {
  const nj = rows.length, ni = rows[0]!.length;
  const at = (i: number, j: number) => rows[clamp(j, 0, nj - 1)]![clamp(i, 0, ni - 1)]!;
  const out = rows.map((r, j) => r.map((p, i) => {
    let n = norm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1))));
    if (n[0] * face[0] + n[1] * face[1] + n[2] * face[2] < 0) n = [-n[0], -n[1], -n[2]];
    if (!Number.isFinite(n[0])) n = face;
    return add3(p, n, off);
  }));
  const c = Math.floor((ni - 1) / 2), d = Math.floor((nj - 1) / 2);
  const n0 = cross(sub(out[d]![c + 1]!, out[d]![c]!), sub(out[Math.min(d + 1, nj - 1)]![c]!, out[d]![c]!));
  const flip = n0[0] * face[0] + n0[1] * face[1] + n0[2] * face[2] < 0;
  s.grid(out, m, flip);
  const rim = (a: V3, b: V3, a0: V3, b0: V3) => { if (flip) s.quad(a, b, b0, a0, m); else s.quad(b, a, a0, b0, m); };
  for (let i = 0; i + 1 < ni; i++) { rim(out[0]![i]!, out[0]![i + 1]!, rows[0]![i]!, rows[0]![i + 1]!); rim(out[nj - 1]![i + 1]!, out[nj - 1]![i]!, rows[nj - 1]![i + 1]!, rows[nj - 1]![i]!); }
  for (let j = 0; j + 1 < nj; j++) { rim(out[j + 1]![0]!, out[j]![0]!, rows[j + 1]![0]!, rows[j]![0]!); rim(out[j]![ni - 1]!, out[j + 1]![ni - 1]!, rows[j]![ni - 1]!, rows[j + 1]![ni - 1]!); }
}

/** Thin dark line on the skin, used for shut lines. */
export function seam(s: Soup, sh: Shell, view: View, path: [number, number][], width = 0.007, m: Mat = M.gap, off = 0.0028, step = 0.06) {
  const pts: V3[] = [];
  let len = 0;
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  const n = Math.max(2, Math.ceil(len / step));
  for (let i = 0; i <= n; i++) { const q = lerpPath(path, i / n); pts.push(sh.project(view, q[0], q[1])); }
  ribbon(s, pts, width, m, off, view === 'side' ? [1, 0, 0] : view === 'top' ? [0, 1, 0] : view === 'front' ? [0, 0, -1] : [0, 0, 1]);
}

export function ribbon(s: Soup, pts: V3[], width: number, m: Mat, off: number, face: V3) {
  const L: V3[] = [], R: V3[] = [];
  pts.forEach((p, i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
    const side = norm(cross(t, face)), n = norm(cross(side, t));
    const k = n[0] * face[0] + n[1] * face[1] + n[2] * face[2] < 0 ? -1 : 1;
    const q = add3(p, n, off * k);
    L.push(add3(q, side, -width / 2)); R.push(add3(q, side, width / 2));
  });
  s.grid([L, R], m, false);
  s.grid([L, R], m, true);
}

/** Lathe-like wheel well and the loft of the painted lower body with real arch openings. */
export function buildShell(paint: Soup, trim: Soup, sh: Shell, detail: number, cabin: (l: number, x: number) => number, cut?: (l: number, x: number, y: number) => boolean) {
  const { d, f, lF, lR } = sh;
  const half = f.wb / 2;
  const arches = [{ c: half, r: f.rF + d.archGap, y: f.rF }, { c: -half, r: f.rR + d.archGap, y: f.rR }];
  const archY = (l: number) => { let y = -1; for (const a of arches) { const q = l - a.c; if (Math.abs(q) < a.r) y = Math.max(y, a.y + Math.sqrt(a.r * a.r - q * q)); } return y; };

  // Stations: even spacing, plus dense samples in the rounded ends and around each arch.
  const st = new Set<number>();
  const add = (l: number) => { if (l >= lR && l <= lF) st.add(Math.round(l * 2000) / 2000); };
  const base = lerp(0.2, 0.085, detail), nEnd = Math.round(lerp(5, 14, detail)), nArch = Math.round(lerp(10, 24, detail));
  for (let l = lR; l < lF; l += base) if (!arches.some((a) => Math.abs(l - a.c) < a.r + 0.03)) add(l);
  // Two families of samples: even steps along the car, and even steps of the closing curve.
  for (let i = 0; i <= nEnd; i++) for (const [e, sgn, tip] of [[d.nose, 1, lF], [d.tail, -1, lR]] as const) {
    for (const q of [i / nEnd, Math.pow(1 - Math.pow(i / nEnd, e[1]), 1 / e[1])]) if (q <= 0.976) add(tip - sgn * e[0] * (1 - q));
    add(tip - sgn * e[0] * 0.025); add(tip);
  }
  for (const a of arches) {
    const lo = Math.asin(clamp((sh.bottom(a.c - a.r * 0.96) - a.y) / a.r, -0.9, 0.9)), hi = Math.PI - Math.asin(clamp((sh.bottom(a.c + a.r * 0.96) - a.y) / a.r, -0.9, 0.9));
    for (let i = 0; i <= nArch; i++) add(a.c - a.r * Math.cos(lerp(lo, hi, i / nArch)));
    add(a.c - a.r - 0.03); add(a.c + a.r + 0.03);
  }
  const ls = [...st].sort((a, b) => a - b).filter((l, i, q) => i === 0 || l - q[i - 1]! > 0.0012);

  const nr = Math.round(lerp(10, 30, detail)), split = 0.36;
  const ring = (l: number): V3[] => {
    const lo = sh.bottom(l), hi = sh.topC(l), yb = Math.max(lo, archY(l));
    const yM = lerp(lo, hi, d.mid);
    // tau maps to height: linear up to the widest point, then by superellipse angle.
    const yOf = (t: number) => (t < split ? lerp(lo, yM, t / split) : yM + (hi - yM) * Math.pow(Math.sin((((t - split) / (1 - split)) * Math.PI) / 2), 2 / d.n));
    const tOf = (y: number) => (y <= yM ? (split * (y - lo)) / (yM - lo || 1) : split + (1 - split) * (2 / Math.PI) * Math.asin(Math.pow(clamp((y - yM) / (hi - yM || 1), 0, 1), d.n / 2)));
    const t0 = clamp(tOf(yb), 0, 0.98);
    return Array.from({ length: nr + 1 }, (_, i) => { const t = lerp(t0, 1, i / nr), y = i === 0 ? yb : yOf(t); const x = i === nr ? 0 : sh.W(l, Math.min(y, hi - 1e-5)); return [x, i > nr * 0.5 ? y - sh.valley(l, x) : y, -l] as V3; });
  };
  const rows = ls.map(ring);
  paint.mirror = trim.mirror = true;
  // Faces under the cabin are dropped; those that straddle its edge become dark interior trim.
  const kind = rows.map((r) => r.map((p) => cabin(-p[2], p[0])));
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < nr; i++) {
    const a = rows[j]![i]!, b = rows[j]![i + 1]!, c = rows[j + 1]![i + 1]!, e = rows[j + 1]![i]!;
    const top = i > nr * 0.45;
    const k = top ? [kind[j]![i]!, kind[j]![i + 1]!, kind[j + 1]![i + 1]!, kind[j + 1]![i]!] : [0, 0, 0, 0];
    const inside = k.filter((q) => q > 0).length;
    if (k.every((q) => q > 1)) continue;
    if (cut?.(-(a[2] + c[2]) / 2, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2)) continue;
    if (inside === 4) trim.quad(a, e, c, b, M.black); else paint.quad(a, e, c, b, PAINT);
  }
  // Flat faces close the two ends.
  for (const [r, f] of [[rows[0]!, false], [rows.at(-1)!, true]] as const) paint.grid([r, r.map((p): V3 => [0, p[1], p[2]])], PAINT, f);
  // Arch lips and inner wells.
  for (const a of arches) {
    const pts: V3[] = [];
    for (let i = 0; i < ls.length; i++) { const l = ls[i]!; if (Math.abs(l - a.c) <= a.r * 1.0001 && rows[i]![0]![1] > sh.bottom(l) - 1e-4) pts.push(rows[i]![0]!); }
    if (pts.length < 4) continue;
    const dirs = pts.map((p): V3 => norm([0, p[1] - a.y, p[2] + a.c]));
    const lip = pts.map((p, i) => add3(add3(p, [0.012, 0, 0]), dirs[i]!, 0.004)), wide = pts.map((p, i): V3 => add3([sh.W(-p[2], Math.min(p[1] + dirs[i]![1] * 0.045, sh.topC(-p[2]) - 0.01)) + 0.004, p[1], p[2]], dirs[i]!, 0.045));
    const inner = pts.map((p): V3 => [p[0] - 0.05, p[1], p[2]]), deep = pts.map((p): V3 => [Math.min(p[0] - 0.05, sh.hw * 0.42), p[1] + 0.02, p[2]]);
    paint.grid([wide, lip, inner], PAINT, true);
    paint.grid([wide, lip, inner], PAINT, false);
    trim.grid([inner, deep], M.under, true);
    const hub: V3 = [sh.hw * 0.42, a.y, -a.c];
    for (let i = 0; i + 1 < deep.length; i++) { trim.tri(hub, deep[i]!, deep[i + 1]!, M.under); trim.tri(hub, deep[i + 1]!, deep[i]!, M.under); }
  }
  // Floor.
  const floor = rows.map((r, i): V3[] => { const l = ls[i]!, y = sh.bottom(l) + 0.005; const x = archY(l) > sh.bottom(l) ? sh.hw * 0.42 : r[0]![0]; return [[x, y, -l], [0, y, -l]]; });
  trim.grid(floor, M.under, true);
  paint.mirror = trim.mirror = false;
  return { ls, archY };
}

/** Painted panels share one attribute set; the colour itself is a uniform. */
export const PAINT: Mat = { c: [1, 1, 1], metal: 0, rough: 0.3 };
