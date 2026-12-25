import { EVENTS, type EventDef } from '../data/events';
import type { CylinderCollider } from '../physics/world';
import { newPos, offsetPoint, roadAt, wrapS, type Network } from '../world/network';

/** A place in the county where one or more events start. */
export interface Site { id: string; x: number; y: number; z: number; /** Heading of a car on the start line. */ heading: number; road: number; s: number; dir: 1 | -1; hw: number; events: EventDef[]; }

export function eventSites(net: Network): Site[] {
  const out: Site[] = [], p = newPos();
  for (const e of EVENTS) {
    const l = e.legs[0]!, road = net.roads.find((r) => r.def.id === l.road)!, at = (v: string | number) => (typeof v === 'number' ? v : road.nodes.find((n) => n.id === v)!.s);
    const a = at(l.from), b = at(l.to), dir: 1 | -1 = road.loop ? (l.dir ?? 1) : b >= a ? 1 : -1, s = wrapS(road, a + dir * (e.loop ? (e.shift ?? 0) : 34));
    roadAt(road, s, p);
    const same = out.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 30 && q.road === road.index);
    if (same) { same.events.push(e); continue; }
    out.push({ id: e.id, x: p.x, y: p.y, z: p.z, heading: Math.atan2(-p.tx * dir, -p.tz * dir), road: road.index, s, dir, hw: p.hw, events: [e] });
  }
  return out;
}
/** Point beside the road at a site, `off` metres outside the pavement. side 1 is right of travel. */
export function verge(net: Network, q: Site, side: 1 | -1, off: number) { const p = roadAt(net.roads[q.road]!, q.s, newPos()); return offsetPoint(p, side * q.dir * (p.hw + off)); }

/** Solid posts of the event signs. */
export function signPosts(net: Network): CylinderCollider[] {
  return eventSites(net).flatMap((s) => ([-1, 1] as const).map((k) => { const [x, y, z] = verge(net, s, k, 1.5); return { x, y: y + 2, z, r: 0.09, hy: 2.4 }; }));
}
