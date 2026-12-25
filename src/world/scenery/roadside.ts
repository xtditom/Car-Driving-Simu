import { hash2, Rng } from '../../core/rng';
import { newPos, offsetPoint, roadAt, wrapS, type Road } from '../network';
import { Frame, LED, SODIUM, ST, type Site } from './types';
import { signalOffset } from './signals';

const p = newPos();
const steel = [ST.steel, 0.4, 0, 0], timber = [ST.timber, 0.4, 0, 0];

/** Frame at lateral offset u whose front faces the road centre. */
function edge(s: Site, r: Road, at: number, u: number, drop = true): Frame {
  roadAt(r, wrapS(r, at), p);
  const q = offsetPoint(p, u), sg = Math.sign(u);
  return new Frame(s.out, q[0], drop ? Math.min(q[1] + 0.2, s.terrain.heightAt(q[0], q[2])) : q[1], q[2], Math.atan2(p.tz * sg, -p.tx * sg));
}
const nearNode = (r: Road, at: number, m: number) => r.nodes.some((n) => { let d = Math.abs(n.s - at); if (r.loop) d = Math.min(d, r.length - d); return d < m; });
const between = (r: [number, number] | null, at: number, m = 4) => !!r && at > r[0] - m && at < r[1] + m;

function cityStreets(s: Site) {
  const rng = new Rng(61);
  for (const r of s.net.roads) {
    if (r.def.cls !== 'street' && r.def.cls !== 'avenue') continue;
    const y = 0.14, wide = r.def.cls === 'avenue';
    for (let at = 9; at < r.length - 6; at += 17) {
      roadAt(r, at, p);
      if (p.x < -975) continue;
      const k = Math.round(at / 17);
      for (const side of [-1, 1] as const) {
        if (nearNode(r, at, 15)) continue;
        // The far side of the ring street has pavement only towards the town.
        const f = edge(s, r, at, side * (r.cls.hw + 1), false); f.out;
        if (r.def.id === 'perimeter' && side < 0) { if (k % 2 === 0) { f.prop('lampCity', 0, -0.1, 0); f.lamp(0, 7.4, 2, k % 4 ? SODIUM : LED, 17, 1); } else tree(s, f, 3.4, rng, 'oak', 0.8); continue; }
        if ((k + (side > 0 ? 1 : 0)) % 2 === 0) { f.prop('lampCity', 0, y, 0); f.lamp(0, 7.6, 2, wide && k % 4 ? LED : SODIUM, 18, 1); } else { tree(s, f, 0.55, rng, wide ? 'oak' : 'birch', wide ? 0.66 : 0.6); }
        const c = rng.next(), x = rng.range(3, 8);
        if (c < 0.2) f.prop('bin', x, y, 0.2); else if (c < 0.38) f.prop('bench', x, y, -0.4); else if (c < 0.46) f.prop('hydrant', x, y, 0.35); else if (c < 0.54) f.prop('mailbox', x, y, 0.2); else if (c < 0.57) f.prop('shelter', x + 1, y, -0.9); else if (c < 0.63) for (let i = 0; i < 3; i++) f.prop('bollard', x + i * 1.6, y, 0.4);
      }
    }
  }
}
function tree(s: Site, f: Frame, back: number, r: Rng, kind: 'oak' | 'birch' | 'palm', size: number) {
  const q = f.p(0, 0.12, -back); s.out.trees[kind].push({ x: q[0], y: q[1], z: q[2], yaw: r.range(0, 6.28), s: size * r.range(0.9, 1.15), tint: r.next() });
  s.out.cylinders.push({ x: q[0], y: q[1] + 1.6, z: q[2], r: 0.22, hy: 1.6 });
}

function signals(s: Site) {
  for (const nd of s.net.nodes.values()) {
    if (!nd.signals || !nd.main) continue;
    const off = signalOffset(nd.x, nd.z), put = (r: Road, at: number, travel: 1 | -1, group: number) => {
      const f = edge(s, r, at, travel * (r.cls.hw + 0.8), false), t = roadAt(r, wrapS(r, at), p);
      s.out.props.push({ kind: 'signal', x: f.x, y: f.y + 0.12, z: f.z, yaw: Math.atan2(-t.tx * travel, -t.tz * travel), data: off + group * 100, scale: 1 });
    };
    const a = nd.arms[0]!;
    put(nd.main, a.mainS0 - 4.4, 1, 0); put(nd.main, a.mainS1 + 4.4, -1, 0);
    for (const m of nd.arms) put(m.road, m.s + m.dir * 5, -m.dir as 1 | -1, 1);
  }
}

function openRoad(s: Site, r: Road) {
  const cls = r.def.cls, hw = r.cls.hw, railed = (at: number, side: number) => s.drive && r.def.id && rails.get(r.index)?.some((q) => q.side === side && at > q.s0 - 3 && at < q.s1 + 3);
  const facing = (at: number, travel: 1 | -1) => { const t = roadAt(r, wrapS(r, at), p); return Math.atan2(-t.tx * travel, -t.tz * travel); };
  const sign = (kind: string, at: number, travel: 1 | -1, out = 1.7) => { if (between(r.tunnel, at, 14) || between(r.bridge, at, 6) || nearNode(r, at, 9) || (!r.loop && (at < 4 || at > r.length - 4))) return; const f = edge(s, r, at, travel * (hw + out + (railed(at, travel) ? 0.9 : 0))); s.out.props.push({ kind, x: f.x, y: f.y, z: f.z, yaw: facing(at, travel), data: 0, scale: 1 }); };
  // Marker posts.
  if (cls === 'country' || cls === 'mountain' || cls === 'highway') {
    const step = cls === 'highway' ? 48 : 32;
    for (let at = 20; at < r.length - 20; at += step) for (const side of [-1, 1] as const) {
      if (railed(at, side) || nearNode(r, at, 18) || between(r.bridge, at) || between(r.tunnel, at)) continue;
      const f = edge(s, r, at, side * (hw + 1.25)); s.out.props.push({ kind: 'post', x: f.x, y: f.y, z: f.z, yaw: facing(at, 1), data: 0, scale: 1 });
    }
  }
  if (cls === 'gravel' || cls === 'dirt') return;
  if (cls === 'country' || cls === 'mountain' || cls === 'highway') {
    // Warning boards ahead of bends and chevrons around the sharp ones.
    const sharp = cls === 'highway' ? 0.0075 : cls === 'mountain' ? 0.017 : 0.0135;
    let inBend = false;
    for (let at = 40; at < r.length - 40; at += 4) {
      const c = roadAt(r, at, p).curv, now = Math.abs(c) > sharp;
      if (now && !inBend) { sign(c > 0 ? 'curveR' : 'curveL', at - 75, 1); }
      if (!now && inBend) { const q = roadAt(r, at - 8, p).curv; sign(q > 0 ? 'curveL' : 'curveR', at + 75, -1); }
      if (now && Math.floor(at / 4) % (cls === 'mountain' ? 3 : 5) === 0) {
        const side = c > 0 ? -1 : 1, f = edge(s, r, at, side * (hw + 2.4 + (railed(at, side) ? 0.6 : 0)));
        if (!between(r.bridge, at) && !between(r.tunnel, at)) { s.out.props.push({ kind: c > 0 ? 'chevR' : 'chevL', x: f.x, y: f.y, z: f.z, yaw: facing(at - 8, 1), data: 0, scale: 1 }, { kind: c > 0 ? 'chevL' : 'chevR', x: f.x, y: f.y, z: f.z, yaw: facing(at + 8, -1), data: 0, scale: 1 }); }
      }
      inBend = now;
    }
    const lim = cls === 'highway' ? 'limit110' : cls === 'mountain' ? 'limit60' : 'limit80';
    for (const n of r.nodes) { sign(lim, n.s + 55, 1); sign(lim, n.s - 55, -1); }
  }
  // Traffic on the minor road waits at junctions without lights.
  for (const nd of s.net.nodes.values()) for (const a of nd.arms) if (a.road === r && !nd.signals && nd.id !== 'cir_s') { const f = edge(s, r, a.s + a.dir * 2.5, -a.dir * (hw + 1.3)); s.out.props.push({ kind: 'stopsign', x: f.x, y: f.y, z: f.z, yaw: facing(a.s, -a.dir as 1 | -1), data: 0, scale: 1 }); }
}

const rails = new Map<number, { side: number; s0: number; s1: number }[]>();

function lampRun(s: Site, id: string, from: number, to: number, step: number, kind: 'lampRoad' | 'lampCity', col: readonly [number, number, number]) {
  const r = s.net.roads.find((q) => q.def.id === id)!;
  let k = 0;
  for (let at = from; at < to; at += step, k++) {
    if (between(r.tunnel, at, 10) || nearNode(r, at, 12)) continue;
    const side = k % 2 ? 1 : -1, on = between(r.bridge, at, 0), f = edge(s, r, at, side * (r.cls.hw + (on ? 1.46 : 2.2)), !on);
    f.prop(kind, 0, on ? 0.85 : 0, 0); f.lamp(0, kind === 'lampRoad' ? 9.6 : 7.4, 2.6, col, 23, 1.25);
  }
}

function powerLine(s: Site, id: string, from: number, to: number, side: 1 | -1) {
  const r = s.net.roads.find((q) => q.def.id === id)!; let prev: Frame | null = null;
  for (let at = from; at < Math.min(to, r.length - 24); at += 44) {
    const f = edge(s, r, at, side * (r.cls.hw + 6.5)); if (nearNode(r, at, 14)) { prev = null; continue; }
    s.out.clear.rect(f.x, f.z, 1.5, 1.5, 0); f.prop('pole', 0, -0.4, 0, Math.PI / 2 * 0); f.pillar(0, -0.5, 0, 0.17, 8);
    if (prev) for (const x of [-1.05, 0, 1.05]) { const a = prev.p(0, 8.5, x), b = f.p(0, 8.5, x), m: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.75, (a[2] + b[2]) / 2]; f.buf.tube(a, m, 0.022, 0.022, 3, steel); f.buf.tube(m, b, 0.022, 0.022, 3, steel); }
    prev = f;
  }
}

function fences(s: Site, id: string, from: number, to: number, side: 1 | -1) {
  const r = s.net.roads.find((q) => q.def.id === id)!;
  for (let at = from; at < Math.min(to, r.length - 24); at += 2.8) {
    const f = edge(s, r, at, side * (r.cls.hw + 5.4)); if (nearNode(r, at, 26) || s.out.clear.at(f.x, f.z) < 3 || hash2(Math.round(at), 5) < 0.04) continue;
    const g = edge(s, r, at + 2.8, side * (r.cls.hw + 5.4)); f.prop('fence', 0, 0, 0, Math.atan2(-(g.z - f.z), g.x - f.x) - f.yaw);
  }
}

/** Large direction boards at the edge of each district. */
function placeSigns(s: Site) {
  for (const [id, at, travel, cell] of [['shoreline', 330, 1, 'to_port'], ['shoreline', 1500, -1, 'to_port'], ['shoreline', 1500, 1, 'to_bridge'], ['shoreline', 180, 1, 'to_dock'], ['shoreline', 3320, 1, 'to_harrow'], ['harrow', 60, 1, 'to_harrow'], ['saltmile', 120, 1, 'to_ember'], ['saltmile', 1120, 1, 'to_ring'], ['county', 60, 1, 'to_ember'], ['county', 1640, -1, 'to_port'], ['dunmere', 1400, 1, 'to_ring'], ['dunmere', 800, -1, 'to_dunmere'], ['ember', 1700, 1, 'to_port'], ['saltmile', 3350, 1, 'to_dock'], ['saltmile', 3350, -1, 'to_ring']] as const) {
    const r = s.net.roads.find((q) => q.def.id === id)!; if (at > r.length - 10) continue;
    const t = roadAt(r, at, p), yaw = Math.atan2(-t.tx * travel, -t.tz * travel), e = edge(s, r, at, travel * (r.cls.hw + 5.4)), f = new Frame(s.out, e.x, e.y, e.z, yaw);
    s.out.clear.rect(f.x, f.z, 3, 1.5, yaw);
    for (const x of [-1.6, 1.6]) { f.tube([x, -1, 0], [x, 4.3, 0], 0.07, 0.07, 6, steel); f.pillar(x, 0, 0, 0.09, 4); }
    f.box(0, 2.1, -0.05, 4.7, 2.2, 0.06, steel, 0, true); f.panel(cell, 0, 3.2, 0, 4.8, 2.4, 0, 0);
  }
}

export function buildRoadside(s: Site, runs: { road: number; side: number; s0: number; s1: number }[]) {
  rails.clear(); for (const q of runs) { let a = rails.get(q.road); if (!a) rails.set(q.road, (a = [])); a.push(q); }
  cityStreets(s); signals(s);
  for (const r of s.net.roads) if (r.def.cls !== 'street' && r.def.cls !== 'avenue' && r.def.cls !== 'circuit') openRoad(s, r);
  lampRun(s, 'shoreline', 60, 1700, 42, 'lampRoad', SODIUM); const sh = s.net.roads.find((q) => q.def.id === 'shoreline')!; if (sh.bridge) lampRun(s, 'shoreline', sh.bridge[0] + 6, sh.bridge[1] - 4, 36, 'lampRoad', LED);
  lampRun(s, 'county', 24, 170, 34, 'lampCity', SODIUM); lampRun(s, 'saltmile', 940, 1130, 38, 'lampRoad', LED);
  powerLine(s, 'county', 200, 1650, -1); powerLine(s, 'ember', 120, 1500, 1); powerLine(s, 'dunmere', 1450, 2900, 1);
  fences(s, 'county', 230, 900, 1); fences(s, 'county', 260, 820, -1); fences(s, 'dunmere', 1560, 2100, -1); fences(s, 'dunmere', 1560, 2650, 1); fences(s, 'ember', 1500, 1900, 1);
  placeSigns(s);
  void timber;
}
