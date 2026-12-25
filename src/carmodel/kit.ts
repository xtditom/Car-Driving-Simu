import { clamp, lerp } from '../core/math';
import { LENS, type Cabin } from './cabin';
import { letters } from './lettering';
import { FACTORY, type BodyKit } from './parts';
import { PAINT, patch, ribbon, seam, type Shell, type View } from './shell';
import { add3, LIGHT, M, norm, Soup, type Mat, type V3 } from './soup';

const PLATE_GREEN: Mat = { c: [0.02, 0.09, 0.085], metal: 0, rough: 0.6 }, PLATE_BLACK: Mat = { c: [0.03, 0.03, 0.03], metal: 0, rough: 0.6 };

type P2 = [number, number];
export { PAINT };

/** Small parts bolted onto a body. Measures are metres; l is forward from the middle of the wheelbase. */
export class Kit {
  /** True while the factory details are drawn: parts the owner replaced are then left off. */
  factory = false;
  /** Text on the number plates. */
  reg = '';
  constructor(readonly sh: Shell, readonly cab: Cabin, readonly paint: Soup, readonly trim: Soup, readonly glass: Soup, readonly detail: number, readonly fit: BodyKit = FACTORY) {}
  private gone(part: 'spoiler' | 'front' | 'rear' | 'skirts' | 'hood') { return this.factory && this.fit[part] !== 'stock'; }
  /** For styles that carry their own bonnet parts. */
  get ownHood() { return !this.gone('hood'); }

  /** Runs f with every part mirrored to the other side. */
  both(f: () => void) { this.paint.mirror = this.trim.mirror = this.glass.mirror = true; f(); this.paint.mirror = this.trim.mirror = this.glass.mirror = false; }
  private to(m: Mat) { return m === PAINT ? this.paint : this.trim; }

  panel(view: View, low: P2[], up: P2[], m: Mat, off = 0.004, na = 8, nb = 4, inset = 0) { patch(this.to(m), this.sh, view, low, up, m, off, na, nb, inset); }
  lens(view: View, low: P2[], up: P2[], off = 0.012, na = 10, nb = 5, m: Mat = LENS) { patch(this.glass, this.sh, view, low, up, m, off, na, nb); }
  seam(view: View, path: P2[], width = 0.007) { if (this.detail > 0.45) seam(this.trim, this.sh, view, path, width); }
  strip(view: View, path: P2[], width: number, m: Mat, off = 0.006) { seam(this.trim, this.sh, view, path, width, m, off, 0.05); }

  /** Round part that faces along `dir` (front or rear view). */
  roundel(view: 'front' | 'rear', x: number, y: number, r: number, face: Mat, ring: Mat | null = M.chrome, depth = 0.012, bezel = 0.014, lens = false, bucket: Mat | null = null) {
    const p = this.sh.project(view, x, y), k = view === 'front' ? -1 : 1, n = this.detail > 0.5 ? 22 : 10;
    // Built around the x axis, then turned to look forward or back.
    const turn = (s: Soup, f: (q: Soup) => void) => { const q = new Soup(); f(q); for (let i = 0; i < q.m.length; i++) { const o = i * 9, v = (j: number): V3 => [p[0] + k * -q.p[o + j + 2]! * 1, p[1] + q.p[o + j + 1]!, p[2] + k * q.p[o + j]!]; s.tri(v(0), v(3), v(6), q.m[i]!); } };
    if (bucket) turn(this.to(bucket), (q) => q.lathe([0, 0, 0], [[-0.34, r * 0.6], [-0.2, r + bezel], [-0.02, r + bezel + 0.012], [depth - 0.004, r + bezel * 0.6]], bucket, n));
    turn(this.trim, (q) => {
      if (ring) q.lathe([0, 0, 0], [[-0.05, r + bezel], [depth, r + bezel], [depth + 0.006, r + bezel * 0.5], [depth, r]], ring, n);
      q.lathe([0, 0, 0], [[depth, r], [depth - 0.012, r * 0.94]], M.steel, n);
      q.lathe([0, 0, 0], [[depth - 0.012, r * 0.94], [depth - 0.007, r * 0.6], [depth - 0.004, 0]], face, n);
    });
    if (lens) turn(this.glass, (q) => q.lathe([0, 0, 0], [[depth + 0.002, r], [depth + 0.014, r * 0.7], [depth + 0.02, 0]], LENS, n));
  }

  /** Number plate with the county's lettering. */
  plate(view: 'front' | 'rear', y: number, x = 0, w = 0.26) {
    const l = view === 'front' ? 1 : -1, p = this.sh.project(view, x + w * 0.6, y), z = p[2] - l * 0.004;
    this.trim.box([x, y, z], [w, 0.058, 0.008], M.black, 0.004);
    this.trim.box([x, y, z - l * 0.007], [w - 0.008, 0.05, 0.004], { c: [0.72, 0.72, 0.66], metal: 0, rough: 0.45 }, 0.002);
    if (this.detail > 0.5) letters(this.trim, this.reg, [x, y - 0.001, z - l * 0.0118], Math.min(0.066, w * 0.26), l > 0 ? -1 : 1, (i) => (i < 3 ? PLATE_GREEN : PLATE_BLACK));
  }

  exhaust(x: number, y: number, r: number, m: Mat = M.chrome, l?: number, oval = 1) {
    const z = l !== undefined ? -l : this.sh.project('rear', x, Math.max(y, this.sh.bottom(this.sh.lR + 0.12) + 0.03))[2] + 0.02, n = this.detail > 0.5 ? 16 : 8;
    const ringAt = (zz: number, q: number): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * q * oval, y + Math.sin(a) * q, zz]; });
    this.trim.grid([ringAt(z - 0.2, r), ringAt(z - 0.004, r), ringAt(z, r * 0.95), ringAt(z - 0.002, r * 0.86), ringAt(z - 0.09, r * 0.8)], (_i, j) => (j < 3 ? m : M.gap), false, true);
    const back = ringAt(z - 0.09, r * 0.8), c: V3 = [x, y, z - 0.09];
    for (let i = 0; i < n; i++) this.trim.tri(c, back[i]!, back[(i + 1) % n]!, M.gap);
  }

  /** Smooth pod, flattened at the back for a mirror face when asked. */
  pod(c: V3, h: V3, m: Mat, cut = 1, face: Mat | null = null, e = 2.6) {
    const s = this.to(m), nu = this.detail > 0.5 ? 14 : 8, nv = this.detail > 0.5 ? 9 : 5, f = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), 2 / e);
    const rows: V3[][] = [];
    for (let j = 0; j <= nv; j++) {
      const b = lerp(-Math.PI / 2, Math.asin(cut), j / nv), k = Math.pow(Math.cos(b), 2 / e);
      rows.push(Array.from({ length: nu }, (_, i) => { const a = (i / nu) * Math.PI * 2; return [c[0] + h[0] * k * f(Math.cos(a)), c[1] + h[1] * k * f(Math.sin(a)), c[2] + h[2] * f(Math.sin(b))]; }));
    }
    s.grid(rows, m, false, true);
    if (face) { const q = rows.at(-1)!; const o: V3 = [c[0], c[1], q[0]![2]]; for (let i = 0; i < nu; i++) { const a = add3(o, [q[i]![0] - o[0], q[i]![1] - o[1], 0], 0.9), b = add3(o, [q[(i + 1) % nu]![0] - o[0], q[(i + 1) % nu]![1] - o[1], 0], 0.9); this.trim.quad(a, b, q[(i + 1) % nu]!, q[i]!, M.black); this.trim.tri(o, a, b, face); } }
  }

  mirror(l: number, m: Mat = PAINT, size = 1, stalk = 0.07, classic = false) {
    const y0 = this.cab.yb(l) + 0.02, x0 = this.cab.xs(l, y0);
    if (classic) { this.trim.tube([[x0 - 0.02, y0 - 0.01, -l], [x0 + 0.06, y0 + 0.05, -l + 0.01], [x0 + 0.075, y0 + 0.085, -l + 0.02]], 0.006, M.chrome, 6); this.pod([x0 + 0.08, y0 + 0.1, -l + 0.02], [0.06, 0.055, 0.03], M.chrome, 0.1, { ...M.chrome, rough: 0.03 }, 2); return; }
    const c: V3 = [x0 + stalk + 0.085 * size, y0 + 0.075 * size, -l + 0.03];
    this.pod(c, [0.105 * size, 0.064 * size, 0.075 * size], m, 0.35, { ...M.chrome, rough: 0.03 });
    this.trim.grid([[[x0 - 0.02, y0 + 0.005, -l - 0.035], [x0 - 0.02, y0 + 0.03, -l - 0.02], [x0 - 0.02, y0 + 0.03, -l + 0.035], [x0 - 0.02, y0 + 0.005, -l + 0.045]], [[c[0], c[1] - 0.045 * size, c[2] - 0.05], [c[0], c[1] - 0.02 * size, c[2] - 0.05], [c[0], c[1] - 0.02 * size, c[2] + 0.02], [c[0], c[1] - 0.045 * size, c[2] + 0.02]]], M.black, true, true);
    if (this.detail > 0.6) this.trim.box([c[0] + 0.055 * size, c[1] - 0.012, c[2] - 0.056 * size], [0.035 * size, 0.005, 0.012], M.amber, 0.002);
  }

  handle(l: number, y: number, m: Mat = PAINT, flush = false) {
    if (this.detail < 0.45) return;
    const x = this.sh.W(l, y);
    if (flush) { this.seam('side', [[l - 0.08, y - 0.014], [l + 0.08, y - 0.014], [l + 0.08, y + 0.014], [l - 0.08, y + 0.014], [l - 0.08, y - 0.014]], 0.004); return; }
    this.to(m).box([x + 0.018, y, -l], [0.009, 0.013, 0.085], m, 0.006);
    for (const k of [-0.07, 0.07]) this.trim.box([x + 0.006, y, -(l + k)], [0.012, 0.009, 0.01], M.black);
  }

  /** Door outline: front edge, rear edge and sill height. */
  door(l0: number, l1: number, y0: number, lean = 0.05, archCut = 0) {
    const yt = (l: number) => this.sh.topY(l, this.cab.xb(l)) - 0.004;
    this.seam('side', [[l0, yt(l0)], [l0 + lean * 0.2, lerp(yt(l0), y0, 0.5)], [l0 + 0.02, y0 + 0.04], [l0 - 0.02, y0], [l1 + 0.06 + archCut, y0], [l1 + 0.01 + archCut, y0 + 0.05], [l1 - lean * 0.4, lerp(yt(l1), y0, 0.45)], [l1 - lean, yt(l1)]]);
  }

  wipers(n = 2) {
    if (this.detail < 0.6) return;
    const c = this.cab, l0 = c.d.cowl - 0.035, l1 = lerp(c.d.cowl, c.d.wsTop, 0.12);
    for (let i = 0; i < n; i++) { const a = -0.1 + i * 0.75; const pts: V3[] = [0, 0.33, 0.66, 1].map((t) => { const f = clamp(a - t * 0.72, -0.96, 0.96), l = lerp(l0, l1, 0.2 + 0.55 * t * (i ? 1 : 1.1)); const q = c.top(l, Math.abs(f), 0.012); return [Math.sign(f) * q[0], q[1], q[2]]; }); this.trim.tube(pts, 0.0065, M.black, 5); }
    this.trim.mirror = true;
    this.trim.grid([0, 0.25, 0.5, 0.75, 0.98].map((f) => { const p = c.top(c.d.cowl, f), x = p[0], l = -p[2]; return [[x, p[1] + 0.003, -(l - 0.015)] as V3, [x, this.sh.topY(l + 0.09, x) + 0.003, -(l + 0.09)] as V3]; }), M.black, true);
    this.trim.mirror = false;
  }

  /** Wing blade across the car. `lift` bends the ends up. */
  wing(l: number, y: number, half: number, chord: number, m: Mat, o: { angle?: number; thick?: number; lift?: number; ends?: Mat | null; endH?: number; stands?: number | null; standMat?: Mat; sweep?: number; base?: number; at?: number } = {}) {
    if (this.gone('spoiler')) return;
    const { angle = 0.12, thick = 0.02, lift = 0, ends = null, endH = 0.12, stands = null, standMat = M.black, sweep = 0 } = o;
    const prof: P2[] = [[0.5, 0], [0.42, 0.55], [0.2, 0.9], [-0.15, 0.7], [-0.5, 0.12], [-0.5, -0.02], [-0.1, -0.35], [0.3, -0.6], [0.46, -0.4]];
    const ca = Math.cos(angle), sa = Math.sin(angle), n = 10;
    const rows = Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 2 - 1, yy = y + lift * t * t, ll = l - sweep * t * t; return prof.map(([a, b]): V3 => { const u = a * chord, v = b * thick; return [t * half, yy + v * ca - u * sa, -(ll + u * ca + v * sa)]; }); });
    const s = this.to(m);
    s.grid(rows, m, true, true);
    for (const [q, f] of [[rows[0]!, false], [rows.at(-1)!, true]] as const) for (let i = 1; i + 1 < q.length; i++) if (f) s.tri(q[0]!, q[i]!, q[i + 1]!, m); else s.tri(q[0]!, q[i + 1]!, q[i]!, m);
    if (ends) this.both(() => this.to(ends).box([half, y + lift - endH * 0.25, -(l - sweep)], [0.008, endH, chord * 0.62], ends, 0.004));
    if (stands !== null) this.both(() => { const yb = o.base ?? this.sh.topY(l + 0.02, stands) - 0.02, lb = o.at ?? l; this.to(standMat).grid([[lb + 0.1, lb - 0.05, yb], [l + 0.05, l - 0.07, y - thick * 0.4]].map(([a, b, yy]): V3[] => [[stands - 0.01, yy!, -a!], [stands + 0.01, yy!, -a!], [stands + 0.01, yy!, -b!], [stands - 0.01, yy!, -b!]]), standMat, true, true); });
  }

  /** Raised lip that follows the rear edge of the body. */
  lip(l: number, half: number, h: number, depth: number, m: Mat = PAINT) {
    if (this.gone('spoiler')) return;
    const rows: V3[][] = [];
    for (let i = 0; i <= 12; i++) { const x = lerp(-half, half, i / 12), k = 1 - Math.pow(Math.abs(x / half), 6) * 0.9, y = this.sh.topY(l + depth, x) - 0.006, y2 = this.sh.topY(l, x) - 0.03; rows.push([[x, y, -(l + depth)], [x, Math.max(y, y2 + 0.03) + h * k, -(l + 0.01)], [x, Math.max(y, y2 + 0.03) + h * k * 0.8, -(l - 0.012)], [x, y2, -(l + 0.02)]]); }
    this.to(m).grid(rows, m, true);
  }

  /** Flat blade under the nose or tail, following the plan of the body. */
  splitter(front: boolean, y: number, out: number, half: number, m: Mat = M.black, depth = 0.35, thick = 0.012) {
    if (this.gone(front ? 'front' : 'rear')) return;
    const rows: V3[][] = [], v = front ? 'front' : 'rear' as const, k = front ? -1 : 1;
    for (let i = 0; i <= 14; i++) { const x = lerp(-half, half, i / 14), yy = Math.max(y + 0.05, this.sh.bottom(front ? this.sh.lF - 0.12 : this.sh.lR + 0.12) + 0.04), z = this.sh.project(v, clamp(x, -this.sh.hw * 0.93, this.sh.hw * 0.93), yy)[2] + k * out * (1 - Math.pow(Math.abs(x / half), 5) * 0.8); rows.push([[x, y + thick, z - k * depth], [x, y + thick, z], [x, y, z + k * 0.004], [x, y, z - k * depth]]); }
    this.to(m).grid(rows, m, front, true);
  }

  /** Blade along the sill. */
  skirt(l0: number, l1: number, y: number, out: number, m: Mat = M.black, h = 0.05) {
    if (this.gone('skirts')) return;
    this.both(() => { const rows: V3[][] = []; for (let i = 0; i <= 10; i++) { const l = lerp(l0, l1, i / 10), x = Math.max(this.sh.W(l, y + h + 0.03), this.sh.W(l, y + h + 0.1) - 0.05); rows.push([[x - 0.06, y + h, -l], [x + out * 0.4, y + h, -l], [x + out, y + 0.016, -l], [x + out, y, -l], [x - 0.08, y, -l]]); } this.to(m).grid(rows, m, true); });
  }

  /** Slatted grille inside an outline given as in `panel`. */
  grille(low: P2[], up: P2[], bars: number, bar: Mat = M.black, back: Mat = M.gap, vertical = false, off = 0.004, view: 'front' | 'rear' = 'front') {
    this.panel(view, low, up, back, off * 0.4, 12, 4);
    if (this.detail < 0.45) return;
    const at = (p: P2[], t: number): P2 => { const i = Math.min(p.length - 2, Math.floor(t * (p.length - 1))), k = t * (p.length - 1) - i; return [lerp(p[i]![0], p[i + 1]![0], k), lerp(p[i]![1], p[i + 1]![1], k)]; };
    for (let i = 0; i < bars; i++) {
      const t = (i + 0.5) / bars;
      if (vertical) this.strip(view, [at(low, t), at(up, t)], 0.009, bar, off + 0.008);
      else { const n = 12; this.strip(view, Array.from({ length: n + 1 }, (_, j): P2 => { const a = at(low, j / n), b = at(up, j / n); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }), 0.009, bar, off + 0.008); }
    }
  }

  /** Small maker's mark: a disc with a bar, tinted per make. */
  badge(view: 'front' | 'rear', y: number, c: V3, r = 0.03) {
    this.roundel(view, 0, y, r, { c, metal: 0.2, rough: 0.25 }, M.chrome, 0.008, 0.005);
  }

  /** Row of slats on top of the body. */
  louvres(l0: number, l1: number, x0: number, x1: number, n: number, m: Mat = M.black) {
    this.both(() => { for (let i = 0; i < n; i++) { const l = lerp(l0, l1, (i + 0.5) / n), d = ((l0 - l1) / n) * 0.36; this.panel('top', [[l - d, x0], [l - d, x1]], [[l + d, x0], [l + d, x1]], m, 0.003, 4, 1); } });
  }

  ribbon(pts: V3[], w: number, m: Mat, face: V3 = [0, 1, 0], off = 0.002) { ribbon(this.to(m), pts, w, m, off, face); }
  light(kind: keyof typeof LIGHT, c?: V3): Mat { const base = { head: M.head, drl: M.drl, tail: M.tail, brake: M.brake, reverse: M.reverse, left: M.amber, right: M.amber, none: M.black, glow: M.drl }[kind]; return { ...base, ...(c ? { c } : {}), light: LIGHT[kind] }; }
}
export { M, norm };
