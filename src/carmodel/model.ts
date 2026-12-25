import * as THREE from 'three';
import { carById, type CarDef } from '../data/cars';
import { Cabin } from './cabin';
import { Kit, PAINT } from './kit';
import { buildShell, Shell } from './shell';
import { add3, M, Soup, sub, type V3 } from './soup';
import { STYLES, type CarStyle } from './styles';
import { buildBrake, buildSteeringWheel, buildWheel } from './wheels';

/** Merged geometry of one car at one level of detail. Origin on the ground under the middle of the wheelbase, nose toward -z. */
export interface CarGeometry {
  paint: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  wheelF: THREE.BufferGeometry;
  wheelR: THREE.BufferGeometry;
  brakeF: THREE.BufferGeometry | null;
  brakeR: THREE.BufferGeometry | null;
  steering: THREE.BufferGeometry | null;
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
  style: CarStyle;
  triangles: number;
}

const cache = new Map<string, CarGeometry>();

/** detail: 1 full car with interior, 0.6 race rivals, 0.2 traffic and distance. */
export function carGeometry(id: string, detail: number): CarGeometry {
  const key = `${id}:${detail}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const g = build(carById(id), detail);
  cache.set(key, g);
  return g;
}

function build(def: CarDef, detail: number): CarGeometry {
  const st = STYLES[def.id]!, p = def.physics;
  const sh = new Shell({ ...st.body, ohF: p.overhang }, { wb: p.wheelbase, width: p.width, length: p.length, rF: p.radiusF, rR: p.radiusR });
  const paint = new Soup(), trim = new Soup(), glass = new Soup();
  const cab = new Cabin(st.cabin, sh, p.height, detail);
  const bed = st.bed;
  const inside = (l: number, x: number) => {
    const c = cab.footprint(l, x);
    if (c || !bed) return detail < 0.45 && c > 0 ? 2 : c;
    return l < bed.l0 && l > bed.l1 && Math.abs(x) < sh.hw * 0.83 ? 2 : 0;
  };
  buildShell(paint, trim, sh, detail, inside);
  cab.build(paint, trim, glass, detail);
  if (bed) buildBed(paint, trim, sh, bed);
  const floor = Math.max(0.16, sh.bottom(0) + 0.05);
  const inr = cab.interior(detail >= 0.45 ? trim : new Soup(), floor, st.seat, st.rearSeats);
  const kit = new Kit(sh, cab, paint, trim, glass, detail);
  st.detail(kit);

  const wheel = (front: boolean) => {
    const r = front ? p.radiusF : p.radiusR;
    return buildWheel({ r, width: (front ? st.rim.width : st.rim.widthR ?? st.rim.width), rimR: r * st.rim.ratio, style: st.rim.style, tread: st.rim.tread, detail }).geometry(32);
  };
  const brake = (front: boolean) => (detail < 0.55 ? null : buildBrake((front ? p.radiusF : p.radiusR) * st.rim.ratio, st.rim.width, st.caliper, front).geometry(32));
  // Tyres sit just inside the arch opening.
  const wx = (front: boolean) => { const c = (front ? 1 : -1) * p.wheelbase / 2, r = front ? p.radiusF : p.radiusR; const w = (front ? st.rim.width : st.rim.widthR ?? st.rim.width) / 2; return Math.min(sh.W(c, r * 1.6), sh.W(c + r * 0.85, r * 1.35) + 0.012, sh.W(c - r * 0.85, r * 1.35) + 0.012) - w - 0.01; };
  const out: CarGeometry = {
    paint: paint.geometry(42), trim: trim.geometry(34), glass: glass.geometry(40),
    wheelF: wheel(true), wheelR: wheel(false), brakeF: brake(true), brakeR: brake(false),
    steering: detail < 0.9 ? null : buildSteeringWheel(st.wheel).geometry(40), steeringAt: inr.wheel, eye: inr.eye, dash: inr.dash,
    nose: sh.lF, tail: sh.lR, lampF: [p.width * 0.34, sh.topC(sh.lF - 0.25) - 0.06, -sh.lF + 0.1], lampR: [p.width * 0.36, sh.topC(sh.lR + 0.12) - 0.1, -sh.lR - 0.05],
    exhaust: [p.width * 0.25, 0.28, -sh.lR], hoodY: sh.topC(sh.lF - 0.6), wheelX: [wx(true), wx(false)], style: st, triangles: 0,
  };
  out.triangles = [out.paint, out.trim, out.glass, out.wheelF, out.wheelF, out.wheelR, out.wheelR].reduce((a, g) => a + g.index!.count / 3, 0);
  return out;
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
