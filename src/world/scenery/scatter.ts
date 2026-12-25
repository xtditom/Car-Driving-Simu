import { clamp01, smoothstep } from '../../core/math';
import { FastNoise } from '../../core/noise';
import { hash2 } from '../../core/rng';
import { biome, coastX, HALF, type Biome } from '../natural';
import { newPos, offsetPoint, roadAt } from '../network';
import type { Site, TreeKind } from './types';

/** Trunk radius for collisions at scale 1. Zero means a car drives through it. */
export const TRUNK: Record<TreeKind, number> = { pine: 0.3, spruce: 0.32, oak: 0.42, birch: 0.2, palm: 0.24, bush: 0, scrub: 0, cactus: 0.32, rockA: 1.15, rockB: 1.35, cypress: 0.3 };

/** Trees, rocks and scrub, placed by biome and kept off roads and building plots. */
export function buildScatter(s: Site) {
  const { terrain, out } = s, n1 = new FastNoise(301), n2 = new FastNoise(302), b: Biome = { desert: 0, forest: 0, urban: 0, mountain: 0, beach: 0 };
  const put = (k: TreeKind, x: number, y: number, z: number, sc: number, seed: number) => {
    out.trees[k].push({ x, y: y - 0.08 * sc, z, yaw: seed * 97 % 6.283, s: sc, tint: (seed * 13.7) % 1 });
    const r = TRUNK[k] * sc;
    if (r > 0.12) out.cylinders.push({ x, y: y + 1.2 * (k.startsWith('rock') ? 0.3 * sc : 1), z, r: Math.min(r, 2.4), hy: k.startsWith('rock') ? 0.7 * sc : 1.8 });
  };
  const step = 7.6, H = HALF + 330;
  for (let zi = -H; zi < H; zi += step) for (let xi = -H; xi < H; xi += step) {
    const h0 = hash2(xi * 10, zi * 10, 1), h1 = hash2(xi * 10, zi * 10, 2), h2 = hash2(xi * 10, zi * 10, 3), h3 = hash2(xi * 10, zi * 10, 4);
    const x = xi + h0 * step, z = zi + h1 * step, cl = out.clear.at(x, z);
    if (cl < 3 || x < coastX(z) + 4) continue;
    biome(x, z, b);
    if (b.urban > 0.4) continue;
    const y = terrain.heightAt(x, z); if (y < 1.6) continue;
    const slope = terrain.slopeAt(x, z), patch = clamp01(n1.at(x * 0.011, z * 0.011) * 0.9 + 0.5), clump = clamp01(n2.at(x * 0.03, z * 0.03) + 0.5), edge = smoothstep(4, 9, cl);
    if (b.desert > 0.5) {
      if (slope < 0.5) { if (h2 < 0.075 * (0.4 + clump)) put('scrub', x, y, z, 0.6 + h3 * 0.9, h0 + h3); else if (h2 > 0.988 && cl > 6 && patch > 0.4) put('cactus', x, y, z, 0.8 + h3 * 0.6, h0); }
      if (h2 > 0.93 && h2 < 0.93 + 0.015 + smoothstep(0.3, 0.8, slope) * 0.05 && cl > 7) put(h3 > 0.5 ? 'rockA' : 'rockB', x, y, z, 0.35 + h3 * h3 * 1.8, h1);
      continue;
    }
    if (slope > 0.75 || y > 205) { if (h2 < 0.05 && cl > 7 && slope < 1.5) put(h3 > 0.5 ? 'rockA' : 'rockB', x, y, z, 0.4 + h3 * h3 * 2.2, h1); continue; }
    const f = b.forest * (1 - b.beach) * edge, dense = f * (0.42 + 0.85 * patch);
    if (cl > 4.6 && h2 < dense * 0.78) {
      const alt = clamp01((y - 60) / 90), con = clamp01(0.35 + n1.at(x * 0.004 + 50, z * 0.004) * 0.9 + alt);
      put(h3 < con ? (h0 > 0.45 ? 'pine' : 'spruce') : h0 > 0.35 ? 'oak' : 'birch', x, y, z, 0.72 + h1 * 0.62, h0 + h2);
    } else if (h2 > 0.965 - 0.05 * b.forest && cl > 4) put('bush', x, y, z, 0.6 + h3 * 0.8, h1);
    else if (cl > 9 && h2 > 0.55 && h2 < 0.55 + 0.03 * smoothstep(0.55, 0.9, clump) * (1 - f)) put(h3 > 0.3 ? 'oak' : 'birch', x, y, z, 0.85 + h1 * 0.5, h0);
    else if (h2 > 0.5 && h2 < 0.5015 && cl > 7) put('rockA', x, y, z, 0.4 + h3 * 0.8, h1);
  }
  // Palms along the promenade, cypresses lining Dunmere Lane.
  const o = newPos(), sh = s.net.roads.find((r) => r.def.id === 'shoreline')!, dm = s.net.roads.find((r) => r.def.id === 'dunmere')!;
  for (let at = 760; at < 1720; at += 19) for (const u of [-13.5, 13.8]) { const q = offsetPoint(roadAt(sh, at, o), u + hash2(at, u, 9) * 1.5); if (out.clear.at(q[0], q[2]) > 3) put('palm', q[0], terrain.heightAt(q[0], q[2]), q[2], 0.85 + hash2(at, u, 4) * 0.4, hash2(at, u, 7)); }
  for (let at = 2140; at < 2900; at += 13) for (const u of [-8.8, 8.8]) { const q = offsetPoint(roadAt(dm, at, o), u); if (out.clear.at(q[0], q[2]) > 3) put('cypress', q[0], terrain.heightAt(q[0], q[2]), q[2], 0.8 + hash2(at, u, 4) * 0.4, hash2(at, u, 7)); }
}
