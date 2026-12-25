import { lerp } from '../core/math';
import type { FrontBumper, Hood, RearBumper, Skirts, Spoiler } from '../data/setup';
import { M, PAINT, type Kit } from './kit';
import type { CarStyle } from './styles';
import type { Mat, V3 } from './soup';

/** Choices that change the body mesh. */
export interface BodyKit { spoiler: Spoiler; front: FrontBumper; rear: RearBumper; skirts: Skirts; hood: Hood; wide: boolean; }
export const FACTORY: BodyKit = { spoiler: 'stock', front: 'stock', rear: 'stock', skirts: 'stock', hood: 'stock', wide: false };

const bolt: Mat = { c: [0.5, 0.03, 0.02], metal: 0.3, rough: 0.4 };

/** Bolts the chosen parts onto a finished body. The factory ones were left off by the Kit. */
export function fitParts(k: Kit, f: BodyKit, st: CarStyle, offroad: boolean) {
  const { sh, cab } = k, d = cab.d, hw = sh.hw;
  if (f.spoiler !== 'stock' && f.spoiler !== 'none') spoiler(k, f.spoiler, !!st.bed);
  const nose = sh.lF, tail = sh.lR, yF = Math.max(0.07, Math.min(sh.bottom(nose - 0.16), sh.bottom(nose - 0.4)) - 0.022), yR = Math.max(0.1, sh.bottom(tail + 0.25) - 0.02);

  if (f.front !== 'stock') {
    if (offroad) f.front === 'lip' ? skidPlate(k) : bullBar(k);
    else if (f.front === 'lip') k.splitter(true, yF + 0.01, 0.045, hw * 0.84, M.black, 0.4, 0.016);
    else {
      k.splitter(true, yF, 0.1, hw * 0.9, M.carbon, 0.5, 0.018);
      k.both(() => {
        // Two stacked blades on each corner, and the stays that hold the splitter.
        for (const [y, l0, l1] of [[yF + 0.17, 0.2, 0.52], [yF + 0.29, 0.26, 0.5]] as const) {
          const rows: V3[][] = [0, 0.25, 0.5, 0.75, 1].map((t) => { const l = nose - lerp(l0, l1, t), yy = y + t * t * 0.075, x = sh.W(l, yy), o = 0.018 + 0.05 * Math.sin(Math.PI * Math.min(1, t + 0.35)); return [[x - 0.012, yy, -l], [x + o, yy + 0.012, -l], [x + o, yy + 0.018, -l], [x - 0.012, yy + 0.008, -l]]; });
          k.trim.grid(rows, M.carbon, true, true);
        }
        const p = sh.project('front', hw * 0.42, yF + 0.16); k.trim.tube([[p[0], p[1], p[2] + 0.01], [hw * 0.42, yF + 0.016, p[2] - 0.06]], 0.005, M.steel, 5);
      });
      if (k.detail > 0.5) { const p = sh.project('front', hw * 0.5, yF + 0.2); k.trim.box([p[0], p[1], p[2] - 0.03], [0.012, 0.02, 0.04], bolt, 0.006); }
    }
  }

  if (f.rear !== 'stock') {
    if (offroad) tubeBumper(k, f.rear === 'track');
    else {
      const big = f.rear === 'track', n = big ? 4 : 2, w = hw * (big ? 0.74 : 0.6), m = big ? M.carbon : M.black, z = sh.project('rear', 0, yR + 0.12)[2];
      k.splitter(false, yR - 0.005, big ? 0.075 : 0.02, w, m, 0.5, 0.014);
      const drop = big ? 0.035 : 0.015, back = big ? 0.065 : 0.012, up = big ? 0.13 : 0.09, t = 0.006;
      for (let i = 0; i < n; i++) k.both(() => {
        const x = ((i + 0.5) / n) * w * 0.94, side = (q: number): V3[] => [[x + q * t, yR + up, z - 0.03], [x + q * t, yR - drop, z + back], [x + q * t, yR - drop, z - 0.3], [x + q * t, yR + 0.05, z - 0.42]], a = side(-1), b = side(1);
        k.trim.quad(b[0]!, b[1]!, b[2]!, b[3]!, m); k.trim.quad(b[3]!, b[2]!, b[1]!, b[0]!, m); k.trim.quad(a[3]!, a[2]!, a[1]!, a[0]!, m); k.trim.quad(a[0]!, a[1]!, a[2]!, a[3]!, m);
        k.trim.quad(a[0]!, a[1]!, b[1]!, b[0]!, m); k.trim.quad(a[1]!, a[2]!, b[2]!, b[1]!, m);
      });
    }
  }

  if (f.skirts === 'blade') {
    const c = sh.f.wb / 2, l0 = c - sh.f.rF - 0.13, l1 = -c + sh.f.rR + 0.13, y = Math.max(0.09, sh.bottom(0) - 0.045);
    if (offroad) k.both(() => {
      const x = sh.W(0, y + 0.12) + 0.06, z = (l: number, dx: number, yy: number): V3 => [x + dx, yy, -l];
      k.trim.tube([z(l0, -0.1, y + 0.08), z(l0 - 0.12, 0.03, y + 0.03), z(l1 + 0.12, 0.03, y + 0.03), z(l1, -0.1, y + 0.08)], 0.034, M.black, 10);
      k.trim.box([x - 0.01, y + 0.055, -(l0 + l1) / 2], [0.06, 0.008, (l0 - l1) / 2 - 0.16], { ...M.black, rough: 0.9 });
    }); else {
      k.skirt(l0, l1, y, 0.055, M.carbon, 0.055);
      k.both(() => { const x = sh.W(l1 + 0.12, y + 0.1); k.trim.box([x + 0.035, y + 0.055, -(l1 + 0.02)], [0.004, 0.05, 0.1], M.carbon, 0.003); });
    }
  }

  if (f.hood !== 'stock') hood(k, f.hood);
  void d;
}

function spoiler(k: Kit, type: Spoiler, bed: boolean) {
  const { sh, cab } = k, d = cab.d, hw = sh.hw;
  if (bed) {
    // Pickup: tailgate lip, cab visor, or a wing across the bed rails.
    if (type === 'lip') k.lip(sh.lR + 0.12, hw * 0.8, 0.05, 0.09);
    else if (type === 'duck') { const l = d.rwTop, y = cab.H - d.drop; k.wing(l - 0.06, y + 0.005, cab.xs(l, y) - 0.05, 0.24, PAINT, { angle: 0.1, thick: 0.03, lift: -0.03 }); }
    else k.wing(sh.lR + 0.42, sh.topC(sh.lR + 0.5) + (type === 'gt' ? 0.4 : 0.22), hw * 0.92, type === 'gt' ? 0.32 : 0.26, type === 'gt' ? M.carbon : PAINT, { angle: type === 'gt' ? 0.2 : 0.12, thick: 0.03, ends: type === 'gt' ? M.carbon : PAINT, endH: type === 'gt' ? 0.1 : 0.06, stands: hw * 0.87, standMat: M.black });
    return;
  }
  if (d.rwTop - sh.lR < 0.95) {
    // Hatch or wagon, where the roof runs almost to the tail: everything hangs off the rear edge of the roof.
    const l = d.rwTop, y = cab.H - d.drop, half = cab.xs(l, y) - 0.05, base = (x: number) => cab.top(l + 0.06, Math.min(0.95, x / half))[1] - 0.02;
    if (type === 'lip') k.wing(l - 0.045, y + 0.002, half, 0.15, PAINT, { angle: 0.06, thick: 0.022, lift: -0.028 });
    else if (type === 'duck') k.wing(l - 0.1, y + 0.02, half, 0.3, PAINT, { angle: 0.16, thick: 0.035, lift: -0.035, sweep: -0.03 });
    else if (type === 'wing') k.wing(l - 0.13, y + 0.11, half + 0.03, 0.24, PAINT, { angle: 0.14, thick: 0.03, ends: PAINT, endH: 0.09, stands: half * 0.62, standMat: PAINT, base: base(half * 0.62), at: l + 0.03 });
    else k.wing(l - 0.16, y + 0.2, Math.min(hw * 0.88, half + 0.16), 0.32, M.carbon, { angle: 0.2, thick: 0.028, ends: M.carbon, endH: 0.11, stands: half * 0.6, standMat: M.silver, base: base(half * 0.6), at: l + 0.05 });
    return;
  }
  // Notchback or coupe: on the rear deck. Find where the deck starts to roll over.
  let l = sh.lR + 0.6;
  const y0 = sh.topC(l);
  while (l > sh.lR + 0.06 && sh.topC(l - 0.01) > y0 - 0.05) l -= 0.01;
  const y = sh.topC(l + 0.03), half = Math.min(hw * 0.84, sh.W(l + 0.02, y - 0.06) - 0.02);
  if (type === 'lip') k.lip(l + 0.01, half * 0.94, 0.028, 0.1);
  else if (type === 'duck') k.lip(l + 0.02, half * 0.96, 0.09, 0.16);
  else if (type === 'wing') k.wing(l + 0.1, y + 0.17, half * 0.96, 0.22, PAINT, { angle: 0.13, thick: 0.028, lift: -0.02, ends: PAINT, endH: 0.06, stands: half * 0.62, standMat: PAINT });
  else k.wing(l + 0.06, y + 0.33, hw * 0.93, 0.31, M.carbon, { angle: 0.2, thick: 0.028, lift: 0.0, ends: M.carbon, endH: 0.11, stands: half * 0.5, standMat: M.silver });
}

function hood(k: Kit, type: Hood) {
  const { sh, cab } = k, l0 = cab.d.cowl + 0.08, l1 = Math.max(l0 + 0.3, sh.lF - Math.max(0.36, (sh.lF - l0) * 0.24)), mid = lerp(l0, l1, 0.45), hw = sh.hw;
  if (type === 'carbon') {
    const w = (l: number) => sh.planW(l) * 0.7, n = 8, ls = Array.from({ length: n + 1 }, (_, i) => lerp(l0, l1, i / n));
    k.panel('top', ls.map((l): [number, number] => [l, -w(l)]), ls.map((l): [number, number] => [l, w(l)]), M.carbon, 0.0055, 14, 18);
    if (k.detail > 0.5) k.both(() => { const x = w(l1 + 0.04) * 0.62; const p = sh.project('top', l1 + 0.05, x); k.trim.tube([[p[0], p[1], p[2]], [p[0], p[1] + 0.018, p[2]]], 0.012, M.steel, 8); });
  } else if (type === 'scoop') {
    const L = Math.min(0.4, (l1 - l0) * 0.42), y = sh.topC(mid);
    k.pod([0, y - 0.012, -mid], [hw * 0.29, 0.085, L], PAINT, 1, null, 4);
    k.trim.box([0, sh.topC(mid + L * 0.95) + 0.032, -(mid + L * 0.985)], [hw * 0.2, 0.02, 0.014], M.gap, 0.004);
    if (k.detail > 0.5) for (const q of [-0.5, 0, 0.5]) k.trim.box([q * hw * 0.2, sh.topC(mid + L * 0.95) + 0.032, -(mid + L * 0.985) - 0.012], [0.004, 0.02, 0.004], M.black);
  } else {
    k.louvres(mid + 0.16, mid - 0.16, hw * 0.2, hw * 0.5, 6, M.gap);
    k.both(() => { for (let i = 0; i < 6; i++) { const l = mid + 0.16 - (i + 0.5) * (0.32 / 6), a = sh.project('top', l - 0.012, hw * 0.2), b = sh.project('top', l - 0.012, hw * 0.35), c = sh.project('top', l - 0.012, hw * 0.5); k.ribbon([a, b, c].map((p): V3 => [p[0], p[1] + 0.008, p[2]]), 0.03, PAINT, [0, 1, 0.45], 0.002); } });
    const f = sh.project('top', l1 - 0.02, 0); k.panel('top', [[l1 - 0.03, -hw * 0.2], [l1 - 0.03, hw * 0.2]], [[l1 - 0.1, -hw * 0.26], [l1 - 0.1, hw * 0.26]], M.gap, 0.003, 8, 2); void f;
  }
}

function skidPlate(k: Kit) {
  const { sh } = k, w = sh.hw * 0.5, y = sh.bottom(sh.lF - 0.3), z = sh.project('front', 0, y + 0.16)[2];
  const rows: V3[][] = [[y + 0.2, z - 0.035], [y + 0.02, z - 0.02], [y - 0.05, z + 0.2], [y - 0.06, z + 0.55]].map(([yy, zz]) => [-1, -0.5, 0, 0.5, 1].map((t): V3 => [t * w * (yy! > y ? 0.92 : 1), yy!, zz!]));
  k.trim.grid(rows, M.steel, false);
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) k.trim.box([x * w, y + 0.11, z - 0.034], [0.02, 0.055, 0.004], M.gap, 0.002);
  k.both(() => { const p = sh.project('front', sh.hw * 0.62, y + 0.14); k.trim.tube([[p[0], p[1], p[2] + 0.04], [p[0], p[1], p[2] - 0.05], [p[0], p[1] - 0.05, p[2] - 0.055], [p[0], p[1] - 0.05, p[2] + 0.02]], 0.013, bolt, 8); });
}

function bullBar(k: Kit) {
  const { sh } = k, y = sh.bottom(sh.lF - 0.3) + 0.1, yt = sh.topC(sh.lF - 0.35) + 0.02, z = Math.min(sh.project('front', 0, y + 0.2)[2], sh.project('front', 0, lerp(y, yt, 0.5))[2]) - 0.075, w = sh.hw * 0.5, r = 0.03;
  skidPlate(k);
  k.trim.tube([[-w, y, z + 0.1], [-w, y + 0.06, z], [-w * 0.94, yt - 0.1, z - 0.01], [-w * 0.72, yt, z + 0.015], [w * 0.72, yt, z + 0.015], [w * 0.94, yt - 0.1, z - 0.01], [w, y + 0.06, z], [w, y, z + 0.1]], r, M.black, 10);
  k.trim.tube([[-w * 0.97, lerp(y, yt, 0.42), z - 0.004], [w * 0.97, lerp(y, yt, 0.42), z - 0.004]], r * 0.8, M.black, 10);
  k.both(() => {
    k.trim.tube([[w * 0.98, y + 0.1, z], [w * 1.5, y + 0.12, z + 0.05], [w * 1.72, y + 0.26, z + 0.18]], r * 0.85, M.black, 8);
    k.trim.o = [w * 0.42, yt + 0.075, z + 0.0];
    const q: V3[][] = [[0, 0.02], [0.03, 0.06], [0.055, 0.075], [0.062, 0.07]].map(([zz, rr]) => Array.from({ length: 16 }, (_, i): V3 => { const a = (i / 16) * Math.PI * 2; return [Math.cos(a) * rr!, Math.sin(a) * rr!, 0.05 - zz!]; }));
    k.trim.grid(q, M.black, false, true);
    for (let i = 0; i < 16; i++) k.trim.tri([0, 0, -0.012], q[3]![(i + 1) % 16]!, q[3]![i]!, M.drl);
    k.trim.o = [0, 0, 0];
  });
}

function tubeBumper(k: Kit, hooks: boolean) {
  const { sh } = k, y = sh.bottom(sh.lR + 0.25) + 0.06, z = sh.project('rear', 0, y + 0.1)[2] + 0.08, w = sh.hw * 0.86;
  k.trim.tube([[-w, y + 0.12, z - 0.24], [-w * 0.93, y + 0.05, z - 0.03], [-w * 0.8, y, z], [w * 0.8, y, z], [w * 0.93, y + 0.05, z - 0.03], [w, y + 0.12, z - 0.24]], 0.036, M.black, 10);
  k.trim.box([0, y + 0.036, z - 0.01], [w * 0.6, 0.006, 0.045], { ...M.black, rough: 0.92 });
  k.trim.box([0, y - 0.05, z - 0.01], [0.035, 0.03, 0.06], M.steel, 0.008);
  if (hooks) {
    k.trim.tube([[-w * 0.6, y, z - 0.01], [-w * 0.55, y + 0.17, z - 0.03], [w * 0.55, y + 0.17, z - 0.03], [w * 0.6, y, z - 0.01]], 0.026, M.black, 10);
    k.both(() => k.trim.tube([[w * 0.45, y - 0.02, z], [w * 0.45, y - 0.02, z + 0.06], [w * 0.45, y - 0.07, z + 0.055], [w * 0.45, y - 0.07, z - 0.01]], 0.012, bolt, 8));
  }
}
