import * as THREE from 'three';
import type { Quality } from '../data/quality';
import { G } from './globals';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 s( vec2 o ) { vec3 c = texture2D( tSrc, vUv + o * uTexel ).rgb; return min( c, vec3( 60.0 ) ); }
void main() {
  vec3 a = s( vec2( - 1.0, - 1.0 ) ), b = s( vec2( 1.0, - 1.0 ) ), c = s( vec2( - 1.0, 1.0 ) ), d = s( vec2( 1.0, 1.0 ) ), e = s( vec2( 0.0 ) );
  vec3 col;
  if ( uFirst > 0.5 ) {
    // Weighted by brightness so that single hot pixels do not flicker.
    vec4 w = 1.0 / ( 1.0 + vec4( max( a.r, max( a.g, a.b ) ), max( b.r, max( b.g, b.b ) ), max( c.r, max( c.g, c.b ) ), max( d.r, max( d.g, d.b ) ) ) );
    col = ( a * w.x + b * w.y + c * w.z + d * w.w ) / dot( w, vec4( 1.0 ) );
    float l = max( col.r, max( col.g, col.b ) );
    col *= smoothstep( 0.75, 2.4, l );
  } else col = ( a + b + c + d ) * 0.2 + e * 0.2;
  gl_FragColor = vec4( col, 1.0 );
}`;

const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain;
void main() {
  vec3 c = vec3( 0.0 );
  for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) c += texture2D( tSrc, vUv + vec2( x, y ) * uTexel ).rgb * ( x == 0 ? 2.0 : 1.0 ) * ( y == 0 ? 2.0 : 1.0 );
  gl_FragColor = vec4( c / 16.0 * uGain, 1.0 );
}`;

const AO = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uProjY; uniform int uCount;
vec3 posAt( vec2 uv ) { float d = texture2D( tDepth, uv ).r; vec4 p = uInvProj * vec4( vec3( uv, d ) * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
void main() {
  vec3 p = posAt( vUv );
  if ( - p.z > 140.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  vec2 e = 1.0 / uRes;
  vec3 l = posAt( vUv - vec2( e.x, 0.0 ) ), r = posAt( vUv + vec2( e.x, 0.0 ) ), u = posAt( vUv + vec2( 0.0, e.y ) ), d = posAt( vUv - vec2( 0.0, e.y ) );
  vec3 dx = abs( l.z - p.z ) < abs( r.z - p.z ) ? p - l : r - p, dy = abs( d.z - p.z ) < abs( u.z - p.z ) ? p - d : u - p;
  vec3 n = normalize( cross( dx, dy ) );
  float rad = 0.9, scr = clamp( rad * uProjY / - p.z, 3.0 * e.y, 0.16 );
  float a0 = ign( gl_FragCoord.xy ) * 6.2831853, occ = 0.0;
  for ( int i = 0; i < 16; i ++ ) { if ( i >= uCount ) break;
    float f = ( float( i ) + 0.5 ) / float( uCount ), a = a0 + float( i ) * 2.399963;
    vec2 o = vec2( cos( a ), sin( a ) * uRes.x / uRes.y ) * scr * f * vec2( uRes.y / uRes.x, uRes.y / uRes.x );
    vec3 q = posAt( vUv + o ) - p; float dd = dot( q, q );
    occ += max( dot( q, n ) - 0.012 * - p.z * 0.12 - 0.015, 0.0 ) / ( dd + 0.02 ) * smoothstep( rad * rad * 2.2, 0.0, dd ) * 1.0;
  }
  float ao = clamp( 1.0 - occ * 1.35 / float( uCount ), 0.0, 1.0 );
  gl_FragColor = vec4( mix( ao, 1.0, smoothstep( 80.0, 140.0, - p.z ) ) );
}`;

const AOBLUR = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc, tDepth; uniform vec2 uTexel; uniform vec2 uNF;
float lin( float d ) { return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
void main() {
  float z = lin( texture2D( tDepth, vUv ).r ), s = 0.0, w = 0.0;
  for ( int y = - 2; y <= 1; y ++ ) for ( int x = - 2; x <= 1; x ++ ) { vec2 uv = vUv + ( vec2( x, y ) + 0.5 ) * uTexel;
    float k = max( 0.001, 1.0 - abs( lin( texture2D( tDepth, uv ).r ) - z ) / ( 0.02 * z + 0.12 ) ); s += texture2D( tSrc, uv ).r * k; w += k; }
  gl_FragColor = vec4( s / w );
}`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc, tBloom, tAO, tDepth;
uniform vec2 uRes, uNF;
uniform float uBloom, uUseAO, uBlur, uExposure, uVignette, uGrain, uSeed, uSat, uContrast, uFxaa, uFade, uNearKeep;
uniform vec3 uTint, uShadowTint;
uniform vec2 uCentre;
uniform vec4 uDrops;
uniform vec2 uLens;
float lin( float d ) { return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
/** Filmic curve with a soft toe and a long shoulder that keeps hue in bright areas. */
vec3 film( vec3 x ) {
  const mat3 m1 = mat3( 0.8566, 0.1373, 0.1119, 0.0951, 0.7612, 0.0768, 0.0483, 0.1015, 0.8113 );
  const mat3 m2 = mat3( 1.1271, - 0.1413, - 0.1413, - 0.1107, 1.1578, - 0.1107, - 0.0164, - 0.0164, 1.2519 );
  x = max( m1 * x, 0.0 );
  x = ( x * ( 2.51 * x + 0.03 ) ) / ( x * ( 2.43 * x + 0.59 ) + 0.14 );
  return max( m2 * x, 0.0 );
}
vec3 fetch( vec2 uv ) { return texture2D( tSrc, uv ).rgb; }
float luma( vec3 c ) { c = c / ( 1.0 + c ); return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }
vec3 fxaa( vec2 uv ) {
  vec2 e = 1.0 / uRes; vec3 m = fetch( uv ); float M = luma( m );
  float a = luma( fetch( uv + vec2( - e.x, - e.y ) ) ), b = luma( fetch( uv + vec2( e.x, - e.y ) ) ), c = luma( fetch( uv + vec2( - e.x, e.y ) ) ), d = luma( fetch( uv + e ) );
  float lo = min( M, min( min( a, b ), min( c, d ) ) ), hi = max( M, max( max( a, b ), max( c, d ) ) );
  if ( hi - lo < max( 0.03, hi * 0.12 ) ) return m;
  vec2 dir = vec2( - ( ( a + b ) - ( c + d ) ), ( a + c ) - ( b + d ) );
  float red = max( ( a + b + c + d ) * 0.03, 0.008 ), r = 1.0 / ( min( abs( dir.x ), abs( dir.y ) ) + red );
  dir = clamp( dir * r, - 8.0, 8.0 ) * e;
  vec3 A = 0.5 * ( fetch( uv + dir * - 0.1667 ) + fetch( uv + dir * 0.1667 ) ), B = A * 0.5 + 0.25 * ( fetch( uv - dir * 0.5 ) + fetch( uv + dir * 0.5 ) );
  float L = luma( B );
  return ( L < lo || L > hi ) ? A : B;
}
void main() {
  vec2 uv = vUv;
  vec3 col;
  if ( uDrops.x > 0.01 ) {
    // Rain on the lens, only a hint.
    vec2 g = uv * vec2( uRes.x / uRes.y, 1.0 ) * 13.0; g.y += uDrops.y * 0.22 + hash( floor( g.xx ) ) * 5.0; vec2 id = floor( g ), f = fract( g ) - 0.5;
    float r = hash( id ); float s = step( 1.0 - 0.16 * uDrops.x, r ) * smoothstep( 0.24 * r, 0.0, length( f - ( vec2( hash( id + 1.0 ), hash( id + 2.0 ) ) - 0.5 ) * 0.5 ) );
    uv += f * s * 0.045;
  }
  float depth = lin( texture2D( tDepth, uv ).r );
  if ( uLens.x > 0.0 ) {
    // Photo mode: a disc of samples, as wide as the point is out of focus.
    #define COC( D ) clamp( abs( ( D ) - uLens.y ) / ( D ) * uLens.x - 0.06 * uLens.x, 0.0, 1.0 )
    float own = COC( depth ), a0 = hash( gl_FragCoord.xy ) * 6.2831853; vec3 s = fetch( uv ); float w = 1.0;
    for ( int i = 1; i < 64; i ++ ) {
      float f = sqrt( float( i ) / 64.0 ), a = a0 + float( i ) * 2.3999632; vec2 q = uv + vec2( cos( a ), sin( a ) * uRes.x / uRes.y ) * f * 0.019;
      float dq = lin( texture2D( tDepth, q ).r ), c = COC( dq ); if ( dq > depth ) c = min( c, own );
      float k = smoothstep( f - 0.12, f, c ); vec3 v = min( fetch( q ), vec3( 14.0 ) ); s += v * k; w += k;
    }
    col = s / w;
  } else
  if ( uBlur > 0.002 ) {
    // Radial smear away from the point the car heads to. Anything close, such as the car itself, stays sharp.
    vec2 dir = ( uv - uCentre ) * vec2( 1.0, 0.8 );
    float keep = smoothstep( uNearKeep, uNearKeep * 1.8, depth );
    float amt = uBlur * dot( dir, dir ) * 1.7 * keep;
    float j = hash( gl_FragCoord.xy + uSeed ) - 0.5;
    vec3 s = vec3( 0.0 ); float w = 0.0;
    for ( int i = 0; i < 9; i ++ ) { float t = ( float( i ) + j ) / 8.0; vec2 q = uv - dir * amt * t; float k = smoothstep( uNearKeep * 0.9, uNearKeep * 1.5, lin( texture2D( tDepth, q ).r ) ) + 0.0001; k = i == 0 ? 1.0 : k; s += fetch( q ) * k; w += k; }
    col = s / w;
  } else col = uFxaa > 0.5 ? fxaa( uv ) : fetch( uv );
  if ( uUseAO > 0.5 ) { float ao = texture2D( tAO, uv ).r; float l = dot( col, vec3( 0.3, 0.6, 0.1 ) ); col *= mix( vec3( 1.0 ), mix( vec3( ao ), vec3( 1.0 ), smoothstep( 0.6, 3.0, l ) * 0.7 ), 0.85 ); }
  if ( uBloom > 0.0 ) col += texture2D( tBloom, uv ).rgb * uBloom;
  col *= uExposure;
  vec2 v = ( vUv - 0.5 ) * vec2( 1.05, 1.0 );
  col *= 1.0 - uVignette * smoothstep( 0.12, 0.62, dot( v, v ) * 1.35 );
  col = film( col );
  float l = dot( col, vec3( 0.2627, 0.678, 0.0593 ) );
  col = mix( vec3( l ), col, uSat );
  col *= mix( uShadowTint, uTint, smoothstep( 0.0, 0.7, l ) );
  col = mix( col, col * col * ( 3.0 - 2.0 * col ), uContrast );
  col = pow( max( col, 0.0 ), vec3( 1.0 / 2.2 ) );
  col += ( hash( gl_FragCoord.xy + uSeed * 17.0 ) - 0.5 ) * uGrain;
  gl_FragColor = vec4( col * uFade, 1.0 );
}`;

export interface Grade { exposure: number; tint: THREE.Color; shadow: THREE.Color; sat: number; contrast: number; bloom: number; }

const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending, toneMapped: false });

/** Scene to HDR target, ambient occlusion, bloom, and the final grade. */
export class Pipeline {
  readonly grade: Grade = { exposure: 1, tint: new THREE.Color(1, 1, 1), shadow: new THREE.Color(1, 1, 1), sat: 1.06, contrast: 0.18, bloom: 0.09 };
  blur = 0;
  blurCentre = new THREE.Vector2(0.5, 0.52);
  /** Things closer than this stay out of the speed blur, metres. */
  nearKeep = 9;
  fade = 1;
  lensRain = 0;
  /** Photo mode: opening of the lens, 0 is everything sharp, and distance in focus. */
  readonly lens = new THREE.Vector2();
  /** Fraction of full resolution, moved by the dynamic resolution controller. */
  scale = 1;
  calls = 0;
  triangles = 0;

  private hdr!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private ao: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private qs = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private down = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private up = mat(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } }, THREE.AdditiveBlending);
  private aoMat = mat(AO, { tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uProjY: { value: 1 }, uCount: { value: 8 } });
  private aoBlur = mat(AOBLUR, { tSrc: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() } });
  private final = mat(FINAL, {
    tSrc: { value: null }, tBloom: { value: null }, tAO: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() },
    uBloom: { value: 0 }, uUseAO: { value: 0 }, uBlur: { value: 0 }, uExposure: { value: 1 }, uVignette: { value: 0.42 }, uGrain: { value: 0.022 }, uSeed: { value: 0 },
    uSat: { value: 1 }, uContrast: { value: 0 }, uFxaa: { value: 0 }, uFade: { value: 1 }, uNearKeep: { value: 9 }, uTint: { value: new THREE.Color() }, uShadowTint: { value: new THREE.Color() },
    uCentre: { value: new THREE.Vector2() }, uDrops: { value: new THREE.Vector4() }, uLens: { value: new THREE.Vector2() },
  });
  private w = 0;
  private h = 0;

  constructor(readonly renderer: THREE.WebGLRenderer, private q: Quality) {
    this.quad.frustumCulled = false;
    this.qs.add(this.quad);
    renderer.info.autoReset = false;
    this.resize();
  }

  setQuality(q: Quality) { this.q = q; this.resize(true); }

  /** Rebuild targets when the canvas size or the scale changed. */
  resize(force = false) {
    const d = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(16, Math.round(d.x * this.scale)), h = Math.max(16, Math.round(d.y * this.scale));
    if (!force && w === this.w && h === this.h) return;
    this.release();
    this.w = w; this.h = h;
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    if (this.q.bloom) {
      let mw = w, mh = h;
      for (let i = 0; i < 6; i++) {
        mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1);
        this.mips.push(new THREE.WebGLRenderTarget(mw, mh, { type: THREE.HalfFloatType, depthBuffer: false }));
        if (Math.min(mw, mh) < 8) break;
      }
    }
    if (this.q.ao) {
      const mk = () => new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false });
      this.ao = [mk(), mk()];
    }
  }

  private release() {
    this.hdr?.depthTexture?.dispose();
    this.hdr?.dispose();
    this.mips.forEach((m) => m.dispose());
    this.mips = [];
    this.ao?.forEach((m) => m.dispose());
    this.ao = null;
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.qs, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget | null = null) {
    const r = this.renderer;
    this.resize();
    r.info.reset();
    r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(this.hdr);
    r.clear();
    r.render(scene, camera);
    this.calls = r.info.render.calls;
    this.triangles = r.info.render.triangles;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    const depth = this.hdr.depthTexture, f = this.final.uniforms;
    if (this.ao) {
      const u = this.aoMat.uniforms;
      u.tDepth!.value = depth;
      (u.uInvProj!.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
      (u.uRes!.value as THREE.Vector2).set(this.ao[0].width, this.ao[0].height);
      u.uProjY!.value = camera.projectionMatrix.elements[5]! * 0.5;
      u.uCount!.value = this.q.ao;
      this.pass(this.aoMat, this.ao[0]);
      const b = this.aoBlur.uniforms;
      b.tSrc!.value = this.ao[0].texture; b.tDepth!.value = depth;
      (b.uTexel!.value as THREE.Vector2).set(1 / this.ao[0].width, 1 / this.ao[0].height);
      (b.uNF!.value as THREE.Vector2).set(camera.near, camera.far);
      this.pass(this.aoBlur, this.ao[1]);
      f.tAO!.value = this.ao[1].texture;
    }
    if (this.mips.length) {
      let src: THREE.WebGLRenderTarget = this.hdr;
      for (const [i, m] of this.mips.entries()) {
        const u = this.down.uniforms;
        u.tSrc!.value = src.texture; u.uFirst!.value = i === 0 ? 1 : 0;
        (u.uTexel!.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
        this.pass(this.down, m);
        src = m;
      }
      for (let i = this.mips.length - 1; i > 0; i--) {
        const u = this.up.uniforms;
        u.tSrc!.value = this.mips[i]!.texture; u.uGain!.value = 0.92;
        (u.uTexel!.value as THREE.Vector2).set(1 / this.mips[i]!.width, 1 / this.mips[i]!.height);
        this.pass(this.up, this.mips[i - 1]!);
      }
      f.tBloom!.value = this.mips[0]!.texture;
    }
    f.tSrc!.value = this.hdr.texture; f.tDepth!.value = depth;
    (f.uRes!.value as THREE.Vector2).set(this.w, this.h);
    (f.uNF!.value as THREE.Vector2).set(camera.near, camera.far);
    f.uBloom!.value = this.mips.length ? this.grade.bloom : 0;
    f.uUseAO!.value = this.ao ? 1 : 0;
    f.uBlur!.value = this.q.speedBlur ? this.blur : 0;
    f.uExposure!.value = this.grade.exposure;
    f.uSat!.value = this.grade.sat; f.uContrast!.value = this.grade.contrast;
    (f.uTint!.value as THREE.Color).copy(this.grade.tint); (f.uShadowTint!.value as THREE.Color).copy(this.grade.shadow);
    f.uFxaa!.value = this.q.msaa ? 0 : 1;
    f.uSeed!.value = (G.uTime.value * 60) % 97;
    f.uFade!.value = this.fade;
    f.uNearKeep!.value = this.nearKeep;
    (f.uCentre!.value as THREE.Vector2).copy(this.blurCentre);
    (f.uDrops!.value as THREE.Vector4).set(this.lensRain, G.uTime.value, 0, 0);
    (f.uLens!.value as THREE.Vector2).copy(this.lens);
    this.pass(this.final, target);
    r.setRenderTarget(null);
    r.autoClear = true;
    r.shadowMap.autoUpdate = true;
  }

  dispose() {
    this.release();
    [this.down, this.up, this.aoMat, this.aoBlur, this.final].forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}
