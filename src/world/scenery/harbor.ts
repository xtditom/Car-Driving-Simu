import { Rng } from '../../core/rng';
import { HARBOR } from '../../data/roads';
import { COL, Frame, LED, SODIUM, ST, WARM, type Site } from './types';

const Y = HARBOR.y + 0.02;
const yellow = [ST.paint, 0.4, COL.yellow, 0], steel = [ST.steel, 0.4, 0, 0], conc = [ST.concrete, 0, 0, 0];

/** One ISO box, 12.2 x 2.6 x 2.44 metres. */
const boxAt = (f: Frame, x: number, y: number, z: number, yaw: number, seed: number) => f.box(x, y, z, 12.19, 2.58, 2.44, [ST.container, seed, 0, 0], yaw);

function stacks(f: Frame, r: Rng, x: number, z: number, cols: number, rows: number, max: number) {
  const X = x + (cols - 1) * 12.7, Z = z + (rows - 1) * 2.62;
  for (const [a, b] of [[x - 8, z - 3], [X + 8, z - 3], [x - 8, Z + 3], [X + 8, Z + 3]] as const) if (f.out.clear.at(a, b) < 2) return;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const n = r.int(1, max), px = x + i * 12.7, pz = z + j * 2.62;
    for (let k = 0; k < n; k++) boxAt(f, px + r.range(-0.06, 0.06), k * 2.6, pz, 0, r.next());
  }
  f.solid(x + ((cols - 1) * 12.7) / 2, 0, z + ((rows - 1) * 2.62) / 2, cols * 12.7, 5, rows * 2.62);
}

function warehouse(f: Frame, x: number, z: number, w: number, d: number, h: number, seed: number, doors: 1 | -1, label: string) {
  const wall = [ST.sheet, seed, 0, 0];
  f.box(x, 0, z, w + 0.2, 1.1, d + 0.2, conc); f.box(x, 1.1, z, w, h - 1.1, d, wall);
  f.gable(x, h, z, w, d, d * 0.16, 0.6, [ST.sheet, 0.93, 0, 0], wall);
  f.solid(x, 0, z, w, h + 3, d);
  const n = Math.floor(w / 9), zf = z + doors * (d / 2 + 0.08), yaw = doors > 0 ? 0 : Math.PI;
  for (let i = 0; i < n; i++) {
    const dx = x - w / 2 + ((i + 0.5) * w) / n;
    f.box(dx, 0, zf, 4.6, 4.6, 0.14, [ST.garage, seed, i % 3 === 1 ? 1 : 0, 0]); f.box(dx, 4.7, zf + doors * 0.7, 5.2, 0.14, 1.4, steel, 0, true);
    if (i % 2) f.lamp(dx, 5.4, zf + doors * 0.8, WARM, 11, 0.7);
  }
  f.panel(label, x, h - 1.7, zf + doors * 0.12, 12, 2.4, yaw, 0);
  for (let i = 0; i < 4; i++) f.box(x - w * 0.36 + i * w * 0.24, h + d * 0.16 - 0.4, z, 1.5, 1.4, 1.5, steel);
}

/** Ship-to-shore gantry crane. Legs straddle the quay road, the boom reaches over the water (-x). */
function crane(f: Frame) {
  const H = 32, a = [ST.paint, 0.4, COL.orange, 0], g = 9, w = 8;
  for (const x of [-g, g]) for (const z of [-w, w]) { f.box(x, 1.2, z, 1.3, H, 1.3, a); f.box(x, 0, z, 2.4, 1.2, 3.4, steel); f.pillar(x, 0, z, 1.4, 12); }
  for (const z of [-w, w]) { f.box(0, 13, z, g * 2, 1.3, 1, a, 0, true); f.box(0, H, z, g * 2 + 2, 1.6, 1.1, a, 0, true); f.tube([-g, 14, z], [g, H, z], 0.35, 0.35, 5, a); }
  for (const x of [-g, g]) { f.box(x, H + 0.4, 0, 1.1, 1.5, w * 2, a, 0, true); f.box(x, 11.5, 0, 0.9, 1, w * 2, a, 0, true); }
  for (const z of [-2.2, 2.2]) { f.box(-14, H + 1.8, z, 62, 1.9, 0.8, a, 0, true); }
  for (let x = -44; x < 16; x += 4) f.box(x, H + 1.8, 0, 0.4, 0.5, 4.4, a, 0, true);
  f.box(2, H + 1.8, 0, 1.2, 14, 1.2, a); f.tube([2, H + 15.4, 0], [-42, H + 3.6, 1.6], 0.16, 0.16, 4, steel); f.tube([2, H + 15.4, 0], [-22, H + 3.6, -1.6], 0.16, 0.16, 4, steel); f.tube([2, H + 15.4, 0], [15, H + 3.6, 0], 0.16, 0.16, 4, steel);
  f.box(11, H + 3.6, 0, 7, 3.6, 5, [ST.sheet, 0.1, 0, 0]);
  f.box(-20, H - 1.4, 0, 2.6, 2.6, 2.4, [ST.pane, 0, 0, 0], 0, true); for (const q of [-1.4, 1.4]) f.tube([-24, H + 1.8, q], [-24, 16, q], 0.05, 0.05, 3, steel);
  f.box(-24, 15.4, 0, 2.4, 0.5, 11, yellow, 0, true);
  f.lamp(2, H + 16, 0, [1, 0.06, 0.03], 0, 2); f.lamp(-44, H + 2, 0, [1, 0.06, 0.03], 0, 1.4); f.lamp(0, H, 0, LED, 30, 1.8);
}

function ship(f: Frame, r: Rng) {
  // Local z runs along the hull, bow at -z.
  const L = 152, B = 22, sec = 14, hull = (z: number) => { const t = z / L; const bow = Math.max(0, (-t - 0.32) / 0.18), st = Math.max(0, (t - 0.43) / 0.07); return (B / 2) * Math.sqrt(Math.max(0.0004, 1 - Math.min(1, bow) ** 2.2)) * (1 - 0.14 * Math.min(1, st)); };
  const zs = Array.from({ length: sec * 2 + 1 }, (_, i) => -L / 2 + (i * L) / (sec * 2)), red = [ST.paint, 0.4, COL.rust, 0], navy = [ST.paint, 0.4, COL.navy, 0], deckY = 9;
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i]!, b = zs[i + 1]!, wa = hull(a), wb = hull(b), ra = a < -L * 0.33 ? 2.4 : 0, rb = b < -L * 0.33 ? 2.4 : 0;
    for (const s of [1, -1] as const) {
      const q = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, h0: number, h1: number, aux: number[]) => (s > 0 ? f.face([x1, y1, z1], [x0, y0, z0], [x0, h0, z0], [x1, h1, z1], aux) : f.face([-x0, y0, z0], [-x1, y1, z1], [-x1, h1, z1], [-x0, h0, z0], aux));
      q(wa * 0.94, -3, wb * 0.94, -3, a, b, 1.1, 1.1, red); q(wa * 0.94, 1.1, wb * 0.94, 1.1, a, b, deckY + ra, deckY + rb, navy);
      q(wa * 0.945, deckY + ra - 0.5, wb * 0.945, deckY + rb - 0.5, a, b, deckY + ra + 0.9, deckY + rb + 0.9, [ST.paint, 0.4, COL.white, 0]);
    }
    f.face([-wa * 0.94, deckY + ra - 0.1, a], [-wb * 0.94, deckY + rb - 0.1, b], [wb * 0.94, deckY + rb - 0.1, b], [wa * 0.94, deckY + ra - 0.1, a], [ST.paint, 0.4, COL.green, 0]);
  }
  f.face([hull(L / 2) * 0.94, -3, L / 2], [hull(L / 2) * 0.94, deckY + 0.9, L / 2], [-hull(L / 2) * 0.94, deckY + 0.9, L / 2], [-hull(L / 2) * 0.94, -3, L / 2], navy);
  for (let bay = 0; bay < 7; bay++) for (let c = 0; c < 8; c++) { const n = r.int(2, 5); for (let k = 0; k < n; k++) boxAt(f, -8.75 + c * 2.5, deckY + k * 2.6, -44 + bay * 13.2, Math.PI / 2, r.next()); }
  const bz = 56;
  f.box(0, deckY, bz, 19, 14, 9, [ST.paint, 0.4, COL.white, 0]); for (let k = 0; k < 4; k++) f.box(0, deckY + 2 + k * 2.8, bz, 19.1, 0.9, 9.1, [ST.glow, 0, COL.warm, 1]);
  f.box(0, deckY + 14, bz, 24, 3, 6, [ST.paint, 0.4, COL.white, 0], 0, true); f.box(0, deckY + 15, bz, 24.1, 1.2, 6.1, [ST.pane, 0, 0, 0]); f.box(0, deckY, bz + 11, 6, 17, 6, [ST.paint, 0.4, COL.orange, 0]); f.box(0, deckY + 15, bz + 11, 6.1, 2, 6.1, [ST.paint, 0.4, COL.black, 0]);
  f.tube([0, deckY + 17, bz], [0, deckY + 27, bz], 0.3, 0.12, 5, [ST.paint, 0.4, COL.white, 0]); f.lamp(0, deckY + 27, bz, [1, 1, 0.9], 0, 1.6); f.lamp(0, deckY + 6, -70, LED, 0, 1);
}

export function buildHarbor(s: Site) {
  const o = s.out, r = new Rng(41), f = new Frame(o, 0, Y, 0);
  // Container yard inside the northern half of the loop, sheds in the southern half.
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) if (r.chance(0.9)) stacks(f, r, -1070 + i * 72, 799 + j * 32, r.int(2, 4), 4, 4);
  warehouse(f, -1012, 1002, 84, 40, 11, 0.16, 1, 'wh_tessel'); warehouse(f, -898, 1002, 78, 40, 9.5, 0.55, 1, 'wh_kettle'); warehouse(f, -955, 1066, 120, 34, 10, 0.82, -1, 'wh_northsea');
  warehouse(f, -1010, 1160, 110, 32, 10, 0.34, -1, 'wh_kettle'); warehouse(f, -880, 1158, 88, 30, 9, 0.71, -1, 'wh_tessel');
  // Storage tanks along the north fence.
  for (let i = 0; i < 6; i++) { const x = -1085 + i * 44, z = 733, h = 11 + (i % 3) * 2; f.tube([x, 0, z], [x, h, z], 14, 14, 26, [ST.sheet, 0.95, 0, 0]); f.tube([x, h, z], [x, h + 1.8, z], 14, 0.5, 26, [ST.sheet, 0.95, 0, 0]); f.tube([x, 0, z], [x, 0.5, z], 14.5, 14.5, 26, conc); f.tube([x, h - 1.6, z], [x, h - 0.6, z], 14.08, 14.08, 26, [ST.paint, 0.4, i % 2 ? COL.teal : COL.red, 0]); f.pillar(x, 0, z, 14.4, 12); f.tube([x + 14.2, 0.8, z + 6], [x + 44 - 14.2, 0.8, z + 6], 0.28, 0.28, 6, yellow); }
  for (const z of [822, 942, 1062]) crane(new Frame(o, HARBOR.x0 + 20, Y, z));
  for (const x of [HARBOR.x0 + 11, HARBOR.x0 + 29]) f.box(x, 0, 945, 0.18, 0.12, 440, steel);
  ship(new Frame(o, HARBOR.x0 - 21, 0, 934), r);
  // Office, gatehouse and yard clutter.
  const g = new Frame(o, -790, 4.2, 885, -0.2); g.box(0, -1, 0, 5, 4.2, 3.4, [ST.plaster, 0.2, 0, 0]); g.box(0, 1, 0, 5.05, 1.3, 3.45, [ST.pane, 0, 0, 0]); g.box(0, 3.2, 0, 6.4, 0.3, 4.8, steel, 0, true); g.solid(0, 0, 0, 5, 4, 3.4); g.lamp(0, 3, 3, WARM, 10, 0.6);
  for (let i = 0; i < 46; i++) { const a = r.next(), x = r.pick([-1050, -985, -935, -870]) + r.range(-9, 9), z = r.pick([782 + 8, 925, 957, 1044, 1101 - 4]) + r.range(-3, 3); f.prop(a < 0.35 ? 'crate' : a < 0.6 ? 'pallet' : a < 0.85 ? 'barrel' : 'cone', x, 0, z, r.range(0, 6), r.next()); }
  for (const [x, z] of [[-1095, 788], [-1000, 786], [-905, 786], [-832, 860], [-1098, 925], [-1000, 928], [-900, 928], [-1096, 1040], [-1000, 1100], [-905, 1100], [-832, 1020], [-1150, 880], [-1150, 1005]] as const) { f.prop('lampDock', x, 0, z); f.lamp(x, 13.6, z, SODIUM, 30, 1.5); }
  o.clear.rect((HARBOR.x0 + HARBOR.x1) / 2, (HARBOR.z0 + HARBOR.z1) / 2, (HARBOR.x1 - HARBOR.x0) / 2, (HARBOR.z1 - HARBOR.z0) / 2, 0);
}
