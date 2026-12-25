import * as THREE from 'three';
import type { Styling } from '../data/setup';
import type { LiveryMap } from './model';

/**
 * Stripes are drawn by the paint shader from the position on the body, so their edges stay sharp at any
 * distance. Numbers and sponsor names come from a small texture placed on doors, wings and bonnet.
 */
export const LIVERY_GLSL = /* glsl */ `
uniform vec4 uLivA, uLivB; // nose, tail, half width, belt | sill, height, wheelbase, door
uniform vec4 uLivC;        // stripe pattern, decal set, bonnet station, unused
uniform vec3 uStripeCol;
uniform sampler2D uDecalMap;
float lbox( float a, float b, float v ) { float w = fwidth( v ) * 0.75 + 1e-5; return smoothstep( a - w, a + w, v ) - smoothstep( b - w, b + w, v ); }
float lstep( float e, float v ) { float w = fwidth( v ) * 0.75 + 1e-5; return smoothstep( e - w, e + w, v ); }
float tri( float v ) { return abs( fract( v ) - 0.5 ) * 2.0; }
float stripes( vec3 p, vec3 n ) {
  int k = int( uLivC.x + 0.5 );
  float l = - p.z, ax = abs( p.x ) / uLivA.z, nose = uLivA.x, tail = uLivA.y, belt = uLivA.w, sill = uLivB.x, wb = uLivB.z * 0.5;
  float side = smoothstep( 0.3, 0.42, abs( n.x ) ) * step( 0.5, ax ), len = nose - tail, u = ( l - tail ) / len, hgt = belt - sill;
  if ( k == 1 ) return max( lbox( 0.075, 0.27, ax ), lbox( 0.292, 0.306, ax ) );
  if ( k == 2 ) return max( lbox( - 1.0, 0.25, ax ), lbox( 0.275, 0.292, ax ) );
  if ( k == 3 ) { float x = p.x / uLivA.z; return max( lbox( - 0.56, - 0.27, x ), lbox( - 0.225, - 0.185, x ) ); }
  if ( k == 4 ) return side * max( lbox( sill + 0.03, sill + hgt * 0.24, p.y ), lbox( sill + hgt * 0.28, sill + hgt * 0.305, p.y ) ) * lbox( - wb, wb, l );
  if ( k == 5 ) return side * max( lbox( belt - hgt * 0.36, belt - hgt * 0.2, p.y ), lbox( belt - hgt * 0.165, belt - hgt * 0.145, p.y ) );
  if ( k == 6 ) return 1.0 - lstep( sill + hgt * ( 0.44 + 0.1 * smoothstep( 0.3, 1.0, u ) ), p.y );
  if ( k == 7 ) return lstep( belt + 0.05, p.y );
  if ( k == 8 ) { float a = ( l - tail ) - p.y * 0.62, r = 0.0; for ( int i = 0; i < 5; i ++ ) { float c = 0.12 + float( i ) * 0.19; r = max( r, lbox( c, c + 0.125 - float( i ) * 0.022, a ) ); } return r * step( 0.45, ax ) * ( 1.0 - lstep( belt + 0.04, p.y ) ); }
  if ( k == 9 ) {
    float h1 = 0.5 * tri( l * 0.83 + 0.2 ) + 0.3 * tri( l * 1.9 + 0.37 ) + 0.14 * tri( l * 4.7 ), h2 = 0.62 * tri( l * 0.61 + 0.65 ) + 0.26 * tri( l * 2.3 + 0.1 );
    float ramp = mix( 0.95, 0.32, u ), y = ( p.y - sill ) / hgt;
    return max( 1.0 - lstep( h1 * ramp, y ), 0.38 * ( 1.0 - lstep( h2 * ramp * 1.15 + 0.12, y ) ) );
  }
  if ( k == 10 ) return max( lbox( tail + 0.34, tail + 0.6, l ), lbox( tail + 0.65, tail + 0.69, l ) );
  if ( k == 11 ) { float top = belt - hgt * 0.1, w = mix( hgt * 0.34, hgt * 0.055, smoothstep( 0.08, 0.5, u ) ); return side * lbox( top - w, top, p.y ) * ( 1.0 - lstep( wb + 0.32, l ) ); }
  return 0.0;
}
vec4 decalAt( vec2 uv, vec4 cell ) { vec2 a = step( vec2( 0.0 ), uv ) * step( uv, vec2( 1.0 ) ); return texture2D( uDecalMap, cell.xy + clamp( uv, 0.0, 1.0 ) * cell.zw ) * a.x * a.y; }
vec4 over( vec4 a, vec4 b ) { return b + a * ( 1.0 - b.a ); }
vec4 decals( vec3 p, vec3 n ) {
  int k = int( uLivC.y + 0.5 );
  float l = - p.z, belt = uLivA.w, sill = uLivB.x, wb = uLivB.z * 0.5, hgt = belt - sill;
  vec4 r = vec4( 0.0 );
  if ( abs( n.x ) > 0.45 && abs( p.x ) > uLivA.z * 0.5 ) {
    float s = sign( p.x );
    if ( k == 1 || k == 3 ) { float d = min( 0.46, hgt * 0.74 ); r = over( r, decalAt( vec2( s * ( l - uLivB.w ) / d + 0.5, ( p.y - sill - hgt * 0.56 ) / d + 0.5 ), vec4( 0.0, 0.0, 0.5, 1.0 ) ) ); }
    if ( k >= 2 ) {
      float ty = belt - hgt * 0.22;
      r = over( r, decalAt( vec2( s * ( l + wb ) / 0.62 + 0.5, ( p.y - ty ) / 0.124 + 0.5 ), vec4( 0.5, 0.75, 0.5, 0.25 ) ) );
      r = over( r, decalAt( vec2( s * ( l - wb ) / 0.5 + 0.5, ( p.y - ty ) / 0.1 + 0.5 ), vec4( 0.5, 0.5, 0.5, 0.25 ) ) );
      r = over( r, decalAt( vec2( s * l / 0.9 + 0.5, ( p.y - sill - 0.115 ) / 0.135 + 0.5 ), vec4( 0.5, 0.25, 0.5, 0.25 ) ) );
    }
  } else if ( n.y > 0.45 && p.y < belt + 0.12 && l > 0.0 ) {
    if ( k == 1 || k == 3 ) { float d = 0.44; r = over( r, decalAt( vec2( - ( p.x - uLivA.z * 0.36 ) / d + 0.5, - ( l - uLivC.z ) / d + 0.5 ), vec4( 0.0, 0.0, 0.5, 1.0 ) ) ); }
    if ( k == 2 ) r = over( r, decalAt( vec2( - p.x / 0.9 + 0.5, - ( l - uLivC.z ) / 0.17 + 0.5 ), vec4( 0.5, 0.0, 0.5, 0.25 ) ) );
  }
  return r;
}`;

const lum = (hex: string) => { const c = new THREE.Color(hex); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1; };

/** Left half: race number. Right half: four rows of names. All fictional. */
export function drawDecals(s: Styling, size: 512 | 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size * 2; c.height = size;
  const g = c.getContext('2d')!, k = size / 512, ink = lum(s.paint) > 0.2 ? '#15191c' : '#f3f1e7';
  g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f3f1e7'; g.beginPath(); g.roundRect(22, 22, 468, 468, 96); g.fill();
  g.strokeStyle = '#15191c'; g.lineWidth = 12; g.beginPath(); g.roundRect(44, 44, 424, 424, 78); g.stroke();
  g.fillStyle = '#15191c'; g.font = "italic 700 400px 'Barlow Condensed', 'Arial Narrow', sans-serif"; g.fillText(String(s.number), 248, 276, 380);
  const row = (i: number, text: string, font: string, bar: string | null) => {
    const y = i * 128 + 64;
    g.font = font;
    if (bar) { const w = Math.min(490, g.measureText(text).width + 60); g.fillStyle = bar; g.beginPath(); g.roundRect(768 - w / 2, y - 52, w, 104, 14); g.fill(); }
    g.fillStyle = bar ? (lum(bar) > 0.2 ? '#15191c' : '#f3f1e7') : ink;
    g.fillText(text, 768, y + 6, 480);
  };
  row(0, 'KETTLE OIL', "italic 700 104px 'Barlow Condensed', sans-serif", '#f7b500');
  row(1, 'Gannet Tyres', "800 72px 'Overpass Variable', sans-serif", null);
  row(2, 'HARROW BRAKES', "700 84px 'Barlow Condensed', sans-serif", null);
  row(3, 'Merrow Run', "italic 700 110px 'Barlow Condensed', sans-serif", null);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = true;
  return t;
}

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;

/** The uniforms for one car. */
export class Livery {
  readonly u = { uLivA: { value: new THREE.Vector4(2, -2, 0.9, 0.9) }, uLivB: { value: new THREE.Vector4(0.2, 1.3, 2.6, 0) }, uLivC: { value: new THREE.Vector4() }, uStripeCol: { value: new THREE.Color() }, uDecalMap: { value: blank as THREE.Texture } };
  private key = '';
  constructor(private size: 512 | 256) {}
  set(s: Styling, m: LiveryMap) {
    this.u.uLivA.value.set(m.nose, m.tail, m.hw, m.belt); this.u.uLivB.value.set(m.sill, m.height, m.wb, m.door); this.u.uLivC.value.set(s.stripe, s.decal, m.hood, 0);
    this.u.uStripeCol.value.set(s.stripeColor);
    const key = s.decal ? `${s.number}:${lum(s.paint) > 0.2}` : '';
    if (key === this.key) return;
    this.key = key; this.free();
    if (key) this.u.uDecalMap.value = drawDecals(s, this.size);
  }
  private free() { if (this.u.uDecalMap.value !== blank) this.u.uDecalMap.value.dispose(); this.u.uDecalMap.value = blank; }
  dispose() { this.free(); }
}
