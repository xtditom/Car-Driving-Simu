import * as THREE from 'three';
import { G, withGlobals } from '../render/globals';

const VERT = `attribute vec2 mark; varying vec2 vUvS; varying vec2 vMark; varying vec3 vView;
void main() { vUvS = uv; vMark = mark; vec4 w = modelMatrix * vec4( position, 1.0 ); vView = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = `#include <common>
varying vec2 vUvS; varying vec2 vMark; varying vec3 vView;
void main() {
  float e = smoothstep( 0.0, 0.22, vUvS.x ) * smoothstep( 1.0, 0.78, vUvS.x );
  float rib = 0.78 + 0.22 * sin( vUvS.x * 31.0 ); float n = 0.82 + 0.18 * sin( vUvS.y * 9.0 + sin( vUvS.y * 2.3 ) * 3.0 );
  float d = length( vView );
  float a = vMark.x * e * rib * n * smoothstep( 260.0, 120.0, d );
  vec3 c = mix( vec3( 0.006 ), vec3( 0.05, 0.035, 0.022 ), vMark.y );
  gl_FragColor = vec4( applyFog( c * ( 0.25 + 0.75 * ( 1.0 - uNight ) ), vView ), a );
}`;

/** Rubber and ruts left on the ground. One ring buffer of strips for every wheel in the game. */
export class Skids {
  readonly mesh: THREE.Mesh;
  private head = 0;
  private geo = new THREE.BufferGeometry();
  private p: Float32Array; private m: Float32Array; private uv: Float32Array;
  private last = new Map<number, { x: number; y: number; z: number; nx: number; nz: number; a: number; v: number; i: number }>();
  private dirty: [number, number] | null = null;
  constructor(readonly max = 1800) {
    this.p = new Float32Array(max * 12); this.m = new Float32Array(max * 8); this.uv = new Float32Array(max * 8);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    const at = (n: string, a: Float32Array, k: number) => { const b = new THREE.BufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, b); };
    at('position', this.p, 3); at('mark', this.m, 2); at('uv', this.uv, 2);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.ShaderMaterial({ uniforms: { ...G }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
    mat.onBeforeCompile = (s) => withGlobals(s);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }

  /** Continue the strip of wheel `key`. alpha 0 ends it. kind 0 rubber, 1 dirt. */
  add(key: number, x: number, y: number, z: number, width: number, alpha: number, kind: number) {
    const l = this.last.get(key);
    if (alpha < 0.04) { if (l) this.last.delete(key); return; }
    if (!l) { this.last.set(key, { x, y, z, nx: 0, nz: 0, a: 0, v: 0, i: -1 }); return; }
    const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz);
    if (d < 0.22) return;
    if (d > 6) { this.last.delete(key); return; }
    const nx = (-dz / d) * width * 0.5, nz = (dx / d) * width * 0.5, i = this.head, h = 0.012;
    if (l.i < 0) { l.nx = nx; l.nz = nz; }
    this.head = (this.head + 1) % this.max;
    this.p.set([l.x + l.nx, l.y + h, l.z + l.nz, l.x - l.nx, l.y + h, l.z - l.nz, x + nx, y + h, z + nz, x - nx, y + h, z - nz], i * 12);
    this.m.set([l.a, kind, l.a, kind, alpha, kind, alpha, kind], i * 8);
    const v = l.v + d;
    this.uv.set([0, l.v, 1, l.v, 0, v, 1, v], i * 8);
    Object.assign(l, { x, y, z, nx, nz, a: alpha, v, i });
    this.dirty = this.dirty ? [Math.min(this.dirty[0], i), Math.max(this.dirty[1], i)] : [i, i];
  }

  flush() {
    if (!this.dirty) return;
    const [a, b] = this.dirty, n = b - a + 1;
    this.dirty = null;
    for (const [k, q] of [['position', 12], ['mark', 8], ['uv', 8]] as const) { const at = this.geo.attributes[k] as THREE.BufferAttribute; if (at.updateRanges.length > 40) at.clearUpdateRanges(), at.addUpdateRange(0, at.array.length); else at.addUpdateRange(a * q, n * q); at.needsUpdate = true; }
  }
  clear() { this.p.fill(0); this.last.clear(); for (const k of ['position']) { const at = this.geo.attributes[k] as THREE.BufferAttribute; at.clearUpdateRanges(); at.needsUpdate = true; } }
  dispose() { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
