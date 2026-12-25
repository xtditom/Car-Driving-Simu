import type { Network } from '../world/network';
import { newPos, roadAt } from '../world/network';
import type { RoadIndex } from './roadindex';

interface Edge { to: string; road: number; a: number; b: number; cost: number; }

/** Finds the quickest way along the roads between two points. */
export class Navigator {
  private edges = new Map<string, Edge[]>();
  constructor(private net: Network, private index: RoadIndex) {
    for (const r of net.roads) {
      const pace = 1 / Math.max(40, r.cls.limit), n = [...r.nodes].sort((p, q) => p.s - q.s), link = (p: string, q: string, a: number, b: number) => {
        const cost = Math.abs(b - a) * pace;
        this.at(p).push({ to: q, road: r.index, a, b, cost }); this.at(q).push({ to: p, road: r.index, a: b, b: a, cost });
      };
      for (let i = 0; i + 1 < n.length; i++) link(n[i]!.id, n[i + 1]!.id, n[i]!.s, n[i + 1]!.s);
      if (r.loop && n.length > 1) link(n.at(-1)!.id, n[0]!.id, n.at(-1)!.s, n[0]!.s + r.length);
    }
  }
  private at(id: string) { let e = this.edges.get(id); if (!e) this.edges.set(id, (e = [])); return e; }

  /** Points from start to goal every few metres, or null when no road leads there. */
  path(x0: number, z0: number, x1: number, z1: number): [number, number][] | null {
    const A = this.index.nearest(x0, z0, 1600), B = this.index.nearest(x1, z1, 1600);
    if (!A || !B) return null;
    // Both ends hang between the junctions on their roads.
    const ends = (n: typeof A) => {
      const r = n.road, l = [...r.nodes].sort((p, q) => p.s - q.s), out: { id: string; s: number }[] = [];
      const hi = l.find((q) => q.s >= n.s), lo = [...l].reverse().find((q) => q.s <= n.s);
      if (lo) out.push(lo); else if (r.loop && l.length) out.push({ id: l.at(-1)!.id, s: l.at(-1)!.s - r.length });
      if (hi) out.push(hi); else if (r.loop && l.length) out.push({ id: l[0]!.id, s: l[0]!.s + r.length });
      return out;
    };
    const pace = (r: { cls: { limit: number } }) => 1 / Math.max(40, r.cls.limit), dist = new Map<string, number>(), from = new Map<string, { edge: Edge; prev: string } | { s: number }>(), done = new Set<string>();
    for (const e of ends(A)) { const c = Math.abs(e.s - A.s) * pace(A.road); if (c < (dist.get(e.id) ?? 1e9)) { dist.set(e.id, c); from.set(e.id, { s: e.s }); } }
    const goal = new Map(ends(B).map((e) => [e.id, e.s]));
    let best = A.road === B.road ? Math.abs(A.s - B.s) * pace(A.road) : 1e9, last: string | null = null;
    for (;;) {
      let id: string | null = null, d = 1e9; for (const [k, v] of dist) if (!done.has(k) && v < d) { d = v; id = k; }
      if (!id || d >= best) break;
      done.add(id);
      const g = goal.get(id); if (g !== undefined) { const c = d + Math.abs(g - B.s) * pace(B.road); if (c < best) { best = c; last = id; } }
      for (const e of this.at(id)) if (d + e.cost < (dist.get(e.to) ?? 1e9)) { dist.set(e.to, d + e.cost); from.set(e.to, { edge: e, prev: id }); }
    }
    if (best >= 1e9) return null;
    const legs: [number, number, number][] = [];
    if (last === null) legs.push([A.road.index, A.s, B.s]);
    else {
      legs.push([B.road.index, goal.get(last)!, B.s]);
      for (let id = last; ; ) { const f = from.get(id)!; if ('s' in f) { legs.push([A.road.index, A.s, f.s]); break; } legs.push([f.edge.road, f.edge.a, f.edge.b]); id = f.prev; }
      legs.reverse();
    }
    const p = newPos(), out: [number, number][] = [];
    for (const [ri, a, b] of legs) { const r = this.net.roads[ri]!, n = Math.max(1, Math.round(Math.abs(b - a) / 8)); for (let i = 0; i <= n; i++) { roadAt(r, r.loop ? (((a + ((b - a) * i) / n) % r.length) + r.length) % r.length : a + ((b - a) * i) / n, p); out.push([p.x, p.z]); } }
    return out;
  }
}
