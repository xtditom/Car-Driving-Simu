import * as THREE from 'three';
import { withGlobals, G } from '../render/globals';

/** Kinds share one draw call. sprite: 0 soft puff, 1 streak or grain. */
export interface Emit {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; size: number; grow: number; r: number; g: number; b: number; a: number;
  drag?: number; rise?: number; sprite?: number; glow?: number;
  /** Height of the ground below. */
  ground?: number;
}

const VERT = /* glsl */ `
attribute vec4 iPos; attribute vec4 iCol; attribute vec4 iMisc; attribute vec3 iVel;
varying vec2 vQ; varying vec4 vC; varying vec4 vM; varying vec3 vView; varying float vDepth, vUp;
void main() {
  vec4 mv = viewMatrix * vec4( iPos.xyz, 1.0 );
  vec2 q = position.xy;
  float c = cos( iMisc.x ), s = sin( iMisc.x );
  vec2 o = mat2( c, s, - s, c ) * q * iPos.w;
  if ( iMisc.y > 0.5 ) {
    // Streaks stretch along their motion on screen.
    vec3 v = mat3( viewMatrix ) * iVel; vec2 d = length( v.xy ) > 0.01 ? normalize( v.xy ) : vec2( 0.0, 1.0 );
    o = d * q.y * ( iPos.w + min( length( v.xy ) * 0.028, 0.7 ) ) + vec2( - d.y, d.x ) * q.x * iPos.w;
  }
  mv.xy += o;
  vQ = q * 2.0; vC = iCol; vM = iMisc; vDepth = - mv.z;
  vView = transpose( mat3( viewMatrix ) ) * mv.xyz;
  vUp = ( cameraPosition.y + vView.y - iMisc.w ) / max( iPos.w * 0.45, 0.05 );
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
#include <common>
uniform vec3 uLight, uAmb; uniform sampler2D tPuff;
varying vec2 vQ; varying vec4 vC; varying vec4 vM; varying vec3 vView; varying float vDepth, vUp;
void main() {
  float r = length( vQ ); if ( r > 1.0 ) discard;
  float a; vec3 c = vC.rgb;
  if ( vM.y > 0.5 ) a = smoothstep( 1.0, 0.2, r );
  else {
    vec4 t = texture2D( tPuff, vQ * 0.24 + 0.5 + vec2( vM.x * 0.13, vM.x * 0.07 ) );
    a = smoothstep( 1.0, 0.15, r + ( t.r - 0.5 ) * 0.9 );
    // Melt into the ground instead of being sliced by it.
    a *= smoothstep( 0.0, 1.0, vUp );
    c *= uAmb + uLight * ( 0.55 + 0.45 * clamp( vQ.y * 0.6 + ( t.g - 0.5 ) * 1.6, - 1.0, 1.0 ) );
  }
  if ( vM.z > 0.0 ) c = vC.rgb * vM.z;
  a *= vC.a * smoothstep( 0.2, 1.4, vDepth );
  gl_FragColor = vec4( c, a );
  gl_FragColor.rgb = applyFog( gl_FragColor.rgb, vView );
}`;

/** Fixed pool of billboards simulated on the processor. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private head = 0;
  private live = 0;
  private pos: Float32Array; private col: Float32Array; private misc: Float32Array; private vel: Float32Array;
  private st: Float32Array;
  private geo = new THREE.InstancedBufferGeometry();
  private u = { ...G, uLight: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.4, 0.4, 0.4) }, tPuff: { value: null as THREE.Texture | null } };
  constructor(readonly max: number, puff: THREE.Texture) {
    this.pos = new Float32Array(max * 4); this.col = new Float32Array(max * 4); this.misc = new Float32Array(max * 4); this.vel = new Float32Array(max * 3); this.st = new Float32Array(max * 8);
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position!);
    const at = (n: string, a: Float32Array, k: number) => { const b = new THREE.InstancedBufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, b); };
    at('iPos', this.pos, 4); at('iCol', this.col, 4); at('iMisc', this.misc, 4); at('iVel', this.vel, 3);
    this.u.tPuff.value = puff;
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => withGlobals(s);
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  emit(e: Emit) {
    const i = this.head; this.head = (this.head + 1) % this.max; this.n = Math.min(this.max, this.n + 1);
    this.pos.set([e.x, e.y, e.z, e.size], i * 4); this.col.set([e.r, e.g, e.b, 0], i * 4); this.vel.set([e.vx, e.vy, e.vz], i * 3);
    this.misc.set([Math.random() * 6.28, e.sprite ?? 0, e.glow ?? 0, e.ground ?? e.y - 0.3], i * 4);
    this.st.set([e.life, e.life, e.grow, e.a, e.drag ?? 1.5, e.rise ?? 0, e.size, (Math.random() - 0.5) * 1.2], i * 8);
  }

  setLight(sun: THREE.Color, k: number, amb: THREE.Color, ak: number) { this.u.uLight.value.copy(sun).multiplyScalar(k); this.u.uAmb.value.copy(amb).multiplyScalar(ak); }

  update(dt: number) {
    const { pos, col, vel, st, misc } = this;
    let live = 0;
    for (let i = 0; i < this.n; i++) {
      const s = i * 8;
      if (st[s]! <= 0) { if (col[i * 4 + 3] !== 0) { col[i * 4 + 3] = 0; pos[i * 4 + 3] = 0; } continue; }
      live++;
      const life = (st[s]! -= dt), k = Math.max(0, life / st[s + 1]!), d = Math.exp(-st[s + 4]! * dt), v = i * 3, p = i * 4;
      vel[v]! *= d; vel[v + 2]! *= d; vel[v + 1] = vel[v + 1]! * d + st[s + 5]! * dt;
      pos[p]! += vel[v]! * dt; pos[p + 1]! += vel[v + 1]! * dt; pos[p + 2]! += vel[v + 2]! * dt;
      pos[p + 3] = st[s + 6]! + st[s + 2]! * (1 - k) * st[s + 1]!;
      misc[p]! += st[s + 7]! * dt;
      col[p + 3] = st[s + 3]! * Math.min(1, (1 - k) * 9) * k * (misc[p + 1]! > 0.5 ? 1 : k * 0.4 + 0.6);
    }
    this.live = live;
    this.geo.instanceCount = this.n;
    this.mesh.visible = live > 0;
    if (live) for (const a of ['iPos', 'iCol', 'iMisc', 'iVel']) (this.geo.attributes[a] as THREE.BufferAttribute).needsUpdate = true;
  }
  get count() { return this.live; }
  clear() { this.st.fill(0); }
  dispose() { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
