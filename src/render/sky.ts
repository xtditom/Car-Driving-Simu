import * as THREE from 'three';
import { clamp, clamp01, lerp, smoothstep, TAU } from '../core/math';
import { G } from './globals';

export type { Weather } from '../data/weather';
import type { Weather } from '../data/weather';

interface Key { e: number; zenith: number[]; horizon: number[]; glow: number[]; sun: number[]; sunI: number; env: number; exposure: number; night: number; }

/** Look of the sky by sun elevation in degrees. Colours are linear. */
const KEYS: Key[] = [
  { e: -18, zenith: [0.0035, 0.006, 0.016], horizon: [0.012, 0.018, 0.036], glow: [0, 0, 0], sun: [0.45, 0.6, 1], sunI: 0.3, env: 2.1, exposure: 1.9, night: 1 },
  { e: -7, zenith: [0.012, 0.022, 0.06], horizon: [0.07, 0.07, 0.12], glow: [0.22, 0.08, 0.03], sun: [0.5, 0.55, 0.9], sunI: 0.24, env: 1.7, exposure: 1.7, night: 0.95 },
  { e: -1, zenith: [0.045, 0.075, 0.19], horizon: [0.36, 0.25, 0.25], glow: [1.2, 0.42, 0.12], sun: [1, 0.42, 0.16], sunI: 0.5, env: 1.1, exposure: 1.35, night: 0.6 },
  { e: 5, zenith: [0.085, 0.16, 0.36], horizon: [0.52, 0.4, 0.34], glow: [1.35, 0.6, 0.22], sun: [1, 0.55, 0.24], sunI: 2.6, env: 1, exposure: 1.12, night: 0.12 },
  { e: 15, zenith: [0.09, 0.2, 0.48], horizon: [0.52, 0.55, 0.58], glow: [0.95, 0.6, 0.32], sun: [1, 0.74, 0.46], sunI: 4.3, env: 1, exposure: 1, night: 0 },
  { e: 32, zenith: [0.07, 0.2, 0.55], horizon: [0.42, 0.58, 0.74], glow: [0.5, 0.42, 0.3], sun: [1, 0.88, 0.7], sunI: 5, env: 1, exposure: 0.92, night: 0 },
  { e: 60, zenith: [0.055, 0.18, 0.55], horizon: [0.38, 0.57, 0.78], glow: [0.35, 0.33, 0.28], sun: [1, 0.94, 0.84], sunI: 5.2, env: 1, exposure: 0.88, night: 0 },
];

const mix3 = (a: number[], b: number[], t: number) => [lerp(a[0]!, b[0]!, t), lerp(a[1]!, b[1]!, t), lerp(a[2]!, b[2]!, t)];
function keyAt(e: number): Key {
  if (e <= KEYS[0]!.e) return KEYS[0]!;
  for (let i = 1; i < KEYS.length; i++) {
    const b = KEYS[i]!;
    if (e <= b.e) {
      const a = KEYS[i - 1]!, t = (e - a.e) / (b.e - a.e);
      return {
        e, zenith: mix3(a.zenith, b.zenith, t), horizon: mix3(a.horizon, b.horizon, t), glow: mix3(a.glow, b.glow, t), sun: mix3(a.sun, b.sun, t),
        sunI: lerp(a.sunI, b.sunI, t), env: lerp(a.env, b.env, t), exposure: lerp(a.exposure, b.exposure, t), night: lerp(a.night, b.night, t),
      };
    }
  }
  return KEYS.at(-1)!;
}

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
  gl_Position = p.xyww;
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith, uSunCol, uMoonDir;
uniform vec3 uSunDir, uFogColor, uFogGlow;
uniform vec4 uFogParams;
uniform float uTime, uCover, uStars, uDisc, uEnvPass, uFogAmount;
float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float fbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 5; i ++ ) { s += a * vn( p ); p = mat2( 1.6, 1.2, - 1.2, 1.6 ) * p + 3.1; a *= 0.5; } return s; }
vec3 atmosphere( vec3 dir ) {
  float g = max( dot( normalize( vec3( dir.x, dir.y * 0.4, dir.z ) ), uSunDir ), 0.0 );
  return uFogColor + uFogGlow * ( 0.35 * g * g + 0.65 * pow( g, 9.0 ) ) * uFogParams.z;
}
void main() {
  vec3 d = normalize( vDir );
  float h = max( d.y, 0.0 );
  vec3 low = atmosphere( vec3( d.x, max( d.y, 0.0 ), d.z ) );
  float t = 1.0 - exp( - h * 4.2 );
  vec3 col = mix( low, uZenith, pow( t, 0.75 ) );
  float sd = max( dot( d, uSunDir ), 0.0 );
  // Glow around the sun.
  col += uFogGlow * ( pow( sd, 24.0 ) * 0.5 + pow( sd, 200.0 ) * 0.9 ) * ( 1.0 - uCover * 0.9 );
  // Stars and moon.
  if ( uStars > 0.01 ) {
    vec2 sp = d.xz / ( 1.0 + d.y ) * 210.0; vec2 c = floor( sp );
    float r = hash( c ), tw = 0.7 + 0.3 * sin( uTime * 2.0 + r * 60.0 );
    float s = step( 0.985, r ) * smoothstep( 0.42, 0.0, length( fract( sp ) - 0.5 - ( vec2( hash( c + 3.0 ), hash( c + 7.0 ) ) - 0.5 ) * 0.5 ) );
    col += vec3( 0.75, 0.85, 1.0 ) * s * tw * uStars * smoothstep( 0.02, 0.25, d.y ) * ( 1.0 - uCover );
    float md = dot( d, uMoonDir );
    float disc = smoothstep( 0.99965, 0.9998, md );
    float crater = 0.75 + 0.35 * vn( d.xz * 260.0 );
    col += ( vec3( 0.9, 0.95, 1.0 ) * disc * crater * 1.6 + vec3( 0.12, 0.16, 0.26 ) * pow( max( md, 0.0 ), 700.0 ) ) * uStars * ( 1.0 - uCover );
  }
  // Clouds: a flat layer seen in perspective, lit from the sun side.
  float cloud = 0.0;
  if ( d.y > 0.008 ) {
    vec2 q = d.xz / ( d.y + 0.11 ) * 1.05 + vec2( uTime * 0.0035, uTime * 0.0012 );
    float n = fbm( q * 1.4 ), n2 = fbm( q * 1.4 + uSunDir.xz * 0.16 );
    float lo = mix( 0.56, 0.18, uCover );
    cloud = smoothstep( lo, lo + mix( 0.3, 0.42, uCover ), n );
    float lit = clamp( 0.62 + ( n - n2 ) * 2.6, 0.0, 1.3 );
    vec3 shade = mix( low, uZenith, 0.35 ) * 0.9 + uFogColor * 0.12;
    vec3 bright = mix( low * 1.05, uSunCol, 0.55 ) * 1.05;
    vec3 cc = mix( shade, bright, lit * ( 1.0 - uCover * 0.75 ) );
    cc += uSunCol * pow( sd, 14.0 ) * ( 1.0 - cloud * 0.8 ) * 0.7 * ( 1.0 - uCover );
    float fade = smoothstep( 0.008, 0.16, d.y );
    col = mix( col, cc, cloud * fade * mix( 0.8, 0.96, uCover ) );
  }
  // Sun disc, left out of the reflection capture because the light itself supplies it.
  float disc = smoothstep( 0.99982, 0.99994, sd ) * step( 0.0, d.y + 0.01 );
  col += uSunCol * disc * 38.0 * uDisc * ( 1.0 - uCover ) * ( 1.0 - cloud * 0.85 ) * ( 1.0 - uEnvPass );
  col = mix( col, atmosphere( vec3( d.x, 0.0, d.z ) ), uFogAmount * exp( - h * 3.0 ) );
  if ( uEnvPass > 0.5 && d.y < 0.0 ) {
    // Ground half of the reflection capture.
    vec3 ground = vec3( 0.16, 0.15, 0.12 ) * ( uFogColor * 1.1 + uSunCol * max( uSunDir.y, 0.0 ) * 0.55 );
    col = mix( low, ground, smoothstep( 0.0, - 0.12, d.y ) );
  }
  gl_FragColor = vec4( col, 1.0 );
}`;

/** Sun, moon, sky dome, haze and the reflection capture, all driven by one clock and the weather. */
export class Sky {
  readonly mesh: THREE.Mesh;
  /** Hours, 0..24. */
  time = 17.1;
  weather: Weather = 'clear';
  /** Smoothed weather channels. */
  cover = 0.12;
  rain = 0;
  fogginess = 0;
  /** Water on the ground. Fills in about half a minute of rain and dries over two. */
  wet = 0;
  exposure = 1;
  readonly sunColor = new THREE.Color();
  sunIntensity = 1;
  readonly lightDir = new THREE.Vector3(0, 1, 0);
  elevation = 0;
  /** 0 day, 1 night. */
  night = 0;
  envIntensity = 1;
  env: THREE.Texture | null = null;

  private readonly u;
  private readonly envScene = new THREE.Scene();
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private lastEnv = { time: -99, cover: -1, at: -99, fog: -1 };

  constructor(renderer: THREE.WebGLRenderer) {
    this.u = {
      ...G, uZenith: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3() },
      uCover: { value: 0 }, uStars: { value: 0 }, uDisc: { value: 1 }, uEnvPass: { value: 0 }, uFogAmount: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true });
    const geo = new THREE.IcosahedronGeometry(10, 3);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const em = new THREE.Mesh(geo, mat);
    em.frustumCulled = false;
    this.envScene.add(em);
  }

  /** Jump the weather to its target at once. */
  snap() { this.update(1000, 0, true); }

  update(dt: number, now: number, force = false) {
    const target = { clear: [0.1, 0, 0], overcast: [0.86, 0, 0.12], rain: [1, 1, 0.3], fog: [0.62, 0, 1] }[this.weather];
    const k = 1 - Math.exp(-dt * 0.35);
    this.cover = lerp(this.cover, target[0]!, k);
    this.rain = lerp(this.rain, target[1]!, k);
    this.fogginess = lerp(this.fogginess, target[2]!, k);
    this.wet = clamp01(this.wet + (this.rain > 0.25 ? this.rain * dt * 0.035 : -dt * 0.008));
    G.uWet.value = this.wet;

    // Sunrise in the east at 6, noon in the south, sunset over the sea at 18:30.
    const a = ((this.time - 6.1) / 12.4) * Math.PI;
    const up = Math.sin(a), max = 0.98;
    const elev = this.time > 6.1 && this.time < 18.5 ? up * max : -Math.abs(Math.sin(((this.time < 12 ? this.time + 24 : this.time) - 18.5) / 11.6 * Math.PI)) * 0.7;
    const az = Math.cos(clamp(((this.time - 6.1) / 12.4), 0, 1) * Math.PI);
    const sun = new THREE.Vector3(az * Math.cos(elev), Math.sin(elev), Math.sqrt(Math.max(0, 1 - az * az)) * 0.8 * Math.cos(elev) + 0.24).normalize();
    this.elevation = (Math.asin(sun.y) * 180) / Math.PI;
    if (elev < 0) { sun.set(this.time > 12 ? -1 : 1, 0, 0.3).normalize().multiplyScalar(Math.cos(elev)); sun.y = Math.sin(elev); sun.normalize(); this.elevation = (elev * 180) / Math.PI; }
    const key = keyAt(this.elevation);
    this.night = key.night;

    const c = this.cover, f = this.fogginess, r = this.rain;
    const gray = (v: number[], amt: number, dim: number) => { const l = v[0]! * 0.25 + v[1]! * 0.6 + v[2]! * 0.15; return mix3(v, [l * 0.97, l, l * 1.05], amt).map((q) => q * dim); };
    const over = smoothstep(0.25, 1, c);
    const zen = gray(key.zenith, over * 0.85, lerp(1, 1.5, over) * lerp(1, 0.6, r));
    const hor = gray(key.horizon, over * 0.85, lerp(1, 0.78, over) * lerp(1, 0.72, r));
    this.u.uZenith.value.setRGB(zen[0]!, zen[1]!, zen[2]!);
    G.uFogColor.value.setRGB(hor[0]!, hor[1]!, hor[2]!);
    G.uFogGlow.value.setRGB(key.glow[0]!, key.glow[1]!, key.glow[2]!).multiplyScalar(lerp(1, 0.06, over));
    G.uFogParams.value.set(lerp(lerp(0.00021, 0.00034, over), 0.0075, f * f) + r * 0.0009, lerp(0.0052, 0.011, f), 1, lerp(20, 0, f));
    G.uSunDir.value.copy(sun);

    // The light source: sun by day, moon by night, swapped while both are near zero strength.
    const moon = new THREE.Vector3(-sun.x * 0.6 + 0.3, Math.max(0.35, -sun.y), 0.55).normalize();
    this.u.uMoonDir.value.copy(moon);
    const useMoon = this.elevation < -2.5;
    this.lightDir.copy(useMoon ? moon : sun);
    if (!useMoon && this.lightDir.y < 0.05) { this.lightDir.y = 0.05; this.lightDir.normalize(); }
    const swap = useMoon ? clamp01((-2.5 - this.elevation) / 3) : clamp01((this.elevation + 2.5) / 3);
    this.sunColor.setRGB(key.sun[0]!, key.sun[1]!, key.sun[2]!);
    if (over > 0) this.sunColor.lerp(new THREE.Color(0.85, 0.92, 1), over * 0.7);
    this.sunIntensity = key.sunI * swap * lerp(1, 0.1, over) * lerp(1, 0.35, f);
    this.u.uSunCol.value.setRGB(key.sun[0]!, key.sun[1]!, key.sun[2]!).multiplyScalar(useMoon ? 0.05 : 0.25 + key.sunI * 0.22);
    this.u.uCover.value = c;
    this.u.uStars.value = clamp01((-this.elevation - 3) / 8);
    this.u.uDisc.value = this.elevation > -2 ? 1 : 0;
    this.u.uFogAmount.value = f;
    this.envIntensity = key.env * lerp(1, 1.1 + 0.55 * key.night, over);
    this.exposure = key.exposure * lerp(1, 1.12, over);
    G.uNight.value = clamp01(key.night + over * 0.12 + f * 0.1);
    G.uRain.value = r;
    G.uTime.value = now;

    const L = this.lastEnv;
    const moved = Math.abs(this.time - L.time) > 0.06 || Math.abs(c - L.cover) > 0.06 || Math.abs(f - L.fog) > 0.06;
    if (force || (moved && now - L.at > 1.5) || !this.envTarget) {
      this.lastEnv = { time: this.time, cover: c, at: now, fog: f };
      this.u.uEnvPass.value = 1;
      const next = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: 128 } as never);
      this.u.uEnvPass.value = 0;
      this.envTarget?.dispose();
      this.envTarget = next;
      this.env = next.texture;
    }
  }

  dispose() {
    this.envTarget?.dispose();
    this.pmrem.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export const clockText = (t: number) => { const m = Math.floor((((t % 24) + 24) % 24) * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export { TAU };
