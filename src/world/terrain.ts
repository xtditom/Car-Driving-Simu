import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { FastNoise } from '../core/noise';
import { CITY, HARBOR } from '../data/roads';
import { Surface } from '../physics/surfaces';
import { biome, naturalHeight, type Biome } from './natural';
import type { Network, Road } from './network';

export const CELL = 4;
export const GRID = 1025;
export const ORIGIN = -(CELL * (GRID - 1)) / 2;

/** Heightfield with the roads cut in, plus per-vertex ground cover. */
export class Terrain {
  readonly h = new Float32Array(GRID * GRID);
  /** rgba per vertex: desert, forest, urban, road wear (0..255). */
  readonly cover = new Uint8Array(GRID * GRID * 4);
  readonly surface = new Uint8Array(GRID * GRID);
  /** Distance from the nearest road edge, metres, capped at 255. */
  readonly roadDist = new Uint8Array(GRID * GRID).fill(255);

  idx(i: number, j: number) { return j * GRID + i; }

  *build(net: Network): Generator<number> {
    // Natural ground on every second vertex, cubic in between, then a little fine noise. Four times cheaper than full detail.
    const H = this.h, fine = new FastNoise(29);
    for (let j = 0; j < GRID; j += 2) {
      const z = ORIGIN + j * CELL;
      for (let i = 0; i < GRID; i += 2) H[j * GRID + i] = naturalHeight(ORIGIN + i * CELL, z);
      if (j % 32 === 0) yield (j / GRID) * 0.55;
    }
    const cubic = (a: number, b: number, c: number, d: number) => (9 * (b + c) - a - d) / 16;
    const last = GRID - 1;
    for (let j = 0; j < GRID; j += 2) for (let i = 1; i < GRID; i += 2) {
      const r = j * GRID;
      H[r + i] = cubic(H[r + Math.max(0, i - 3)]!, H[r + i - 1]!, H[r + i + 1]!, H[r + Math.min(last, i + 3)]!);
    }
    for (let j = 1; j < GRID; j += 2) for (let i = 0; i < GRID; i++) {
      H[j * GRID + i] = cubic(H[Math.max(0, j - 3) * GRID + i]!, H[(j - 1) * GRID + i]!, H[(j + 1) * GRID + i]!, H[Math.min(last, j + 3) * GRID + i]!);
    }
    yield 0.58;
    for (let j = 1; j < last; j++) for (let i = 1; i < last; i++) {
      const c = j * GRID + i, h = H[c]!;
      if (h < 1.5 || h === CITY.y || h === HARBOR.y) continue;
      const slope = Math.abs(H[c + 1]! - H[c - 1]!) + Math.abs(H[c + GRID]! - H[c - GRID]!);
      H[c] = h + fine.at(i * 0.31, j * 0.31) * Math.min(1.6, 0.1 + slope * 0.09);
    }
    yield 0.6;
    yield* this.stamp(net.roads);
    this.sites();
    yield 0.9;
    this.classify();
    yield 1;
  }

  private *stamp(roads: Road[]) {
    const N = GRID * GRID;
    const sw = new Float32Array(N), sh = new Float32Array(N), md = new Float32Array(N).fill(1e3);
    const md2 = new Float32Array(N).fill(1e3);
    const wear = new Float32Array(N);
    let k = 0;
    for (const r of roads) {
      const every = 3, shoulder = r.cls.shoulder;
      const loose = r.def.cls === 'gravel' || r.def.cls === 'dirt';
      for (let i = 0; i < r.n; i += every) {
        const s = i * r.step;
        if (r.bridge && s > r.bridge[0] + 2 && s < r.bridge[1] - 2) continue;
        if (r.tunnel && s > r.tunnel[0] + 2 && s < r.tunnel[1] - 2) continue;
        if (r.cuts.some((c) => s > c.m0 && s < c.m1)) continue;
        const cx = r.x[i]!, cz = r.z[i]!, y = r.y[i]!, hw = r.hw[i]!, tx = r.tx[i]!, tz = r.tz[i]!, sb = Math.sin(r.bank[i]!);
        const R = hw + shoulder + 66;
        const i0 = Math.max(0, Math.ceil((cx - R - ORIGIN) / CELL)), i1 = Math.min(GRID - 1, Math.floor((cx + R - ORIGIN) / CELL));
        const j0 = Math.max(0, Math.ceil((cz - R - ORIGIN) / CELL)), j1 = Math.min(GRID - 1, Math.floor((cz + R - ORIGIN) / CELL));
        for (let j = j0; j <= j1; j++) {
          const dz = ORIGIN + j * CELL - cz;
          for (let q = i0; q <= i1; q++) {
            const dx = ORIGIN + q * CELL - cx;
            const d2 = dx * dx + dz * dz;
            if (d2 > R * R) continue;
            const u = -dx * tz + dz * tx, l = dx * tx + dz * tz;
            const de = Math.max(0, Math.sqrt(d2) - hw);
            const c = j * GRID + q;
            const rel = l / (2.5 + 0.15 * de);
            if (rel * rel < 12) {
              const w = Math.exp(-rel * rel) / ((de + 1) * (de + 1) * (de + 1));
              sw[c]! += w;
              sh[c]! += w * (y - sb * clamp(u, -hw, hw));
            }
            const dd = Math.max(0, de - shoulder);
            if (dd < md[c]!) md[c] = dd;
            if (de < md2[c]!) md2[c] = de;
            if (loose && de < 6) wear[c] = Math.max(wear[c]!, 1 - de / 6);
          }
        }
      }
      yield 0.6 + (0.28 * ++k) / roads.length;
    }
    for (let c = 0; c < N; c++) {
      this.roadDist[c] = Math.min(255, md2[c]! * 2);
      if (md[c]! > 70 || sw[c]! <= 0) continue;
      const nat = this.h[c]!, road = sh[c]! / sw[c]!, d = md[c]!;
      const B = clamp(10 + Math.abs(road - nat) * 1.9, 12, 62);
      const bed = road - lerp(0.42, 0.06, smoothstep(0.3, 4.5, d));
      this.h[c] = lerp(bed, nat, smoothstep(3, 3 + B, d));
      if (wear[c]! > 0) this.cover[c * 4 + 3] = wear[c]! * 255;
    }
  }

  /** Flat building sites sit below the paving that covers them. */
  private sites() {
    for (let j = 0; j < GRID; j++) {
      const z = ORIGIN + j * CELL;
      if (z < CITY.z0 - 2 || z > CITY.z1 + 2) continue;
      for (let i = 0; i < GRID; i++) {
        const x = ORIGIN + i * CELL;
        if (x > CITY.x0 - 2 && x < CITY.x1 + 2) this.h[j * GRID + i] = CITY.y - 0.7;
      }
    }
  }

  private classify() {
    const b: Biome = { desert: 0, forest: 0, urban: 0, mountain: 0, beach: 0 };
    const n = new FastNoise(5);
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const c = j * GRID + i, x = ORIGIN + i * CELL, z = ORIGIN + j * CELL;
        biome(x, z, b);
        const y = this.h[c]!;
        const a = Math.max(b.desert, b.beach * (y < 5.5 ? 1 : 0.3) * (1 - b.urban));
        this.cover[c * 4] = a * 255;
        this.cover[c * 4 + 1] = b.forest * 255;
        this.cover[c * 4 + 2] = b.urban * 255;
        const l = this.h[c - (i > 0 ? 1 : 0)]!, r = this.h[c + (i < GRID - 1 ? 1 : 0)]!;
        const u = this.h[c - (j > 0 ? GRID : 0)]!, d = this.h[c + (j < GRID - 1 ? GRID : 0)]!;
        const slope = Math.hypot(r - l, d - u) / (2 * CELL);
        const wear = this.cover[c * 4 + 3]!;
        let s: Surface = Surface.Grass;
        if (wear > 90) s = b.desert > 0.5 ? Surface.Dirt : Surface.Gravel;
        else if (b.urban > 0.6) s = Surface.Concrete;
        else if (slope > 0.75 + n.at(x * 0.05, z * 0.05) * 0.15) s = Surface.Rock;
        else if (a > 0.5) s = Surface.Sand;
        else if (y < 1.2 && x < HARBOR.x0) s = Surface.Sand;
        this.surface[c] = s;
      }
    }
  }

  /** Height on the same triangles the renderer draws. */
  heightAt(x: number, z: number): number {
    const fx = clamp((x - ORIGIN) / CELL, 0, GRID - 1.001), fz = clamp((z - ORIGIN) / CELL, 0, GRID - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, c = j * GRID + i;
    const h10 = this.h[c + 1]!, h01 = this.h[c + GRID]!;
    if (u + v < 1) { const h00 = this.h[c]!; return h00 + (h10 - h00) * u + (h01 - h00) * v; }
    const h11 = this.h[c + GRID + 1]!;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }

  slopeAt(x: number, z: number): number {
    const e = 3;
    return Math.hypot(this.heightAt(x + e, z) - this.heightAt(x - e, z), this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
  }

  /** Metres to the nearest road edge, up to 127. */
  roadDistance(x: number, z: number): number {
    const i = clamp(Math.round((x - ORIGIN) / CELL), 0, GRID - 1), j = clamp(Math.round((z - ORIGIN) / CELL), 0, GRID - 1);
    return this.roadDist[j * GRID + i]! / 2;
  }

  coverAt(x: number, z: number): [number, number, number] {
    const i = clamp(Math.round((x - ORIGIN) / CELL), 0, GRID - 1), j = clamp(Math.round((z - ORIGIN) / CELL), 0, GRID - 1);
    const c = (j * GRID + i) * 4;
    return [this.cover[c]! / 255, this.cover[c + 1]! / 255, this.cover[c + 2]! / 255];
  }

  surfaceAt(x: number, z: number): Surface {
    const i = clamp(Math.round((x - ORIGIN) / CELL), 0, GRID - 1), j = clamp(Math.round((z - ORIGIN) / CELL), 0, GRID - 1);
    return this.surface[j * GRID + i]! as Surface;
  }
}
export { clamp01 };
