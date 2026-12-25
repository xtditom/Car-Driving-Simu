import type { Network, Road } from '../world/network';

export interface Near { road: Road; index: number; s: number; d: number; }

/** Finds the closest road to a point quickly. */
export class RoadIndex {
  private cells = new Map<number, number[]>();
  private readonly size = 48;
  constructor(readonly net: Network) {
    net.roads.forEach((r, ri) => {
      for (let i = 0; i < r.n; i += 3) {
        const k = this.key(Math.floor(r.x[i]! / this.size), Math.floor(r.z[i]! / this.size));
        let a = this.cells.get(k);
        if (!a) this.cells.set(k, (a = []));
        a.push(ri, i);
      }
    });
  }
  private key(a: number, b: number) { return (a + 512) * 1024 + b + 512; }

  /** `accept` can restrict the search to some roads. */
  nearest(x: number, z: number, maxD = 400, accept?: (r: Road) => boolean): Near | null {
    const cx = Math.floor(x / this.size), cz = Math.floor(z / this.size), rings = Math.ceil(maxD / this.size);
    let best = maxD * maxD, br = -1, bi = 0;
    for (let ring = 0; ring <= rings; ring++) {
      if (br >= 0 && (ring - 1) * this.size > Math.sqrt(best)) break;
      for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== ring) continue;
        const list = this.cells.get(this.key(cx + a, cz + b));
        if (!list) continue;
        for (let q = 0; q < list.length; q += 2) {
          const r = this.net.roads[list[q]!]!, i = list[q + 1]!, d = (r.x[i]! - x) ** 2 + (r.z[i]! - z) ** 2;
          if (d < best && (!accept || accept(r))) { best = d; br = list[q]!; bi = i; }
        }
      }
    }
    if (br < 0) return null;
    const road = this.net.roads[br]!;
    // Refine between samples.
    let d2 = best, i0 = bi;
    for (let k = -4; k <= 4; k++) { let j = bi + k; if (road.loop) j = (j + road.n) % road.n; else if (j < 0 || j >= road.n) continue; const d = (road.x[j]! - x) ** 2 + (road.z[j]! - z) ** 2; if (d < d2) { d2 = d; i0 = j; } }
    return { road, index: br, s: i0 * (road.length / (road.loop ? road.n : road.n - 1)), d: Math.sqrt(d2) };
  }
}
