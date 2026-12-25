import { clamp, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { newPos, offsetPoint, roadAt, wrapS, type JunctionNode, type Network, type Road } from '../world/network';
import { lightAt, signalOffset } from '../world/scenery/signals';

/** One civilian vehicle following its lane. Heading 0 looks north. */
export interface TrafficCar {
  id: number;
  model: string;
  color: string;
  length: number;
  width: number;
  /** Rear overhang share: position is the middle of the body. */
  x: number; y: number; z: number; heading: number; pitch: number;
  speed: number;
  steer: number;
  spin: number;
  brake: boolean;
  /** Turn signal: -1 left, 1 right, 0 off. */
  turn: -1 | 0 | 1;
  /** Path ahead, two metres apart, and how far along it the car is. */
  path: PathPoint[];
  at: number;
  /** Where the path generator stands. */
  road: Road; dir: 1 | -1; s: number; lane: number;
  gates: Gate[];
  pace: number;
  wait: number;
  accel: number;
  parked: boolean;
}
export interface PathPoint { x: number; y: number; z: number; limit: number; turn: -1 | 0 | 1; }
/** A junction on the way. Distances are path indices. */
interface Gate { node: JunctionNode; stop: number; end: number; group: number; priority: number; passed: boolean; /** Set off from the stop line: the junction is taken. */ claimed: boolean; }

/** Anything else on the road that traffic must respect. */
export interface Obstacle { x: number; z: number; vx: number; vz: number; r: number; }

const STEP = 2;
export const TRAFFIC_MODELS: { id: string; length: number; width: number; share: number }[] = [
  { id: 'pip', length: 3.9, width: 1.72, share: 3 }, { id: 'vale', length: 4.7, width: 1.82, share: 3 }, { id: 'sorrel', length: 4.2, width: 1.66, share: 1 }, { id: 'drover', length: 5.3, width: 1.92, share: 2 },
  { id: 'tarn', length: 4.6, width: 1.92, share: 1.5 }, { id: 'van', length: 5.2, width: 1.96, share: 2 }, { id: 'lorry', length: 7.6, width: 2.35, share: 1.2 },
];
export const TRAFFIC_PAINTS = ['#c9ccce', '#8f9396', '#2a2d30', '#f0eee6', '#7c1f22', '#1f3f66', '#3f6b57', '#a7a08c', '#b2562c', '#54616b', '#e3c23c', '#4f8fa6'];

const o = newPos();
const CLOSED = new Set(['circuit', 'gravel', 'dirt', 'access']);

/** Civilian traffic around a moving centre. No graphics, no physics engine, runs anywhere. */
export class Traffic {
  readonly cars: TrafficCar[] = [];
  want = 20;
  time = 0;
  private R: Rng;
  private next = 1;
  private spawnT = 0;
  private tick = 0;
  private roads: { road: Road; w: number }[];
  private total: number;
  /** Ring around the centre where cars appear. */
  readonly near = 145; readonly far = 430;

  constructor(readonly net: Network, seed = 7) {
    this.R = new Rng(seed);
    this.roads = net.roads.filter((r) => !CLOSED.has(r.def.cls)).map((road) => ({ road, w: road.length * ({ avenue: 2.6, street: 1.8, highway: 1.5, dock: 0.8 }[road.def.cls as 'avenue'] ?? 0.9) }));
    this.total = this.roads.reduce((a, r) => a + r.w, 0);
  }

  /** Fills the surroundings at once, for the first frame. */
  fill(x: number, z: number, obstacles: readonly Obstacle[] = []) { for (let i = 0; i < this.want * 30 && this.cars.length < this.want; i++) this.spawn(x, z, 26, obstacles); }
  clear() { this.cars.length = 0; }
  remove(c: TrafficCar) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); }

  private spawn(cx: number, cz: number, near: number, obstacles: readonly Obstacle[]) {
    // Pick a road by weight, then try to land inside the ring.
    let w = this.R.next() * this.total, k = 0; while (k < this.roads.length - 1 && (w -= this.roads[k]!.w) > 0) k++;
    const road = this.roads[k]!.road, s = this.R.range(20, road.length - 20);
    roadAt(road, s, o);
    const d = Math.hypot(o.x - cx, o.z - cz); if (d < near || d > this.far) return;
    if (road.nodes.some((n) => Math.abs(n.s - s) < (road.cls.limit > 60 ? 24 + road.cls.limit : 26)) || road.cuts.some((c) => s > c.s0 - 14 && s < c.s1 + 14)) return;
    const dir = this.R.next() < 0.5 ? 1 : -1, lane = road.cls.lanes > 1 ? (this.R.next() < 0.45 ? 0.25 : 0.72) : 0.48, p = offsetPoint(o, o.hw * lane * dir);
    if (this.cars.some((c) => (c.x - p[0]) ** 2 + (c.z - p[2]) ** 2 < (c.speed < 9 && road.cls.limit > 60 ? 75 : 24) ** 2) || obstacles.some((c) => (c.x - p[0]) ** 2 + (c.z - p[2]) ** 2 < 32 ** 2)) return;
    const small = road.def.cls === 'street' || road.def.cls === 'mountain', pool = TRAFFIC_MODELS.filter((m) => !small || m.id !== 'lorry'), sum = pool.reduce((a, m) => a + m.share, 0);
    let q = this.R.next() * sum, m = pool[0]!; for (const c of pool) { m = c; if ((q -= c.share) <= 0) break; }
    const car: TrafficCar = {
      id: this.next++, model: m.id, color: m.id === 'lorry' ? this.R.pick(['#f0eee6', '#b2562c', '#1f3f66', '#3f6b57']) : this.R.pick(TRAFFIC_PAINTS), length: m.length, width: m.width, x: p[0], y: p[1], z: p[2], heading: 0, pitch: 0, speed: 0, steer: 0, spin: 0, brake: false, turn: 0,
      path: [], at: 0, road, dir, s, lane, gates: [], pace: this.R.range(0.86, 1.08) * (m.id === 'lorry' ? 0.84 : 1), wait: 0, accel: 0, parked: false,
    };
    this.extend(car); this.pose(car, 1);
    car.speed = Math.min(...car.path.map((v, i) => Math.sqrt(v.limit ** 2 + 3 * i * STEP))) * car.pace * 0.9;
    this.cars.push(car);
  }

  /** Adds path until it reaches well ahead of the car, choosing the way at each junction. */
  private extend(c: TrafficCar) {
    while (c.path.length - c.at < 75) {
      const r = c.road, lim = r.cls.limit / 3.6;
      const nodes = r.nodes.map((n) => ({ n, d: r.loop ? (((n.s - c.s) * c.dir) % r.length + r.length) % r.length : (n.s - c.s) * c.dir })).filter((q) => q.d > 1).sort((a, b) => a.d - b.d), nx = nodes[0];
      const endD = r.loop ? Infinity : c.dir > 0 ? r.length - c.s : c.s;
      if (!nx) { if (endD < 4) return; this.lane(c, Math.min(endD, 60), lim); if (endD < 62) return; continue; }
      const node = this.net.nodes.get(nx.n.id)!;
      if (nx.d > 60) { this.lane(c, nx.d - 46, lim); continue; }
      // Ways out of this junction, never back the way it came.
      type Exit = { road: Road; dir: 1 | -1; s: number };
      const exits: Exit[] = [];
      for (const q of node.roads) for (const dir of [1, -1] as const) {
        const room = q.road.loop ? 1e9 : dir > 0 ? q.road.length - q.s : q.s;
        if (room < 40 || CLOSED.has(q.road.def.cls) || (q.road === r && dir !== c.dir)) continue;
        exits.push({ road: q.road, dir, s: q.s });
      }
      const ahead = exits.find((e) => e.road === r);
      if (!exits.length) { this.lane(c, nx.d, lim); return; }
      const e = ahead && this.R.next() < 0.62 ? ahead : this.R.pick(exits), signals = node.signals, main = node.main === r;
      if (e === ahead) {
        const back = Math.min(nx.d - 1, this.box(node, r)), from = c.path.length;
        this.lane(c, nx.d - back, lim); const stop = Math.max(from, c.path.length - 1);
        this.lane(c, back + this.box(node, r), lim); c.gates.push({ node, stop, end: c.path.length, group: main ? 0 : 1, priority: main ? 3 : 1.5, passed: !signals && main, claimed: false }); continue;
      }
      // Turn: leave the lane before the junction and join the other lane behind it.
      const cutA = Math.min(nx.d - 1, this.box(node, r)), cutB = this.box(node, e.road);
      this.lane(c, nx.d - cutA, lim); const stop = c.path.length - 1, a = c.path.at(-1) ?? { x: c.x, y: c.y, z: c.z, limit: lim, turn: 0 as const };
      roadAt(r, c.s, o); const ax = o.tx * c.dir, az = o.tz * c.dir, lane = e.road.cls.lanes > 1 ? (c.lane > 0.4 ? 0.72 : 0.25) : 0.48, s2 = wrapS(e.road, e.s + e.dir * cutB);
      roadAt(e.road, s2, o); const b = offsetPoint(o, o.hw * lane * e.dir), bx = o.tx * e.dir, bz = o.tz * e.dir, cr = ax * bz - az * bx;
      // Control point where the two lanes would meet.
      const dx = b[0] - a.x, dz = b[2] - a.z, k = Math.abs(cr) > 0.2 ? clamp((dx * bz - dz * bx) / cr, 2, 40) : Math.hypot(dx, dz) / 2, px = a.x + ax * k, pz = a.z + az * k;
      const len = (Math.hypot(px - a.x, pz - a.z) + Math.hypot(b[0] - px, b[2] - pz)) * 0.85, n = Math.max(4, Math.round(len / STEP)), turn = (Math.abs(cr) < 0.3 ? 0 : cr > 0 ? 1 : -1) as -1 | 0 | 1;
      for (let i = Math.max(0, stop - 14); i < c.path.length; i++) c.path[i]!.turn = turn;
      for (let i = 1; i <= n; i++) { const t = i / n, q = 1 - t; c.path.push({ x: q * q * a.x + 2 * q * t * px + t * t * b[0], y: lerp(a.y, b[1], t), z: q * q * a.z + 2 * q * t * pz + t * t * b[2], limit: turn ? 6.2 + (turn > 0 ? 0 : 1.6) : lim * 0.7, turn }); }
      c.gates.push({ node, stop, end: c.path.length, group: main ? 0 : 1, priority: main ? (turn > 0 ? 2.5 : 1.2) : turn > 0 ? 1 : 0.5, passed: false, claimed: false });
      c.road = e.road; c.dir = e.dir; c.s = s2; c.lane = lane;
    }
  }
  /** Distance from the middle of a junction to its stop lines along a road. */
  private box(n: JunctionNode, r: Road) { let w = 4; for (const q of n.roads) if (q.road !== r) w = Math.max(w, q.road.cls.hw); return w + 5; }

  /** Samples the lane for a distance. */
  private lane(c: TrafficCar, dist: number, lim: number) {
    const n = Math.max(0, Math.round(dist / STEP));
    for (let i = 1; i <= n; i++) {
      const s = wrapS(c.road, c.s + (c.dir * dist * i) / n); roadAt(c.road, s, o);
      const p = offsetPoint(o, o.hw * c.lane * c.dir), v = Math.min(lim, Math.sqrt(2.3 / (Math.abs(o.curv) + 1e-4))); c.path.push({ x: p[0], y: p[1], z: p[2], limit: v, turn: 0 });
    }
    c.s = wrapS(c.road, c.s + c.dir * dist);
  }

  private pose(c: TrafficCar, dt: number) {
    const f = clamp(c.at, 0, c.path.length - 1.001), i = Math.floor(f), t = f - i, a = c.path[i]!, b = c.path[i + 1] ?? a;
    c.x = lerp(a.x, b.x, t); c.y = lerp(a.y, b.y, t); c.z = lerp(a.z, b.z, t);
    // The nose points at a spot ahead, which turns the car smoothly.
    const q = c.path[Math.min(c.path.length - 1, i + 2)]!, w = c.path[Math.max(0, i - 1)]!, h = Math.atan2(-(q.x - w.x), -(q.z - w.z)), d = Math.atan2(Math.sin(h - c.heading), Math.cos(h - c.heading)), k = c.heading === 0 && dt >= 1 ? 1 : Math.min(1, dt * 5);
    c.heading += d * k; c.steer = clamp(d * 1.6, -0.5, 0.5);
    const l = Math.hypot(q.x - w.x, q.z - w.z) || 1; c.pitch += (Math.atan2(q.y - w.y, l) - c.pitch) * k;
  }

  step(dt: number, cx: number, cz: number, obstacles: readonly Obstacle[]) {
    this.time += dt;
    if ((this.spawnT -= dt) <= 0) {
      this.spawnT = 0.12;
      for (let i = this.cars.length - 1; i >= 0; i--) { const c = this.cars[i]!; if (Math.hypot(c.x - cx, c.z - cz) > this.far + 60 || (c.path.length - c.at < 4 && !c.parked)) this.cars.splice(i, 1); }
      for (let i = 0; i < 6 && this.cars.length < this.want; i++) this.spawn(cx, cz, this.near, obstacles);
      if (this.cars.length > this.want + 4) { const i = this.cars.findIndex((c) => Math.hypot(c.x - cx, c.z - cz) > this.near); if (i >= 0) this.cars.splice(i, 1); }
    }
    // Decisions come 15 times a second, spread over the steps.
    this.tick++; const every = Math.max(1, Math.round(1 / (15 * dt)));
    for (const c of this.cars) {
      if (c.parked) continue;
      if ((this.tick + c.id) % every === 0) this.decide(c, obstacles);
      c.speed = Math.max(0, c.speed + c.accel * dt); c.brake = c.accel < -0.7 || (c.speed < 0.3 && c.accel <= 0);
      c.at += (c.speed * dt) / STEP; c.spin += (c.speed * dt) / 0.33;
      if (c.at > 40) {
        // Forget what lies behind.
        const cut = Math.floor(c.at) - 12; c.path.splice(0, cut); c.at -= cut; for (const g of c.gates) { g.stop -= cut; g.end -= cut; } while (c.gates.length && c.gates[0]!.end < c.at - 2) c.gates.shift();
      }
      if (c.path.length - c.at < 45) this.extend(c);
      this.pose(c, dt);
      c.turn = c.path[Math.min(c.path.length - 1, Math.floor(c.at) + 2)]!.turn;
    }
  }

  /** Chooses the acceleration: speed limit, car in front, lights and priority. */
  private decide(c: TrafficCar, obstacles: readonly Obstacle[]) {
    const v = c.speed, i0 = Math.floor(c.at), half = c.length / 2;
    let want = 99;
    // Slow down in time for bends.
    for (let i = i0; i < Math.min(c.path.length, i0 + 6 + Math.ceil(v * 1.6)); i++) { const d = Math.max(0, (i - c.at) * STEP - 3); want = Math.min(want, Math.sqrt((c.path[i]!.limit * c.pace) ** 2 + 2 * 1.9 * d)); }
    // Pull away briskly where the traffic is fast.
    const A = c.road.cls.limit > 60 ? 2.8 : 1.8;
    let a = A * (1 - (v / Math.max(1, want)) ** 4); if (v > want) a = Math.max(-3.5, (want - v) * 1.4);
    const follow = (gap: number, vl: number) => { const s = 2.6 + v * 1.25 + (v * (v - vl)) / (2 * Math.sqrt(A * 2.2)); a = Math.min(a, A * (1 - (v / Math.max(1, want)) ** 4 - (Math.max(1.5, s) / Math.max(0.4, gap)) ** 2)); };
    const reach = 8 + v * 3, last = Math.min(c.path.length - 1, i0 + Math.ceil(reach / STEP) + 4);
    const block = (x: number, z: number, vx: number, vz: number, len: number, wid: number) => {
      const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > (reach + 16) ** 2) return;
      for (let i = i0; i <= last; i++) {
        const p = c.path[i]!, d2 = (p.x - x) ** 2 + (p.z - z) ** 2; if (d2 > (wid / 2 + c.width / 2 + 0.35) ** 2) continue;
        const gap = (i - c.at) * STEP - half - len / 2; if (gap < -half * 1.2) return;
        const q = c.path[Math.min(c.path.length - 1, i + 1)]!, tx = q.x - p.x, tz = q.z - p.z, l = Math.hypot(tx, tz) || 1; follow(Math.max(0.3, gap), Math.max(0, (vx * tx + vz * tz) / l)); return;
      }
    };
    for (const n of this.cars) if (n !== c) block(n.x, n.z, -Math.sin(n.heading) * n.speed, -Math.cos(n.heading) * n.speed, n.length, n.width);
    for (const n of obstacles) block(n.x, n.z, n.vx, n.vz, n.r * 2, 1.9);
    // Junctions.
    for (const g of c.gates) {
      if (g.passed && (c.at + half / STEP > g.stop || g.claimed)) continue;
      const d = (g.stop - c.at) * STEP - half - 0.6; if (d > 30 + v * 3) break;
      if (d < -2.5) { g.passed = true; continue; }
      let stop = false;
      if (g.node.signals) { const L = lightAt(this.time, signalOffset(g.node.x, g.node.z), g.group); stop = L === 2 || (L === 1 && v * v < 2 * 3.2 * Math.max(0.1, d)); }
      if (!stop && g.priority < 3 && d < 16 && this.crossing(c, g, obstacles)) stop = true;
      // Ease off for somebody who is already pulling out.
      if (g.priority >= 3) for (const n of this.cars) if (n !== c && Math.abs(n.x - g.node.x) < 40 && Math.abs(n.z - g.node.z) < 40) {
        const q = n.gates.find((k) => k.node === g.node && k.claimed && n.at < k.end + 6); if (!q) continue;
        const e = n.path[Math.min(n.path.length - 1, q.end)]!; let hit = -1;
        for (let i = Math.max(i0, g.stop); i < Math.min(c.path.length, g.end + 2) && hit < 0; i++) { const m = c.path[i]!; if ((m.x - e.x) ** 2 + (m.z - e.z) ** 2 < 9) hit = i; else for (let k = Math.max(0, Math.floor(n.at)); k < q.end && hit < 0; k += 2) if ((m.x - n.path[k]!.x) ** 2 + (m.z - n.path[k]!.z) ** 2 < 6) hit = i; }
        if (hit > 0) { const gap = (hit - c.at) * STEP - half - n.length; if (gap > 0) follow(Math.max(2, gap), Math.max(4, n.speed)); }
      }
      if (stop) { follow(Math.max(0.35, d + 1.6), 0); if (v < 0.6) c.wait += 1 / 15; } else if (d < 1.5) { g.passed = true; g.claimed = g.priority < 3; c.wait = 0; }
      break;
    }
    // Last resort: stand on the brakes for a car that is about to be hit.
    if (v > 0.2) for (const n of this.cars) {
      if (n === c || Math.abs(n.x - c.x) > 22 || Math.abs(n.z - c.z) > 22) continue;
      const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading), gx = -Math.sin(n.heading), gz = -Math.cos(n.heading), dx = n.x - c.x, dz = n.z - c.z;
      if (dx * fx + dz * fz < 0 || (n.speed > 0.2 && -(dx * gx + dz * gz) > 0 && c.id < n.id)) continue;
      const j = (q: TrafficCar, t: number) => q.path[Math.min(q.path.length - 1, Math.max(0, Math.round(q.at + (q.speed * t) / STEP)))]!;
      for (const t of [0.35, 0.8]) { const p = j(c, t), q = j(n, t), p2 = j(c, t + 0.4), q2 = j(n, t + 0.4), hp = v > 1 ? Math.atan2(-(p2.x - p.x), -(p2.z - p.z)) : c.heading, hq = n.speed > 1.5 ? Math.atan2(-(q2.x - q.x), -(q2.z - q.z)) : n.heading; if (overlap(p.x, p.z, hp || c.heading, c.length, c.width, q.x, q.z, hq || n.heading, n.length, n.width, 0.2)) { a = -7.5; break; } }
    }
    c.accel = clamp(a, -7.5, A);
  }

  /** True when somebody with priority is about to use the same piece of junction. */
  private crossing(c: TrafficCar, g: Gate, obstacles: readonly Obstacle[]): boolean {
    const mine = c.path.slice(Math.max(0, g.stop), Math.min(c.path.length, g.end + 2)), hits = (x: number, z: number, r: number) => mine.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r), R = 200;
    for (const n of this.cars) {
      if (n === c || (n.x - g.node.x) ** 2 + (n.z - g.node.z) ** 2 > R * R) continue;
      const q = n.gates.find((k) => k.node === g.node && n.at < k.end + 2); if (!q) continue;
      const inside = q.claimed || n.at + n.length / 2 / STEP > q.stop + 1, waits = n.speed < 0.5 && !inside;
      if (inside) { for (let i = Math.floor(n.at) - 1; i < Math.min(n.path.length, q.end + 1); i++) if (i >= 0 && hits(n.path[i]!.x, n.path[i]!.z, 2.5)) return true; continue; }
      if (g.node.signals && q.group !== g.group) continue;
      // After a long wait everybody else is asked to be patient.
      if (c.wait > 14 && waits) continue;
      const prio = q.priority > g.priority || (q.priority === g.priority && n.id < c.id);
      if (!prio || (waits && q.priority < 3)) continue;
      if ((q.stop - n.at) * STEP > Math.max(6, n.speed * 6.4)) continue;
      for (let i = q.stop; i < Math.min(n.path.length, q.end); i++) if (hits(n.path[i]!.x, n.path[i]!.z, 2.6)) return true;
    }
    for (const n of obstacles) for (let t = 0; t <= 2.6; t += 0.2) if (hits(n.x + n.vx * t, n.z + n.vz * t, 2.8)) return true;
    return false;
  }
}

/** Do two rectangles on the ground come closer than a margin? */
export function overlap(ax: number, az: number, ah: number, al: number, aw: number, bx: number, bz: number, bh: number, bl: number, bw: number, m: number): boolean {
  const dx = bx - ax, dz = bz - az;
  for (const [h, l, w] of [[ah, al, aw], [bh, bl, bw]] as const) {
    const o = h === ah ? { h: bh, l: bl, w: bw } : { h: ah, l: al, w: aw }, d = Math.cos(o.h - h), s = Math.abs(Math.sin(o.h - h)), c = Math.abs(d);
    const f = Math.abs(-dx * Math.sin(h) - dz * Math.cos(h)), r = Math.abs(dx * Math.cos(h) - dz * Math.sin(h));
    if (f > l / 2 + (o.l * c + o.w * s) / 2 + m || r > w / 2 + (o.l * s + o.w * c) / 2 + m) return false;
  }
  return true;
}
