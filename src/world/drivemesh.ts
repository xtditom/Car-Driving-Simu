import type { Ground, GroundHit, Surface } from '../physics/surfaces';
import { CELL, GRID, ORIGIN, type Terrain } from './terrain';

/**
 * Every drivable triangle that is not terrain: roads, junction pads, shoulders, kerbs, city blocks, bridge decks.
 * Looked up through a uniform grid that lines up with the terrain cells.
 */
export class DriveMesh implements Ground {
  wetness = 0;
  private v: number[] = [];
  private meta: number[] = [];
  private verts = new Float32Array(0);
  private info = new Int16Array(0);
  private start = new Uint32Array(0);
  private items = new Uint32Array(0);

  constructor(readonly terrain: Terrain) {}

  /** `core` surfaces win over terrain; others only count where they are higher than it. */
  tri(a: readonly number[], b: readonly number[], c: readonly number[], surface: Surface, road: number, core: boolean) {
    const area = (b[0]! - a[0]!) * (c[2]! - a[2]!) - (c[0]! - a[0]!) * (b[2]! - a[2]!);
    if (Math.abs(area) < 1e-5) return;
    this.v.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, c[0]!, c[1]!, c[2]!);
    this.meta.push(surface, road, core ? 1 : 0);
  }

  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], surface: Surface, road: number, core: boolean) {
    this.tri(a, b, c, surface, road, core);
    this.tri(a, c, d, surface, road, core);
  }

  get count() { return this.info.length / 3; }

  finish() {
    this.verts = Float32Array.from(this.v);
    this.info = Int16Array.from(this.meta);
    this.v = []; this.meta = [];
    const n = this.count, G = GRID - 1;
    const cells = (t: number, fn: (c: number) => void) => {
      const o = t * 9, V = this.verts;
      const x0 = Math.min(V[o]!, V[o + 3]!, V[o + 6]!), x1 = Math.max(V[o]!, V[o + 3]!, V[o + 6]!);
      const z0 = Math.min(V[o + 2]!, V[o + 5]!, V[o + 8]!), z1 = Math.max(V[o + 2]!, V[o + 5]!, V[o + 8]!);
      const i0 = Math.max(0, Math.floor((x0 - ORIGIN) / CELL)), i1 = Math.min(G - 1, Math.floor((x1 - ORIGIN) / CELL));
      const j0 = Math.max(0, Math.floor((z0 - ORIGIN) / CELL)), j1 = Math.min(G - 1, Math.floor((z1 - ORIGIN) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * G + i);
    };
    const start = new Uint32Array(G * G + 1);
    for (let t = 0; t < n; t++) cells(t, (c) => { start[c + 1]!++; });
    for (let c = 0; c < G * G; c++) start[c + 1]! += start[c]!;
    const fill = start.slice(), items = new Uint32Array(start[G * G]!);
    for (let t = 0; t < n; t++) cells(t, (c) => { items[fill[c]!++] = t; });
    this.start = start;
    this.items = items;
  }

  query(x: number, z: number, yRef: number, out: GroundHit): void {
    const G = GRID - 1, V = this.verts;
    const i = Math.floor((x - ORIGIN) / CELL), j = Math.floor((z - ORIGIN) / CELL);
    let best = -1e9, bt = -1, bestCore = -1e9, ct = -1;
    if (i >= 0 && j >= 0 && i < G && j < G) {
      const c = j * G + i;
      for (let k = this.start[c]!, e = this.start[c + 1]!; k < e; k++) {
        const t = this.items[k]!, o = t * 9;
        const ax = V[o]!, az = V[o + 2]!, bx = V[o + 3]! - ax, bz = V[o + 5]! - az, cx = V[o + 6]! - ax, cz = V[o + 8]! - az;
        const px = x - ax, pz = z - az;
        const inv = 1 / (bx * cz - cx * bz);
        const u = (px * cz - cx * pz) * inv, w = (bx * pz - px * bz) * inv;
        if (u < -2e-3 || w < -2e-3 || u + w > 1.002) continue;
        const ay = V[o + 1]!;
        const y = ay + (V[o + 4]! - ay) * u + (V[o + 7]! - ay) * w;
        if (y > yRef) continue;
        if (this.info[t * 3 + 2]) { if (y > bestCore) { bestCore = y; ct = t; } } else if (y > best) { best = y; bt = t; }
      }
    }
    // Paved surfaces win unless the car is clearly far above them.
    if (ct >= 0 && bestCore >= best) { best = bestCore; bt = ct; }
    const core = bt >= 0 && this.info[bt * 3 + 2] === 1;
    const terr = this.terrain;
    const ty = terr.heightAt(x, z);
    if (bt < 0 || (!core && ty > best) || (core && ty > best + 1.2 && ty <= yRef)) {
      out.y = ty;
      const fx = (x - ORIGIN) / CELL, fz = (z - ORIGIN) / CELL;
      const u = fx - Math.floor(fx), v = fz - Math.floor(fz);
      const ii = Math.min(Math.max(i, 0), G - 1), jj = Math.min(Math.max(j, 0), G - 1), q = jj * GRID + ii, h = terr.h;
      let sx: number, sz: number;
      if (u + v < 1) { sx = h[q + 1]! - h[q]!; sz = h[q + GRID]! - h[q]!; } else { sx = h[q + GRID + 1]! - h[q + GRID]!; sz = h[q + GRID + 1]! - h[q + 1]!; }
      const l = 1 / Math.hypot(sx, CELL, sz);
      out.nx = -sx * l; out.ny = CELL * l; out.nz = -sz * l;
      out.surface = terr.surfaceAt(x, z);
      out.road = -1;
      return;
    }
    const o = bt * 9;
    const e1x = V[o + 3]! - V[o]!, e1y = V[o + 4]! - V[o + 1]!, e1z = V[o + 5]! - V[o + 2]!;
    const e2x = V[o + 6]! - V[o]!, e2y = V[o + 7]! - V[o + 1]!, e2z = V[o + 8]! - V[o + 2]!;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const l = (ny < 0 ? -1 : 1) / Math.hypot(nx, ny, nz);
    nx *= l; ny *= l; nz *= l;
    out.y = best; out.nx = nx; out.ny = ny; out.nz = nz;
    out.surface = this.info[bt * 3]! as Surface;
    out.road = this.info[bt * 3 + 1]!;
  }
}
