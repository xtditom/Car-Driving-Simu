import { newPos, offsetPoint, roadAt, wrapS, type Road } from '../network';
import { COL, Frame, LED, ST, type Site } from './types';

const conc = [ST.concrete, 0, 0, 0], steel = [ST.steel, 0.4, 0, 0], white = [ST.paint, 0.4, COL.white, 0];

/** Frame beside a road, facing it. side 1 is right of travel. */
export function beside(s: Site, r: Road, at: number, side: 1 | -1, off: number): Frame {
  const p = roadAt(r, wrapS(r, at), newPos()), q = offsetPoint(p, side * off);
  const nx = p.tz * side, nz = -p.tx * side;
  return new Frame(s.out, q[0], q[1], q[2], Math.atan2(nx, nz));
}

function grandstand(f: Frame, w: number, rows: number, seed: number) {
  const R = 0.95, T = 0.55;
  for (let i = 0; i < rows; i++) { const y = 1.4 + i * T, z = -i * R; f.box(0, -2, z, w, y + 2, R, conc); f.box(0, y, z - 0.2, w - 1, 0.42, 0.42, [ST.paint, seed, i % 2 ? COL.teal : COL.white, 0]); }
  const D = rows * R, H = 1.4 + rows * T;
  f.box(0, -2, -D, w, H + 6.5, 0.4, [ST.sheet, 0.12, 0, 0]); f.solid(0, -1, -D / 2 + 0.5, w, H + 3, D + 0.6);
  for (let x = -w / 2 + 1; x <= w / 2; x += 8) { f.box(x, 0, -D + 0.6, 0.45, H + 6, 0.45, steel); f.tube([x, H + 5.6, -D + 0.6], [x, H + 7, 3], 0.22, 0.16, 5, steel); }
  f.face([-w / 2, H + 7.2, 3.5], [w / 2, H + 7.2, 3.5], [w / 2, H + 5.8, -D - 0.5], [-w / 2, H + 5.8, -D - 0.5], [ST.sheet, 0.95, 0, 0]);
  f.face([w / 2, H + 7.05, 3.5], [-w / 2, H + 7.05, 3.5], [-w / 2, H + 5.65, -D - 0.5], [w / 2, H + 5.65, -D - 0.5], [ST.sheet, 0.95, 0, 0]);
  f.box(0, H + 6.5, 3.5, w, 1.3, 0.2, [ST.paint, 0.3, COL.teal, 0]); f.panel('ring_long', 0, H + 7.15, 3.64, 20, 1.25, 0, 1);
  for (let i = 0; i < 6; i++) f.lamp(-w / 2 + ((i + 0.5) * w) / 6, H + 6.4, 1, LED, 16, 0.5);
}

function pits(f: Frame) {
  const n = 12, bw = 7, w = n * bw;
  f.box(0, -2, -7, w, 2.2, 15, conc); f.box(0, 0.1, -8, w, 4.6, 11, [ST.plaster, 0.1, 0, 0]);
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * bw; f.box(x, 0.1, -2.45, bw - 1.1, 3.7, 0.12, [ST.garage, 0.3, i % 4 === 1 ? 1 : 0, 0]); f.panel(`pit${(i % 6) + 1}`, x, 4.25, -2.36, 2.6, 0.65, 0, 1); }
  f.box(0, 4.7, -7, w + 1, 0.4, 14, conc, 0, true); f.box(0, 5.1, -8.5, w * 0.8, 3.6, 9, white); f.box(0, 5.9, -8.5, w * 0.8 + 0.1, 2.1, 9.1, [ST.glass, 0.4, 1, 0]); f.box(0, 8.7, -7.6, w * 0.84, 0.35, 12, steel, 0, true);
  f.box(w * 0.43, 0, -9, 7, 17, 7, [ST.concrete, 0, 0, 0]); f.box(w * 0.43, 13, -9, 9.4, 3.2, 9.4, [ST.pane, 0, 0, 0], 0, true); f.box(w * 0.43, 16.2, -9, 10, 0.5, 10, steel, 0, true); f.panel('ring_logo', w * 0.43, 9, -5.4, 5.4, 5.4, 0, 1);
  f.solid(0, 0, -8, w, 9, 11.2); f.solid(w * 0.43, 0, -9, 7, 17, 7);
  for (let i = 0; i < 7; i++) f.lamp(-w / 2 + ((i + 0.5) * w) / 7, 4.6, 0, LED, 13, 0.4);
}

function gantry(s: Site, r: Road, at: number, cell: string) {
  const p = roadAt(r, at, newPos()), f = new Frame(s.out, p.x, p.y, p.z, Math.atan2(-p.tx, -p.tz)), W = p.hw + 3.2;
  for (const q of [-W, W]) { f.box(q, -1, 0, 0.9, 9.4, 0.9, white); f.pillar(q, 0, 0, 0.6, 6); }
  f.box(0, 7, 0, W * 2 + 0.9, 1.9, 0.7, [ST.paint, 0.4, COL.teal, 0], 0, true);
  f.panel(cell, 0, 7.95, -0.37, 13, 1.625, Math.PI, 1); f.panel(cell, 0, 7.95, 0.37, 13, 1.625, 0, 1);
  for (let i = 0; i < 5; i++) f.box(-2.4 + i * 1.2, 6.2, 0, 0.8, 0.8, 0.5, [ST.paint, 0.4, COL.black, 0], 0, true);
}

export function buildCircuit(s: Site) {
  const r = s.net.roads.find((x) => x.def.id === 'ring')!, out = s.out;
  const pitS = r.nodes.find((n) => n.id === 'pit')!.s;
  gantry(s, r, pitS - 130, 'start');
  const stand = (at: number, side: 1 | -1, off: number, w: number, rows: number, seed: number) => { const f = beside(s, r, at, side, off); grandstand(f, w, rows, seed); out.clear.rect(f.x, f.z, w / 2, rows + 4, f.yaw); };
  // Travel is westwards, so right is north: the infield. Pits are on the left, by the paddock road.
  const pf = beside(s, r, pitS - 92, -1, 17); pits(pf); out.clear.rect(pf.x, pf.z, 46, 18, pf.yaw);
  stand(pitS - 150, 1, 15, 64, 14, 0.2); stand(pitS - 76, 1, 15, 64, 14, 0.4);
  stand(1010, 1, 19, 40, 9, 0.6); stand(2230, -1, 19, 44, 10, 0.8);
  const p = newPos();
  let last = -99, lastPost = -99;
  for (let at = 0; at < r.length; at += 2) {
    roadAt(r, at, p);
    const k = p.curv, side = k > 0 ? -1 : 1;
    // Tyre walls on the outside of the tight bends.
    if (Math.abs(k) > 0.0125 && at - last >= 2.05 && Math.abs(at - pitS) > 24) { last = at; const f = beside(s, r, at, side, p.hw + 12.5); f.prop('tyres', 0, s.terrain.heightAt(f.x, f.z) - f.y, 0, 0, (at / 2) % 2); }
    if (at - lastPost > 40) { lastPost = at; }
  }
  // Braking boards before the tight bends.
  for (let at = 200; at < r.length; at += 4) {
    let sharp = 0, before = 0;
    for (let q = 0; q < 30; q += 6) sharp = Math.max(sharp, Math.abs(roadAt(r, at + q, p).curv));
    for (let q = 10; q < 150; q += 10) before = Math.max(before, Math.abs(roadAt(r, at - q, p).curv));
    if (sharp > 0.017 && before < 0.009) {
      const side = roadAt(r, at + 12, p).curv > 0 ? -1 : 1;
      for (const [d, kind] of [[150, 'brake150'], [100, 'brake100'], [50, 'brake50']] as const) { const f = beside(s, r, at - d, side, roadAt(r, wrapS(r, at - d), p).hw + 3.4), q = roadAt(r, wrapS(r, at - d), p); f.prop(kind, 0, s.terrain.heightAt(f.x, f.z) - f.y, 0, Math.atan2(-q.tx, -q.tz) - f.yaw); }
      at += 150;
    }
  }
  for (let i = 0; i < 10; i++) { const f = beside(s, r, pitS - 215 + i * 19, i % 2 ? 1 : -1, 9.4); f.prop('flag', 0, s.terrain.heightAt(f.x, f.z) - f.y, 0, 0, i); }
  // Floodlights around the pit straight.
  for (const [d, side] of [[-195, 1], [-110, 1], [-30, 1], [-190, -1], [-20, -1]] as const) { const f = beside(s, r, pitS + d, side, 26), g = s.terrain.heightAt(f.x, f.z) - f.y; f.tube([0, g - 1, 0], [0, 21, 0], 0.4, 0.22, 7, steel); f.box(0, 20.6, 0.4, 5, 2.2, 0.4, [ST.glow, 0, COL.white, 2]); f.pillar(0, g, 0, 0.45, 8); f.lamp(0, 21, 1, LED, 40, 2.4); }
  // Paddock lorries and tents.
  const pd = s.net.roads.find((x) => x.def.id === 'paddock')!;
  for (let i = 0; i < 5; i++) { const f = beside(s, pd, 60 + i * 14, i % 2 ? 1 : -1, 14), g = s.terrain.heightAt(f.x, f.z) - f.y; f.box(0, g + 0.7, 0, 11, 3, 2.5, [ST.paint, 0.3, [COL.white, COL.navy, COL.red, COL.teal, COL.yellow][i]!, 0], 0, true); f.box(0, g + 0.1, 0, 10, 0.8, 2, [ST.paint, 0.3, COL.black, 0]); f.solid(0, g, 0, 11, 4, 2.5); out.clear.rect(f.x, f.z, 7, 3, f.yaw); }
}
