import * as THREE from 'three';
import { lerp } from '../core/math';
import { carById, type CarDef } from '../data/cars';
import { isOffroad, type Styling } from '../data/setup';
import { Cabin } from './cabin';
import { PLATE } from './lettering';
import { buildInterior, buildNeedle } from './interior';
import { Kit, PAINT } from './kit';
import { FACTORY, fitParts, type BodyKit } from './parts';
import { buildShell, Shell } from './shell';
import { add3, M, Soup, sub, type V3 } from './soup';
import { STYLES, type CarStyle } from './styles';
import { buildBrake, buildSteeringWheel, buildWheel } from './wheels';

/** Merged geometry of one car at one level of detail. Origin on the ground under the middle of the wheelbase, nose toward -z. */
export interface BodyGeometry {
  paint: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  steering: THREE.BufferGeometry | null;
  /** Instrument needles, turned by the car. */
  needle: THREE.BufferGeometry | null;
  dials: { at: V3; r: number }[];
  steeringAt: V3;
  eye: V3;
  dash: V3;
  nose: number;
  tail: number;
  lampF: V3;
  lampR: V3;
  exhaust: V3;
  hoodY: number;
  /** Distance of the wheel centres from the middle. */
  wheelX: [number, number];
  /** What the paint shader needs to place stripes and decals. */
  map: LiveryMap;
  style: CarStyle;
  triangles: number;
}
export interface LiveryMap { nose: number; tail: number; hw: number; belt: number; sill: number; height: number; wb: number; door: number; hood: number; }
export interface WheelGeometry {
  front: THREE.BufferGeometry;
  rear: THREE.BufferGeometry;
  brakeF: THREE.BufferGeometry | null;
  brakeR: THREE.BufferGeometry | null;
  triangles: number;
}

/** Shares meshes between cars that look alike and frees the ones nobody has used for a while. */
class Pool<T> {
  private map = new Map<string, { v: T; refs: number }>();
  private idle: string[] = [];
  constructor(private keep: number, private free: (v: T) => void) {}
  take(key: string, make: () => T): T {
    let e = this.map.get(key);
    if (!e) this.map.set(key, (e = { v: make(), refs: 0 }));
    if (e.refs++ === 0) this.idle = this.idle.filter((k) => k !== key);
    return e.v;
  }
  give(key: string) {
    const e = this.map.get(key);
    if (!e || --e.refs > 0) return;
    this.idle.push(key);
    while (this.idle.length > this.keep) { const k = this.idle.shift()!; this.free(this.map.get(k)!.v); this.map.delete(k); }
  }
  get size() { return this.map.size; }
}
const freeAll = (o: object) => { for (const v of Object.values(o)) if (v instanceof THREE.BufferGeometry) v.dispose(); };
export const bodies = new Pool<BodyGeometry>(5, freeAll);
export const wheelSets = new Pool<WheelGeometry>(8, freeAll);

export const kitOf = (s?: Styling): BodyKit => (s ? { spoiler: s.spoiler, front: s.front, rear: s.rear, skirts: s.skirts, hood: s.hood, wide: s.arches === 'wide' } : FACTORY);
export const bodyKey = (id: string, detail: number, k: BodyKit) => `${id}:${detail}:${k.spoiler}:${k.front}:${k.rear}:${k.skirts}:${k.hood}:${k.wide ? 1 : 0}`;
export const wheelKey = (id: string, detail: number, rim: number, size: number, wide: boolean) => `${id}:${detail}:${rim}:${size}:${wide ? 1 : 0}`;

const shellOf = (def: CarDef, st: CarStyle, wide: boolean) => {
  const p = def.physics, [a, b] = st.body.flare, w = wide ? 0.05 : 0;
  return new Shell({ ...st.body, flare: [a + w, b + w + (wide ? 0.012 : 0)], ohF: p.overhang }, { wb: p.wheelbase, width: p.width, length: p.length, rF: p.radiusF, rR: p.radiusR });
};
const tyreWidth = (st: CarStyle, front: boolean, wide: boolean) => (front ? st.rim.width : st.rim.widthR ?? st.rim.width) + (wide ? 0.03 : 0);

/** detail: 1 full car with interior, 0.6 race rivals, 0.2 traffic and distance. */
export function buildBody(id: string, detail: number, kitted: BodyKit): BodyGeometry {
  const def = carById(id), st = STYLES[id]!, p = def.physics, sh = shellOf(def, st, kitted.wide);
  const paint = new Soup(), trim = new Soup(), glass = new Soup();
  const cab = new Cabin(st.cabin, sh, p.height, detail);
  const bed = st.bed;
  const inside = (l: number, x: number) => {
    const c = cab.footprint(l, x);
    if (c || !bed) return detail < 0.45 && c > 0 ? 2 : c;
    return l < bed.l0 && l > bed.l1 && Math.abs(x) < sh.hw * 0.83 ? 2 : 0;
  };
  buildShell(paint, trim, sh, detail, inside, isOffroad(id));
  cab.build(paint, trim, glass, detail);
  if (bed) buildBed(paint, trim, sh, bed);
  const floor = Math.max(0.16, sh.bottom(0) + 0.05);
  const inr = buildInterior(cab, detail >= 0.45 ? trim : new Soup(), floor, st, detail);
  const kit = new Kit(sh, cab, paint, trim, glass, detail, kitted); kit.reg = PLATE[id] ?? '';
  kit.factory = true;
  st.detail(kit);
  kit.factory = false;
  fitParts(kit, kitted, st, isOffroad(id));

  // Tyres sit just inside the arch opening.
  const wx = (front: boolean) => { const c = (front ? 1 : -1) * p.wheelbase / 2, r = front ? p.radiusF : p.radiusR; return Math.min(sh.W(c, r * 1.6), sh.W(c + r * 0.85, r * 1.35) + 0.012, sh.W(c - r * 0.85, r * 1.35) + 0.012) - tyreWidth(st, front, kitted.wide) / 2 - 0.01; };
  const S = st.cabin.side, doorBack = S.b ?? lerp(S.rear[0], S.rear[1], 0.4);
  const out: BodyGeometry = {
    paint: paint.geometry(42), trim: trim.geometry(34), glass: glass.geometry(40),
    steering: detail < 0.9 ? null : buildSteeringWheel(st.wheel).geometry(40), needle: detail < 0.9 ? null : buildNeedle(inr.dials[0]?.r ?? 0.05).geometry(30), dials: inr.dials, steeringAt: inr.wheel, eye: inr.eye, dash: inr.dash,
    nose: sh.lF, tail: sh.lR, lampF: [p.width * 0.34, sh.topC(sh.lF - 0.25) - 0.06, -sh.lF + 0.1], lampR: [p.width * 0.36, sh.topC(sh.lR + 0.12) - 0.1, -sh.lR - 0.05],
    exhaust: [p.width * 0.25, 0.28, -sh.lR], hoodY: sh.topC(sh.lF - 0.6), wheelX: [wx(true), wx(false)], style: st, triangles: 0,
    map: { nose: sh.lF, tail: sh.lR, hw: sh.hw, belt: cab.yb(0), sill: sh.bottom(0), height: p.height, wb: p.wheelbase, door: (Math.min(S.front + 0.1, p.wheelbase / 2 - p.radiusF) + doorBack) / 2, hood: lerp(st.cabin.cowl, sh.lF, 0.46) },
  };
  out.triangles = [out.paint, out.trim, out.glass].reduce((a, g) => a + g.index!.count / 3, 0);
  return out;
}

export function buildWheels(id: string, detail: number, rim: number, size: number, wide: boolean): WheelGeometry {
  const def = carById(id), st = STYLES[id]!, p = def.physics, ratio = Math.min(0.83, st.rim.ratio + size * 0.05), style = rim < 0 ? st.rim.style : rim;
  const wheel = (front: boolean) => { const r = front ? p.radiusF : p.radiusR; return buildWheel({ r, width: tyreWidth(st, front, wide), rimR: r * ratio, style, tread: st.rim.tread, detail }).geometry(32); };
  const brake = (front: boolean) => (detail < 0.55 ? null : buildBrake((front ? p.radiusF : p.radiusR) * ratio, st.rim.width, st.caliper, front).geometry(32));
  const front = wheel(true), rear = wheel(false);
  return { front, rear, brakeF: brake(true), brakeR: brake(false), triangles: ((front.index!.count + rear.index!.count) / 3) * 2 };
}

/** Open load bed cut into the rear deck. */
function buildBed(paint: Soup, trim: Soup, sh: Shell, b: { l0: number; l1: number; floor: number }) {
  const x = sh.hw * 0.83, xi = x - 0.03, yt = (l: number, q: number) => sh.topY(l, q) + 0.002;
  paint.mirror = trim.mirror = true;
  const ls = Array.from({ length: 9 }, (_, i) => b.l0 + ((b.l1 - b.l0) * i) / 8);
  trim.grid(ls.map((l): V3[] => [[x + 0.05, yt(l, x + 0.05) + 0.012, -l], [x - 0.004, yt(l, x) + 0.012, -l], [xi, yt(l, x) - 0.03, -l]]), M.black, true);
  trim.grid(ls.map((l): V3[] => [[xi, yt(l, x) - 0.03, -l], [xi, b.floor, -l], [0, b.floor, -l]]), { c: [0.03, 0.031, 0.033], metal: 0, rough: 0.85 }, true);
  for (const [l, f] of [[b.l0, true], [b.l1, false]] as const) { const y = yt(l, 0) + (f ? 0.01 : 0.012); trim.grid([[[xi, y, -l], [xi, b.floor, -l]], [[0, y, -l], [0, b.floor, -l]]], { c: [0.03, 0.031, 0.033], metal: 0, rough: 0.85 }, !f); }
  trim.box([sh.hw * 0.62, b.floor + 0.13, -(-1.65)], [sh.hw * 0.2, 0.13, 0.42], M.black, 0.04);
  for (let i = 0; i < 5; i++) trim.box([0.09 + i * 0.16, b.floor + 0.008, -(b.l0 + b.l1) / 2], [0.022, 0.008, (b.l0 - b.l1) / 2 - 0.02], M.black);
  paint.mirror = trim.mirror = false;
  void PAINT; void add3; void sub;
}
