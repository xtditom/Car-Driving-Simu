import * as THREE from 'three';
import { inject, withGlobals } from './globals';

/** Shader part shared by everything drawn from a Field: place, turn, scale and sway one instance. */
export const FIELD_DECL = /* glsl */ `attribute vec4 iPos; attribute vec4 iRot; uniform float uFieldTime;
vec3 fieldDir( vec3 v ) { return vec3( v.x * iRot.x + v.z * iRot.y, v.y, - v.x * iRot.y + v.z * iRot.x ); }`;
export const fieldTime = { value: 0 };

/** Turns any material into one that reads Field instances. Runs after the material's own hook. */
export function fielded<M extends THREE.Material>(m: M, key: string, sway = false, spin = ''): M {
  const own = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    own.call(m, s, r);
    s.uniforms.uFieldTime = fieldTime;
    inject(s, 'vertexShader', '#include <common>', FIELD_DECL + (sway ? '\nattribute vec4 leaf;' : ''));
    if (s.vertexShader.includes('#include <beginnormal_vertex>')) inject(s, 'vertexShader', '#include <beginnormal_vertex>', 'objectNormal = fieldDir( objectNormal );');
    inject(s, 'vertexShader', '#include <begin_vertex>', `
      ${spin}
      transformed = fieldDir( transformed ) * iPos.w + iPos.xyz;
      ${sway ? `{ float g = uFieldTime * 1.3 + iPos.x * 0.05 + iPos.z * 0.07; float w = leaf.z * iPos.w; transformed.x += ( sin( g ) * 0.6 + sin( g * 2.7 + leaf.w * 6.0 ) * 0.4 ) * w; transformed.z += cos( g * 0.8 + leaf.w * 4.0 ) * 0.5 * w; transformed.y += sin( g * 3.1 + leaf.w * 9.0 ) * 0.25 * w; }` : ''}
    `);
  };
  const base = m.customProgramCacheKey.call(m);
  m.customProgramCacheKey = () => `${base}|field|${key}`;
  return m;
}

export interface Item { x: number; y: number; z: number; s: number; yaw: number; tint: number; data: number; /** Hidden while knocked over. */ off?: boolean; }

export interface Layer { geo: THREE.BufferGeometry; mat: THREE.Material; depth?: THREE.Material; from: number; to: number; cast: boolean; receive?: boolean; order?: number; }

const SIZE = 64;
interface Kind { cells: Map<number, Item[]>; layers: { l: Layer; mesh: THREE.Mesh; g: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; n: number; cap: number }[]; reach: number; }

/** Many copies of a few models. Only what lies near the camera and roughly in view is sent to the card. */
export class Field {
  readonly group = new THREE.Group();
  private kinds: Kind[] = [];
  private at = new THREE.Vector3(1e9, 0, 0);
  private dir = new THREE.Vector3();
  private turn = 0;
  dirty = true;

  /** Share of items kept, 0..1. */
  add(items: readonly Item[], layers: Layer[], share = 1) {
    const cells = new Map<number, Item[]>();
    let kept = 0;
    items.forEach((it, i) => { if (share < 1 && ((i * 0.618034) % 1) > share) return; kept++; const k = this.key(Math.floor(it.x / SIZE), Math.floor(it.z / SIZE)); const c = cells.get(k); if (c) c.push(it); else cells.set(k, [it]); });
    if (!kept) return;
    const kind: Kind = { cells, layers: [], reach: Math.max(...layers.map((l) => l.to)) };
    for (const l of layers) {
      const g = new THREE.InstancedBufferGeometry(), cap = 64;
      g.index = l.geo.index; for (const [k, a] of Object.entries(l.geo.attributes)) g.setAttribute(k, a);
      const mesh = new THREE.Mesh(g, l.mat);
      mesh.frustumCulled = false; mesh.castShadow = l.cast; mesh.receiveShadow = l.receive ?? true; mesh.matrixAutoUpdate = false; mesh.renderOrder = l.order ?? 0;
      if (l.depth) mesh.customDepthMaterial = l.depth;
      this.group.add(mesh);
      const q = { l, mesh, g, a: null as unknown as THREE.InstancedBufferAttribute, b: null as unknown as THREE.InstancedBufferAttribute, n: 0, cap };
      this.grow(q, cap); kind.layers.push(q);
    }
    this.kinds.push(kind);
  }
  private grow(q: Kind['layers'][number], cap: number) {
    const a = new Float32Array(cap * 4), b = new Float32Array(cap * 4);
    if (q.a) { a.set(q.a.array as Float32Array); b.set(q.b.array as Float32Array); q.g.dispose(); }
    q.a = new THREE.InstancedBufferAttribute(a, 4); q.b = new THREE.InstancedBufferAttribute(b, 4); q.a.setUsage(THREE.DynamicDrawUsage); q.b.setUsage(THREE.DynamicDrawUsage);
    q.g.setAttribute('iPos', q.a); q.g.setAttribute('iRot', q.b); q.cap = cap;
  }
  private key(a: number, b: number) { return (a + 512) * 1024 + b + 512; }

  /** `view` scales all distances. Kinds refresh in turn so that no single frame pays for all of them. */
  update(cam: THREE.Camera, view: number, force = false) {
    const p = cam.position, d = cam.getWorldDirection(new THREE.Vector3());
    if (!force && !this.dirty && this.turn === 0 && p.distanceToSquared(this.at) < 36 && d.dot(this.dir) > 0.985) return;
    if (this.turn === 0 || force) { this.at.copy(p); this.dir.copy(d); this.dirty = false; this.turn = 0; }
    const per = force || p.distanceToSquared(this.at) > 900 ? this.kinds.length : Math.ceil(this.kinds.length / 3);
    for (let i = 0; i < per && this.turn < this.kinds.length; i++) this.fill(this.kinds[this.turn++]!, view);
    if (this.turn >= this.kinds.length) this.turn = 0;
  }

  private fill(k: Kind, view: number) {
    const cx = this.at.x, cz = this.at.z, R = k.reach * view, n = Math.ceil(R / SIZE), gx = Math.floor(cx / SIZE), gz = Math.floor(cz / SIZE), dl = Math.hypot(this.dir.x, this.dir.z) || 1, dx = this.dir.x / dl, dz = this.dir.z / dl, steep = Math.abs(this.dir.y) > 0.75;
    for (const q of k.layers) q.n = 0;
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      const list = k.cells.get(this.key(gx + a, gz + b)); if (!list) continue;
      const mx = (gx + a + 0.5) * SIZE - cx, mz = (gz + b + 0.5) * SIZE - cz, md = Math.hypot(mx, mz);
      if (md > R + SIZE) continue;
      if (md > 120 && !steep && (mx * dx + mz * dz) / md < 0.12) continue;
      for (const it of list) {
        if (it.off) continue;
        const e = Math.hypot(it.x - cx, it.z - cz);
        for (const q of k.layers) {
          if (e < q.l.from * view || e > q.l.to * view) continue;
          if (q.n >= q.cap) this.grow(q, q.cap * 2);
          const o = q.n++ * 4, A = q.a.array as Float32Array, B = q.b.array as Float32Array;
          A[o] = it.x; A[o + 1] = it.y; A[o + 2] = it.z; A[o + 3] = it.s; B[o] = Math.cos(it.yaw); B[o + 1] = Math.sin(it.yaw); B[o + 2] = it.tint; B[o + 3] = it.data;
        }
      }
    }
    for (const q of k.layers) { q.g.instanceCount = q.n; q.mesh.visible = q.n > 0; q.a.clearUpdateRanges(); q.b.clearUpdateRanges(); if (q.n) { q.a.addUpdateRange(0, q.n * 4); q.b.addUpdateRange(0, q.n * 4); q.a.needsUpdate = q.b.needsUpdate = true; } }
  }
  get instances() { return this.kinds.reduce((s, k) => s + k.layers.reduce((t, q) => t + q.n, 0), 0); }
  dispose() { for (const k of this.kinds) for (const q of k.layers) q.g.dispose(); this.group.clear(); }
}
export { withGlobals };
