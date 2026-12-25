import * as THREE from 'three';
import { cellUv } from '../data/signs';
import { idx, sampleS, type Route } from '../game/route';

interface Board { x: number; y: number; ground: number; z: number; yaw: number; r: number; v: THREE.Vector3 | null; spin: number; roll: number; }

/** Gates, feather flags and closed-road boards of an event. Only a picture, but the boards fly when hit. */
export class RouteMarks {
  readonly group = new THREE.Group();
  private boards: Board[] = [];
  private inst: THREE.InstancedMesh | null = null;
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);

  constructor(r: Route, atlas: THREE.Texture, o: { /** False where a gantry already stands over the line. */ gate: boolean; start: number; finish: number; trap?: number; checks: number[] }) {
    const mat = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0.12 });
    this.mats.push(mat);
    const solid = new Quads();
    const gate = (s: number, cell: 'start' | 'finish') => {
      const i = sampleS(r, s), w = r.hw[i]! + 1.1, x = r.x[i]!, y = r.y[i]!, z = r.z[i]!, tx = r.tx[i]!, tz = r.tz[i]!, P = (u: number, h: number, f: number): V3 => [x - tz * u + tx * f, y + h, z + tx * u + tz * f];
      const c: V3 = cell === 'start' ? [0.06, 0.3, 0.29] : [0.09, 0.1, 0.11], H = 5.5, D = 0.24;
      for (const k of [-1, 1]) solid.box(P, k * w - D, k * w + D, -0.4, H + 1.1, -D, D, c, 'white');
      solid.box(P, -w, w, H, H + 1.15, -D * 0.8, D * 0.8, c, 'white');
      const b = Math.min(w * 0.86, 5.1);
      for (const f of [-1, 1]) solid.quad(P(-f * b, H + 0.02, -f * 0.21), P(f * b, H + 0.02, -f * 0.21), P(f * b, H + 1.13, -f * 0.21), P(-f * b, H + 1.13, -f * 0.21), [1, 1, 1], cell === 'start' ? 'go' : cell);
      if (cell === 'finish') for (const k of [-1, 1]) for (const f of [-1, 1]) solid.quad(P(k * w - f * 0.25, 0.4, -f * 0.26), P(k * w + f * 0.25, 0.4, -f * 0.26), P(k * w + f * 0.25, 5, -f * 0.26), P(k * w - f * 0.25, 5, -f * 0.26), [1, 1, 1], 'checker');
    };
    if (r.loop) { if (o.gate) gate(0, 'finish'); } else { gate(o.start, 'start'); if (o.trap === undefined) gate(o.finish, 'finish'); }
    if (o.trap !== undefined) {
      // Camera post on both sides with a yellow box, and a painted beam over the road.
      const i = sampleS(r, o.trap), w = r.hw[i]! + 1.2, x = r.x[i]!, y = r.y[i]!, z = r.z[i]!, tx = r.tx[i]!, tz = r.tz[i]!, P = (u: number, h: number, f: number): V3 => [x - tz * u + tx * f, y + h, z + tx * u + tz * f];
      for (const k of [-1, 1]) { solid.box(P, k * w - 0.09, k * w + 0.09, -0.4, 3, -0.09, 0.09, [0.35, 0.37, 0.38], 'white'); solid.box(P, k * w - 0.42, k * w + 0.42, 3, 3.9, -0.3, 0.3, [0.95, 0.66, 0], 'white'); solid.box(P, k * w - 0.24, k * w + 0.24, 3.2, 3.7, -0.34, -0.29, [0.03, 0.03, 0.04], 'white'); }
      solid.box(P, -w, w, 5.2, 5.5, -0.12, 0.12, [0.95, 0.66, 0], 'white'); for (const k of [-1, 1]) solid.box(P, k * w - 0.1, k * w + 0.1, 3.9, 5.5, -0.1, 0.1, [0.35, 0.37, 0.38], 'white');
    }
    // Feather flags in pairs at the checkpoints.
    for (const s of o.checks) {
      const i = sampleS(r, s), w = r.hw[i]! + 1.4, x = r.x[i]!, y = r.y[i]!, z = r.z[i]!, tx = r.tx[i]!, tz = r.tz[i]!, P = (u: number, h: number, f: number): V3 => [x - tz * u + tx * f, y + h, z + tx * u + tz * f];
      for (const k of [-1, 1]) {
        solid.box(P, k * w - 0.035, k * w + 0.035, -0.5, 4.3, -0.035, 0.035, [0.75, 0.76, 0.76], 'white');
        const prof = [[0.7, 0], [0.62, 0.62], [2.2, 0.78], [3.6, 0.62], [4.25, 0.12]] as const;
        for (let j = 0; j + 1 < prof.length; j++) { const [h0, w0] = prof[j]!, [h1, w1] = prof[j + 1]!; solid.quad(P(k * w, h0, 0), P(k * (w + w0), h0 === 0.62 ? 0.7 : h0, 0), P(k * (w + w1), h1 === 0.62 ? 0.7 : h1, 0), P(k * w, h1, 0), j === 2 ? [0.95, 0.94, 0.9] : [0.97, 0.7, 0], 'white'); }
      }
    }
    const geo = solid.build(); this.geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; this.group.add(mesh);

    // Chevron boards across the road that the route does not follow, and round tight bends.
    for (const j of r.joints) {
      const n = Math.ceil((j.hw * 2) / 2.3), d = j.hw + 5;
      for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * 2.3; this.boards.push({ x: j.x + j.tx * d - j.tz * u, y: j.y, ground: j.y, z: j.z + j.tz * d + j.tx * u, yaw: Math.atan2(-j.tx, -j.tz), r: j.side, v: null, spin: 0, roll: 0 }); }
    }
    for (let i = 6; i < r.n - 6; i++) {
      // Local maximum of a tight bend.
      const k = Math.abs(r.k[i]!); if (k < 1 / 42) continue;
      let top = true; for (let q = -12; q <= 12; q++) if (Math.abs(r.k[idx(r, i + q)]!) > k || (Math.abs(r.k[idx(r, i + q)]!) === k && q < 0)) top = false;
      if (!top || r.joints.some((q) => Math.hypot(q.x - r.x[i]!, q.z - r.z[i]!) < 34)) continue;
      const side = r.k[i]! > 0 ? 1 : -1;
      for (let q = -2; q <= 2; q++) { const a = idx(r, i + q * 2), w = -side * (r.hw[a]! + 2), b = idx(r, a - 8); this.boards.push({ x: r.x[a]! - r.tz[a]! * w, y: r.y[a]!, ground: r.y[a]!, z: r.z[a]! + r.tx[a]! * w, yaw: Math.atan2(-r.tx[b]!, -r.tz[b]!), r: side, v: null, spin: 0, roll: 0 }); }
    }
    if (this.boards.length) {
      const g = new Quads(), id = (u: number, h: number, f: number): V3 => [u, h, f];
      // One mesh carries both directions; the instance matrix flips it. Front is +z.
      g.box(id, -1.05, 1.05, 0.5, 1.5, -0.04, 0.03, [0.09, 0.1, 0.11], 'white'); for (const k of [-0.8, 0.8]) g.box(id, k - 0.05, k + 0.05, 0, 0.5, -0.25, 0.25, [0.5, 0.5, 0.5], 'white');
      g.quad([-0.5, 0.52, 0.04], [0.5, 0.52, 0.04], [0.5, 1.48, 0.04], [-0.5, 1.48, 0.04], [1, 0.8, 0.1], 'chevR');
      g.quad([-1.03, 0.52, 0.041], [-0.52, 0.52, 0.041], [-0.52, 1.48, 0.041], [-1.03, 1.48, 0.041], [0.88, 0.25, 0.18], 'white'); g.quad([0.52, 0.52, 0.041], [1.03, 0.52, 0.041], [1.03, 1.48, 0.041], [0.52, 1.48, 0.041], [0.88, 0.25, 0.18], 'white');
      const bg = g.build(); this.geos.push(bg);
      this.inst = new THREE.InstancedMesh(bg, mat, this.boards.length); this.inst.castShadow = true; this.inst.frustumCulled = false; this.group.add(this.inst);
      this.write();
    }
  }

  private write() {
    if (!this.inst) return;
    this.boards.forEach((b, i) => { this.q.setFromEuler(this.e.set(b.roll * 0.7, b.yaw + b.spin, b.roll, 'YXZ')); this.one.set(b.r, 1, 1); this.m.compose(this.p.set(b.x, b.y, b.z), this.q, this.one); this.inst!.setMatrixAt(i, this.m); });
    this.inst.instanceMatrix.needsUpdate = true;
  }

  /** Knocks boards over. Returns the number hit this frame. */
  update(dt: number, cars: readonly { x: number; z: number; vx: number; vz: number }[]): number {
    let hits = 0, moved = false;
    for (const b of this.boards) {
      if (!b.v) for (const c of cars) { const dx = b.x - c.x, dz = b.z - c.z; if (dx * dx + dz * dz < 5) { const s = Math.hypot(c.vx, c.vz); if (s < 1) continue; b.v = new THREE.Vector3(c.vx * 0.9 + dx * 2, 2.5 + s * 0.12, c.vz * 0.9 + dz * 2); hits++; } }
      if (b.v && (b.v.lengthSq() > 0.02)) {
        b.x += b.v.x * dt; b.y += b.v.y * dt; b.z += b.v.z * dt; b.v.y -= 9.81 * dt; b.spin += b.v.length() * dt * 0.8; b.roll += b.v.length() * dt * 0.6; moved = true;
        if (b.y < b.ground) { b.y = b.ground; b.v.y = Math.abs(b.v.y) * 0.3; b.v.x *= 0.6; b.v.z *= 0.6; if (b.v.length() < 0.8) { b.v.set(0, 0, 0); b.roll = Math.PI / 2; } }
      }
    }
    if (moved) this.write();
    return hits;
  }
  dispose() { this.group.removeFromParent(); this.inst?.dispose(); this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); }
}
type V3 = readonly [number, number, number];
/** Small quad builder with atlas cells and vertex colours. */
class Quads {
  private p: number[] = []; private n: number[] = []; private u: number[] = []; private c: number[] = []; private i: number[] = [];
  quad(a: V3, b: V3, c: V3, d: V3, col: V3, cell: string) {
    const o = this.p.length / 3, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!], l = Math.hypot(...n) || 1, [u0, v0, u1, v1] = cellUv(cell);
    this.p.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) { this.n.push(n[0]! / l, n[1]! / l, n[2]! / l); this.c.push(...col); }
    this.u.push(u0, v0, u1, v0, u1, v1, u0, v1); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  box(P: (u: number, h: number, f: number) => V3, u0: number, u1: number, h0: number, h1: number, f0: number, f1: number, col: V3, cell: string) {
    const q = (a: V3, b: V3, c: V3, d: V3) => this.quad(a, b, c, d, col, cell);
    q(P(u0, h0, f0), P(u1, h0, f0), P(u1, h1, f0), P(u0, h1, f0)); q(P(u1, h0, f1), P(u0, h0, f1), P(u0, h1, f1), P(u1, h1, f1));
    q(P(u1, h0, f0), P(u1, h0, f1), P(u1, h1, f1), P(u1, h1, f0)); q(P(u0, h0, f1), P(u0, h0, f0), P(u0, h1, f0), P(u0, h1, f1)); q(P(u0, h1, f0), P(u1, h1, f0), P(u1, h1, f1), P(u0, h1, f1)); q(P(u0, h0, f1), P(u1, h0, f1), P(u1, h0, f0), P(u0, h0, f0));
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
}
