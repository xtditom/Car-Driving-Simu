import * as THREE from 'three';
import { fbm } from '../core/noise';
import type { Quality } from '../data/quality';
import { G, withGlobals } from '../render/globals';
import type { Stage } from '../render/stage';
import { Particles } from './particles';
import { Skids } from './skids';

/** Two tileable noise fields for smoke shape and shading. */
function puffTexture() {
  const n = 128, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; d[i] = 255 * Math.min(1, Math.max(0, fbm((x / n) * 5, (y / n) * 5, 5, 5, 0.5, 5) * 0.5 + 0.5)); d[i + 1] = 255 * Math.min(1, Math.max(0, fbm((x / n) * 3, (y / n) * 3, 4, 41, 0.5, 3) * 0.5 + 0.5)); d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Soft dark patch under a car, where the sky cannot reach. */
export class GroundShade {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0); private n = new THREE.Vector3();
  private i = 0;
  constructor(max = 48) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16,
      vertexShader: 'varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying vec2 vQ; void main() { vec2 d = max( abs( vQ ) - vec2( 0.5, 0.66 ), 0.0 ) / vec2( 0.5, 0.34 ); float a = 1.0 - smoothstep( 0.0, 1.0, length( d ) ); gl_FragColor = vec4( 0.0, 0.0, 0.0, a * a * 0.72 ); }',
    });
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  begin() { this.i = 0; }
  put(x: number, y: number, z: number, nx: number, ny: number, nz: number, heading: number, w: number, l: number, lift: number) {
    if (this.i >= this.mesh.instanceMatrix.count) return;
    this.n.set(nx, ny, nz);
    this.q.setFromUnitVectors(this.up, this.n).multiply(new THREE.Quaternion().setFromAxisAngle(this.up, heading));
    const k = Math.max(0.001, 1 - lift * 0.7);
    this.m.compose(this.p.set(x, y + 0.02, z), this.q, this.s.set(w * 1.45 * k, 1, l * 1.22 * k));
    this.mesh.setMatrixAt(this.i++, this.m);
  }
  end() { this.mesh.count = this.i; this.mesh.instanceMatrix.needsUpdate = true; }
}

/** Additive flares for lamps seen from outside. */
export class Glows {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array; private col: Float32Array; private geo = new THREE.InstancedBufferGeometry(); private n = 0;
  constructor(readonly max = 420) {
    this.pos = new Float32Array(max * 4); this.col = new Float32Array(max * 4);
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position!);
    for (const [k, a] of [['iPos', this.pos], ['iCol', this.col]] as const) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, b); }
    const m = new THREE.ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 iPos, iCol; varying vec2 vQ; varying vec4 vC; varying vec3 vView; void main() { vec4 mv = viewMatrix * vec4( iPos.xyz, 1.0 ); float d = - mv.z; mv.xy += position.xy * iPos.w * ( 1.0 + d * 0.012 ); mv.z += 0.35; vQ = position.xy * 2.0; vC = iCol; vView = transpose( mat3( viewMatrix ) ) * mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `#include <common>\nvarying vec2 vQ; varying vec4 vC; varying vec3 vView; void main() { float r = length( vQ ); if ( r > 1.0 ) discard; float k = pow( 1.0 - r, 3.0 ) + 0.18 * ( 1.0 - r ) * exp( - 30.0 * vQ.y * vQ.y ); float d = length( vView ); gl_FragColor = vec4( vC.rgb * k * vC.a * exp( - d * uFogParams.x * 2.2 ) * smoothstep( 1.0, 3.0, d ), 1.0 ); }`,
    });
    m.onBeforeCompile = (s) => withGlobals(s);
    this.mesh = new THREE.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 22;
  }
  begin() { this.n = 0; }
  put(x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number) { if (this.n >= this.max || a < 0.01) return; const i = this.n++ * 4; this.pos[i] = x; this.pos[i + 1] = y; this.pos[i + 2] = z; this.pos[i + 3] = size; this.col[i] = r; this.col[i + 1] = g; this.col[i + 2] = b; this.col[i + 3] = a; }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const k of ['iPos', 'iCol']) (this.geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true; }
}

/** Falling rain in a box that travels with the camera. */
export class Rain {
  readonly mesh: THREE.Mesh;
  private u = { ...G, uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uAmt: { value: 0 } };
  constructor(n: number) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), a = new Float32Array(n * 4);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.index = q.index; g.setAttribute('position', q.attributes.position!); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `uniform vec3 uCam, uVel; uniform float uTime, uAmt; attribute vec4 iSeed; varying float vA; varying vec2 vQ;
        void main() { vec3 box = vec3( 34.0, 18.0, 34.0 ); vec3 fall = vec3( 1.6, - 15.0 - iSeed.w * 4.0, 0.8 ); vec3 p = iSeed.xyz * box + fall * uTime; p = uCam + mod( p - uCam, box ) - box * 0.5;
          vec3 rel = fall - uVel; vec4 mv = viewMatrix * vec4( p, 1.0 ); vec3 rv = mat3( viewMatrix ) * rel; vec2 d = normalize( rv.xy - mv.xy * rv.z / min( mv.z, - 0.5 ) + 1e-4 ); float len = 0.022 * length( rel );
          vec3 tip = mv.xyz + normalize( rv ) * len * ( position.y ); tip.xy += vec2( - d.y, d.x ) * position.x * 0.016 * ( 1.0 - mv.z * 0.11 ); vQ = position.xy * 2.0; vA = step( iSeed.w, uAmt ) * smoothstep( 0.6, 2.5, - mv.z ) * smoothstep( 18.0, 8.0, - mv.z ); gl_Position = projectionMatrix * vec4( tip, 1.0 ); }`,
      fragmentShader: `#include <common>\nvarying float vA; varying vec2 vQ; void main() { if ( vA < 0.01 ) discard; float a = vA * ( 1.0 - abs( vQ.x ) ) * smoothstep( 1.0, 0.3, abs( vQ.y ) ); gl_FragColor = vec4( uFogColor * 2.1 + 0.05 + uHeadColor * 0.002, a * 0.5 ); }`,
    });
    m.onBeforeCompile = (s) => withGlobals(s);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 21;
  }
  update(cam: THREE.Vector3, vel: { x: number; y: number; z: number }, amount: number) { this.u.uCam.value.copy(cam); this.u.uVel.value.set(vel.x, vel.y, vel.z); this.u.uAmt.value = amount; this.mesh.visible = amount > 0.02; }
}

/** Everything short-lived that is drawn on top of the world. */
export class Fx {
  readonly smoke: Particles;
  readonly grit: Particles;
  readonly skids: Skids;
  readonly shade = new GroundShade();
  readonly glows = new Glows();
  readonly rain: Rain;
  density: number;
  constructor(scene: THREE.Scene, q: Quality) {
    const t = puffTexture();
    this.density = q.particles;
    this.smoke = new Particles(Math.round(520 * q.particles) + 80, t);
    this.grit = new Particles(Math.round(420 * q.particles) + 60, t);
    this.skids = new Skids(Math.round(1300 * q.particles) + 500);
    this.rain = new Rain(Math.round(2600 * q.particles) + 500);
    scene.add(this.smoke.mesh, this.grit.mesh, this.skids.mesh, this.shade.mesh, this.glows.mesh, this.rain.mesh);
  }
  update(dt: number, stage: Stage) {
    const s = stage.sky;
    this.smoke.setLight(s.sunColor, s.sunIntensity * 0.26, G.uFogColor.value, 0.75 * s.envIntensity + 0.1);
    this.grit.setLight(s.sunColor, s.sunIntensity * 0.3, G.uFogColor.value, 0.8);
    this.smoke.update(dt); this.grit.update(dt); this.skids.flush();
  }
  dispose() {
    this.smoke.dispose(); this.grit.dispose(); this.skids.dispose();
    for (const m of [this.smoke.mesh, this.grit.mesh, this.skids.mesh, this.shade.mesh, this.glows.mesh, this.rain.mesh]) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  }
}
