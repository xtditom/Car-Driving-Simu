/** Prints road statistics and writes a shaded top-down map: vite-node tools/map.ts out.png */
import { buildWorldNow } from '../src/world';
import { makeHit } from '../src/physics/surfaces';
import { writePng } from './png';

const t0 = performance.now();
const w = buildWorldNow();
console.log('built in', Math.round(performance.now() - t0), 'ms; drive triangles', w.drive.count, 'colliders', w.roads.boxes.length);
let total = 0;
for (const r of w.net.roads) {
  let g = 0, lo = 1e9, hi = -1e9, k = 0;
  for (let i = 1; i < r.n; i++) { if (r.cuts.some((c) => i * r.step > c.s0 - 1 && i * r.step < c.s1 + 1)) continue; g = Math.max(g, Math.abs(r.y[i]! - r.y[i - 1]!) / r.step); k = Math.max(k, Math.abs(r.curv[i]!)); }
  for (const y of r.y) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  total += r.length;
  console.log(r.def.id.padEnd(10), (r.length / 1000).toFixed(2), 'km  y', lo.toFixed(0), '..', hi.toFixed(0), ' max grade', (g * 100).toFixed(1) + '%', ' min radius', (1 / k).toFixed(0));
}
console.log('total', (total / 1000).toFixed(1), 'km, nodes', w.net.nodes.size, 'rails', w.roads.railRuns.length);
const S = 1100, half = 1650, img = new Uint8Array(S * S * 3), hit = makeHit();
for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
  const x = -half + ((i + 0.5) / S) * half * 2, z = -half + ((j + 0.5) / S) * half * 2;
  w.drive.query(x, z, 1e4, hit);
  const light = 0.55 + 0.6 * Math.max(0, -hit.nx * 0.5 + hit.ny * 0.6 - hit.nz * 0.4);
  const base = [[70, 72, 76], [165, 163, 158], [190, 80, 70], [140, 105, 75], [150, 140, 125], [214, 190, 140], [104, 128, 72], [132, 126, 118]][hit.surface]!;
  const hgt = Math.min(1, Math.max(0, hit.y / 300));
  for (let c = 0; c < 3; c++) img[(j * S + i) * 3 + c] = Math.min(255, hit.y < 0 ? [40, 92, 120][c]! + hit.y * 2 : base[c]! * light * (1 + hgt * 0.3));
}
writePng(process.argv[2] ?? 'map.png', S, S, img);
