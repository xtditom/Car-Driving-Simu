import { clamp, lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { CITY } from '../../data/roads';
import { cityBlockOutlines, type CityBlock } from '../roadmesh';
import { COL, Frame, LED, ST, WARM, type Site } from './types';

const Y = CITY.y + 0.14;
type Side = 0 | 1 | 2 | 3; // south, east, north, west

interface Vol { x: number; z: number; w: number; d: number; y0: number; h: number; style: number; seed: number; bay: number; floor: number; }

/** Four walls with whole bays and floors, a roof and a parapet. */
function volume(f: Frame, v: Vol, roof = true) {
  const { x, z, w, d, y0, h } = v, X = w / 2, D = d / 2, floors = Math.max(1, Math.round(h / v.floor));
  const wall = (a: [number, number], b: [number, number], len: number) => {
    const n = Math.max(1, Math.round(len / v.bay));
    f.face([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + h, b[1]], [a[0], y0 + h, a[1]], [v.style, v.seed, floors, len / n], [0, 0, n, 0, n, floors, 0, floors]);
  };
  wall([x - X, z + D], [x + X, z + D], w); wall([x + X, z + D], [x + X, z - D], d); wall([x + X, z - D], [x - X, z - D], w); wall([x - X, z - D], [x - X, z + D], d);
  if (!roof) return;
  const t = y0 + h;
  f.face([x - X, t, z + D], [x + X, t, z + D], [x + X, t, z - D], [x - X, t, z - D], [ST.roof, v.seed, 0, 0]);
}
function parapet(f: Frame, x: number, z: number, w: number, d: number, y: number, h: number, t: number, aux: readonly number[]) {
  f.box(x, y, z + d / 2 - t / 2, w, h, t, aux); f.box(x, y, z - d / 2 + t / 2, w, h, t, aux);
  f.box(x - w / 2 + t / 2, y, z, t, h, d - t * 2, aux); f.box(x + w / 2 - t / 2, y, z, t, h, d - t * 2, aux);
}
function roofGear(f: Frame, r: Rng, x: number, z: number, w: number, d: number, y: number, tall: boolean) {
  const n = r.int(2, 5);
  for (let i = 0; i < n; i++) f.box(x + r.range(-0.36, 0.36) * w, y, z + r.range(-0.36, 0.36) * d, r.range(1.6, 4.5), r.range(1, 2.4), r.range(1.6, 4), [ST.steel, r.next(), 0, 0]);
  f.box(x + r.range(-0.2, 0.2) * w, y, z + r.range(-0.2, 0.2) * d, 4.5, 3.4, 3.6, [ST.concrete, 0, 0, 0]);
  if (!tall && r.chance(0.3)) {
    // Timber water tank on legs.
    const tx = x + r.range(-0.25, 0.25) * w, tz = z + r.range(-0.25, 0.25) * d;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) f.tube([tx + a * 1.1, y, tz + b * 1.1], [tx + a * 1.1, y + 2.6, tz + b * 1.1], 0.09, 0.09, 4, [ST.steel, 0.2, 0, 0]);
    f.tube([tx, y + 2.6, tz], [tx, y + 5.8, tz], 1.7, 1.7, 12, [ST.timber, 0.4, 0, 0]); f.tube([tx, y + 5.8, tz], [tx, y + 7, tz], 1.85, 0.05, 12, [ST.roof, 0, 0, 0]);
  }
}

const SHOPS = ['shop_bakery', 'shop_books', 'shop_garage', 'shop_diner', 'shop_records', 'shop_hotel', 'shop_market', 'shop_cinema', 'shop_noodle', 'shop_tailor', 'shop_bank', 'shop_cafe'];

/** Ground floor with shop windows, awnings and signs on the sides that face a street. */
function shops(f: Frame, r: Rng, x: number, z: number, w: number, d: number, h: number, sides: Side[], seed: number, base: number) {
  const X = w / 2, D = d / 2;
  const S: [number, number, number, number, number][] = [[x - X, z + D, x + X, z + D, 0], [x + X, z + D, x + X, z - D, Math.PI / 2], [x + X, z - D, x - X, z - D, Math.PI], [x - X, z - D, x - X, z + D, -Math.PI / 2]];
  S.forEach(([ax, az, bx, bz, yaw], i) => {
    const len = i % 2 ? d : w, street = sides.includes(i as Side), n = Math.max(1, Math.round(len / 4.4));
    f.face([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], [street ? ST.shop : base, seed, 1, len / n], street ? [0, 0, n, 0, n, 1, 0, 1] : undefined);
    if (!street) return;
    const nx = Math.sin(yaw), nz = Math.cos(yaw), tx = (bx - ax) / len, tz = (bz - az) / len, units = Math.max(1, Math.round(len / 13)), uw = len / units;
    for (let k = 0; k < units; k++) {
      const c = (k + 0.5) * uw, px = ax + tx * c, pz = az + tz * c;
      if (r.chance(0.55)) {
        const aw = uw * 0.78, col = r.pick([COL.teal, COL.red, COL.navy, COL.green, COL.cream, COL.brown]);
        const q = (s: number, y: number, o: number): [number, number, number] => [px + tx * s + nx * o, y, pz + tz * s + nz * o];
        f.face(q(-aw / 2, 2.75, 1.5), q(aw / 2, 2.75, 1.5), q(aw / 2, 3.45, 0.05), q(-aw / 2, 3.45, 0.05), [ST.paint, 0.5, col, 1]);
        f.face(q(-aw / 2, 2.5, 1.5), q(aw / 2, 2.5, 1.5), q(aw / 2, 2.75, 1.5), q(-aw / 2, 2.75, 1.5), [ST.paint, 0.5, col, 1]);
        f.face(q(aw / 2, 2.75, 1.48), q(-aw / 2, 2.75, 1.48), q(-aw / 2, 3.4, 0.04), q(aw / 2, 3.4, 0.04), [ST.paint, 0.5, col, 0]);
      }
      if (r.chance(0.8)) f.panel(r.pick(SHOPS), px + nx * 0.14, 3.98, pz + nz * 0.14, Math.min(uw * 0.8, 7.2), Math.min(uw * 0.8, 7.2) / 8, yaw, 1);
      if (r.chance(0.3)) f.panel(r.pick(['neon_bar', 'neon_open', 'neon_motel', 'neon_arcade']), px + tx * uw * 0.42 + nx * 0.95, 5.4, pz + tz * uw * 0.42 + nz * 0.95, 1.5, 1.5, yaw + Math.PI / 2, 2);
    }
  });
}

interface Lot { x: number; z: number; w: number; d: number; sides: Side[]; }

function building(f: Frame, r: Rng, l: Lot, height: number) {
  const seed = r.next(), x = l.x, z = l.z, w = l.w, d = l.d;
  f.solid(x, -1, z, w, Math.max(12, height), d);
  const g = 4.6;
  if (height < 30) {
    const brick = r.chance(0.6), style = brick ? ST.brickWin : ST.plasterWin, base = brick ? ST.brick : ST.plaster, h = Math.max(6.4, Math.round((height - g) / 3.2) * 3.2);
    shops(f, r, x, z, w, d, g, l.sides, seed, base);
    volume(f, { x, z, w, d, y0: g, h, style, seed, bay: brick ? 2.7 : 3.3, floor: 3.2 }, false);
    // String course and cornice.
    const trim = [brick ? ST.concrete : ST.plaster, seed, 0, 0];
    f.box(x, g - 0.18, z, w + 0.36, 0.36, d + 0.36, trim, 0, true);
    f.box(x, g + h - 0.1, z, w + 0.7, 0.45, d + 0.7, trim, 0, true);
    f.face([x - w / 2, g + h + 0.36, z + d / 2], [x + w / 2, g + h + 0.36, z + d / 2], [x + w / 2, g + h + 0.36, z - d / 2], [x - w / 2, g + h + 0.36, z - d / 2], [ST.roof, seed, 0, 0]);
    parapet(f, x, z, w, d, g + h + 0.35, 0.9, 0.3, [base, seed, 0, 0]);
    roofGear(f, r, x, z, w, d, g + h + 0.36, false);
    if (!brick && h > 12) for (const s of l.sides) balconies(f, x, z, w, d, g, h, s);
    return;
  }
  const kind = height > 62 ? (r.chance(0.66) ? 'glass' : 'ribbon') : r.pick(['glass', 'ribbon', 'plaster', 'ribbon']);
  const style = kind === 'glass' ? ST.glass : kind === 'ribbon' ? ST.ribbon : ST.plasterWin, floor = kind === 'plaster' ? 3.2 : 3.8, bay = kind === 'glass' ? 1.6 : kind === 'ribbon' ? 5.4 : 3.3;
  const pod = height > 48 ? Math.min(14, height * 0.2) : 0;
  shops(f, r, x, z, w, d, g, l.sides, seed, kind === 'plaster' ? ST.plaster : ST.concrete);
  let y = g, tw = w, td = d;
  if (pod) {
    volume(f, { x, z, w, d, y0: g, h: Math.round(pod / floor) * floor, style: ST.ribbon, seed: seed * 0.7, bay: 5.4, floor });
    y += Math.round(pod / floor) * floor; parapet(f, x, z, w, d, y, 1, 0.35, [ST.concrete, 0, 0, 0]);
    tw = w * r.range(0.62, 0.8); td = d * r.range(0.66, 0.84);
  }
  let rest = height - y;
  const tiers = height > 80 ? r.int(2, 3) : 1;
  for (let t = 0; t < tiers; t++) {
    const h = Math.max(floor * 3, Math.round((t === tiers - 1 ? rest : rest * r.range(0.5, 0.68)) / floor) * floor);
    volume(f, { x, z, w: tw, d: td, y0: y, h, style, seed, bay, floor });
    if (kind !== 'plaster') for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) f.box(x + (a * tw) / 2, y, z + (b * td) / 2, 0.9, h + 1.4, 0.9, [kind === 'glass' ? ST.steel : ST.concrete, seed, 0, 0]);
    y += h; rest -= h;
    parapet(f, x, z, tw, td, y, 1.3, 0.35, [kind === 'glass' ? ST.steel : ST.concrete, seed, 0, 0]);
    if (t < tiers - 1) { tw *= r.range(0.7, 0.85); td *= r.range(0.7, 0.85); }
  }
  roofGear(f, r, x, z, tw, td, y, true);
  if (height > 70) {
    const a = r.range(10, 22); f.tube([x, y, z], [x, y + a, z], 0.35, 0.08, 6, [ST.steel, 0.3, 0, 0]);
    f.lamp(x, y + a, z, [1, 0.06, 0.03], 0, 1.8);
  }
}
function balconies(f: Frame, x: number, z: number, w: number, d: number, y0: number, h: number, s: Side) {
  const len = s % 2 ? d : w, yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2][s]!, nx = Math.sin(yaw), nz = Math.cos(yaw), off = (s % 2 ? w : d) / 2 + 0.6, tx = nz, tz = -nx;
  const n = Math.max(1, Math.floor(len / 6.6));
  for (let y = y0 + 3.2; y < y0 + h - 1; y += 3.2) for (let k = 0; k < n; k++) {
    const c = (k + 0.5) * (len / n) - len / 2, px = x + nx * off + tx * c, pz = z + nz * off + tz * c;
    f.box(px, y - 0.1, pz, 3, 0.16, 1.2, [ST.concrete, 0, 0, 0], yaw, true);
    f.box(px + nx * 0.56, y + 0.06, pz + nz * 0.56, 3, 0.95, 0.06, [ST.pane, 0, 0, 0], yaw);
  }
}

function spire(f: Frame) {
  // Merrow Spire: the tower that can be seen from half the county.
  const floor = 3.8, r = new Rng(77);
  shops(f, r, 0, 0, 52, 52, 4.6, [0, 1, 2, 3], 0.31, ST.concrete);
  volume(f, { x: 0, z: 0, w: 52, d: 52, y0: 4.6, h: floor * 3, style: ST.ribbon, seed: 0.31, bay: 5.2, floor }); parapet(f, 0, 0, 52, 52, 4.6 + floor * 3, 1.1, 0.4, [ST.concrete, 0, 0, 0]);
  f.solid(0, -1, 0, 52, 30, 52);
  let y = 4.6 + floor * 3, w = 34;
  for (const n of [13, 11, 9, 6]) {
    volume(f, { x: 0, z: 0, w, d: w, y0: y, h: n * floor, style: ST.glass, seed: 0.62, bay: 1.7, floor });
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) f.box((a * w) / 2, y, (b * w) / 2, 1.6, n * floor + 5, 1.6, [ST.steel, 0.8, 0, 0]);
    y += n * floor; parapet(f, 0, 0, w, w, y, 1.4, 0.4, [ST.steel, 0.8, 0, 0]);
    f.box(0, y - 0.6, 0, w + 0.5, 0.5, w + 0.5, [ST.glow, 0, COL.warm, 0.5], 0, true);
    w -= 6.4;
  }
  f.tube([0, y, 0], [0, y + 14, 0], 5, 1.4, 8, [ST.steel, 0.8, 0, 0]); f.tube([0, y + 14, 0], [0, y + 42, 0], 0.9, 0.12, 6, [ST.steel, 0.5, 0, 0]);
  f.lamp(0, y + 42, 0, [1, 0.06, 0.03], 0, 2.6); f.lamp(0, y + 15, 0, [1, 0.06, 0.03], 0, 1.6);
}

function square(s: Site, b: CityBlock) {
  // Founders' Square: lawn, paths, fountain and the clock tower.
  const f = new Frame(s.out, b.cx, Y, b.cz), W = b.x1 - b.x0 - 16, D = b.z1 - b.z0 - 16, r = new Rng(5);
  const lawn = (x: number, z: number, w: number, d: number) => { f.box(x, 0, z, w + 0.5, 0.22, d + 0.5, [ST.concrete, 0, 0, 0]); f.box(x, 0.02, z, w, 0.26, d, [ST.thatch, 1, 0, 0]); };
  for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { lawn((a * W) / 4 + a * 2, (c * D) / 4 + c * 2, W / 2 - 10, D / 2 - 10); for (let i = 0; i < 6; i++) { const px = a * r.range(9, W / 2 - 4), pz = c * r.range(9, D / 2 - 4), q = f.p(px, 0.2, pz); s.out.trees[r.chance(0.7) ? 'oak' : 'birch'].push({ x: q[0], y: q[1], z: q[2], yaw: r.range(0, 6), s: r.range(0.7, 1), tint: r.next() }); s.out.cylinders.push({ x: q[0], y: q[1] + 2, z: q[2], r: 0.28, hy: 2 }); } }
  f.tube([0, 0, 0], [0, 0.7, 0], 8.5, 8.5, 28, [ST.concrete, 0, 0, 0]); f.disc(0, 0.58, 0, 8.1, 28, [ST.pane, 0.3, 0, 0]); f.tube([0, 0.5, 0], [0, 2.6, 0], 1.6, 0.7, 12, [ST.concrete, 0, 0, 0]); f.tube([0, 2.6, 0], [0, 2.9, 0], 2.6, 2.8, 16, [ST.concrete, 0, 0, 0]); f.disc(0, 2.9, 0, 2.8, 16, [ST.pane, 0.3, 0, 0]);
  f.pillar(0, 0, 0, 8.4, 3);
  const cz = -D / 2 + 9;
  f.box(0, 0, cz, 9, 1, 9, [ST.concrete, 0, 0, 0]); f.box(0, 1, cz, 6.4, 25, 6.4, [ST.brick, 0.3, 0, 0]); f.box(0, 9, cz, 6.9, 0.5, 6.9, [ST.concrete, 0, 0, 0], 0, true); f.box(0, 18, cz, 6.9, 0.5, 6.9, [ST.concrete, 0, 0, 0], 0, true); f.box(0, 26, cz, 7.6, 0.8, 7.6, [ST.concrete, 0, 0, 0], 0, true);
  f.solid(0, 0, cz, 8, 14, 8);
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; f.panel('clock', Math.sin(a) * 3.26, 22.3, cz + Math.cos(a) * 3.26, 4.6, 4.6, a, 1); }
  for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) f.box(a * 2.6, 26.8, cz + c * 2.6, 0.7, 3.6, 0.7, [ST.concrete, 0, 0, 0]);
  f.tube([0, 30.4, cz], [0, 39, cz], 5.2, 0.06, 4, [ST.paint, 0.2, COL.teal, 0]);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; f.prop(i % 3 ? 'bench' : 'bin', Math.sin(a) * 13, 0, Math.cos(a) * 13, a + Math.PI); }
  for (const [a, c] of [[-1, 0], [1, 0], [0, 1]] as const) { f.prop('lampCity', a * 18, 0, c * 18, 0); f.lamp(a * 18, 5, c * 18, WARM, 15, 1); }
}

export function buildCity(s: Site) {
  const blocks = cityBlockOutlines(), out = s.out;
  blocks.forEach((b, i) => {
    const bi = Math.floor(i / 4), bj = i % 4, r = new Rng(900 + i * 17);
    out.clear.rect(b.cx, b.cz, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2, 0);
    if (bi === 1 && bj === 2) { square(s, b); return; }
    const f = new Frame(out, b.cx, Y, b.cz), pave = 4.6;
    if (bi === 2 && bj === 1) { spire(f); plaza(f, r, b); return; }
    if (bi === 0 && bj === 3) { carPark(f, r, b, pave); return; }
    const W = b.x1 - b.x0 - pave * 2, D = b.z1 - b.z0 - pave * 2, dist = Math.hypot(b.cx + 680, b.cz - 200), round = (bi === 0 || bi === 3) && (bj === 0 || bj === 3) ? 14 : 0;
    const top = lerp(104, 19, smoothstep(50, 330, dist));
    for (const row of [0, 1]) {
      const depth = r.range(0.4, 0.46) * D, z = row ? D / 2 - depth / 2 : -D / 2 + depth / 2;
      let x = -W / 2 + round;
      const end = W / 2 - round;
      while (x < end - 12) {
        let w = r.range(20, 38);
        if (end - x - w < 14) w = end - x;
        const h = clamp(top * r.range(0.5, 1.25), 9, 125), first = x < -W / 2 + round + 1, last = x + w > end - 1;
        const sides: Side[] = [row ? 0 : 2]; if (first) sides.push(3); if (last) sides.push(1);
        building(f, r, { x: x + w / 2, z, w: w - (last ? 0 : r.chance(0.25) ? 3 : 0.02), d: depth, sides }, h);
        x += w;
      }
    }
    // Yard between the rows.
    for (let k = 0; k < 4; k++) f.box(r.range(-0.4, 0.4) * W, 0, r.range(-0.03, 0.03) * D, 2.4, 1.5, 1.4, [ST.paint, 0.5, r.pick([COL.teal, COL.green, COL.navy]), 0]);
  });
}

function plaza(f: Frame, r: Rng, b: CityBlock) {
  const W = (b.x1 - b.x0) / 2 - 9, D = (b.z1 - b.z0) / 2 - 9;
  for (let i = 0; i < 22; i++) { const t = i / 22, a = t * Math.PI * 2, x = Math.max(-W, Math.min(W, Math.cos(a) * W * 1.35)), z = Math.max(-D, Math.min(D, Math.sin(a) * D * 1.35)); const q = f.p(x, 0, z); if (i % 2) { f.prop('planter', x, 0, z); f.out.trees.birch.push({ x: q[0], y: q[1] + 0.6, z: q[2], yaw: r.range(0, 6), s: 0.5, tint: r.next() }); } else f.prop('bench', x, 0, z, a); }
}

function carPark(f: Frame, r: Rng, b: CityBlock, pave: number) {
  const W = b.x1 - b.x0 - pave * 2, D = b.z1 - b.z0 - pave * 2, w = W * 0.46, d = D * 0.72;
  const x = W * 0.22;
  for (let l = 0; l < 5; l++) { f.box(x, l * 3.1, 0, w, 0.45, d, [ST.concrete, 0, 0, 0], 0, true); f.box(x, l * 3.1 + 0.45, d / 2 - 0.15, w, 0.95, 0.25, [ST.concrete, 0, 0, 0]); f.box(x, l * 3.1 + 0.45, -d / 2 + 0.15, w, 0.95, 0.25, [ST.concrete, 0, 0, 0]); f.box(x + w / 2 - 0.15, l * 3.1 + 0.45, 0, 0.25, 0.95, d, [ST.concrete, 0, 0, 0]); f.box(x - w / 2 + 0.15, l * 3.1 + 0.45, 0, 0.25, 0.95, d, [ST.concrete, 0, 0, 0]); }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) f.box(x - w / 2 + 2 + (i * (w - 4)) / 5, 0, -d / 2 + 2 + (j * (d - 4)) / 4, 0.7, 13, 0.7, [ST.concrete, 0, 0, 0]);
  f.solid(x, -1, 0, w, 16, d); f.panel('parking', x, 14.6, d / 2 + 0.3, 5, 5, 0, 1); f.panel('parking', x - w / 2 - 0.3, 14.6, 0, 5, 5, -Math.PI / 2, 1);
  building(f, r, { x: -W * 0.28, z: -D * 0.12, w: W * 0.36, d: D * 0.6, sides: [0, 1, 2, 3] }, 27);
  f.lamp(x, 4, d / 2 + 2, LED, 14, 0);
}
