import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { TreeKind } from '../world/scenery/types';
import { fielded, type Layer } from './field';
import { hook, inject } from './globals';
import { surfaceMaterial } from './groundmat';
import type { TexArray } from './texturelab';
import { canvasTexture } from './texturelab';

type V = [number, number, number];
/** Cells of the leaf atlas, 4 across and 2 down. */
const CELL = { pine: 0, spruce: 1, oak: 2, birch: 3, palm: 4, bush: 5, scrub: 6, grass: 7 } as const;

function leafAtlas(size: number, aniso: number) {
  const n = size;
  const t = canvasTexture(n * 4, n * 2, (g) => {
    const r = new Rng(8);
    const cell = (i: number, f: () => void) => { g.save(); g.translate((i % 4) * n, Math.floor(i / 4) * n); g.beginPath(); g.rect(1, 1, n - 2, n - 2); g.clip(); g.scale(n / 256, n / 256); f(); g.restore(); };
    const hsl = (h: number, s: number, l: number) => `hsl(${h} ${s}% ${l}%)`;
    const needle = (len: number, h: number, l: number, droop: number) => cellBranch(len, h, l, droop);
    function cellBranch(len: number, h: number, l: number, droop: number) {
      // A bough seen from above, stem from left to right.
      const spray = (x: number, y: number, a: number, L: number, w: number) => { for (let k = 0; k < L; k += 2.2) { const px = x + Math.cos(a) * k, py = y + Math.sin(a) * k, nl = w * (1 - (k / L) * 0.55) * r.range(0.7, 1.15); for (const s of [-1, 1]) { g.strokeStyle = hsl(h + r.range(-9, 9), r.range(26, 42), l * r.range(0.62, 1.32)); g.lineWidth = r.range(1.5, 2.7); g.beginPath(); g.moveTo(px, py); const b = a + s * r.range(0.65, 1.15); g.lineTo(px + Math.cos(b) * nl, py + Math.sin(b) * nl + droop * nl); g.stroke(); } } };
      g.strokeStyle = hsl(24, 25, 17); g.lineWidth = 5; g.beginPath(); g.moveTo(0, 128); g.lineTo(230, 128); g.stroke();
      for (let k = 8; k < 214; k += 13) { const L = len * (1 - Math.abs(k - 92) / 240); for (const s of [-1, 1]) spray(k, 128, s * r.range(0.62, 0.86), L * r.range(0.8, 1.1), 15); } spray(60, 128, 0, 184, 18);
    }
    cell(CELL.pine, () => needle(112, 92, 21, 0)); cell(CELL.spruce, () => needle(100, 118, 16, 0.2));
    const cluster = (count: number, R: number, leaf: (s: number) => void, h: number, s: number, l: number, sp: number) => {
      for (let i = 0; i < 9; i++) { const a = r.range(0, 6.28); g.strokeStyle = hsl(28, 22, 15); g.lineWidth = 3; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * R * 0.8, 128 + Math.sin(a) * R * 0.8); g.stroke(); }
      for (let i = 0; i < count; i++) { const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * R, lit = 0.62 + 0.62 * (i / count); g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r.range(0, 6.28)); g.fillStyle = hsl(h + r.range(-sp, sp), s * r.range(0.8, 1.15), l * lit * r.range(0.85, 1.15)); leaf(r.range(0.75, 1.25)); g.restore(); }
    };
    const oval = (a: number, b: number) => (s: number) => { g.beginPath(); g.ellipse(0, 0, a * s, b * s, 0, 0, 7); g.fill(); };
    cell(CELL.oak, () => cluster(620, 114, oval(8.4, 4.8), 84, 40, 24, 13)); cell(CELL.birch, () => cluster(460, 112, oval(6.4, 4.2), 74, 48, 32, 12)); cell(CELL.bush, () => cluster(360, 112, oval(9.5, 4.6), 90, 34, 23, 14));
    cell(CELL.palm, () => { g.strokeStyle = hsl(70, 35, 28); g.lineWidth = 6; g.beginPath(); g.moveTo(0, 128); g.lineTo(252, 128); g.stroke(); for (let k = 6; k < 250; k += 3.6) { const L = 100 * Math.sin(Math.min(1, k / 60) * 1.4) * (1 - Math.max(0, k - 150) / 130); for (const s of [-1, 1]) { g.strokeStyle = hsl(r.range(74, 98), r.range(34, 48), r.range(19, 34)); g.lineWidth = r.range(2.6, 4.4); g.beginPath(); g.moveTo(k, 128); g.quadraticCurveTo(k + 14, 128 + s * L * 0.55, k + 34, 128 + s * L); g.stroke(); } } });
    cell(CELL.scrub, () => { for (let i = 0; i < 150; i++) { const a = r.range(-2.7, -0.44), L = r.range(60, 190); g.strokeStyle = hsl(r.range(34, 72), r.range(18, 34), r.range(28, 52)); g.lineWidth = r.range(1.4, 3); g.beginPath(); g.moveTo(128 + r.range(-20, 20), 250); g.quadraticCurveTo(128 + Math.cos(a) * L * 0.4, 250 + Math.sin(a) * L * 0.7, 128 + Math.cos(a) * L, 250 + Math.sin(a) * L); g.stroke(); } });
    cell(CELL.grass, () => { for (let i = 0; i < 95; i++) { const x = r.range(28, 228), L = r.range(70, 226), b = r.range(-46, 46); g.fillStyle = hsl(r.range(60, 88), r.range(30, 44), r.range(22, 42)); g.beginPath(); g.moveTo(x - 3.6, 255); g.quadraticCurveTo(x + b * 0.3 - 2, 255 - L * 0.6, x + b, 255 - L); g.quadraticCurveTo(x + b * 0.3 + 3.4, 255 - L * 0.55, x + 3.6, 255); g.fill(); } });
  }, { aniso });
  // Fill the clear parts with nearby colour so that mip levels do not darken the edges.
  const cv = t.image as HTMLCanvasElement, g = cv.getContext('2d')!, im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
  const avg: number[][] = [];
  for (let c = 0; c < 8; c++) { let R = 0, G = 0, B = 0, k = 0; const x0 = (c % 4) * n, y0 = Math.floor(c / 4) * n; for (let y = y0; y < y0 + n; y += 3) for (let x = x0; x < x0 + n; x += 3) { const o = (y * cv.width + x) * 4; if (d[o + 3]! > 200) { R += d[o]!; G += d[o + 1]!; B += d[o + 2]!; k++; } } avg.push([R / k, G / k, B / k]); }
  const out = new Uint8Array(d.length);
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const o = (y * cv.width + x) * 4, q = ((cv.height - 1 - y) * cv.width + x) * 4, a = d[o + 3]! / 255, m = avg[Math.floor(y / n) * 4 + Math.floor(x / n)]!; for (let k = 0; k < 3; k++) out[q + k] = d[o + k]! * a + m[k]! * (1 - a); out[q + 3] = d[o + 3]!; }
  const tex = new THREE.DataTexture(out, cv.width, cv.height, THREE.RGBAFormat); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = aniso; tex.needsUpdate = true;
  t.dispose();
  return tex;
}

/** leaf attribute: brightness, material (0 leaf, 1 bark, 2 pale bark, 3 cactus), sway, phase. */
class Plant {
  p: number[] = []; n: number[] = []; uv: number[] = []; leaf: number[] = []; idx: number[] = [];
  constructor(readonly r: Rng) {}
  vert(a: V, n: V, u: number, v: number, l: [number, number, number, number]) { this.p.push(...a); const k = Math.hypot(...n) || 1; this.n.push(n[0] / k, n[1] / k, n[2] / k); this.uv.push(u, v); this.leaf.push(...l); return this.p.length / 3 - 1; }
  /** Card from centre with half axes a and b. Normals fan out from `o` for soft shading. */
  card(cell: number, c: V, a: V, b: V, o: V, bright: number, sway: number, stem = false) {
    const u0 = (cell % 4) / 4, v1 = 1 - Math.floor(cell / 4) / 2, ph = this.r.next(), E = 0.002;
    const q: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const id = q.map(([s, t]) => { const p: V = [c[0] + a[0] * s + b[0] * t, c[1] + a[1] * s + b[1] * t, c[2] + a[2] * s + b[2] * t]; return this.vert(p, [p[0] - o[0], p[1] - o[1], p[2] - o[2]], u0 + E + (s * 0.5 + 0.5) * (0.25 - 2 * E), v1 - 0.5 + E + (t * 0.5 + 0.5) * (0.5 - 2 * E), [bright, 0, stem ? (s > 0 ? sway : 0.1 * sway) : sway, ph]); });
    this.idx.push(id[0]!, id[1]!, id[2]!, id[0]!, id[2]!, id[3]!);
  }
  tube(path: V[], r: (t: number) => number, sides: number, kind: number, sway = 0) {
    const base = this.p.length / 3;
    path.forEach((c, i) => { const t = i / (path.length - 1); for (let k = 0; k <= sides; k++) { const a = (k / sides) * 6.2832, d: V = [Math.cos(a), 0.1, Math.sin(a)]; const w = r(t); this.vert([c[0] + d[0] * w, c[1], c[2] + d[2] * w], d, k / sides, c[1] * 0.5, [0.75 + 0.25 * Math.min(1, c[1] / 2), kind, sway * t, 0]); } });
    for (let i = 0; i + 1 < path.length; i++) for (let k = 0; k < sides; k++) { const a = base + i * (sides + 1) + k, b = a + sides + 1; this.idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('leaf', new THREE.Float32BufferAttribute(this.leaf, 4)); g.setIndex(this.idx); return g; }
}

function conifer(seed: number, H: number, levels: number, per: number, base: number, tip: number, cell: number, droop: number, start: number) {
  const r = new Rng(seed), g = new Plant(r);
  g.tube([[0, -0.5, 0], [0, H * 0.5, 0], [0, H * 0.96, 0]], (t) => 0.27 * (1 - t) + 0.03, 6, 1, 0.1);
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1), y = H * (start + (0.97 - start) * t), L = (base + (tip - base) * Math.pow(t, 0.9)) * r.range(0.86, 1.1);
    for (let k = 0; k < per; k++) {
      const a = (k / per) * 6.283 + i * 2.4 + r.range(-0.3, 0.3), dn = -droop + 0.5 * t + r.range(-0.16, 0.12), c = Math.cos(a), s = Math.sin(a), l = L * r.range(0.8, 1.12), yy = y + r.range(-0.35, 0.35) * (1 - t * 0.6);
      const dir: V = [c * Math.cos(dn), Math.sin(dn), s * Math.cos(dn)], w = l * 0.44;
      // Two sheets per bough, folded like a roof, so that it has body from every side.
      for (const e of [-1, 1]) { const roll = e * r.range(0.45, 0.8), side: V = [-s * Math.cos(roll), Math.sin(roll), c * Math.cos(roll)]; g.card(cell, [dir[0] * l * 0.5, yy + dir[1] * l * 0.5 - 0.12 * w, dir[2] * l * 0.5], [dir[0] * l * 0.5, dir[1] * l * 0.5, dir[2] * l * 0.5], [side[0] * w, side[1] * w, side[2] * w], [0, y - l * 0.8, 0], 0.6 + 0.42 * t + e * 0.05, 0.036 * l, true); }
    }
  }
  g.card(cell, [0, H * 0.96, 0], [0, H * 0.06, 0], [H * 0.035, 0, 0], [0, H * 0.7, 0], 1.05, 0.06, true);
  return g.geometry();
}
function broad(seed: number, H: number, rx: number, ry: number, cy: number, n: number, size: number, cell: number, bark: number, limbs: number, tr: number) {
  const r = new Rng(seed), g = new Plant(r), o: V = [0, cy - ry * 0.35, 0];
  g.tube([[0, -0.4, 0], [0.08, cy * 0.45, 0.05], [0, cy, 0]], (t) => tr * (1 - t * 0.6), 7, bark, 0.02);
  for (let i = 0; i < limbs; i++) { const a = (i / limbs) * 6.283 + r.range(-0.3, 0.3), y = cy * r.range(0.42, 0.62); g.tube([[0, y, 0], [Math.cos(a) * rx * 0.35, y + ry * 0.35, Math.sin(a) * rx * 0.35], [Math.cos(a) * rx * 0.68, cy + ry * r.range(-0.1, 0.4), Math.sin(a) * rx * 0.68]], (t) => tr * 0.45 * (1 - t * 0.75), 5, bark, 0.05); }
  for (let i = 0; i < n; i++) {
    // Even spread over the crown, thinner below.
    const v = 1 - (2 * (i + 0.5)) / n, ph = i * 2.39996, q = Math.sqrt(1 - v * v), sh = r.range(0.62, 1.02), low = v < -0.45 ? 0.72 : 1;
    const d: V = [Math.cos(ph) * q, v, Math.sin(ph) * q], c: V = [d[0] * rx * sh * low, cy + d[1] * ry * sh, d[2] * rx * sh * low], s = size * r.range(0.8, 1.2);
    // Face mostly outward with a random lean.
    const nn: V = [d[0] + r.range(-0.6, 0.6), d[1] * 0.7 + 0.25 + r.range(-0.4, 0.4), d[2] + r.range(-0.6, 0.6)], up: V = Math.abs(nn[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let a: V = [up[1] * nn[2] - up[2] * nn[1], up[2] * nn[0] - up[0] * nn[2], up[0] * nn[1] - up[1] * nn[0]]; const al = Math.hypot(...a); a = [(a[0] / al) * s, (a[1] / al) * s, (a[2] / al) * s];
    let b: V = [nn[1] * a[2] - nn[2] * a[1], nn[2] * a[0] - nn[0] * a[2], nn[0] * a[1] - nn[1] * a[0]]; const bl = Math.hypot(...b); b = [(b[0] / bl) * s, (b[1] / bl) * s, (b[2] / bl) * s];
    g.card(cell, c, a, b, o, 0.58 + 0.34 * (v * 0.5 + 0.5) + 0.22 * sh, 0.09);
  }
  void H;
  return g.geometry();
}
function palm() {
  const r = new Rng(31), g = new Plant(r), H = 8.6, bend = 1.1;
  const path = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [bend * t * t, H * t - 0.3, 0] as V; }); g.tube(path, (t) => 0.27 - 0.1 * t + (t < 0.1 ? 0.08 : 0), 8, 2, 0.12);
  for (let i = 0; i < 13; i++) { const a = (i / 13) * 6.283 + r.range(-0.15, 0.15), L = r.range(2.9, 3.6), up = i % 2 ? 0.55 : 0.12; let p: V = [bend, H - 0.35, 0]; for (let k = 0; k < 3; k++) { const e = up - k * 0.52, c = Math.cos(a) * Math.cos(e), s = Math.sin(a) * Math.cos(e), l = L / 3, w = 0.72; const q: V = [p[0] + c * l, p[1] + Math.sin(e) * l, p[2] + s * l]; frond(g, p, q, a, w, k); p = q; } }
  return g.geometry();
}
function frond(g: Plant, p: V, q: V, a: number, w: number, k: number) {
  const u0 = 0 + (k / 3) * 0.25, u1 = u0 + 0.25 / 3, sx = -Math.sin(a) * w, sz = Math.cos(a) * w, sw = 0.05 + 0.1 * k;
  const v = [[p, -1, u0], [q, -1, u1], [q, 1, u1], [p, 1, u0]] as const, id = v.map(([c, s, u], i) => g.vert([c[0] + sx * s, c[1] - 0.18, c[2] + sz * s], [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], u, s < 0 ? 0.002 : 0.498, [0.95, 0, i === 1 || i === 2 ? sw + 0.1 : sw, a % 1])), m = [g.vert([p[0], p[1], p[2]], [0, 1, 0], u0, 0.25, [1.05, 0, sw, a % 1]), g.vert([q[0], q[1], q[2]], [0, 1, 0], u1, 0.25, [1.05, 0, sw + 0.1, a % 1])];
  g.idx.push(id[0]!, id[1]!, m[1]!, id[0]!, m[1]!, m[0]!, m[0]!, m[1]!, id[2]!, m[0]!, id[2]!, id[3]!);
}
function tuft(cell: number, n: number, w: number, h: number, seed: number) {
  const g = new Plant(new Rng(seed)); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI + g.r.range(-0.2, 0.2), k = g.r.range(0.8, 1.15); g.card(cell, [g.r.range(-0.15, 0.15) * w, h * 0.48 * k, g.r.range(-0.15, 0.15) * w], [Math.cos(a) * w * 0.5, 0, Math.sin(a) * w * 0.5], [0, h * 0.5 * k, 0], [0, -h, 0], 0.95, 0.04); } return g.geometry();
}
function cactus() {
  const g = new Plant(new Rng(3)); g.tube([[0, -0.3, 0], [0, 2.4, 0], [0, 4.3, 0], [0, 4.6, 0]], (t) => (t > 0.95 ? 0.08 : 0.3), 10, 3);
  g.tube([[0, 1.9, 0], [0.75, 1.95, 0], [0.95, 2.3, 0], [0.95, 3.5, 0], [0.95, 3.7, 0]], (t) => (t > 0.95 ? 0.05 : 0.2), 8, 3); g.tube([[0, 2.5, 0], [-0.62, 2.55, 0.1], [-0.82, 2.9, 0.12], [-0.82, 3.7, 0.12], [-0.82, 3.86, 0.12]], (t) => (t > 0.95 ? 0.05 : 0.18), 8, 3);
  return g.geometry();
}
function rock(seed: number, flat: number) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position!, r = new Rng(seed), pl = Array.from({ length: 11 }, () => { const a = r.range(0, 6.28), e = r.range(-0.5, 1.4); return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), r.range(0.62, 0.92)] as const; });
  // Cut by random planes, which leaves the flat faces of split stone.
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); for (const [a, b, c, d] of pl) { const k = x * a + y * b + z * c - d; if (k > 0) { x -= a * k; y -= b * k; z -= c * k; } } p.setXYZ(i, x * 1.3, y * flat, z * 1.15); }
  g.computeVertexNormals(); g.setIndex([...Array(p.count).keys()]);
  return g;
}

const SHAPE: Record<Exclude<TreeKind, 'rockA' | 'rockB'>, { make: () => THREE.BufferGeometry; h: number; half: number }> = {
  pine: { make: () => conifer(1, 13, 13, 5, 3.3, 0.8, CELL.pine, 0.2, 0.2), h: 13.6, half: 3.9 }, spruce: { make: () => conifer(2, 12, 16, 5, 2.6, 0.45, CELL.spruce, 0.5, 0.08), h: 12.6, half: 3.1 },
  oak: { make: () => broad(4, 9, 3.6, 2.9, 5.7, 50, 1.55, CELL.oak, 1, 5, 0.34), h: 10, half: 5 }, birch: { make: () => broad(5, 9, 2.1, 3.3, 5.6, 40, 1.12, CELL.birch, 2, 4, 0.17), h: 10, half: 3.4 },
  cypress: { make: () => broad(9, 9, 0.85, 4.3, 4.8, 90, 0.72, CELL.bush, 1, 0, 0.2), h: 10.2, half: 2 }, palm: { make: palm, h: 10.4, half: 4.6 },
  bush: { make: () => broad(6, 1.4, 1.05, 0.72, 0.62, 13, 0.78, CELL.bush, 1, 0, 0.05), h: 2.2, half: 1.9 }, scrub: { make: () => tuft(CELL.scrub, 5, 1.7, 1.1, 7), h: 1.4, half: 1.1 }, cactus: { make: cactus, h: 4.8, half: 1.3 },
};

const LEAF_FRAG = /* glsl */ `
  vec4 lf = texture2D( uLeaves, vUvL ); float al = vLeaf.y > 0.5 ? 1.0 : lf.a;
  float cut = 0.36; al = clamp( ( al - cut ) / max( fwidth( al ), 0.02 ) + 0.5, 0.0, 1.0 );`;

export interface Foliage { layers: Record<TreeKind, Layer[]>; grass: THREE.BufferGeometry; leaves: THREE.Texture; dispose(): void; }

/** Models, materials and far-away pictures of every plant. */
export function buildFoliage(renderer: THREE.WebGLRenderer, ground: TexArray, q: { texture: number; anisotropy: number; msaa: number; view: number }): Foliage {
  const leaves = leafAtlas(q.texture >= 512 ? 512 : 256, q.anisotropy), uL = { value: leaves }, a2c = q.msaa > 0;
  const LEAF_VD = 'varying vec4 vLeaf; varying vec2 vUvL; varying float vHue; varying vec3 vObjP;';
  const mat = fielded(hook(new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: a2c }), 'leaf', (s) => {
    s.uniforms.uLeaves = uL;
    inject(s, 'vertexShader', '#include <common>', LEAF_VD); inject(s, 'vertexShader', '#include <begin_vertex>', 'vLeaf = leaf; vUvL = uv; vObjP = position;'); inject(s, 'vertexShader', '#include <fog_vertex>', 'vHue = iRot.z;');
    inject(s, 'fragmentShader', '#include <common>', `${LEAF_VD} uniform sampler2D uLeaves;`);
    inject(s, 'fragmentShader', '#include <map_fragment>', `${LEAF_FRAG}
      vec3 lc = lf.rgb * vLeaf.x * mix( vec3( 0.82, 0.92, 0.82 ), vec3( 1.32, 1.12, 0.78 ), vHue );
      if ( vLeaf.y > 0.5 ) { float n = sin( vUvL.x * 40.0 + sin( vObjP.y * 7.0 ) * 2.0 ) * 0.5 + 0.5, m = sin( vObjP.y * 23.0 + sin( vUvL.x * 12.0 ) * 3.0 ); lc = vLeaf.y < 1.5 ? mix( vec3( 0.05, 0.034, 0.022 ), vec3( 0.13, 0.095, 0.065 ), n ) : vLeaf.y < 2.5 ? mix( vec3( 0.4, 0.38, 0.33 ), vec3( 0.09, 0.075, 0.06 ), smoothstep( 0.45, 0.8, m ) * 0.75 ) : mix( vec3( 0.05, 0.11, 0.045 ), vec3( 0.16, 0.24, 0.1 ), pow( abs( sin( vUvL.x * 31.4 ) ), 2.0 ) ); lc *= vLeaf.x; }
      diffuseColor = vec4( lc * mix( 1.0, 0.8, uWet ), al );`, 'replace');
    // Leaves are lit through as well as from the front.
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n#if NUM_DIR_LIGHTS > 0\nif ( vLeaf.y < 0.5 ) reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 1.1, 1.15, 0.5 ) * directionalLights[ 0 ].color * 0.075 * clamp( 0.5 + 0.5 * dot( directionalLights[ 0 ].direction, - normalize( vViewPosition ) ), 0.0, 1.0 );\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
  }), 'leaf', true);
  const depth = fielded(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), 'leafdepth', true);
  const own = depth.onBeforeCompile;
  depth.onBeforeCompile = (s, r) => { own.call(depth, s, r); s.uniforms.uLeaves = uL; inject(s, 'vertexShader', '#include <common>', 'varying vec2 vUvL; varying float vBark;'); inject(s, 'vertexShader', '#include <begin_vertex>', 'vUvL = uv; vBark = leaf.y;'); inject(s, 'fragmentShader', '#include <common>', 'uniform sampler2D uLeaves; varying vec2 vUvL; varying float vBark;'); inject(s, 'fragmentShader', '#include <alphatest_fragment>', 'if ( vBark < 0.5 && texture2D( uLeaves, vUvL ).a < 0.4 ) discard;'); };

  const kinds = Object.keys(SHAPE) as (keyof typeof SHAPE)[], geo = Object.fromEntries(kinds.map((k) => [k, SHAPE[k].make()])) as Record<keyof typeof SHAPE, THREE.BufferGeometry>;
  // Pictures of each plant for the far distance.
  const px = q.texture >= 512 ? 256 : 160, rt = new THREE.WebGLRenderTarget(px * 4, px * 3, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: q.anisotropy });
  const shot = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uLeaves: uL }, vertexShader: 'attribute vec4 leaf; varying vec4 vLeaf; varying vec2 vUvL; varying vec3 vObjP; varying vec3 vNo; void main() { vLeaf = leaf; vUvL = uv; vObjP = position; vNo = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `uniform sampler2D uLeaves; varying vec4 vLeaf; varying vec2 vUvL; varying vec3 vObjP; varying vec3 vNo; void main() { vec4 lf = texture2D( uLeaves, vUvL ); if ( vLeaf.y < 0.5 && lf.a < 0.36 ) discard; vec3 c = lf.rgb * vLeaf.x; if ( vLeaf.y > 0.5 ) c = vLeaf.y < 1.5 ? vec3( 0.08, 0.058, 0.04 ) : vLeaf.y < 2.5 ? vec3( 0.3, 0.28, 0.24 ) : vec3( 0.1, 0.17, 0.07 ); c *= 0.72 + 0.42 * clamp( vNo.y * 0.6 + 0.5, 0.0, 1.0 ); gl_FragColor = vec4( sqrt( c ), 1.0 ); }` });
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -30, 30), prev = renderer.getRenderTarget(), pc = renderer.getClearColor(new THREE.Color()), pa = renderer.getClearAlpha(), auto = renderer.autoClear;
  renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color().setRGB(0.3, 0.34, 0.2, THREE.LinearSRGBColorSpace), 0); renderer.clear(); renderer.autoClear = false;
  rt.scissorTest = true;
  kinds.forEach((k, i) => { const { h, half } = SHAPE[k], m = new THREE.Mesh(geo[k], shot); m.frustumCulled = false; sc.add(m); cam.left = -half; cam.right = half; cam.top = h; cam.bottom = -0.2; cam.updateProjectionMatrix(); cam.position.set(0, 0, 1); rt.viewport.set((i % 4) * px, Math.floor(i / 4) * px, px, px); rt.scissor.copy(rt.viewport); renderer.setRenderTarget(rt); renderer.render(sc, cam); sc.remove(m); });
  renderer.setRenderTarget(prev); renderer.setClearColor(pc, pa); renderer.autoClear = auto; shot.dispose();

  const quad = (i: number) => { const { h, half } = SHAPE[kinds[i]!], g = new THREE.BufferGeometry(), u = (i % 4) / 4, v = Math.floor(i / 4) / 3; g.setAttribute('position', new THREE.Float32BufferAttribute([-half, -0.2, 0, half, -0.2, 0, half, h, 0, -half, h, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([u + 0.002, v + 0.002, u + 0.248, v + 0.002, u + 0.248, v + 0.331, u + 0.002, v + 0.331], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const far = hook(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, alphaTest: 0.5, alphaToCoverage: a2c, side: THREE.DoubleSide }), 'impostor', (s) => {
    s.uniforms.uShot = { value: rt.texture };
    inject(s, 'vertexShader', '#include <common>', 'attribute vec4 iPos, iRot; varying vec2 vUvL; varying float vHue; varying vec2 vQ;');
    inject(s, 'vertexShader', '#include <beginnormal_vertex>', 'vec2 fc = cameraPosition.xz - iPos.xz; fc /= max( length( fc ), 0.01 ); objectNormal = normalize( vec3( fc.x * 0.55, 0.85, fc.y * 0.55 ) + vec3( fc.y, 0.0, - fc.x ) * sign( position.x ) * 0.55 );');
    inject(s, 'vertexShader', '#include <begin_vertex>', 'vUvL = uv; vHue = iRot.z; vQ = position.xy; float flip = iRot.x > 0.0 ? 1.0 : - 1.0; transformed = iPos.xyz + vec3( fc.y, 0.0, - fc.x ) * position.x * iPos.w * flip + vec3( 0.0, position.y * iPos.w, 0.0 );');
    inject(s, 'fragmentShader', '#include <common>', 'uniform sampler2D uShot; varying vec2 vUvL; varying float vHue; varying vec2 vQ;');
    inject(s, 'fragmentShader', '#include <map_fragment>', 'vec4 lf = texture2D( uShot, vUvL ); float al = clamp( ( lf.a - 0.4 ) / max( fwidth( lf.a ), 0.05 ) + 0.5, 0.0, 1.0 ); diffuseColor = vec4( lf.rgb * lf.rgb * mix( vec3( 0.82, 0.92, 0.82 ), vec3( 1.32, 1.12, 0.78 ), vHue ) * mix( 1.0, 0.8, uWet ), al );', 'replace');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
  });

  const stone = fielded(surfaceMaterial({}, ground, 'rock', /* glsl */ `
    vec3 an = abs( gN ); vec2 m = an.y > 0.6 ? vW.xz : an.x > an.z ? vW.zy : vW.xy; m /= 2.6; Lay a = layer( m, 3.0, dFdx( m ), dFdy( m ) ); float sand = smoothstep( 500.0, 800.0, vW.x ) * step( - 620.0, vW.z );
    diffuseColor.rgb = a.c * mix( vec3( 1.05 ), vec3( 1.55, 1.0, 0.68 ), sand ) * mix( 1.0, 0.62, uWet ) * ( 0.8 + 0.3 * gN.y ); gR = mix( a.r, 0.4, uWet ); gO = a.o; gN = normalize( gN + vec3( a.n.x, 0.0, a.n.y ) * 0.7 );`), 'rock');
  const stoneDepth = fielded(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'rockdepth');
  const RA = rock(5, 0.95), RB = rock(12, 0.7), NEAR = 95;
  const layers = {} as Record<TreeKind, Layer[]>;
  kinds.forEach((k, i) => { const small = k === 'bush' || k === 'scrub', near = small ? 70 : NEAR, end = small ? 260 : k === 'cactus' ? 420 : 1500; layers[k] = [{ geo: geo[k], mat, depth, from: 0, to: near, cast: true }, { geo: quad(i), mat: far, from: near - 6, to: end, cast: false }]; });
  layers.rockA = [{ geo: RA, mat: stone, depth: stoneDepth, from: 0, to: 420, cast: true }]; layers.rockB = [{ geo: RB, mat: stone, depth: stoneDepth, from: 0, to: 420, cast: true }];
  return { layers, leaves, grass: tuft(CELL.grass, 2, 0.95, 0.5, 4), dispose() { Object.values(geo).forEach((g) => g.dispose()); mat.dispose(); depth.dispose(); far.dispose(); stone.dispose(); stoneDepth.dispose(); rt.dispose(); leaves.dispose(); } };
}
