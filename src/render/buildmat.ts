import * as THREE from 'three';
import { surfaceMaterial } from './groundmat';
import type { TexArray } from './texturelab';

/** Colours for painted parts and glowing strips, indexed by COL in the scenery data. */
export const PALETTE = [
  [0.72, 0.72, 0.69], [0.66, 0.56, 0.4], [0.03, 0.17, 0.16], [0.8, 0.42, 0.03], [0.52, 0.045, 0.03], [0.022, 0.024, 0.027], [0.03, 0.06, 0.15], [0.7, 0.19, 0.03],
  [0.3, 0.31, 0.31], [0.06, 0.16, 0.08], [0.17, 0.09, 0.05], [0.24, 0.075, 0.04], [0.25, 0.42, 0.55], [1, 0.66, 0.34], [0.9, 0.2, 0.45], [0.1, 0.7, 0.8],
];

/** One material for every building, crane, ship and tower. Style and seed come with the vertices. */
export function buildingMaterial(walls: TexArray) {
  const pal = `const vec3 PAL[ 16 ] = vec3[ 16 ]( ${PALETTE.map((c) => `vec3( ${c.map((v) => v.toFixed(3)).join(', ')} )`).join(', ')} );
    // Stocked shelves: q in metres across and up.
    vec3 goods( vec2 q, float k ) {
      float z = 0.6 + 1.1 * fract( k * 5.3 ); vec2 g = vec2( q.x * 4.2, q.y * 2.4 ) * z; float row = floor( g.y ); g.x += row * 0.37 + k * 13.0;
      float h = fract( sin( dot( vec2( floor( g.x ), row ), vec2( 12.9898, 78.233 ) ) + k * 40.0 ) * 43758.5 ), f = fract( g.y );
      vec3 c = 0.4 + 0.3 * cos( 6.2832 * ( floor( h * 5.0 ) * 0.13 + k * 3.0 + vec3( 0.0, 0.3, 0.58 ) ) ); c = mix( vec3( dot( c, vec3( 0.33 ) ) ) * vec3( 1.05, 1.0, 0.9 ), c, 0.45 );
      return f < 0.09 ? vec3( 0.36, 0.3, 0.24 ) : f < 0.45 + 0.42 * fract( h * 7.3 ) && abs( fract( g.x ) - 0.5 ) < 0.44 ? c : vec3( 0.09, 0.075, 0.065 );
    }`;
  return surfaceMaterial({ side: THREE.FrontSide }, walls, 'building', /* glsl */ `
    float st = floor( vAux.x + 0.5 ), seed = vAux.y; bool flatTop = abs( gN.y ) > 0.7;
    vec3 T = flatTop ? vec3( 1.0, 0.0, 0.0 ) : normalize( cross( vec3( 0.0, 1.0, 0.0 ), gN ) ), Bt = cross( gN, T );
    vec2 m = vec2( dot( vW, T ), flatTop ? - vW.z : vW.y ); vec2 dx = dFdx( m ), dy = dFdy( m );
    float dist = length( vW - cameraPosition );
    vec2 iv = vUvR, fw = max( fwidth( vUvR ), 1e-4 );
    float L = 0.0, S = 4.0; vec3 tint = vec3( 1.0 ); float big = texture( tC, vec3( m / 31.0, 3.0 ) ).a;
    if ( st == 1.0 || st == 14.0 ) { L = 1.0; S = 2.1; tint = mix( vec3( 1.0 ), fract( seed * 5.0 ) < 0.35 ? vec3( 0.75, 0.62, 0.56 ) : fract( seed * 5.0 ) < 0.6 ? vec3( 1.35, 1.25, 1.05 ) : vec3( 1.0 ), 0.9 ); }
    else if ( st == 2.0 || st == 15.0 ) { L = 3.0; S = 3.4; float k = fract( seed * 7.0 ); tint = k < 0.2 ? vec3( 1.0, 0.88, 0.7 ) : k < 0.38 ? vec3( 0.95, 0.66, 0.5 ) : k < 0.55 ? vec3( 0.72, 0.8, 0.82 ) : k < 0.7 ? vec3( 0.86, 0.8, 0.62 ) : k < 0.85 ? vec3( 1.0, 0.98, 0.93 ) : vec3( 0.7, 0.72, 0.66 ); }
    else if ( st == 5.0 ) { L = 2.0; S = 3.0; tint = seed > 0.9 ? vec3( 0.95 ) : seed < 0.2 ? vec3( 0.32, 0.45, 0.5 ) : seed < 0.4 ? vec3( 0.75, 0.68, 0.5 ) : seed < 0.6 ? vec3( 0.55, 0.24, 0.16 ) : seed < 0.75 ? vec3( 0.36, 0.45, 0.36 ) : vec3( 0.68, 0.7, 0.7 ); }
    else if ( st == 6.0 ) L = 6.0; else if ( st == 7.0 ) { L = 5.0; S = 2.0; tint = seed > 0.7 ? vec3( 0.42, 0.45, 0.48 ) : vec3( 0.55 + seed * 0.5 ); }
    else if ( st == 11.0 ) { L = 4.0; S = 1.6; if ( vAux.z > 0.5 ) tint = vec3( 1.25, 0.32, 0.22 ); else if ( seed > 0.7 ) tint = vec3( 1.7, 1.55, 1.3 ); }
    else if ( st == 4.0 ) { L = 0.0; float k = fract( seed * 9.0 ); tint = k < 0.4 ? vec3( 1.12, 1.08, 1.0 ) : k < 0.7 ? vec3( 0.75, 0.74, 0.74 ) : vec3( 1.05, 0.93, 0.8 ); }
    else if ( st == 8.0 ) L = 0.0; else if ( st == 3.0 ) { L = 5.0; tint = fract( seed * 3.0 ) < 0.5 ? vec3( 0.3, 0.33, 0.36 ) : vec3( 0.75 ); }
    if ( st == 5.0 && flatTop ) { m = vec2( dot( vW, normalize( vec3( 1.0, 0.0, 0.001 ) ) ), length( vW.xz ) ); }
    Lay a = layer( m / S, L, dx / S, dy / S ); vec3 c = a.c * tint * ( 0.72 + 0.5 * big ); gR = a.r; gO = a.o; float bump = 0.55; float metal = 0.0;
    // Rain streaks and grime below ledges and near the ground.
    c *= mix( 1.0, 0.72 + 0.28 * smoothstep( 0.0, 1.0, texture( tC, vec3( m.x / 5.0, m.y / 60.0, 3.0 ) ).a * 1.6 ), 0.7 );
    bool win = st == 1.0 || st == 2.0 || st == 3.0 || st == 4.0 || st == 8.0;
    if ( win ) {
      vec2 cell = floor( iv ), f = fract( iv ); float far = smoothstep( 0.28, 0.75, max( fw.x, fw.y ) );
      vec4 w = st == 1.0 ? vec4( 0.26, 0.2, 0.74, 0.76 ) : st == 2.0 ? vec4( 0.18, 0.2, 0.82, 0.8 ) : st == 3.0 ? vec4( 0.035, 0.24, 0.965, 0.985 ) : st == 4.0 ? vec4( 0.012, 0.3, 0.988, 0.84 ) : vec4( 0.03, 0.09, 0.97, 0.7 );
      vec2 e = fw * 0.75; vec2 lo = smoothstep( w.xy - e, w.xy + e, f ), hi = 1.0 - smoothstep( w.zw - e, w.zw + e, f ); float gl = lo.x * lo.y * hi.x * hi.y; gl = mix( gl, ( w.z - w.x ) * ( w.w - w.y ), far );
      float h1 = fract( sin( dot( cell + floor( seed * 97.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ), h2 = fract( h1 * 91.7 ), h3 = fract( h1 * 317.3 );
      // Frame and sill.
      vec2 fr = vec2( 0.05, 0.03 ); if ( st < 2.5 ) { vec2 l2 = smoothstep( w.xy - fr - e, w.xy - fr + e, f ), g2 = 1.0 - smoothstep( w.zw + fr - e, w.zw + fr + e, f ); float rim = l2.x * l2.y * g2.x * g2.y * ( 1.0 - far ); c = mix( c, st == 1.0 ? vec3( 0.42, 0.39, 0.34 ) * ( 0.6 + 0.6 * a.h ) : c * 1.18, rim ); float sill = smoothstep( 0.5, 0.42, abs( f.x - 0.5 ) - ( w.z - w.x ) * 0.12 ) * smoothstep( w.y - 0.075, w.y - 0.06, f.y ) * smoothstep( w.y - 0.02, w.y - 0.035, f.y ); c *= 1.0 - 0.45 * smoothstep( w.y - 0.02, w.y - 0.2, f.y ) * step( f.y, w.y - 0.075 ) * lo.x * hi.x; c = mix( c, c * 1.35, sill * ( 1.0 - far ) ); }
      else if ( st == 3.0 ) { float sp = ( 1.0 - lo.y ); c = mix( c, vec3( 0.03, 0.045, 0.055 ) + 0.02 * h2, sp * lo.x * hi.x ); gR = mix( gR, 0.22, sp ); }
      if ( st == 8.0 ) { float mu = abs( fract( f.x * 3.0 ) - 0.5 ); float bar = smoothstep( 0.485 - fw.x * 2.0, 0.49, mu ) * ( 1.0 - far ), tr = smoothstep( 0.012 + e.y, 0.004, abs( f.y - 0.56 ) ) * ( 1.0 - far ); gl *= 1.0 - max( bar, tr ); c = mix( c, vec3( 0.03 ), max( bar, tr ) * lo.x * hi.x * lo.y * hi.y ); }
      // Room behind the pane.
      vec3 V = normalize( vW - cameraPosition ); float wide = max( vAux.w, 1.0 ), tall = st == 8.0 ? 4.6 : st < 2.5 ? 3.2 : 3.8, span = st == 3.0 ? 3.0 : st == 8.0 ? 4.0 : 1.0; vec2 rc = vec2( floor( iv.x / span ), cell.y );
      float r1 = fract( sin( dot( rc + floor( seed * 97.0 ), vec2( 39.3, 11.7 ) ) ) * 24634.63 ), r2 = fract( r1 * 57.3 ), r3 = fract( r1 * 171.9 ); vec3 room = vec3( wide * span, tall, st == 8.0 ? 7.0 : 4.8 );
      vec3 d = vec3( dot( V, T ), V.y, max( - dot( V, gN ), 0.03 ) ); d.xy = mix( d.xy, vec2( d.x < 0.0 ? - 1e-3 : 1e-3, d.y < 0.0 ? - 1e-3 : 1e-3 ), step( abs( d.xy ), vec2( 1e-3 ) ) ); vec3 p0 = vec3( fract( iv.x / span ) * room.x, f.y * tall, 0.0 ); vec3 tt = vec3( ( d.x > 0.0 ? room.x - p0.x : - p0.x ) / d.x, ( d.y > 0.0 ? tall - p0.y : - p0.y ) / d.y, room.z / d.z );
      float tm = min( tt.x, min( tt.y, tt.z ) ); vec3 hp = p0 + d * tm; vec3 wallC = mix( vec3( 0.55, 0.48, 0.38 ), vec3( 0.4, 0.45, 0.48 ), r2 ); vec3 rcol = wallC;
      if ( tm == tt.y ) rcol = d.y > 0.0 ? vec3( 0.8 ) + 1.6 * step( abs( hp.x / room.x - 0.5 ), 0.16 ) * step( abs( hp.z / room.z - 0.45 ), 0.2 ) : vec3( 0.16, 0.12, 0.09 );
      else if ( tm == tt.z ) { float sh = step( hp.y, tall * ( 0.28 + 0.22 * fract( floor( hp.x * 1.3 ) * 0.37 + r3 ) ) ); rcol = mix( wallC, vec3( 0.13, 0.1, 0.09 ) + 0.25 * vec3( r3, r2, fract( r3 * 7.0 ) ) * step( 0.5, fract( hp.x * 1.3 ) ), sh * 0.8 ); if ( st == 8.0 && hp.y > 0.2 && hp.y < 2.5 && r2 > 0.45 ) rcol = goods( hp.xy, r1 ); }
      else if ( st == 8.0 && hp.y > 0.2 && hp.y < 2.5 && r3 > 0.45 ) rcol = goods( hp.zy, r2 );
      rcol *= mix( 1.0, 0.45, hp.z / room.z ) * ( st == 8.0 ? 0.35 + 0.65 * smoothstep( 0.0, 3.4, hp.y ) : 1.0 ); if ( st == 8.0 ) { vec3 s1 = p0 + d * ( 1.6 + r2 ) / d.z; float hs = fract( sin( floor( s1.x * 0.7 + r1 * 9.0 ) * 12.7 + r3 ) * 437.0 ), px = ( fract( s1.x * 0.7 + r1 * 9.0 ) - 0.5 ) / 0.7 + ( hs - 0.5 ) * 0.5, py = s1.y / ( 0.92 + 0.12 * fract( hs * 9.0 ) );
        // Someone inside: head, shoulders, legs.
        float man = max( step( length( vec2( px, py - 1.6 ) ), 0.115 ), max( step( abs( px ), 0.21 - 0.05 * smoothstep( 1.3, 0.9, py ) ) * step( 0.85, py ) * step( py, 1.44 ), step( abs( abs( px ) - 0.075 ), 0.06 ) * step( py, 0.86 ) ) ) * step( 0.5, hs );
        rcol = mix( rcol, py > 1.46 ? vec3( 0.09, 0.06, 0.045 ) : 0.02 + 0.05 * vec3( fract( hs * 31.0 ), fract( hs * 57.0 ), fract( hs * 83.0 ) ), man * step( 1.6 + r2, tm * d.z ) ); }
      
      float on = st == 8.0 ? step( r1, 0.25 + 0.62 * uNight ) : st > 2.5 ? step( r1, 0.05 + 0.44 * uNight ) * step( 0.18, fract( rc.y * 0.371 + seed ) ) : step( r1, 0.42 * smoothstep( 0.2, 0.9, uNight ) );
      vec3 bulb = mix( vec3( 1.0, 0.68, 0.36 ), st > 2.5 && st < 5.0 ? vec3( 0.86, 0.95, 1.0 ) : vec3( 1.0, 0.8, 0.55 ), r3 );
      float blind = st == 8.0 ? 0.0 : step( 1.0 - h2 * ( st == 3.0 ? 0.5 : 0.9 ), f.y ) * step( h3, 0.5 ); vec3 inside = mix( rcol, vec3( 0.5, 0.46, 0.38 ), blind );
      inside = mix( inside, st == 8.0 ? vec3( 0.34, 0.28, 0.2 ) : wallC * 0.6, far );
      float power = on * ( st == 8.0 ? 0.5 : 0.6 ) * mix( 0.2, 1.0, uNight ); gE = inside * bulb * power * gl;
      vec3 pane = inside * 0.07 * ( 1.0 - uNight ); c = mix( c, pane, gl ); gR = mix( gR, 0.07, gl ); bump *= 1.0 - gl; gO = mix( gO, 1.0, gl );
      gN = normalize( gN + ( T * ( h1 - 0.5 ) + Bt * ( h2 - 0.5 ) ) * 0.016 * gl * ( 1.0 - far ) );
      // The pane sits back in the wall.
      float deep = st == 3.0 ? 0.0 : 1.0; gE *= 1.0 - 0.3 * deep * smoothstep( w.w - 0.1, w.w, f.y ); c *= 1.0 - 0.6 * gl * deep * smoothstep( w.w - 0.12, w.w - 0.02, f.y );
      if ( st == 8.0 ) { float fas = smoothstep( 0.72, 0.74, f.y ) * smoothstep( 0.99, 0.97, f.y ); c = mix( c, c * mix( vec3( 0.35, 0.4, 0.42 ), vec3( 0.75, 0.6, 0.45 ), fract( seed * 11.0 ) ), fas ); }
    }
    if ( st == 9.0 ) { int i = int( vAux.z + 0.5 ); c = PAL[ i ] * ( 0.72 + 0.4 * a.h * big * 1.6 ); gR = 0.5; bump = 0.1; if ( vAux.w > 0.5 ) { c = mix( c, vec3( 0.7, 0.68, 0.62 ), step( 0.5, fract( vUvR.x * 0.9 ) ) ); gR = 0.85; } }
    if ( st == 10.0 ) { int i = int( vAux.z + 0.5 ); c = PAL[ i ] * 0.25; gE = PAL[ i ] * vAux.w * mix( 0.25, 1.9, uNight ); bump = 0.0; gR = 0.3; }
    if ( st == 12.0 ) { float k = seed * 8.0; vec3 q = k < 1.0 ? vec3( 0.36, 0.07, 0.04 ) : k < 2.0 ? vec3( 0.04, 0.12, 0.25 ) : k < 3.0 ? vec3( 0.62, 0.3, 0.05 ) : k < 4.0 ? vec3( 0.05, 0.2, 0.15 ) : k < 5.0 ? vec3( 0.42, 0.42, 0.4 ) : k < 6.0 ? vec3( 0.22, 0.05, 0.05 ) : k < 7.0 ? vec3( 0.03, 0.2, 0.24 ) : vec3( 0.5, 0.16, 0.04 );
      vec2 e2 = vUvR; float ribs = sin( e2.x * 22.0 ); float aa = smoothstep( 1.4, 0.4, fwidth( e2.x ) * 22.0 ); Lay r = layer( m / 3.0, 5.0, dx / 3.0, dy / 3.0 ); float rust = smoothstep( 0.68, 0.86, big * 0.7 + r.h * 0.5 ); c = q * ( 0.75 + 0.5 * r.h ) * ( 0.85 + 0.2 * ribs * aa ); c = mix( c, vec3( 0.13, 0.06, 0.03 ), rust * 0.75 ); if ( ! flatTop ) gN = normalize( gN + T * cos( e2.x * 22.0 ) * 0.45 * aa ); gR = 0.55 + 0.3 * rust; bump = 0.1; float ed = smoothstep( 0.12, 0.05, min( e2.y, 2.58 - e2.y ) ); if ( ! flatTop ) c *= 1.0 - 0.3 * ed; }
    if ( st == 13.0 ) { c = vec3( 0.012, 0.018, 0.02 ); gR = 0.05; bump = 0.0; gO = 1.0; if ( seed > 0.2 ) { c = vec3( 0.03, 0.1, 0.1 ); gN = normalize( gN + 0.05 * vec3( sin( vW.x * 5.0 + uTime * 2.0 ), 0.0, sin( vW.z * 6.0 - uTime * 1.7 ) ) ); } }
    if ( st == 16.0 ) { Lay g = layer( m / 1.3, 3.0, dx / 1.3, dy / 1.3 ); c = mix( vec3( 0.045, 0.08, 0.02 ), vec3( 0.13, 0.19, 0.055 ), g.h * 0.7 + big * 0.4 ); gR = 0.95; bump = 1.2; }
    if ( st == 17.0 ) { float ln = fract( vUvR.y * 4.2 ); c = mix( vec3( 0.4, 0.41, 0.4 ), vec3( 0.12, 0.2, 0.2 ), step( 0.5, seed ) ) * ( 0.7 + 0.45 * a.h ) * ( 0.75 + 0.35 * smoothstep( 0.0, 0.3, ln ) ); gN = normalize( gN + Bt * ( ln - 0.5 ) * 0.5 * smoothstep( 1.0, 0.3, fwidth( vUvR.y ) * 4.2 ) ); gR = 0.5; if ( vAux.z > 0.5 ) { c = vec3( 0.02 ); gE = vec3( 1.0, 0.82, 0.56 ) * ( 0.1 + 0.55 * smoothstep( 0.0, 3.5, vUvR.y ) ) * mix( 0.15, 1.0, uNight ); } }
    c *= mix( 0.75, 1.0, smoothstep( 0.0, 1.6, vUvR.y + ( win || flatTop ? 9.0 : 0.0 ) ) );
    c *= mix( 1.0, 0.72, uWet ); gR *= mix( 1.0, flatTop ? 0.35 : 0.7, uWet );
    gN = normalize( gN + ( T * a.n.x + Bt * a.n.y ) * bump * smoothstep( 160.0, 30.0, dist ) );
    diffuseColor.rgb = c; gM = metal;
  `, `${pal} varying vec2 vUvR; varying vec4 vAux;`, 'vUvR = uv; vAux = aux;', 'attribute vec4 aux; varying vec2 vUvR; varying vec4 vAux;');
}
