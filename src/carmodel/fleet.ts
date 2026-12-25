import * as THREE from 'three';
import { carById } from '../data/cars';
import { buildBody, buildWheels, kitOf } from './model';
import { M, Soup, type Mat, type V3 } from './soup';

/** Marks surfaces that take the paint of the instance. */
export const PAINT_TAG = 4;
const PAINT: Mat = { c: [1, 1, 1], metal: 0.3, rough: 0.3, rim: PAINT_TAG }, WHITE: Mat = { c: [0.72, 0.72, 0.7], metal: 0, rough: 0.55 }, PANE: Mat = { c: [0.012, 0.015, 0.018], metal: 0, rough: 0.05 };

export interface FleetModel { geo: THREE.BufferGeometry; /** The same car for the distance. */ far: THREE.BufferGeometry; lampF: V3; lampR: V3; triangles: number; }

/** Merges vertices that share a cell, material and facing. Thirteen centimetres are under three pixels at forty metres. */
export function coarsen(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), T = g.getAttribute('tint'), A = g.getAttribute('aux'), H = g.getAttribute('hub'), I = g.getIndex()!;
  const ids = new Map<string, number>(), to = new Int32Array(P.count), sum: number[][] = [], first: number[] = [];
  for (let i = 0; i < P.count; i++) {
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), wheel = H.getW(i) > 0.5, c = wheel ? cell * 0.75 : cell;
    const face = ax > ay && ax > az ? (nx > 0 ? 0 : 1) : ay > az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const k = [Math.round(P.getX(i) / c), Math.round(P.getY(i) / c), Math.round(P.getZ(i) / c), face, Math.round(T.getX(i) * 8), A.getZ(i), A.getW(i), H.getW(i)].join();
    let id = ids.get(k); if (id === undefined) { ids.set(k, (id = sum.length)); sum.push([0, 0, 0, 0, 0, 0, 0]); first.push(i); }
    const q = sum[id]!; q[0]! += P.getX(i); q[1]! += P.getY(i); q[2]! += P.getZ(i); q[3]! += nx; q[4]! += ny; q[5]! += nz; q[6]!++; to[i] = id;
  }
  const n = sum.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tint = new Float32Array(n * 3), aux = new Float32Array(n * 4), hub = new Float32Array(n * 4), idx: number[] = [], seen = new Set<number>();
  sum.forEach((q, i) => {
    const f = first[i]!, l = Math.hypot(q[3]!, q[4]!, q[5]!) || 1;
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = q[k]! / q[6]!; nor[i * 3 + k] = q[3 + k]! / l; tint[i * 3 + k] = T.array[f * 3 + k]!; }
    for (let k = 0; k < 4; k++) { aux[i * 4 + k] = A.array[f * 4 + k]!; hub[i * 4 + k] = H.array[f * 4 + k]!; }
  });
  for (let i = 0; i < I.count; i += 3) {
    const a = to[I.getX(i)]!, b = to[I.getX(i + 1)]!, c = to[I.getX(i + 2)]!; if (a === b || b === c || a === c) continue;
    const m = Math.min(a, b, c), [x, y, z] = m === a ? [a, b, c] : m === b ? [b, c, a] : [c, a, b], key = (x * n + y) * n + z;
    if (!seen.has(key)) { seen.add(key); idx.push(x, y, z); }
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  out.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); out.setAttribute('hub', new THREE.BufferAttribute(hub, 4)); out.setIndex(idx); out.computeBoundingSphere();
  return out;
}

interface Part { g: THREE.BufferGeometry; at?: V3; flip?: boolean; hub?: [number, number, number, number]; as?: 'paint' | 'glass'; }

/** Welds a whole car into one mesh that instances can share. */
function weld(parts: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], tint: number[] = [], aux: number[] = [], hub: number[] = [], idx: number[] = [];
  for (const q of parts) {
    const P = q.g.getAttribute('position'), N = q.g.getAttribute('normal'), T = q.g.getAttribute('tint') as THREE.BufferAttribute | undefined, A = q.g.getAttribute('aux') as THREE.BufferAttribute | undefined, I = q.g.getIndex(), o = pos.length / 3, s = q.flip ? -1 : 1, [ax, ay, az] = q.at ?? [0, 0, 0];
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i) * s + ax, P.getY(i) + ay, P.getZ(i) * s + az); nor.push(N.getX(i) * s, N.getY(i), N.getZ(i) * s);
      if (q.as === 'paint') { tint.push(1, 1, 1); aux.push(PAINT.metal, PAINT.rough, 0, PAINT_TAG); } else if (q.as === 'glass') { tint.push(...PANE.c); aux.push(0, 0.05, 0, 0); } else { tint.push(T!.getX(i), T!.getY(i), T!.getZ(i)); aux.push(A!.getX(i), A!.getY(i), A!.getZ(i), A!.getW(i)); }
      hub.push(...(q.hub ?? [0, 0, 0, 0]));
    }
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2;
      // Lamp lenses are clear and would hide the lamps.
      if (q.as === 'glass' && A && A.getY(a) < 0.3) continue;
      idx.push(o + a, o + b, o + c);
    }
  }
  const g = new THREE.BufferGeometry(), F = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  F('position', pos, 3); F('normal', nor, 3); F('tint', tint, 3); F('aux', aux, 4); F('hub', hub, 4); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

function fromCar(id: string, detail: number): FleetModel {
  const def = carById(id), p = def.physics, b = buildBody(id, detail, kitOf()), w = buildWheels(id, detail, -1, 0, false), parts: Part[] = [{ g: b.paint, as: 'paint' }, { g: b.trim }, { g: b.glass, as: 'glass' }];
  for (const front of [true, false]) for (const s of [-1, 1]) { const x = b.wheelX[front ? 0 : 1] * s, y = front ? p.radiusF : p.radiusR, z = (front ? -1 : 1) * p.wheelbase / 2; parts.push({ g: front ? w.front : w.rear, at: [x, y, z], flip: s < 0, hub: [x, y, z, front ? 1 : 2] }); }
  const g = weld(parts); for (const q of [b.paint, b.trim, b.glass, w.front, w.rear, b.steering, b.needle, w.brakeF, w.brakeR]) q?.dispose();
  return { geo: g, far: coarsen(g, 0.13), lampF: b.lampF, lampR: b.lampR, triangles: g.getIndex()!.count / 3 };
}

/** Side outline extruded across, with rounded edges along the roof. Points run from the nose over the top to the tail as [z, y]. */
function hull(s: Soup, prof: [number, number][], hw: number, floor: number, m: Mat, taper = 0.06) {
  const rows: V3[][] = prof.map(([z, y]) => { const t = Math.max(0, (y - 1.0) * taper), w = hw - t; return [[-w, floor, z], [-w, y - 0.09, z], [-w + 0.09, y, z], [w - 0.09, y, z], [w, y - 0.09, z], [w, floor, z]]; });
  s.grid(rows, m, true);
  for (const [r, f] of [[rows[0]!, false], [rows.at(-1)!, true]] as const) { const c: V3 = [0, (r[0]![1] + r[2]![1]) / 2, r[0]![2]]; for (let i = 0; i < 6; i++) { const a = r[i]!, b = r[(i + 1) % 6]!; if (f) s.tri(c, b, a, m); else s.tri(c, a, b, m); } }
}

function lorryWheels(parts: Part[], r: number, x: number, axles: [number, number][]) {
  const s = new Soup(); s.lathe([0, 0, 0], [[-0.13, r * 0.6], [-0.13, r * 0.94], [-0.09, r], [0.09, r], [0.13, r * 0.94], [0.13, r * 0.62]], M.rubber, 20); s.lathe([0, 0, 0], [[0.13, r * 0.62], [0.08, r * 0.56], [0.05, r * 0.3], [0.11, r * 0.22], [0.11, 0.001]], M.silver, 20);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; s.box([0.075, Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42], [0.012, 0.03, 0.03], M.gap); }
  const g = s.geometry(40);
  for (const [z, k] of axles) for (const q of [-1, 1]) parts.push({ g, at: [x * q, r, z], flip: q < 0, hub: [x * q, r, z, k] });
}

function van(): FleetModel {
  const s = new Soup(), L = 2.6, hw = 0.96;
  hull(s, [[-L, 0.72], [-L + 0.06, 0.94], [-L + 0.85, 1.12], [-L + 1.55, 1.98], [-L + 1.95, 2.13], [L - 0.1, 2.16], [L, 2.06]], hw, 0.34, PAINT);
  s.mirror = true;
  // Side windows, doors, mirrors, arches.
  s.quad([hw - 0.055, 1.82, -L + 1.62], [hw - 0.055, 1.82, -L + 2.0], [hw - 0.02, 1.2, -L + 2.0], [hw + 0.004 - 0.02, 1.2, -L + 1.06], PANE);
  for (const z of [-L + 2.08, -0.05, 1.15]) s.box([hw - 0.005, 1.2, z], [0.012, 0.82, 0.006], M.gap);
  s.box([hw, 1.12, 0.55], [0.012, 0.012, 1.55], M.black); s.box([hw + 0.02, 0.5, 0], [0.03, 0.09, L - 1.25], M.black); s.box([hw + 0.13, 1.35, -L + 1.2], [0.1, 0.15, 0.06], M.black, 0.02); s.box([hw + 0.005, 1.14, -L + 1.92], [0.02, 0.02, 0.07], M.black);
  for (const z of [-1.62, 1.55]) { s.lathe([hw - 0.16, 0.36, z], [[0.17, 0.0001], [0.17, 0.42]], M.gap, 20, -Math.PI / 2 - 0.05, Math.PI + 0.1); s.lathe([hw - 0.02, 0.36, z], [[0.036, 0.41], [0.05, 0.44], [0.036, 0.47]], M.black, 20, -Math.PI / 2, Math.PI); }
  s.box([0.68, 0.78, -L - 0.005], [0.2, 0.12, 0.04], M.gloss, 0.02); s.box([0.68, 0.78, -L - 0.045], [0.14, 0.075, 0.012], M.head); s.box([0.86, 0.72, -L - 0.02], [0.05, 0.05, 0.04], M.amber);
  s.box([hw - 0.07, 1.2, L + 0.01], [0.055, 0.2, 0.02], M.tail); s.box([hw - 0.07, 0.92, L + 0.01], [0.055, 0.07, 0.02], M.brake); s.box([hw - 0.07, 1.46, L + 0.01], [0.055, 0.05, 0.02], M.amber); s.box([0.42, 1.68, L + 0.012], [0.34, 0.22, 0.006], PANE);
  s.mirror = false;
  // Windscreen, grille, bumpers, rear doors, plate.
  s.quad([-0.76, 1.95, -L + 1.46], [0.76, 1.95, -L + 1.46], [0.82, 1.16, -L + 0.82], [-0.82, 1.16, -L + 0.82], PANE);
  s.box([0, 0.77, -L - 0.01], [0.42, 0.09, 0.03], M.gap); for (const y of [0.72, 0.78, 0.84]) s.box([0, y, -L - 0.035], [0.42, 0.012, 0.012], M.silver);
  s.box([0, 0.47, -L - 0.03], [hw - 0.03, 0.15, 0.1], M.black, 0.04); s.box([0, 0.47, L + 0.03], [hw - 0.03, 0.13, 0.09], M.black, 0.04); s.box([0, 1.2, L + 0.004], [0.006, 0.78, 0.008], M.gap); s.box([0, 0.78, L + 0.02], [0.26, 0.06, 0.008], WHITE); s.box([0, 0.34, 0], [hw - 0.1, 0.08, L - 0.2], M.under);
  const parts: Part[] = [{ g: s.geometry(32) }]; lorryWheels(parts, 0.36, 0.84, [[-1.62, 1], [1.55, 2]]);
  const geo = weld(parts); return { geo, far: geo, lampF: [0.68, 0.78, -L - 0.06], lampR: [hw - 0.07, 1.15, L + 0.04], triangles: geo.getIndex()!.count / 3 };
}

function lorry(): FleetModel {
  const s = new Soup(), L = 3.8, hw = 1.12;
  // Cab over the front axle.
  hull(s, [[-L, 0.95], [-L + 0.05, 1.42], [-L + 0.38, 2.34], [-L + 0.6, 2.5], [-L + 1.62, 2.52], [-L + 1.68, 2.44]], hw, 0.55, PAINT, 0.04);
  s.quad([-0.93, 2.26, -L + 0.335], [0.93, 2.26, -L + 0.335], [0.98, 1.5, -L + 0.06], [-0.98, 1.5, -L + 0.06], PANE);
  // Box body on a frame.
  s.box([0, 2.0, 0.98], [1.17, 1.18, 2.82], WHITE, 0.03); s.box([0, 0.68, 0.7], [0.5, 0.13, 3.0], M.black);
  for (const x of [-0.6, 0, 0.6]) s.box([x, 2.0, L + 0.005], [0.01, 1.1, 0.012], M.steel); s.box([0, 0.84, L], [1.17, 0.05, 0.05], M.steel);
  s.box([0, 0.62, -L - 0.03], [hw - 0.02, 0.17, 0.12], M.black, 0.04); s.box([0, 1.1, -L - 0.005], [0.62, 0.16, 0.03], M.gap); for (const y of [1.0, 1.1, 1.2]) s.box([0, y, -L - 0.03], [0.62, 0.014, 0.014], M.silver); s.box([0, 0.55, L - 0.1], [1.0, 0.07, 0.05], M.steel);
  s.mirror = true;
  s.quad([hw - 0.045, 2.2, -L + 0.5], [hw - 0.045, 2.2, -L + 1.2], [hw - 0.012, 1.46, -L + 1.2], [hw - 0.012, 1.46, -L + 0.28], PANE); s.box([hw - 0.002, 1.55, -L + 1.3], [0.01, 0.9, 0.006], M.gap); s.box([hw + 0.16, 1.9, -L + 0.2], [0.09, 0.26, 0.05], M.black, 0.02); s.box([hw - 0.02, 0.62, -L + 1.0], [0.05, 0.05, 0.34], M.steel);
  // Painted band along the box in the colour of the cab.
  s.quad([1.172, 1.86, -1.8], [1.172, 1.86, 3.75], [1.172, 1.5, 3.75], [1.172, 1.5, -1.8], PAINT); s.box([1.12, 0.72, 0.55], [0.02, 0.16, 1.2], M.steel); s.box([1.14, 0.98, 1.0], [0.02, 0.03, 2.7], M.black);
  s.box([0.86, 0.66, -L - 0.12], [0.17, 0.08, 0.035], M.head); s.box([1.03, 0.82, -L - 0.03], [0.06, 0.05, 0.05], M.amber); s.box([0.95, 0.72, L - 0.03], [0.16, 0.06, 0.02], M.tail); s.box([0.62, 0.72, L - 0.03], [0.12, 0.06, 0.02], M.brake); s.box([1.12, 0.72, L - 0.03], [0.04, 0.06, 0.02], M.amber); for (const z of [-0.4, 1.4]) s.box([1.175, 0.95, z], [0.012, 0.03, 0.06], M.amber);
  s.lathe([0.86, 0.47, -L + 0.98], [[0.22, 0.001], [0.22, 0.56]], M.gap, 18, -Math.PI / 2, Math.PI); s.box([1.02, 1.08, 2.4], [0.14, 0.02, 0.62], M.black);
  s.mirror = false;
  s.box([0, 0.98, L + 0.03], [0.26, 0.06, 0.008], WHITE); s.box([0, 2.62, -L + 1.2], [0.72, 0.14, 0.34], PAINT, 0.06);
  const parts: Part[] = [{ g: s.geometry(32) }]; lorryWheels(parts, 0.47, 0.98, [[-L + 0.98, 1], [2.4, 2]]);
  const geo = weld(parts); return { geo, far: geo, lampF: [0.86, 0.66, -L - 0.17], lampR: [0.95, 0.72, L + 0.02], triangles: geo.getIndex()!.count / 3 };
}

const cache = new Map<string, FleetModel>();
export function fleetModel(id: string, detail: number): FleetModel {
  const k = `${id}|${detail}`; let m = cache.get(k);
  if (!m) cache.set(k, (m = id === 'van' ? van() : id === 'lorry' ? lorry() : fromCar(id, detail)));
  return m;
}
