import * as THREE from 'three';
import { Soup, type Mat, type V3 } from '../carmodel/soup';
import { cellUv } from '../data/signs';
import { CYCLE } from '../world/scenery/signals';
import { fielded, fieldTime } from './field';
import { hook, inject } from './globals';

/**
 * Lamp codes in aux.z: 1 lit at night, 2 green, 3 amber, 4 red, 5 lit panel, 6 coloured bulb.
 * 9 takes its colour from the instance. aux.w turns with time: 1 spins, 2 hangs from a spinning pivot.
 */
const mat = (r: number, g: number, b: number, rough = 0.6, metal = 0, light = 0, rim = 0): Mat => ({ c: [r, g, b], rough, metal, light, rim });
const POLE = mat(0.09, 0.1, 0.1, 0.45, 0.6), DARK = mat(0.018, 0.02, 0.022, 0.5), GALV = mat(0.34, 0.35, 0.35, 0.5, 0.7), WHITE = mat(0.7, 0.7, 0.67, 0.5), RED = mat(0.55, 0.03, 0.02, 0.45), TEAL = mat(0.012, 0.13, 0.12, 0.45), WOOD = mat(0.2, 0.125, 0.07, 0.85), OLD = mat(0.17, 0.145, 0.115, 0.9), STONE = mat(0.33, 0.32, 0.3, 0.9), RUBBER = mat(0.02, 0.02, 0.021, 0.9), LEAF = mat(0.05, 0.11, 0.025, 0.95), YEL = mat(0.75, 0.4, 0.02, 0.5), STRAW = mat(0.42, 0.29, 0.1, 0.95), BLUE = mat(0.03, 0.09, 0.25, 0.4), GLASS = mat(0.05, 0.07, 0.07, 0.08);
const LIT = mat(1, 0.82, 0.55, 0.4, 0, 1), LITW = mat(0.9, 0.95, 1, 0.4, 0, 1), ANY = mat(1, 1, 1, 0.5, 0, 9);

/** Sign faces that go on top of the soup: cell, centre, width, height, turn. */
interface Face { cell: string; c: V3; w: number; h: number; yaw?: number; lit?: boolean; back?: boolean; shape?: 'rect' | 'disc' | 'diamond' | 'triangle'; }

const pole = (s: Soup, h: number, r: number, m = POLE, x = 0, z = 0) => s.tube([[x, -0.4, z], [x, h, z]], (t) => r * (1 - 0.35 * t), m, 8);

function street(h: number, arm: number, head: Mat, r = 0.1) {
  const s = new Soup();
  s.tube([[0, -0.4, 0], [0, 0.9, 0]], r * 1.6, POLE, 8); s.tube([[0, 0.8, 0], [0, h * 0.86, 0], [0, h * 0.97, arm * 0.25], [0, h, arm * 0.7], [0, h, arm]], (t) => r * (1 - 0.5 * t), POLE, 8);
  s.box([0, h + 0.02, arm + 0.28], [0.17, 0.06, 0.42], POLE, 0.03); s.box([0, h - 0.05, arm + 0.28], [0.13, 0.02, 0.34], head);
  return s;
}
function dock() {
  const s = new Soup(); pole(s, 13.6, 0.2, GALV); s.box([0, 13.4, 0], [1.4, 0.06, 0.06], GALV);
  for (const x of [-1.2, -0.4, 0.4, 1.2]) for (const z of [-1, 1]) { s.box([x, 13.5, z * 0.26], [0.26, 0.16, 0.14], DARK); s.box([x, 13.42, z * 0.38], [0.22, 0.11, 0.02], LIT); }
  s.box([0, 0.4, 0], [0.4, 0.8, 0.4], STONE, 0.05); return s;
}
function signal() {
  const s = new Soup(), head = (x: number, y: number, z: number) => {
    s.box([x, y, z], [0.17, 0.5, 0.13], DARK, 0.03); s.box([x, y, z - 0.12], [0.3, 0.64, 0.015], DARK);
    ([[0.32, 4, [1, 0.05, 0.02]], [0, 3, [1, 0.45, 0.02]], [-0.32, 2, [0.05, 1, 0.42]]] as const).forEach(([dy, code, c]) => { s.o = [x, y + dy, z + 0.14]; const n = 12, m = mat(c[0], c[1], c[2], 0.3, 0, code); for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; s.tri([0, 0, 0.03], [Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0], [Math.cos(b) * 0.115, Math.sin(b) * 0.115, 0], m); if (i < n / 2) s.quad([Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0], [Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.15], [Math.cos(b) * 0.13, Math.sin(b) * 0.13, 0.15], [Math.cos(b) * 0.13, Math.sin(b) * 0.13, 0], DARK); } s.o = [0, 0, 0]; });
  };
  pole(s, 5.9, 0.12); s.tube([[0, 5.5, 0], [-1.2, 5.95, 0], [-4.4, 6.05, 0]], (t) => 0.08 - 0.03 * t, POLE, 7); head(-4.1, 5.55, 0.02); head(0, 3.1, 0.24); s.box([0, 3.1, 0.08], [0.05, 0.05, 0.1], DARK); s.box([0.12, 1.1, 0], [0.09, 0.14, 0.09], YEL, 0.02);
  return s;
}
function cylinder(prof: [number, number][], m: Mat | ((i: number) => Mat), n = 14, c: V3 = [0, 0, 0]) {
  const s = new Soup(); s.lathe([0, 0, 0], prof, m, n);
  // Lathe turns about x, so stand it up.
  for (let i = 0; i < s.p.length; i += 3) { const x = s.p[i]!, y = s.p[i + 1]!; s.p[i] = -y + c[0]; s.p[i + 1] = x + c[1]; s.p[i + 2]! += c[2]; }
  return s;
}
const join = (...a: Soup[]) => { const s = new Soup(); for (const q of a) { for (const v of q.p) s.p.push(v); s.m.push(...q.m); } return s; };

function sign(h: number, faces: Face[]): [Soup, Face[]] { const s = new Soup(); pole(s, h, 0.045, GALV); return [s, faces]; }

function turbine() {
  const s = new Soup(), m = { ...WHITE, rim: 1 };
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * 6.2832, c = Math.cos(a), n = Math.sin(a), rot = (x: number, y: number, z: number): V3 => [x * c - y * n, x * n + y * c, z];
    const rows = [[0.4, 0.55, 0.45], [2.4, 0.6, 0.35], [6, 1.5, 0.22], [16, 1, 0.12], [27, 0.45, 0.06], [30, 0.06, 0.02]].map(([y, w, t]) => { const tw = 0.5 * (1 - y! / 30); return [[-w! * 0.35, 0], [0, t!], [w! * 0.65, 0], [0, -t!]].map(([x, z]) => rot(x! * Math.cos(tw) - z! * Math.sin(tw), y!, x! * Math.sin(tw) + z! * Math.cos(tw))); });
    s.grid(rows, m, false, true);
  }
  const hub = new Soup(); hub.tube([[0, 0, -0.9], [0, 0, 0.3], [0, 0, 1.3]], (t) => 1 * Math.sqrt(1 - t * 0.98), m, 12);
  return join(s, hub);
}
function bigWheel(): [Soup, number[]] {
  const s = new Soup(), R = 23, n = 18, m = { ...WHITE, rim: 1 }, bulb = mat(1, 0.75, 0.4, 0.4, 0, 6, 1), pt = (a: number, r: number, z: number): V3 => [Math.cos(a) * r, Math.sin(a) * r, z];
  for (const z of [-1.8, 1.8]) for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * 6.2832, b = ((i + 1) / (n * 2)) * 6.2832; s.tube([pt(a, R, z), pt(b, R, z)], 0.16, m, 5, false); s.tube([pt(a, R - 2.6, z), pt(b, R - 2.6, z)], 0.09, m, 4, false); s.tube([pt(a, R - 2.6, z), pt((a + b) / 2, R, z)], 0.06, m, 4, false); s.tube([pt(b, R - 2.6, z), pt((a + b) / 2, R, z)], 0.06, m, 4, false); if (i % 2 === 0) s.tube([[0, 0, z * 1.4], pt(a, R - 2.6, z)], 0.05, m, 4, false); s.box(pt(a, R + 0.12, z * 1.06), [0.13, 0.13, 0.1], bulb); s.box(pt((a + b) / 2, R - 2.4, z * 1.06), [0.1, 0.1, 0.1], bulb); }
  for (let i = 0; i < n; i++) s.tube([pt((i / n) * 6.2832, R, -1.8), pt((i / n) * 6.2832, R, 1.8)], 0.08, m, 5, false);
  // Cabins hang upright. Their pivots travel in uv.
  const pivots: number[] = new Array(s.m.length * 6).fill(-1), cols: V3[] = [[0.55, 0.03, 0.02], [0.8, 0.42, 0.03], [0.012, 0.17, 0.16], [0.72, 0.72, 0.69], [0.03, 0.09, 0.25]];
  for (let i = 0; i < n; i++) {
    const [px, py] = pt((i / n) * 6.2832, R, 0), b = s.m.length, c = cols[i % 5]!, body: Mat = { c, rough: 0.35, metal: 0, rim: 2 }, roof: Mat = { c: [0.6, 0.6, 0.57], rough: 0.4, metal: 0, rim: 2 };
    s.box([0, -2.1, 0], [0.85, 0.55, 1.15], body, 0.12); s.box([0, -0.62, 0], [0.95, 0.08, 1.25], roof, 0.05); for (const x of [-0.75, 0.75]) for (const z of [-1, 1]) s.box([x, -1.1, z], [0.05, 0.5, 0.05], roof); s.box([0, -0.3, 0], [0.06, 0.32, 0.06], roof);
    for (let k = b; k < s.m.length; k++) for (let v = 0; v < 3; v++) pivots.push(px, py);
  }
  return [s, pivots];
}

type Recipe = [Soup, Face[]?, number[]?];
function recipes(): Record<string, Recipe> {
  const r: Record<string, Recipe> = {};
  r.lampCity = [street(7.6, 1.6, LIT)]; r.lampRoad = [street(9.6, 2.2, LITW, 0.13)]; r.lampDock = [dock()]; r.signal = [signal()];
  { const s = new Soup(); s.box([0, 0.45, 0], [0.055, 0.55, 0.03], WHITE, 0.02); s.box([0, 0.84, 0], [0.057, 0.09, 0.032], DARK); s.box([0, 0.84, 0.034], [0.03, 0.06, 0.004], mat(0.9, 0.12, 0.05, 0.2)); s.box([0, 0.84, -0.034], [0.03, 0.06, 0.004], mat(0.95, 0.95, 0.9, 0.2)); r.post = [s]; }
  { const c = cylinder([[0.03, 0.17], [0.28, 0.115], [0.42, 0.085], [0.68, 0.035], [0.7, 0]], (i) => (i === 1 ? WHITE : mat(0.85, 0.16, 0.02, 0.6)), 14), b = new Soup(); b.box([0, 0.02, 0], [0.2, 0.025, 0.2], DARK, 0.01); r.cone = [join(c, b)]; }
  r.barrel = [cylinder([[0, 0], [0, 0.29], [0.33, 0.29], [0.345, 0.305], [0.36, 0.29], [0.62, 0.29], [0.635, 0.305], [0.65, 0.29], [0.9, 0.29], [0.88, 0.26], [0.88, 0]], ANY, 16)];
  r.bin = [join(cylinder([[0, 0], [0, 0.24], [0.86, 0.28], [0.9, 0.29]], TEAL, 14), cylinder([[0.92, 0.3], [0.99, 0.26], [1.03, 0.1], [1.04, 0]], DARK, 14))];
  { const s = new Soup(); for (const x of [-0.72, 0.72]) { s.box([x, 0.21, 0], [0.03, 0.22, 0.22], DARK); s.box([x, 0.62, -0.22], [0.025, 0.24, 0.025], DARK); } for (const z of [-0.14, 0, 0.14]) s.box([0, 0.45, z], [0.88, 0.02, 0.055], WOOD, 0.01); for (const y of [0.64, 0.79]) s.box([0, y, -0.25], [0.88, 0.055, 0.018], WOOD, 0.01); r.bench = [s]; }
  { const s = new Soup(); s.tube([[-0.19, 0.5, 0], [0.19, 0.5, 0]], 0.06, YEL, 8); s.tube([[0, 0.46, 0], [0, 0.46, 0.18]], 0.07, YEL, 8); r.hydrant = [join(s, cylinder([[0, 0.15], [0.06, 0.15], [0.07, 0.1], [0.55, 0.1], [0.58, 0.13], [0.63, 0.13], [0.72, 0.09], [0.77, 0.04], [0.78, 0]], RED, 14))]; }
  { const s = new Soup(); s.box([0, 0.62, 0], [0.25, 0.52, 0.23], RED, 0.05); s.box([0, 1.0, 0.235], [0.17, 0.02, 0.008], DARK); s.box([0, 0.72, 0.232], [0.12, 0.08, 0.006], WHITE); s.box([0, 0.06, 0], [0.22, 0.08, 0.2], DARK); r.mailbox = [s]; }
  { const s = new Soup(); s.box([0, 0.5, 0], [0.46, 0.46, 0.46], OLD); for (const y of [0.09, 0.5, 0.91]) for (const [x, z, a, b] of [[0, 0.47, 0.5, 0.025], [0, -0.47, 0.5, 0.025], [0.47, 0, 0.025, 0.5], [-0.47, 0, 0.025, 0.5]] as const) s.box([x, y, z], [a, 0.07, b], WOOD); for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) s.box([x, 0.5, z], [0.055, 0.5, 0.055], WOOD); r.crate = [s]; }
  { const s = new Soup(); for (let k = 0; k < 3; k++) { const y = 0.08 + k * 0.16; for (const z of [-0.45, 0, 0.45]) s.box([0, y, z], [0.58, 0.045, 0.05], OLD); for (let i = 0; i < 6; i++) s.box([-0.5 + i * 0.2, y + 0.06, 0], [0.065, 0.012, 0.5], WOOD); } r.pallet = [s]; }
  { const s = new Soup(); for (const y of [0.35, 0.65, 0.95]) s.box([1.4, y, 0], [1.42, 0.06, 0.018], OLD); s.box([0, 0.45, 0.03], [0.055, 0.72, 0.05], WOOD, 0.012); s.box([1.4, 0.65, 0.03], [0.04, 0.42, 0.02], OLD); r.fence = [s]; }
  { const c = cylinder([[-0.6, 0], [-0.6, 0.62], [-0.52, 0.68], [0.52, 0.68], [0.6, 0.62], [0.6, 0]], STRAW, 20), q = new Soup(); for (let i = 0; i < c.p.length; i += 3) { q.p.push(c.p[i + 1]!, c.p[i]! + 0.66, -c.p[i + 2]!); } q.m = c.m; for (let i = 0; i < q.p.length; i += 9) { for (let k = 0; k < 3; k++) { const t = q.p[i + 3 + k]!; q.p[i + 3 + k] = q.p[i + 6 + k]!; q.p[i + 6 + k] = t; } } r.bale = [q]; }
  { const s: Soup[] = []; for (let x = 0; x < 3; x++) for (let k = 0; k < 4; k++) s.push(cylinder([[0, 0.17], [0.0, 0.29], [0.06, 0.335], [0.2, 0.335], [0.26, 0.29], [0.26, 0.17]], k === 3 && x !== 1 ? mat(0.6, 0.6, 0.57, 0.7) : k === 1 ? mat(0.5, 0.03, 0.02, 0.7) : RUBBER, 12, [-0.68 + x * 0.68, k * 0.265, 0])); r.tyres = [join(...s)]; }
  { const s = new Soup(); s.box([0, 0.26, 0], [0.62, 0.3, 0.62], STONE, 0.04); for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.12 + 0.045 * i; s.box([Math.cos(a) * q, 0.72 + 0.12 * Math.sin(i * 1.7), Math.sin(a) * q], [0.2, 0.2, 0.2], i % 4 === 3 ? mat(0.55, 0.08, 0.12, 0.9) : LEAF, 0.09); } r.planter = [s]; }
  { const s = new Soup(); s.box([0, 0.74, 0], [0.8, 0.03, 0.38], WOOD, 0.01); for (const z of [-0.68, 0.68]) s.box([0, 0.44, z], [0.8, 0.025, 0.14], WOOD, 0.01); for (const x of [-0.55, 0.55]) { s.tube([[x, 0, -0.62], [x, 0.74, -0.14]], 0.035, OLD, 5); s.tube([[x, 0, 0.62], [x, 0.74, 0.14]], 0.035, OLD, 5); s.box([x, 0.4, 0], [0.03, 0.03, 0.72], OLD); } r.table = [s]; }
  { const s = new Soup(), N = 8; pole(s, 2.5, 0.03, WHITE); const top: V3 = [0, 2.6, 0]; for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, p: V3 = [Math.cos(a) * 1.35, 2.1, Math.sin(a) * 1.35], q: V3 = [Math.cos(b) * 1.35, 2.1, Math.sin(b) * 1.35], m = i % 2 ? WHITE : RED; s.tri(top, q, p, m); s.tri(top, p, q, m); s.quad(p, q, [q[0], 1.95, q[2]], [p[0], 1.95, p[2]], m); s.quad(q, p, [p[0], 1.95, p[2]], [q[0], 1.95, q[2]], m); } r.parasol = [s]; }
  { const s = new Soup(); s.tube([[0, -0.6, 0], [0, 9, 0]], (t) => 0.17 - 0.05 * t, OLD, 8); s.box([0, 8.4, 0], [0.06, 0.07, 1.25], WOOD); for (const z of [-1.05, 0, 1.05]) s.tube([[0, 8.45, z], [0, 8.62, z]], 0.04, WHITE, 6); r.pole = [s]; }
  { const s = new Soup(); for (const x of [-1.8, 1.8]) for (const z of [-0.6, 0.6]) s.box([x, 1.2, z], [0.045, 1.25, 0.045], DARK); s.box([0, 2.5, 0.1], [2, 0.06, 0.95], DARK, 0.02); s.box([0, 2.42, 0.1], [1.5, 0.02, 0.1], LITW); s.box([0, 0.5, -0.4], [1.5, 0.03, 0.18], WOOD); for (const x of [-1.2, 1.2]) s.box([x, 0.24, -0.4], [0.03, 0.25, 0.12], DARK); s.box([0, 1.35, -0.62], [1.76, 0.9, 0.012], GLASS); s.box([-1.82, 1.35, 0], [0.012, 0.9, 0.55], GLASS); r.shelter = [s, [{ cell: 'ad_pier', c: [1.835, 1.3, 0], w: 1.05, h: 1.5, yaw: Math.PI / 2, lit: true, back: true }]]; }
  { const s = new Soup(); pole(s, 7, 0.05, WHITE); const rows: V3[][] = []; for (let j = 0; j <= 1; j++) rows.push(Array.from({ length: 7 }, (_, i) => [0.05 + i * 0.3, 5.5 + j * 1.35, Math.sin(i * 1.1) * 0.09 * i * 0.4] as V3)); s.grid(rows, ANY); s.grid(rows, ANY, true); r.flag = [s]; }
  r.bollard = [cylinder([[0, 0.09], [0.78, 0.085], [0.8, 0.1], [0.86, 0.1], [0.92, 0.05], [0.93, 0]], DARK, 10)];
  for (const n of [40, 60, 80, 110]) r[`limit${n}`] = sign(2.55, [{ cell: `limit${n}`, c: [0, 2.2, 0.05], w: 0.78, h: 0.78, shape: 'disc', back: true }]);
  for (const q of ['curveL', 'curveR']) r[q] = sign(2.65, [{ cell: q, c: [0, 2.15, 0.05], w: 0.8, h: 0.8, shape: 'diamond', back: true }]);
  for (const q of ['chevL', 'chevR']) { const s = new Soup(); for (const x of [-0.25, 0.25]) pole(s, 1.15, 0.035, GALV, x); r[q] = [s, [{ cell: q, c: [0, 1.15, 0.05], w: 0.95, h: 0.95, back: true }]]; }
  r.stopsign = sign(2.6, [{ cell: 'stopsign', c: [0, 2.2, 0.05], w: 0.82, h: 0.82, back: true }]);
  for (const n of [50, 100, 150]) { const s = new Soup(); for (const x of [-0.4, 0.4]) s.box([x, 0.2, 0], [0.03, 0.4, 0.03], DARK); r[`brake${n}`] = [s, [{ cell: `brake${n}`, c: [0, 0.95, 0.03], w: 1.1, h: 1.1, back: true }]]; }
  r.rotor1 = [turbine()]; { const [s, p] = bigWheel(); r.rotor2 = [s, , p]; }
  void BLUE; void ANY;
  return r;
}

function assemble([s, faces = [], pivots]: Recipe): THREE.BufferGeometry {
  const [wu, wv] = cellUv('white');
  if (pivots) {
    // Unwelded, because the pivots belong to single corners.
    const g = new THREE.BufferGeometry(), n = s.m.length, nor: number[] = [], col: number[] = [], aux: number[] = [];
    for (let t = 0; t < n; t++) { const p = s.p, o = t * 9, a = new THREE.Vector3(p[o + 3]! - p[o]!, p[o + 4]! - p[o + 1]!, p[o + 5]! - p[o + 2]!), b = new THREE.Vector3(p[o + 6]! - p[o]!, p[o + 7]! - p[o + 1]!, p[o + 8]! - p[o + 2]!), c = a.cross(b).normalize(), m = s.m[t]!; for (let k = 0; k < 3; k++) { nor.push(c.x, c.y, c.z); col.push(...m.c); aux.push(m.metal, m.rough, m.light ?? 0, m.rim ?? 0); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pivots, 2)); g.setIndex([...Array(n * 3).keys()]);
    return g;
  }
  const g = s.geometry(35), pos = [...g.attributes.position!.array], nor = [...g.attributes.normal!.array], tint = [...g.attributes.tint!.array], aux = [...g.attributes.aux!.array], idx = [...g.index!.array], uv: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) uv.push(wu, wv);
  for (const f of faces) for (const side of f.back ? [1, -1] : [1]) {
    const [u0, v0, u1, v1] = cellUv(f.cell), yaw = (f.yaw ?? 0) + (side < 0 ? Math.PI : 0), c = Math.cos(yaw), n = Math.sin(yaw), base = pos.length / 3, grey = side < 0;
    const pts: [number, number][] = f.shape === 'disc' ? Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * 6.2832) * 0.5, Math.sin((i / 24) * 6.2832) * 0.5]) : f.shape === 'diamond' ? [[0, -0.7], [0.7, 0], [0, 0.7], [-0.7, 0]] : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const [x, y] of pts) {
      const X = x * f.w, Z = side < 0 ? 0.02 : 0;
      pos.push(f.c[0] + X * c + Z * n, f.c[1] + y * f.h, f.c[2] - X * n + (side < 0 ? -0.012 : 0)); nor.push(n, 0, c); tint.push(...(grey ? [0.2, 0.21, 0.21] : [1, 1, 1])); aux.push(0, grey ? 0.6 : 0.42, !grey && f.lit ? 5 : 0, 0);
      if (grey) uv.push(wu, wv); else uv.push(u0 + (u1 - u0) * Math.min(1, Math.max(0, x + 0.5)), v0 + (v1 - v0) * Math.min(1, Math.max(0, y + 0.5)));
    }
    for (let i = 1; i + 1 < pts.length; i++) idx.push(base, base + i, base + i + 1);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3)); o.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx);
  return o;
}

export interface PropKit { geo: Record<string, THREE.BufferGeometry>; mat: THREE.Material; depth: THREE.Material; dispose(): void; }

export function buildProps(atlas: THREE.Texture): PropKit {
  const geo: Record<string, THREE.BufferGeometry> = {};
  for (const [k, r] of Object.entries(recipes())) geo[k] = assemble(r);
  const [wu, wv] = cellUv('white');
  const VD = 'attribute vec3 tint; attribute vec4 aux; varying vec3 vTint; varying vec4 vPart; varying vec2 vUvS; varying vec2 vInst; varying float vPhase; varying float vHigh;';
  const spin = `{ float sp = uFieldTime * ( iRot.w > 1.5 ? 0.06 : 0.85 ); float cs = cos( sp ), sn = sin( sp ); if ( aux.w > 1.5 ) transformed.xy += mat2( cs, sn, - sn, cs ) * uv; else if ( aux.w > 0.5 ) { transformed.xy = mat2( cs, sn, - sn, cs ) * transformed.xy; } }`;
  const m = fielded(hook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 }), 'props', (s) => {
    s.uniforms.uAtlas = { value: atlas };
    inject(s, 'vertexShader', '#include <common>', VD);
    inject(s, 'vertexShader', '#include <begin_vertex>', `vTint = tint; vPart = aux; vUvS = aux.w > 0.5 ? vec2( ${wu}, ${wv} ) : uv; vHigh = position.y;`);
    inject(s, 'vertexShader', '#include <fog_vertex>', `vInst = iRot.zw; { float d = mod( iRot.w, 100.0 ), gp = floor( iRot.w / 100.0 + 0.001 ); vPhase = mod( uFieldTime + d + gp * ${(CYCLE / 2).toFixed(1)}, ${CYCLE.toFixed(1)} ); }`);
    inject(s, 'fragmentShader', '#include <common>', `uniform sampler2D uAtlas; ${VD.replace(/attribute[^;]*;/g, '')} const vec3 ANY[ 5 ] = vec3[ 5 ]( vec3( 0.55, 0.05, 0.02 ), vec3( 0.02, 0.16, 0.3 ), vec3( 0.75, 0.42, 0.03 ), vec3( 0.02, 0.2, 0.17 ), vec3( 0.65, 0.65, 0.62 ) );`);
    inject(s, 'fragmentShader', '#include <map_fragment>', 'vec4 sg = texture2D( uAtlas, vUvS ); vec3 pc = vTint * sg.rgb; int kind = int( vPart.z + 0.5 ); if ( kind == 9 ) pc = ANY[ int( mod( vInst.x * 7.0, 5.0 ) ) ]; if ( kind > 0 && kind < 5 ) pc *= 0.25; diffuseColor.rgb = pc * mix( 1.0, 0.8, uWet );', 'replace');
    inject(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = vPart.y * mix( 1.0, 0.6, uWet );', 'replace');
    inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = vPart.x;', 'replace');
    inject(s, 'fragmentShader', '#include <emissivemap_fragment>', `
      if ( kind == 1 ) totalEmissiveRadiance += vTint * 9.0 * uLampOn;
      else if ( kind > 1 && kind < 5 ) { float on = kind == 2 ? step( vPhase, 9.5 ) : kind == 3 ? step( 9.5, vPhase ) * step( vPhase, 12.0 ) : step( 12.0, vPhase ); totalEmissiveRadiance += vTint * on * 5.0; }
      else if ( kind == 5 ) totalEmissiveRadiance += pc * 1.1 * uNight;
      else if ( kind == 6 ) totalEmissiveRadiance += mix( vec3( 1.0, 0.7, 0.3 ), vec3( 0.2, 0.9, 1.0 ), 0.5 + 0.5 * sin( uTime * 1.3 + vHigh * 0.15 ) ) * 6.0 * uNight;`, 'replace');
  }), 'props', false, spin);
  const depth = fielded(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'propdepth', false, spin), own = depth.onBeforeCompile;
  depth.onBeforeCompile = (s, r) => { own.call(depth, s, r); inject(s, 'vertexShader', '#include <common>', 'attribute vec4 aux;'); };
  void fieldTime;
  return { geo, mat: m, depth, dispose() { Object.values(geo).forEach((g) => g.dispose()); m.dispose(); depth.dispose(); } };
}
