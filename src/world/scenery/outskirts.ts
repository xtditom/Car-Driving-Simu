import { Rng } from '../../core/rng';
import { newPos, roadAt } from '../network';
import { beside } from './circuit';
import { COL, Frame, LED, ST, WARM, type Site } from './types';

const conc = [ST.concrete, 0, 0, 0], steel = [ST.steel, 0.4, 0, 0], timber = [ST.timber, 0.4, 0, 0], white = [ST.paint, 0.4, COL.white, 0], red = [ST.paint, 0.4, COL.red, 0], roof = [ST.roof, 0.3, 0, 0];
const RED: [number, number, number] = [1, 0.06, 0.03];

/** Frame on the terrain with the lowest corner of the footprint as its floor, and the site kept clear. */
function site(s: Site, x: number, z: number, yaw: number, hx: number, hz: number, margin = 4): Frame {
  let hi = -1e9;
  const c = Math.cos(yaw), n = Math.sin(yaw);
  for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) hi = Math.max(hi, s.terrain.heightAt(x + a * hx * c + b * hz * n, z - a * hx * n + b * hz * c));
  s.out.clear.rect(x, z, hx + margin, hz + margin, yaw);
  const f = new Frame(s.out, x, hi + 0.1, z, yaw);
  f.box(0, -7, 0, hx * 2 + 1, 7, hz * 2 + 1, conc);
  return f;
}
const ground = (s: Site, f: Frame, x: number, z: number) => { const q = f.p(x, 0, z); return s.terrain.heightAt(q[0], q[2]) - f.y; };

function lighthouse(s: Site) {
  const f = site(s, -1168, -958, 0.4, 9, 9);
  f.tube([0, 0, 0], [0, 1.2, 0], 8, 8, 20, conc);
  for (let i = 0; i < 5; i++) f.tube([0, 1.2 + i * 5, 0], [0, 6.2 + i * 5, 0], 4.4 - i * 0.42, 4.4 - (i + 1) * 0.42, 20, i % 2 ? red : white);
  f.tube([0, 26, 0], [0, 26.6, 0], 3.6, 3.6, 20, steel); f.tube([0, 26.6, 0], [0, 29.4, 0], 1.7, 1.7, 14, [ST.glow, 0, COL.warm, 3]); f.tube([0, 29.4, 0], [0, 31.6, 0], 2.2, 0.1, 14, red);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; f.tube([Math.cos(a) * 3.4, 26.6, Math.sin(a) * 3.4], [Math.cos(a) * 3.4, 27.7, Math.sin(a) * 3.4], 0.05, 0.05, 4, steel); }
  f.pillar(0, 0, 0, 4.4, 12); f.lamp(0, 28, 0, [1, 0.9, 0.7], 0, 6);
  f.box(9, -1, 3, 9, 4.4, 6, [ST.plaster, 0.1, 0, 0]); f.gable(9, 3.4, 3, 9, 6, 2.4, 0.4, [ST.roof, 0, 0, 0], [ST.plaster, 0.1, 0, 0]); f.solid(9, -1, 3, 9, 6, 6);
}

function pier(s: Site) {
  // Timber pier with a big wheel, seen from the coast road and the town.
  const x0 = -1122, x1 = -1232, z = 330, y = 5.2, f = new Frame(s.out, (x0 + x1) / 2, y, z, 0), L = x0 - x1;
  s.out.clear.rect(f.x, z, L / 2 + 4, 12, 0);
  f.box(0, -0.5, 0, L, 0.5, 17, timber, 0, true);
  for (let i = 0; i <= 11; i++) for (const q of [-7.5, 0, 7.5]) f.tube([-L / 2 + (i * L) / 11, -14, q], [-L / 2 + (i * L) / 11, -0.4, q], 0.28, 0.28, 6, timber);
  for (const q of [-8.3, 8.3]) { f.box(0, 1, q, L, 0.1, 0.1, timber); f.box(0, 0.55, q, L, 0.08, 0.08, timber); for (let i = 0; i <= 44; i++) f.box(-L / 2 + (i * L) / 44, 0, q, 0.12, 1.1, 0.12, timber); }
  f.solid(L / 2 + 0.6, -3, 0, 1, 6, 17); // the landward gate
  f.box(L / 2 - 1, 0, -6, 1.2, 7, 1.2, white); f.box(L / 2 - 1, 0, 6, 1.2, 7, 1.2, white); f.box(L / 2 - 1, 6.4, 0, 1.4, 2.2, 14, [ST.paint, 0.4, COL.teal, 0], 0, true); f.panel('pier', L / 2 - 0.25, 7.5, 0, 12, 1.5, Math.PI / 2, 1);
  const kiosk = (x: number, q: number, col: number) => { f.box(x, 0, q, 6, 3, 4, [ST.timber, 0.8, 0, 0]); f.box(x, 1.1, q, 6.05, 1.2, 4.05, [ST.glow, 0, COL.warm, 0.8]); f.gable(x, 3, q, 6, 4, 1.4, 0.5, [ST.paint, 0.4, col, 1], [ST.timber, 0.8, 0, 0]); };
  kiosk(34, -5, COL.red); kiosk(24, -5, COL.teal); kiosk(14, -5, COL.yellow); kiosk(28, 5, COL.navy);
  for (let i = 0; i < 10; i++) { f.tube([-46 + i * 10.6, 0, 8], [-46 + i * 10.6, 4.2, 8], 0.08, 0.06, 5, steel); f.lamp(-46 + i * 10.6, 4.2, 8, WARM, 10, 0.9); }
  const cx = -30, R = 23, cy = R + 4;
  for (const q of [-3, 3]) for (const a of [-1, 1]) f.tube([cx + a * 11, 0, q * 1.6], [cx, cy, q], 0.6, 0.45, 7, white);
  f.tube([cx, cy, -3.4], [cx, cy, 3.4], 0.9, 0.9, 10, red);
  s.out.props.push({ kind: 'rotor', x: f.x + cx, y: y + cy, z, yaw: 0, data: 2, scale: 1 });
}

function windmills(s: Site) {
  for (const [x, z] of [[330, -640], [470, -700], [250, -760], [610, -640], [120, -640]] as const) {
    const f = site(s, x, z, -0.7, 3.4, 3.4, 8);
    f.tube([0, 0, 0], [0, 62, 0], 2.1, 1.1, 14, white); f.box(0, 61, -1.6, 3, 3.2, 8.6, white, 0, true); f.pillar(0, 0, 0, 2.2, 12); f.lamp(0, 65, 0, RED, 0, 2);
    const q = f.p(0, 62.6, 3.2); s.out.props.push({ kind: 'rotor', x: q[0], y: q[1], z: q[2], yaw: f.yaw, data: 1, scale: 1 });
  }
}

function mast(s: Site) {
  // Highest ground of the Harrow massif.
  let bx = 760, bz = -1010, bh = -1;
  for (let x = 560; x < 980; x += 8) for (let z = -1090; z < -880; z += 8) { const h = s.terrain.heightAt(x, z); if (h > bh && s.out.clear.at(x, z) > 25) { bh = h; bx = x; bz = z; } }
  const f = site(s, bx, bz, 0.2, 4, 4), H = 58;
  for (let i = 0; i < 12; i++) { const y0 = (i * H) / 12, y1 = ((i + 1) * H) / 12, r0 = 2.6 * (1 - i / 14), r1 = 2.6 * (1 - (i + 1) / 14), c = i % 2 ? red : white; for (let k = 0; k < 3; k++) { const a = (k * 2.094), b = ((k + 1) * 2.094); f.tube([Math.cos(a) * r0, y0, Math.sin(a) * r0], [Math.cos(a) * r1, y1, Math.sin(a) * r1], 0.16, 0.16, 4, c); f.tube([Math.cos(a) * r0, y0, Math.sin(a) * r0], [Math.cos(b) * r1, y1, Math.sin(b) * r1], 0.07, 0.07, 3, c); } }
  f.lamp(0, H, 0, RED, 0, 3.4); f.lamp(0, H * 0.5, 0, RED, 0, 2);
}

/** Petrol station and diner where the county road meets the Salt Mile. */
function emberStop(s: Site) {
  const r = s.net.roads.find((q) => q.def.id === 'county')!, base = beside(s, r, r.length - 62, 1, 26), f = site(s, base.x, base.z, base.yaw, 24, 13, 6), g = 0;
  f.box(-9, g + 4.7, 5, 17, 0.8, 9, white, 0, true); f.box(-9, g + 4.75, 5, 17.1, 0.5, 9.1, red); f.box(-9, g + 4.62, 5, 14, 0.08, 6, [ST.glow, 0, COL.white, 2], 0, true);
  for (const x of [-14.5, -3.5]) { f.box(x, g, 5, 0.6, 4.7, 0.6, white); f.pillar(x, g, 5, 0.4, 4); f.box(x, g, 5, 3.6, 0.2, 1.3, conc); for (const q of [-1.1, 1.1]) { f.box(x + q, g + 0.2, 5, 0.7, 1.7, 0.5, [ST.paint, 0.4, COL.teal, 0]); f.box(x + q, g + 1.3, 5, 0.5, 0.4, 0.54, [ST.glow, 0, COL.white, 1]); } }
  f.box(10, g, -6, 22, 4, 10, [ST.plaster, 0.3, 0, 0]); f.box(10, g + 0.9, -6, 22.1, 1.9, 10.1, [ST.glow, 0, COL.warm, 1.1]); f.box(10, g + 4, -6, 23, 0.9, 11, red, 0, true); for (let i = 0; i < 9; i++) f.box(-0.6 + i * 2.65, g + 0.8, -0.94, 0.14, 2.1, 0.12, steel);
  f.solid(10, g, -6, 22, 5, 10); f.panel('diner', 10, g + 6.1, -1.4, 11, 2.2, 0, 2); f.box(10, g + 4.9, -1.7, 0.2, 1.4, 0.2, steel);
  f.box(-21, g, 10, 0.5, 9, 0.5, steel); f.pillar(-21, g, 10, 0.4, 8); f.panel('ember_stop', -21, g + 8.6, 10.3, 5, 5, 0.5, 1); f.panel('ember_stop', -21, g + 8.6, 9.7, 5, 5, 0.5 + Math.PI, 1);
  f.lamp(-9, g + 4.5, 5, LED, 17, 1.3); f.lamp(10, g + 4, 0, WARM, 16, 1);
  for (let i = 0; i < 3; i++) { f.prop('table', 3 + i * 6, g, 2, i); f.prop('parasol', 3 + i * 6, g, 2, 0, i % 2 ? 4 : 2); } f.prop('bin', 21, g, 0); f.prop('barrel', 22, g, -10, 0, 0.3); f.prop('barrel', 22.8, g, -9.4, 0, 0.8);
}

function farm(s: Site, id: string, at: number, side: 1 | -1, seed: number) {
  const r = s.net.roads.find((q) => q.def.id === id)!, base = beside(s, r, at, side, 46), f = site(s, base.x, base.z, base.yaw, 15, 9, 8), rng = new Rng(seed), g = 0;
  const w = [ST.timber, 0.05 + seed * 0.001, seed % 2 ? 1 : 0, 0];
  f.box(0, g, 0, 26, 6, 14, w); f.gable(0, g + 6, 0, 26, 14, 5, 0.8, [ST.sheet, 0.93, 0, 0], w); f.solid(0, g, 0, 26, 9, 14); f.box(0, g, 7.05, 5, 4.6, 0.12, [ST.paint, 0.4, COL.white, 0]); f.box(0, g + 0.15, 7.1, 4.5, 4.2, 0.12, w);
  const gx = ground(s, f, 19, -3); f.tube([19, gx - 1, -3], [19, 13, -3], 3, 3, 18, [ST.sheet, 0.95, 0, 0]); f.tube([19, 13, -3], [19, 15, -3], 3, 0.4, 18, [ST.sheet, 0.95, 0, 0]); f.pillar(19, gx, -3, 3, 10);
  const hx = -28, hy = ground(s, f, hx, 4) + 0.2; f.box(hx, hy - 3, 4, 11, 6.4, 8, [ST.plasterWin, 0.4, 1, 3.6], 0); f.gable(hx, hy + 3.4, 4, 11, 8, 3, 0.6, roof, [ST.plaster, 0.4, 0, 0]); f.box(hx + 3, hy + 3.4, 2, 0.9, 4, 0.9, [ST.brick, 0, 0, 0]); f.solid(hx, hy - 1, 4, 11, 8, 8); s.out.clear.rect(f.p(hx, 0, 4)[0], f.p(hx, 0, 4)[2], 9, 7, f.yaw);
  for (const dx of [-3, 3]) f.box(hx + dx, hy + 0.7, 8.02, 1.5, 1.4, 0.08, [ST.glow, 0, COL.warm, 0.9]);
  f.lamp(hx, hy + 2.6, 9.4, WARM, 9, 0.7); f.lamp(0, g + 5.4, 8, WARM, 12, 0.8);
  for (let i = 0; i < 9; i++) { const x = rng.range(-22, 26), z = rng.range(16, 34); f.prop('bale', x, ground(s, f, x, z), z, rng.range(0, 6)); }
}

function forestSites(s: Site) {
  const r = s.net.roads.find((q) => q.def.id === 'logger')!;
  // Logging yard with stacked trunks.
  const b = beside(s, r, 760, 1, 20), f = site(s, b.x, b.z, b.yaw, 11, 5, 5);
  for (const [x, z] of [[-6, 0], [5, 1]] as const) { for (let row = 0; row < 4; row++) for (let i = 0; i < 6 - row; i++) f.tube([x - 4.4, 0.42 + row * 0.72, z - 2.2 + i * 0.86 + row * 0.43], [x + 4.4, 0.42 + row * 0.72, z - 2.2 + i * 0.86 + row * 0.43], 0.42, 0.38, 8, [ST.timber, 0.3, 0, 0]); f.solid(x, 0, z, 9, 3, 5.4); }
  // Fire lookout.
  const t = site(s, -300, -770, 0.3, 4, 4); for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) f2(t, a, c); t.box(0, 17, 0, 7, 0.3, 7, timber, 0, true); t.box(0, 17.3, 0, 5, 1.1, 5, timber); t.box(0, 18.4, 0, 4.9, 1.5, 4.9, [ST.glow, 0, COL.warm, 0.6]); t.box(0, 19.9, 0, 6.4, 0.25, 6.4, timber, 0, true); t.gable(0, 20.1, 0, 6, 6, 1.7, 0.5, roof, timber); t.solid(0, 0, 0, 6, 8, 6); t.lamp(0, 19, 0, WARM, 0, 1.4);
}
const f2 = (t: Frame, a: number, c: number) => { t.tube([a * 3, 0, c * 3], [a * 2.3, 17, c * 2.3], 0.24, 0.2, 6, timber); for (const y of [0, 5.6, 11.2]) { t.tube([a * 3, y, c * 3], [-c * 2.6, y + 5.6, a * 2.6], 0.1, 0.1, 4, timber); } };

function observatory(s: Site) {
  const r = s.net.roads.find((q) => q.def.id === 'harrow')!, n = r.def.pts.findIndex((q) => q.x === 850), at = (() => { let best = 0, bd = 1e9; for (let i = 0; i < r.n; i++) { const d = Math.hypot(r.x[i]! - r.def.pts[n]!.x, r.z[i]! - r.def.pts[n]!.z); if (d < bd) { bd = d; best = i; } } return best * r.step; })();
  const b = beside(s, r, at, 1, 28), f = site(s, b.x, b.z, b.yaw, 10, 8, 4);
  f.tube([0, 0, 0], [0, 6, 0], 7, 7, 26, [ST.plaster, 0.1, 0, 0]);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 1.5708, c = ((i + 1) / 7) * 1.5708; f.tube([0, 6 + Math.sin(a) * 7, 0], [0, 6 + Math.sin(c) * 7, 0], Math.cos(a) * 7.05, Math.max(0.02, Math.cos(c) * 7.05), 26, [ST.sheet, 0.95, 0, 0]); }
  f.box(0, 7, 6.4, 1.8, 5.4, 1.4, [ST.paint, 0.4, COL.black, 0]); f.solid(0, 0, 0, 13, 12, 13); f.box(9, 0, 2, 6, 3.4, 7, [ST.plaster, 0.1, 0, 0]); f.box(9, 1.1, 2, 6.1, 1.2, 7.1, [ST.glow, 0, COL.warm, 0.8]); f.solid(9, 0, 2, 6, 5, 7); f.lamp(4, 3, 9, WARM, 12, 0.8);
}

function waterTower(s: Site, x: number, z: number, label: string) {
  const f = site(s, x, z, 0.6, 5, 5); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; f.tube([Math.cos(a) * 5, 0, Math.sin(a) * 5], [Math.cos(a) * 3.6, 21, Math.sin(a) * 3.6], 0.28, 0.24, 6, steel); }
  f.tube([0, 0, 0], [0, 21, 0], 0.6, 0.6, 8, steel); f.tube([0, 18.6, 0], [0, 21, 0], 1.2, 5.6, 20, white); f.tube([0, 21, 0], [0, 27, 0], 5.6, 5.6, 20, white); f.tube([0, 27, 0], [0, 30, 0], 5.8, 0.3, 20, [ST.paint, 0.4, COL.teal, 0]);
  for (const a of [0, Math.PI]) f.panel(label, Math.sin(a) * 5.72, 24, Math.cos(a) * 5.72, 5.4, 2.7, a, 0); f.pillar(0, 0, 0, 5, 6); f.lamp(0, 30.4, 0, RED, 0, 1.8);
}

/** Large hoardings beside the main roads. */
function hoardings(s: Site) {
  const ads = ['ad_pellin', 'ad_calder', 'ad_kettle', 'ad_radio', 'ad_salt', 'ad_ring', 'ad_ottavia', 'ad_pier'], p = newPos();
  ([['shoreline', 480, 1], ['shoreline', 1660, 1], ['shoreline', 3200, 1], ['saltmile', 260, -1], ['saltmile', 830, 1], ['saltmile', 1500, -1], ['saltmile', 2450, 1], ['saltmile', 3100, -1], ['county', 420, 1], ['ember', 620, -1], ['dunmere', 2000, 1], ['ember', 1500, 1]] as const).forEach(([id, at, side], i) => {
    const r = s.net.roads.find((q) => q.def.id === id)!, b = beside(s, r, at, side, r.cls.hw + 13); roadAt(r, at, p);
    if (s.out.clear.at(b.x, b.z) < 9) return;
    // Turned towards oncoming drivers on the near side.
    const yaw = Math.atan2(-p.tx * side * 1, -p.tz * side) + (side > 0 ? -0.35 : 0.35), f = new Frame(s.out, b.x, s.terrain.heightAt(b.x, b.z), b.z, side > 0 ? yaw : yaw + Math.PI + 0.0);
    s.out.clear.rect(b.x, b.z, 6, 2, f.yaw);
    for (const x of [-3.6, 3.6]) { f.tube([x, -1.5, 0], [x, 5.4, 0], 0.2, 0.2, 7, steel); f.pillar(x, 0, 0, 0.3, 5); }
    f.box(0, 3.4, 0, 10.6, 4.6, 0.3, steel, 0, true); f.panel(ads[i % ads.length]!, 0, 5.7, 0.17, 10, 4, 0, 1); f.panel(ads[(i + 3) % ads.length]!, 0, 5.7, -0.17, 10, 4, Math.PI, 1);
    f.box(0, 3.2, 0.9, 10, 0.08, 0.6, steel, 0, true); f.lamp(-3, 3.4, 1.4, LED, 6, 0.4); f.lamp(3, 3.4, 1.4, LED, 6, 0.4);
  });
}

export function buildOutskirts(s: Site) {
  lighthouse(s); pier(s); windmills(s); emberStop(s); observatory(s);
  farm(s, 'county', 470, 1, 11); farm(s, 'dunmere', 2150, -1, 24); farm(s, 'dunmere', 1150, 1, 37); farm(s, 'ember', 1900, -1, 52);
  forestSites(s); waterTower(s, 640, 1330, 'tower_ring'); waterTower(s, 1190, -190, 'tower_ember'); mast(s); hoardings(s);
}
