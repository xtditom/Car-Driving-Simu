import type { Network } from './network';
import { CELL, GRID, ORIGIN } from './terrain';

/** Metres from the nearest pavement edge, capped at 60, on the terrain grid. Buildings also claim space here. */
export class Clearance {
  readonly d = new Uint8Array(GRID * GRID).fill(60);
  constructor(net: Network) {
    for (const r of net.roads) for (let i = 0; i < r.n; i += 3) this.stamp(r.x[i]!, r.z[i]!, r.hw[i]!, 34);
  }
  /** Marks everything within `rad` metres of a disc of size `hw`. */
  stamp(x: number, z: number, hw: number, rad: number) {
    const R = Math.ceil((hw + rad) / CELL), cx = Math.round((x - ORIGIN) / CELL), cz = Math.round((z - ORIGIN) / CELL);
    for (let j = Math.max(0, cz - R); j <= Math.min(GRID - 1, cz + R); j++) for (let i = Math.max(0, cx - R); i <= Math.min(GRID - 1, cx + R); i++) {
      const e = Math.max(0, Math.hypot(i * CELL + ORIGIN - x, j * CELL + ORIGIN - z) - hw), k = j * GRID + i;
      if (e < this.d[k]!) this.d[k] = e;
    }
  }
  rect(x: number, z: number, hx: number, hz: number, yaw: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw), R = Math.ceil((Math.hypot(hx, hz) + 12) / CELL), cx = Math.round((x - ORIGIN) / CELL), cz = Math.round((z - ORIGIN) / CELL);
    for (let j = Math.max(0, cz - R); j <= Math.min(GRID - 1, cz + R); j++) for (let i = Math.max(0, cx - R); i <= Math.min(GRID - 1, cx + R); i++) {
      const dx = i * CELL + ORIGIN - x, dz = j * CELL + ORIGIN - z, a = Math.abs(dx * c - dz * s) - hx, b = Math.abs(dx * s + dz * c) - hz, e = Math.max(0, Math.hypot(Math.max(a, 0), Math.max(b, 0))), k = j * GRID + i;
      if (e < this.d[k]!) this.d[k] = e;
    }
  }
  at(x: number, z: number) {
    const i = Math.round((x - ORIGIN) / CELL), j = Math.round((z - ORIGIN) / CELL);
    return i < 0 || j < 0 || i >= GRID || j >= GRID ? 0 : this.d[j * GRID + i]!;
  }
}
