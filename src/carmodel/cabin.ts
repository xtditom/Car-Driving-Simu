import { clamp, lerp, smoothstep } from '../core/math';
import { PAINT, type Shell } from './shell';
import { add3, cross, M, norm, sub, type Mat, type Soup, type V3 } from './soup';

/** Glass uses `rough` as its base opacity. */
export const GLASS: Mat = { c: [0.006, 0.008, 0.008], metal: 0, rough: 0.62 };
export const LENS: Mat = { c: [0.05, 0.055, 0.06], metal: 0, rough: 0.1 };
export const PRIVACY: Mat = { c: [0.004, 0.005, 0.005], metal: 0, rough: 0.9 };

export interface CabinDef {
  /** Stations in metres from the middle of the wheelbase, forward positive. */
  cowl: number;
  wsTop: number;
  rwTop: number;
  rwBase: number;
  /** Height lost between the highest point and the rear edge of the roof. */
  drop: number;
  /** Belt width as a share of body width, and roof width as a share of belt width. */
  inset: number;
  tumble: number;
  /** Plan bow of windscreen and rear glass, metres. */
  bow: [number, number];
  /** Bulge of windscreen and rear glass profile. */
  bulge?: [number, number];
  round?: number;
  crown?: number;
  /** Side glass: front edge, B pillar centre (null for none) and rear edge at the belt and at the top. */
  side: { front: number; b: number | null; rear: [number, number]; pillar?: number; c?: number };
  roofMat?: Mat;
  /** Rear face: glass, or painted with a small window, or open louvres. */
  rear?: 'glass' | 'panel' | 'none';
  privacy?: boolean;
  frame?: Mat;
}

export class Cabin {
  readonly st: { l: number; y: number; k: 'ws' | 'roof' | 'rw' }[] = [];
  readonly H: number;
  constructor(readonly d: CabinDef, readonly sh: Shell, height: number, detail: number) {
    this.H = height;
    const yc = sh.topC(d.cowl) + 0.004, yr = sh.topC(d.rwBase) + 0.004, [bf, br] = d.bulge ?? [0.03, 0.03];
    const yW = height - 0.028, yR = height - d.drop, peak = lerp(d.wsTop, d.rwTop, 0.42);
    const n = detail > 0.5 ? 7 : 4;
    // Windscreen and rear glass bulge outward a little; the roof is one arc through its peak.
    const roofY = (l: number) => { const t = l > peak ? (l - peak) / (d.wsTop - peak) : (peak - l) / (peak - d.rwTop); return l > peak ? lerp(height, yW, t * t) : lerp(height, yR, t * t); };
    const raw: { l: number; y: number }[] = [];
    for (let i = 0; i <= n; i++) { const t = i / n; raw.push({ l: lerp(d.cowl, d.wsTop, t), y: lerp(yc, yW, t) + Math.sin(t * Math.PI) * bf }); }
    const nr = detail > 0.5 ? 8 : 4;
    for (let i = 1; i <= nr; i++) { const l = lerp(d.wsTop, d.rwTop, i / nr); raw.push({ l, y: roofY(l) }); }
    for (let i = 1; i <= n; i++) { const t = i / n; raw.push({ l: lerp(d.rwTop, d.rwBase, t), y: lerp(yR, yr, t) + Math.sin(t * Math.PI) * br }); }
    raw.forEach((p, i) => this.st.push({ ...p, k: i <= n ? 'ws' : i <= n + nr ? 'roof' : 'rw' }));
    // Soften the two roof edges.
    for (let pass = 0; pass < 2; pass++) for (const c of [n, n + nr]) for (const i of [c - 1, c, c + 1]) { const a = this.st[i - 1], b = this.st[i]!, e = this.st[i + 1]; if (a && e) b.y = lerp(b.y, lerp(a.y, e.y, (a.l - b.l) / (a.l - e.l || 1)), i === c ? 0.36 : 0.12); }
  }

  topY(l: number) {
    const s = this.st;
    if (l >= s[0]!.l) return s[0]!.y;
    for (let i = 1; i < s.length; i++) if (l >= s[i]!.l) return lerp(s[i]!.y, s[i - 1]!.y, (l - s[i]!.l) / (s[i - 1]!.l - s[i]!.l));
    return s.at(-1)!.y;
  }
  bowAt(l: number) {
    const d = this.d, m = lerp(d.wsTop, d.rwTop, 0.5);
    return l > m ? d.bow[0] * smoothstep(m, d.wsTop, l) : -d.bow[1] * smoothstep(m, d.rwTop, l);
  }
  /** Half width at the belt. */
  xb(l: number) { return this.sh.planW(clamp(l, this.sh.lR + 0.25, this.sh.lF - 0.25)) * this.d.inset; }
  yb(l: number) { const L = clamp(l, this.sh.lR + 0.02, this.sh.lF - 0.02); return this.sh.topY(L, this.xb(L)) - 0.012; }
  /** Half width at a height. */
  xs(l: number, y: number) { const b = this.xb(l), yb = this.yb(l); return b * lerp(1, this.d.tumble, clamp((y - yb) / (this.H - yb), 0, 1.1)) - 0.018 * Math.pow(clamp((y - yb) / (this.H - yb), 0, 1), 2); }
  yEdge(l: number) { return Math.max(this.yb(l) + 0.004, this.topY(l) - (this.d.crown ?? 0.04)); }

  /** Point on the windscreen, roof or rear glass; x is a share of the half width. */
  top(l: number, f: number, out = 0): V3 {
    const r = this.d.round ?? 0.06, ye = this.yEdge(l), xe = Math.max(0.02, this.xs(l, ye) - r), x = xe * f, yt = this.topY(l);
    const p: V3 = [x, lerp(yt, ye, f * f), -(l - this.bowAt(l) * f * f)];
    if (!out) return p;
    const e = 0.02, a = this.top(l + e, f), b = this.top(l - e, f), c = this.top(l, Math.min(1, f + 0.03)), q = this.top(l, f - 0.03);
    const n = norm(cross(sub(a, b), sub(c, q)));
    return add3(p, n[1] < 0 ? [-n[0], -n[1], -n[2]] : n, out);
  }
  /** Point on the side, b from 0 at the belt to 1 at the cant rail. */
  side(l: number, b: number, out = 0): V3 {
    const r = this.d.round ?? 0.06, yb = this.yb(l), y1 = Math.max(yb + 0.002, this.yEdge(l) - r * 0.8), y = lerp(yb, y1, b);
    return [this.xs(l, y) + out, y, -(l - this.bowAt(l))];
  }

  /** 0 outside the cabin footprint, 1 just inside, 2 well inside. */
  footprint = (l: number, x: number): number => {
    const q = Math.min(1, Math.abs(x) / Math.max(0.1, this.xb(l))), lc = l + this.bowAt(l > 0 ? this.d.cowl : this.d.rwBase) * q * q;
    const m = Math.min(this.d.cowl - lc, lc - this.d.rwBase, this.xb(l) - Math.abs(x));
    return m < 0.015 ? 0 : m < 0.085 ? 1 : 2;
  };

  build(paint: Soup, trim: Soup, glass: Soup, detail: number) {
    const d = this.d, s = this.st, solid = detail < 0.45, r = d.round ?? 0.06, frame = d.frame ?? M.black;
    paint.mirror = trim.mirror = glass.mirror = true;
    const line = (rows: V3[][], m: Mat) => {
      // Dark lining behind painted parts, seen through the glass.
      if (solid) return;
      const c: V3 = [0, this.H - 0.45, 0];
      trim.grid(rows.map((q) => q.map((p) => { const t = norm(sub([c[0], c[1], p[2]], p)); return add3(p, t, 0.022); })), m, false);
    };
    const roof = d.roofMat ?? PAINT, soupOf = (m: Mat) => (m === PAINT ? paint : trim);
    // Centre part: lateral columns with a pillar strip outside.
    const nl = detail > 0.5 ? 6 : 3;
    const F = (l: number) => { const w = this.top(l, 1)[0]; return clamp(1 - 0.045 / Math.max(0.1, w), 0.5, 0.97); };
    const cols = (l: number): V3[] => { const f = F(l); return [...Array.from({ length: nl + 1 }, (_, i) => this.top(l, (f * i) / nl)), this.top(l, 1)]; };
    const rows = s.map((q) => cols(q.l));
    const isGlass = (j: number) => { const a = s[j]!, b = s[j + 1]!; return (b.k === 'ws') || (a.k !== 'ws' && b.k === 'rw' && (d.rear ?? 'glass') === 'glass'); };
    const wsLast = s.findIndex((q) => q.k === 'roof') - 1;
    for (let j = 0; j + 1 < rows.length; j++) {
      const g = isGlass(j), two = [rows[j]!, rows[j + 1]!];
      const isRear = s[j + 1]!.k === 'rw', m = isRear && d.rear === 'panel' ? PAINT : roof;
      if (g) {
        glass.grid(two, (i) => (i < nl ? (isRear && d.privacy ? PRIVACY : GLASS) : null), true);
        paint.grid(two, (i) => (i < nl ? null : PAINT), true);
        line(two.map((q) => q.slice(nl)), M.cloth);
      } else { soupOf(m).grid(two, m, true); line(two, M.cloth); }
    }
    // Black band around windscreen and rear glass.
    const band = (l0: number, l1: number) => {
      const m = M.gloss, e = 0.0025, k = 0.03 * Math.sign(l1 - l0);
      for (const [a, b] of [[l0, l0 + k], [l1 - k, l1]] as const) trim.grid([0, 0.25, 0.5, 0.75, 1].map((f) => [this.top(a, F(a) * f, e), this.top(b, F(b) * f, e)]), m, k < 0);
      trim.grid(Array.from({ length: 9 }, (_, i) => { const l = lerp(l0, l1, i / 8), f = F(l); return [this.top(l, f - 0.03, e), this.top(l, f + 0.002, e)]; }), m, k > 0);
    };
    if (detail > 0.45) { band(d.cowl, s[wsLast]!.l); if ((d.rear ?? 'glass') === 'glass') band(d.rwBase, d.rwTop); }

    // Rounded edge between top and side.
    const edge = s.map((q): V3[] => {
      const a = this.top(q.l, 1), b = this.side(q.l, 1), n = 4;
      return Array.from({ length: n + 1 }, (_, i) => { const t = i / n; const c: V3 = [b[0] + (b[0] - this.side(q.l, 0.9)[0]) * 0.4, a[1], lerp(a[2], b[2], 0.5)]; const u = 1 - t; return [a[0] * u * u + 2 * c[0] * u * t + b[0] * t * t, a[1] * u * u + 2 * c[1] * u * t + b[1] * t * t, lerp(a[2], b[2], t)] as V3; });
    });
    for (let j = 0; j + 1 < edge.length; j++) { const m = s[j + 1]!.k === 'roof' && roof !== PAINT && s[j]!.k !== 'rw' ? PAINT : PAINT; soupOf(m).grid([edge[j]!, edge[j + 1]!], m, true); line([edge[j]!, edge[j + 1]!], M.cloth); }

    // Side: columns that lean with the pillars.
    const S = d.side, pb = (S.pillar ?? 0.075) / 2;
    const breaks: { at: (b: number) => number; m: Mat | null }[] = [
      { at: () => d.cowl, m: PAINT },
      { at: () => S.front, m: null },
      ...(S.b === null ? [] : [{ at: (b: number) => S.b! + pb - b * 0.03, m: M.gloss }, { at: (b: number) => S.b! - pb - b * 0.03, m: null }]),
      ...(S.c ? [{ at: (b: number) => lerp(S.rear[0], S.rear[1], b) + S.c! + 0.05, m: M.gloss }, { at: (b: number) => lerp(S.rear[0], S.rear[1], b) + S.c!, m: null }] : []),
      { at: (b) => lerp(S.rear[0], S.rear[1], b), m: PAINT },
      { at: () => d.rwBase, m: null },
    ];
    const nb = detail > 0.5 ? 5 : 2;
    for (let i = 0; i + 1 < breaks.length; i++) {
      const A = breaks[i]!, B = breaks[i + 1]!, m = A.m, span = Math.abs(A.at(0) - B.at(0)), nc = Math.max(1, Math.ceil(span / (detail > 0.5 ? 0.13 : 0.3)));
      const grid = Array.from({ length: nc + 1 }, (_, c) => Array.from({ length: nb + 1 }, (_, j) => { const b = j / nb; return this.side(lerp(A.at(b), B.at(b), c / nc), b, m ? 0 : -0.006); }));
      if (!m) glass.grid(grid, d.privacy && i >= 2 ? PRIVACY : GLASS, false); else { soupOf(m).grid(grid, m, false); line(grid, M.cloth); }
      if (!m && detail > 0.45) {
        // Frame around each pane.
        const w = 0.016, e = 0.003, strip = (f: (t: number, k: number) => V3, n: number, flip: boolean) => trim.grid(Array.from({ length: n + 1 }, (_, c) => [f(c / n, 0), f(c / n, 1)]), frame, flip);
        const at = (t: number, b: number, dl: number, db: number) => this.side(lerp(A.at(b), B.at(b), t) + dl, clamp(b + db, -0.02, 1.02), e);
        const hgt = (t: number) => Math.max(0.03, this.side(lerp(A.at(0), B.at(0), t), 1)[1] - this.side(lerp(A.at(0), B.at(0), t), 0)[1]);
        strip((t, k) => at(t, 0, 0, (k * w * 1.4) / hgt(t)), nc * 2, false);
        strip((t, k) => at(t, 1, 0, -(k * w) / hgt(t)), nc * 2, true);
        strip((t, k) => at(0, t, -k * w, 0), 6, true);
        strip((t, k) => at(1, t, k * w, 0), 6, false);
        // Return down to the pane.
        strip((t, k) => { const q = at(t, 0, 0, (w * 1.4) / hgt(t)); return [q[0] - k * 0.012, q[1], q[2]]; }, nc * 2, false);
      }
    }
    void r;
    paint.mirror = trim.mirror = glass.mirror = false;
  }

  interior(trim: Soup, floor: number, seat: Mat, rear: boolean) {
    const d = this.d;
    const l0 = d.cowl - d.bow[0] * 0.6, l1 = d.rwBase + 0.12;
    trim.mirror = true;
    const rows: V3[][] = [];
    for (let i = 0; i <= 8; i++) { const l = lerp(l0, l1, i / 8), x = this.xb(l) - 0.05, y = this.yb(l) - 0.002; rows.push([[x + 0.03, y, -l], [x - 0.02, y, -l], [x - 0.05, floor, -l], [0, floor, -l]]); }
    trim.grid(rows, M.cloth, true);
    for (const [q, f] of [[rows[0]!, true], [rows.at(-1)!, false]] as const) { const top: V3 = [0, q[0]![1] + 0.02, q[0]![2]]; const g = [[q[1]!, q[2]!], [top, q[3]!]]; trim.grid(g, M.cloth, f); }
    trim.mirror = false;
    // Dashboard, cluster hood, console.
    const yd = this.yb(l0) + 0.005, w = this.xb(l0) - 0.07, ld = d.cowl - 0.2;
    trim.grid([[ -w, yd + 0.02, -(ld + 0.16)], [-w, yd + 0.035, -(ld - 0.1)], [-w, yd - 0.04, -(ld - 0.2)], [-w, floor + 0.2, -(ld - 0.12)]].map((p) => [p as V3, [-p[0]!, p[1]!, p[2]!] as V3]), M.black, false);
    trim.box([-0.36, yd + 0.035, -(ld - 0.1)], [0.17, 0.035, 0.09], M.black, 0.02);
    trim.box([0, floor + 0.14, -(ld - 0.55)], [0.11, 0.14, 0.45], M.black, 0.03);
    trim.box([0, yd - 0.06, -(ld - 0.19)], [0.13, 0.06, 0.012], M.gloss, 0.004);
    const ls = Math.min(ld - 0.78, d.wsTop - 0.32), seatY = Math.min(floor + 0.27, this.H - 0.93);
    for (const x of [-0.36, 0.36]) {
      trim.box([x, seatY - 0.06, -ls], [0.24, 0.1, 0.26], seat, 0.05);
      const top = Math.min(this.H - 0.14, seatY + 0.76), b0 = seatY + 0.02;
      const back: V3[][] = [0, 0.25, 0.55, 0.75, 0.8, 1].map((t) => { const y = lerp(b0, top, t), z = -(ls - 0.24 - t * 0.2), hw = t < 0.6 ? 0.25 - t * 0.04 : t < 0.78 ? 0.2 : 0.12, k = t > 0.76 ? 0.05 : 0.06; return [[x - hw, y, z - k], [x + hw, y, z - k], [x + hw, y, z + k], [x - hw, y, z + k]]; });
      trim.grid(back, seat, true, true);
      const t = back.at(-1)!; trim.quad(t[3]!, t[2]!, t[1]!, t[0]!, seat);
    }
    if (rear) { const lr = Math.max(d.rwBase + 0.5, ls - 1.0); trim.box([0, seatY - 0.06, -lr], [this.xb(lr) - 0.16, 0.1, 0.24], seat, 0.05); trim.box([0, seatY + 0.26, -(lr - 0.3)], [this.xb(lr) - 0.16, 0.28, 0.08], seat, 0.05); }
    return { wheel: [-0.36, yd - 0.015, -(ld - 0.34)] as V3, eye: [-0.36, Math.min(this.H - 0.2, seatY + 0.66), -(ls - 0.06)] as V3, dash: [-0.36, yd + 0.01, -(ld - 0.19)] as V3 };
  }
}
