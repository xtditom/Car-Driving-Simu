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

interface Station { yS: number; yT: number; yM: number; W: number; sw: number; sh: number; yc: number; low: number; flF: number; flR: number; scallop: number; crease: number; }

/** Share of the section parameter below the widest point. */
const SPLIT = 0.36;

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

  /** Everything about a station that does not depend on the height. Stations repeat a lot, so they are kept. */
  private memo = new Map<number, Station>();
  private at(l: number): Station {
    let s = this.memo.get(l); if (s) return s;
    const u = this.u(l), d = this.d, [sw, sh, yc, low] = this.ends(l), half = this.f.wb / 2;
    const yS = smoothCurve(d.sill, u), yT = smoothCurve(d.top, u) + this.raise[0] * this.bump(l, true) + this.raise[1] * this.bump(l, false), W = smoothCurve(d.plan, u) * this.hw;
    const fl = (c: number, r: number, f: number) => { const q = Math.abs(l - c) / (r * 1.75); return q < 1 ? f * (1 - q * q) ** 2 : 0; };
    const inner = smoothstep(half - this.f.rF * 0.6, half - this.f.rF * 1.6, Math.abs(l));
    s = { yS, yT, yM: lerp(yS, yT, d.mid), W, sw, sh, yc, low, flF: fl(half, this.f.rF, d.flare[0]), flR: fl(-half, this.f.rR, d.flare[1]), scallop: d.scallop * inner, crease: d.crease[1] * smoothstep(1, 0.86, Math.abs(u)) };
    if (this.memo.size > 6000) this.memo.clear();
    this.memo.set(l, s); return s;
  }

  /** Half width before nose and tail rounding, at unrounded height y. */
  private w0(y: number, s: Station): number {
    const d = this.d;
    let w: number, t = 0;
    if (y < s.yM) { const q = (s.yM - y) / (s.yM - s.yS); w = s.W * (1 - d.tuck * q * q); } else {
      t = clamp((y - s.yM) / (s.yT - s.yM), 0, 1);
      w = s.W * Math.pow(Math.max(0, 1 - Math.pow(t, d.n)), 1 / d.n);
    }
    const keep = smoothstep(1, 0.72, t), rF = this.f.rF, rR = this.f.rR;
    if (s.flF) w += s.flF * (y < rF ? 1 : Math.exp(-(((y - rF) / (rF * 1.05)) ** 2))) * keep;
    if (s.flR) w += s.flR * (y < rR ? 1 : Math.exp(-(((y - rR) / (rR * 1.05)) ** 2))) * keep;
    if (s.scallop) { const c = lerp(s.yS, s.yM, 0.62); w -= s.scallop * Math.exp(-(((y - c) / 0.14) ** 2)); }
    if (s.crease) { const q = (y - d.crease[0]) / 0.05; w += s.crease * Math.exp(-q * q) * keep; }
    return Math.max(0, w);
  }

  /** Half width of the plan view, before any section shaping. */
  planW(l: number) { return smoothCurve(this.d.plan, this.u(l)) * this.hw; }
  bottom(l: number) { const s = this.at(l); return s.yc + (s.yS - s.yc) * s.low; }
  topC(l: number) { const s = this.at(l); return s.yc + (s.yT - s.yc) * s.sh; }

  /** Half width at station l and height y. */
  W(l: number, y: number): number {
    const s = this.at(l);
    if (s.sh < 1e-4) return 0;
    const q = s.yc + (y - s.yc) / (y < s.yc ? s.low : s.sh);
    // The lower edge itself still belongs to the body, whatever rounding does.
    if (q > s.yT || q < s.yS - 1e-4) return 0;
    return this.w0(Math.max(q, s.yS), s) * s.sw;
  }

  /** Point of the section at station l; t runs from the lower edge (0) to the centre line (1). */
  section(l: number, t: number): V3 {
    const lo = this.bottom(l), hi = this.topC(l), yM = lerp(lo, hi, this.d.mid);
    const y = t < SPLIT ? lerp(lo, yM, t / SPLIT) : yM + (hi - yM) * Math.pow(Math.sin((((t - SPLIT) / (1 - SPLIT)) * Math.PI) / 2), 2 / this.d.n), x = t >= 1 ? 0 : this.W(l, Math.min(y, hi - 1e-5));
    return [x, t > 0.5 ? y - this.valley(l, x) : y, -l];
  }
  /** Inverse of section for a height. */
  tOf(l: number, y: number) {
    const lo = this.bottom(l), hi = this.topC(l), yM = lerp(lo, hi, this.d.mid);
    return y <= yM ? (SPLIT * Math.max(0, y - lo)) / (yM - lo || 1) : SPLIT + (1 - SPLIT) * (2 / Math.PI) * Math.asin(Math.pow(clamp((y - yM) / (hi - yM || 1), 0, 1), this.d.n / 2));
  }
  /** Outward normal at a section point, from the surface and not from triangles. */
  normal(l: number, t: number): V3 {
    const el = 0.003, et = 0.006, L = clamp(l, this.lR + el, this.lF - el), T = clamp(t, 0, 1);
    const n = norm(cross(sub(this.section(L, Math.min(1, T + et)), this.section(L, Math.max(0, T - et))), sub(this.section(L - el, T), this.section(L + el, T))));
    // On the centre line both halves share one normal.
    return T > 0.9995 ? norm([0, n[1], n[2]]) : n;
  }
  /** Normal at a point that lies on the body, on either side. */
  normalAt(p: V3): V3 {
    const l = -p[2], x = Math.abs(p[0]), n = this.normal(l, x < 0.002 && p[1] > this.topC(l) - 0.1 ? 1 : this.tOf(l, p[1] + this.valley(l, x)));
    return p[0] < 0 ? [-n[0], n[1], n[2]] : n;
  }

  /** Height of the upper surface above lateral position x. */
  topY(l: number, x: number): number {
    const s = this.at(l), { sh, yc } = s;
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
        // The limit lies where the corner still bends, so that wrapped parts end on one clean line.
        const dir = view === 'front' ? 1 : -1, wrap = Math.min(0.42, (dir > 0 ? this.d.nose[0] : this.d.tail[0]) * 0.8), m = Math.max(0, this.W((dir > 0 ? this.lF : this.lR) - dir * wrap, b) - 0.0005), x = clamp(a, -m, m);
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
  const at = (ti: number, tj: number) => { const u = lerp(inset, 1 - inset, ti), a = lerpPath(low, u), b = lerpPath(up, u), t = lerp(inset, 1 - inset, tj); return sh.project(view, lerp(a[0], b[0], t), lerp(a[1], b[1], t)); };
  // Even steps along the surface, not in the view: corners that bend away get their share of points.
  const spread = (f: (t: number) => V3, n: number, fine: number): number[] => {
    if (n < 2) return [0, 1];
    const len = [0]; let p = f(0);
    for (let i = 1; i <= fine; i++) { const q = f(i / fine); len.push(len[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); p = q; }
    const all = len[fine]!; let i = 1;
    return Array.from({ length: n + 1 }, (_, k) => { if (k === 0) return 0; if (k === n) return 1; const w = (all * k) / n; while (i < fine && len[i]! < w) i++; return (i - 1 + (w - len[i - 1]!) / (len[i]! - len[i - 1]! || 1)) / fine; });
  };
  const curved = view !== 'side', tj = curved ? spread((t) => at(0.5, t), nb, nb * 3) : Array.from({ length: nb + 1 }, (_, j) => j / nb);
  const rows = tj.map((t) => (curved ? spread((q) => at(q, t), na, na * 3) : Array.from({ length: na + 1 }, (_, i) => i / na)).map((q) => at(q, t)));
  layPanel(s, rows, m, off, view === 'front' ? [0, 0, -1] : view === 'rear' ? [0, 0, 1] : view === 'side' ? [1, 0, 0] : [0, 1, 0], sh);
}

/** Offsets a grid along its normals, orients it toward `face` and adds a rim. */
export function layPanel(s: Soup, rows: V3[][], m: Mat, off: number, face: V3, sh?: Shell) {
  const nj = rows.length, ni = rows[0]!.length;
  const at = (i: number, j: number) => rows[clamp(j, 0, nj - 1)]![clamp(i, 0, ni - 1)]!;
  const out = rows.map((r, j) => r.map((p, i) => {
    if (sh) { const n = sh.normalAt(p), q = add3(p, n, off); s.guide(q, n); return q; }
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
  if (view !== 'side') step *= 0.6;
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  const n = Math.max(2, Math.ceil(len / step));
  for (let i = 0; i <= n; i++) { const q = lerpPath(path, i / n); pts.push(sh.project(view, q[0], q[1])); }
  ribbon(s, pts, width, m, off, view === 'side' ? [1, 0, 0] : view === 'top' ? [0, 1, 0] : view === 'front' ? [0, 0, -1] : [0, 0, 1], pts.map((p) => sh.normalAt(p)));
}

export function ribbon(s: Soup, pts: V3[], width: number, m: Mat, off: number, face: V3, normals?: V3[]) {
  const L: V3[] = [], R: V3[] = [];
  pts.forEach((p, i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
    const own = normals?.[i], side = norm(cross(t, own ?? face)), n = own ?? norm(cross(side, t));
    const k = own ? 1 : n[0] * face[0] + n[1] * face[1] + n[2] * face[2] < 0 ? -1 : 1;
    const q = add3(p, n, off * k);
    L.push(add3(q, side, -width / 2)); R.push(add3(q, side, width / 2));
  });
  s.grid([L, R], m, false);
  s.grid([L, R], m, true);
}

/** Lathe-like wheel well and the loft of the painted lower body with real arch openings. */
export function buildShell(paint: Soup, trim: Soup, sh: Shell, detail: number, cabin: (l: number, x: number) => number, darkLip = false, cut?: (l: number, x: number, y: number) => boolean) {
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

  const nr = Math.round(lerp(10, 30, detail));
  // Rows run level along the whole car; at a wheel opening the lower ones end on its edge.
  const params: number[][] = [];
  const ring = (l: number): V3[] => {
    const t0 = clamp(sh.tOf(l, Math.max(sh.bottom(l), archY(l))), 0, 0.98), ts = Array.from({ length: nr + 1 }, (_, i) => Math.max(t0, i / nr));
    params.push(ts);
    return ts.map((t) => sh.section(l, t));
  };
  const rows = ls.map(ring);
  paint.mirror = trim.mirror = true;
  rows.forEach((r, j) => { if (j > 0 && j < rows.length - 1) r.forEach((p, i) => paint.guide(p, sh.normal(ls[j]!, params[j]![i]!))); });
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
    const lip = pts.map((p, i) => add3(add3(p, [0.012, 0, 0]), dirs[i]!, 0.004)), wide = pts.map((p, i): V3 => add3([sh.W(-p[2], clamp(p[1] + dirs[i]![1] * 0.045, sh.bottom(-p[2]) + 0.001, sh.topC(-p[2]) - 0.01)) + 0.004, p[1], p[2]], dirs[i]!, 0.045));
    const inner = pts.map((p): V3 => [p[0] - 0.05, p[1], p[2]]), deep = pts.map((p): V3 => [Math.min(p[0] - 0.05, sh.hw * 0.42), p[1] + 0.02, p[2]]);
    for (const side of [true, false]) { (darkLip ? trim : paint).grid([wide, lip], darkLip ? M.black : PAINT, side); trim.grid([lip, inner], M.under, side); }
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
