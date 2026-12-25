import * as THREE from 'three';
import { hook, inject, G } from './globals';
import { TEX_GLSL, type TexArray } from './texturelab';
import { CELL, GRID, ORIGIN } from '../world/terrain';

const VWORLD_DECL = 'varying vec3 vW; varying vec3 vWN;';
const VWORLD = `vW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWN = normalize( mat3( modelMatrix ) * objectNormal );`;

/** Samples one layer at two scales so that the tile does not show, and returns colour, height, normal and roughness. */
const LAYER = /* glsl */ `
${TEX_GLSL}
uniform mediump sampler2DArray tC, tD;
struct Lay { vec3 c; float h; vec2 n; float r; float o; };
Lay layer( vec2 uv, float l, vec2 dx, vec2 dy ) {
  Lay o;
  vec4 a = textureGrad( tC, vec3( uv, l ), dx, dy ), d = textureGrad( tD, vec3( uv, l ), dx, dy );
  o.c = a.rgb * a.rgb; o.h = a.a; o.n = d.xy * 2.0 - 1.0; o.r = d.z; o.o = d.w;
  return o;
}
void addLay( inout Lay s, inout float ws, Lay l, float w ) { w *= pow( l.h + 0.25, 3.0 ) * 4.0; s.c += l.c * w; s.n += l.n * w; s.r += l.r * w; s.o += l.o * w; s.h += l.h * w; ws += w; }
`;

function common(m: THREE.MeshStandardMaterial, tex: TexArray, key: string, body: string, decl = '', vert = '', vertDecl = '', extra: Record<string, THREE.IUniform> = {}) {
  return hook(m, key, (s) => {
    Object.assign(s.uniforms, { tC: { value: tex.color }, tD: { value: tex.detail } }, extra);
    inject(s, 'vertexShader', '#include <common>', `${VWORLD_DECL}\n${vertDecl}`);
    inject(s, 'vertexShader', '#include <project_vertex>', `${VWORLD}\n${vert}`);
    inject(s, 'fragmentShader', '#include <common>', `${VWORLD_DECL}\n${LAYER}\n${decl}`);
    // One block computes colour, normal and roughness, then feeds the standard lighting.
    inject(s, 'fragmentShader', '#include <map_fragment>', `vec3 gN = normalize( vWN ); float gR = 0.9, gM = 0.0, gO = 1.0; vec3 gE = vec3( 0.0 );\n${body}`, 'replace');
    inject(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = gR;', 'replace');
    inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = gM;', 'replace');
    inject(s, 'fragmentShader', '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( gN, 0.0 ) ).xyz );', 'replace');
    inject(s, 'fragmentShader', '#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;', 'replace');
    inject(s, 'fragmentShader', '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gO; reflectedLight.indirectSpecular *= gO;', 'replace');
  });
}

const std = (p: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, ...p });

/** Same machinery for materials defined in other files. */
export const surfaceMaterial = (p: THREE.MeshStandardMaterialParameters, tex: TexArray, key: string, body: string, decl = '', vert = '', vertDecl = '', extra: Record<string, THREE.IUniform> = {}) => common(std(p), tex, key, body, decl, vert, vertDecl, extra);

export interface GroundTextures { ground: TexArray; walls: TexArray; cover: THREE.DataTexture; height: THREE.DataTexture; }

export function terrainMaterial(t: GroundTextures) {
  const size = (CELL * (GRID - 1)).toFixed(1), org = ORIGIN.toFixed(1), n = GRID.toFixed(1);
  return common(std(), t.ground, 'terrain', /* glsl */ `
    for ( int i = 0; i < 2; i ++ ) {
      vec3 q = vW - uPortalPos[ i ]; vec2 pd = uPortalDir[ i ].xz; float al = dot( q.xz, pd ), la = abs( q.x * pd.y - q.z * pd.x );
      if ( al > - 8.0 && al < uPortalSize[ i ].y && la < uPortalSize[ i ].x && q.y < uPortalSize[ i ].z && q.y > - 3.0 ) discard;
    }
    vec2 cuv = ( ( vW.xz - ( ${org} ) ) / ${size} * ( ${n} - 1.0 ) + 0.5 ) / ${n};
    vec4 cov = texture2D( tCover, cuv );
    float dist = length( vW - cameraPosition );
    vec2 uvA = vW.xz / 2.7, uvB = vW.xz / 17.0; vec2 ax = dFdx( uvA ), ay = dFdy( uvA ), bx = dFdx( uvB ), by = dFdy( uvB );
    float macro = textureGrad( tC, vec3( vW.zx / 141.0, 3.0 ), dFdx( vW.zx / 141.0 ), dFdy( vW.zx / 141.0 ) ).a;
    float macro2 = textureGrad( tC, vec3( vW.xz / 53.0, 1.0 ), dFdx( vW.xz / 53.0 ), dFdy( vW.xz / 53.0 ) ).a;
    float slope = 1.0 - gN.y;
    float wUrban = smoothstep( 0.4, 0.75, cov.b + ( macro2 - 0.5 ) * 0.4 );
    float wRock = smoothstep( 0.15, 0.27, slope + ( macro - 0.5 ) * 0.16 ) * ( 1.0 - wUrban * 0.7 );
    float wSand = smoothstep( 0.35, 0.65, cov.r + ( macro - 0.5 ) * 0.5 ) * ( 1.0 - wRock ) * ( 1.0 - wUrban );
    float wWear = smoothstep( 0.25, 0.7, cov.a + ( macro2 - 0.5 ) * 0.4 ) * ( 1.0 - wRock );
    float rest = max( 0.0, 1.0 - wRock - wSand - wUrban );
    float wFor = rest * smoothstep( 0.3, 0.72, cov.g + ( macro2 - 0.5 ) * 0.7 );
    float wGrass = rest - wFor;
    float far = smoothstep( 14.0, 90.0, dist );
    Lay s = Lay( vec3( 0.0 ), 0.0, vec2( 0.0 ), 0.0, 0.0 ); float ws = 0.0;
    #define PUT( L, W ) if ( W > 0.01 ) { Lay a = layer( uvA, L, ax, ay ); if ( far > 0.0 ) { Lay b = layer( uvB, L, bx, by ); a.c = mix( a.c, b.c, far * 0.75 ); a.n = mix( a.n, b.n, far * 0.8 ); a.h = mix( a.h, b.h, far * 0.8 ); } addLay( s, ws, a, W ); }
    PUT( 0.0, wGrass ) PUT( 1.0, wFor ) PUT( 2.0, wSand ) PUT( 4.0, wWear * 1.6 ) PUT( 5.0, wUrban )
    vec3 rockN = gN;
    if ( wRock > 0.01 ) {
      // Rock is projected from the side it faces, otherwise it would smear down cliffs.
      vec2 suv = ( abs( gN.x ) > abs( gN.z ) ? vec2( vW.z, vW.y ) : vec2( vW.x, vW.y ) ) / 11.0; suv = mix( vW.xz / 11.0, suv, step( 0.3, slope ) );
      Lay a = layer( suv, 3.0, dFdx( vW.xz / 11.0 ), dFdy( vW.xz / 11.0 ) ); Lay b = layer( suv * 0.23, 3.0, dFdx( vW.xz / 48.0 ), dFdy( vW.xz / 48.0 ) );
      a.c = mix( a.c, b.c, 0.5 ); a.n = a.n * 0.8 + b.n; a.c = mix( a.c, a.c * vec3( 1.5, 1.06, 0.74 ), cov.r );
      addLay( s, ws, a, wRock * 1.3 );
    }
    s.c /= ws; s.n /= ws; s.r /= ws; s.o /= ws; s.h /= ws;
    // Broad colour drift across the land, drier with height.
    vec3 drift = mix( vec3( 0.84, 0.94, 0.8 ), vec3( 1.22, 1.08, 0.86 ), clamp( macro * 1.5 - 0.35, 0.0, 1.0 ) );
    s.c *= mix( vec3( 1.0 ), drift, ( wGrass + wFor ) ); s.c *= 0.82 + 0.36 * macro2;
    s.c = mix( s.c, s.c * vec3( 1.25, 1.02, 0.72 ), wGrass * smoothstep( 70.0, 190.0, vW.y ) );
    float snow = smoothstep( 212.0, 262.0, vW.y + ( macro - 0.5 ) * 110.0 ) * smoothstep( 0.5, 0.28, slope );
    s.c = mix( s.c, vec3( 0.72, 0.77, 0.84 ), snow ); s.r = mix( s.r, 0.6, snow );
    float shore = smoothstep( 1.0, 0.1, vW.y ) * step( - 40.0, - vW.y );
    s.c *= mix( 1.0, 0.55, shore );
    float wet = max( uWet * 0.9, shore );
    s.c *= mix( 1.0, 0.62, wet ); s.r = mix( s.r, 0.5 - 0.22 * ( wUrban + wWear ), wet );
    diffuseColor.rgb = s.c; gR = s.r; gO = s.o;
    float ns = mix( 1.0, 0.35, smoothstep( 40.0, 300.0, dist ) );
    gN = normalize( gN + vec3( s.n.x, 0.0, s.n.y ) * ns );
  `, `uniform sampler2D tCover; uniform vec3 uPortalDir[ 2 ], uPortalSize[ 2 ];`, '', '', { tCover: { value: t.cover } });
}

/** Asphalt with painted markings, wheel wear, patches and puddles. */
export function roadMaterial(t: GroundTextures) {
  return common(std({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), t.ground, 'road', /* glsl */ `
    float hw = vAux.x, style = vAux.y, mask = vAux.z + 0.5; float x = vUvR.x, s = vUvR.y;
    float dist = length( vW - cameraPosition );
    vec2 uv = vW.xz / 1.7; Lay a = layer( uv, 6.0, dFdx( uv ), dFdy( uv ) ); vec2 uv2 = vW.xz / 11.0; Lay b = layer( uv2, 6.0, dFdx( uv2 ), dFdy( uv2 ) );
    float big = texture( tC, vec3( vW.xz / 71.0, 3.0 ) ).a, mid = texture( tC, vec3( vW.zx / 19.0, 5.0 ) ).a;
    vec3 c = mix( a.c, b.c, 0.35 ) * vec3( 1.06, 1.0, 0.92 ) * ( 0.8 + 0.5 * big ); float r = a.r; vec2 n = a.n * 0.8 + b.n * 0.4;
    float city = step( 2.5, style ) * step( style, 6.5 ), circuit = step( 8.5, style ) * step( style, 9.5 ), pad = step( 9.5, style );
    c *= mix( 1.35, 0.85, circuit ); c = mix( c, c * vec3( 1.05, 1.0, 0.94 ) * 1.12, city );
    // Repair patches, laid in rectangles.
    vec2 cell = vec2( floor( x / 2.6 + 0.5 ), floor( s / 6.5 ) ); float h1 = fract( sin( dot( cell, vec2( 41.3, 289.1 ) ) + vAux.w * 77.0 ) * 43758.5 );
    vec2 pf = abs( fract( vec2( x / 2.6 + 0.5, s / 6.5 ) ) - 0.5 ); float pe = max( pf.x, pf.y );
    float patchy = step( 0.93, h1 ) * ( 1.0 - circuit ) * ( 1.0 - pad ); c *= mix( 1.0, mix( 0.62, 0.45, smoothstep( 0.455, 0.475, pe ) * step( pe, 0.49 ) ), patchy * step( pe, 0.485 ) );
    // Wheel tracks polish the lanes.
    float lanes = style < 0.5 || abs( style - 3.0 ) < 0.5 ? 2.0 : 1.0; float lw = ( hw - 0.5 ) / lanes; float lx = abs( fract( abs( x ) / lw ) - 0.5 ) * lw;
    float track = exp( - pow( ( lx - 0.78 ) * 2.6, 2.0 ) ) * ( 1.0 - pad ) * ( 1.0 - circuit ); c *= 1.0 - track * 0.17; r -= track * 0.08;
    float line = exp( - pow( ( x - sin( s * 0.011 + vAux.w * 9.0 ) * hw * 0.42 ) / ( hw * 0.42 ), 2.0 ) ) * circuit; c *= 1.0 - line * 0.42; r -= line * 0.13;
    // Oil and dust toward the edges.
    c = mix( c, c * 1.35 + vec3( 0.018, 0.014, 0.01 ), smoothstep( hw - 1.1, hw, abs( x ) + ( mid - 0.5 ) * 1.2 ) * 0.7 );
    // Paint.
    float px = fwidth( x ) * 0.75 + 0.002, ps = fwidth( s ) + 0.01;
    #define BAR( X, W ) ( 1.0 - smoothstep( W - px, W + px, abs( x - ( X ) ) ) ) * min( 1.0, W / px )
    #define DASH( LEN, FILL ) clamp( ( FILL * 0.5 - abs( fract( s / LEN ) - 0.5 ) * 1.0 ) * LEN / ps + 0.5, 0.0, 1.0 )
    bool mL = mod( mask, 2.0 ) >= 1.0, mC = mod( floor( mask / 2.0 ), 2.0 ) >= 1.0, mR = floor( mask / 4.0 ) >= 1.0;
    float white = 0.0, yellow = 0.0;
    float inset = style < 0.5 ? 0.75 : circuit > 0.5 ? 0.25 : 0.32;
    if ( city < 0.5 ) { if ( mL ) white += BAR( - hw + inset, 0.075 ); if ( mR ) white += BAR( hw - inset, 0.075 ); }
    if ( mC ) {
      if ( style < 0.5 ) { yellow += BAR( 0.17, 0.07 ) + BAR( - 0.17, 0.07 ); white += ( BAR( 3.62, 0.07 ) + BAR( - 3.62, 0.07 ) ) * DASH( 12.0, 0.34 ); }
      else if ( style < 1.5 ) yellow += BAR( 0.0, 0.07 ) * DASH( 9.0, 0.4 );
      else if ( style < 2.5 ) yellow += BAR( 0.14, 0.06 ) + BAR( - 0.14, 0.06 );
      else if ( style < 3.5 ) { yellow += BAR( 0.17, 0.07 ) + BAR( - 0.17, 0.07 ); white += ( BAR( 3.7, 0.06 ) + BAR( - 3.7, 0.06 ) ) * DASH( 8.0, 0.38 ); }
      else if ( style < 4.5 ) yellow += BAR( 0.0, 0.07 ) * DASH( 7.0, 0.45 );
      else if ( style < 6.5 ) white += BAR( 0.0, 0.06 ) * DASH( 6.0, 0.4 );
    }
    float worn = smoothstep( 0.12, 0.5, a.h * 0.55 + mid * 0.75 - 0.16 ) * 0.92;
    white = clamp( white, 0.0, 1.0 ) * worn; yellow = clamp( yellow, 0.0, 1.0 ) * worn;
    c = mix( c, vec3( 0.62, 0.61, 0.57 ), white ); c = mix( c, vec3( 0.72, 0.42, 0.035 ), yellow ); r = mix( r, 0.62, max( white, yellow ) );
    gN = normalize( gN + vec3( n.x, 0.0, n.y ) * mix( 0.34, 0.08, smoothstep( 8.0, 90.0, dist ) ) );
    if ( uWet > 0.0 ) {
      float dips = big * 0.6 + mid * 0.45 + track * 0.12 + smoothstep( hw - 1.6, hw, abs( x ) ) * 0.08; float pud = smoothstep( 0.62, 0.52, dips + ( 1.0 - uWet ) * 0.5 );
      pud = smoothstep( 0.4, 0.58, 1.0 - dips + uWet * 0.12 ) * smoothstep( 0.35, 0.9, uWet );
      c *= mix( 1.0, 0.58, uWet ); r = mix( r, 0.17, uWet * 0.9 ); r = mix( r, 0.04, pud );
      vec3 flatN = normalize( vWN );
      if ( uRain > 0.05 && dist < 45.0 ) { vec2 g = vW.xz * 3.5, id = floor( g ); float t = fract( uTime * 1.3 + fract( sin( dot( id, vec2( 12.9, 78.2 ) ) ) * 4375.5 ) ); vec2 f = fract( g ) - 0.5; float ring = sin( ( length( f ) - t * 0.5 ) * 40.0 ) * smoothstep( 0.1, 0.0, abs( length( f ) - t * 0.5 ) ) * ( 1.0 - t ); flatN += vec3( f.x, 0.0, f.y ) * ring * 0.35 * uRain; }
      gN = normalize( mix( gN, flatN, max( pud, uWet * 0.72 ) ) );
    }
    diffuseColor.rgb = c; gR = clamp( r, 0.04, 1.0 ); gO = a.o;
  `, 'varying vec2 vUvR; varying vec4 vAux;', 'vUvR = uv; vAux = aux;', 'attribute vec4 aux; varying vec2 vUvR; varying vec4 vAux;');
}

/** Gravel and dirt tracks with two worn ruts. */
export function looseMaterial(t: GroundTextures) {
  return common(std({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), t.ground, 'loose', /* glsl */ `
    float hw = vAux.x, x = vUvR.x, s = vUvR.y; vec2 uv = vW.xz / 2.1, uvb = vW.xz / 13.0;
    Lay a = layer( uv, 4.0, dFdx( uv ), dFdy( uv ) ), b = layer( uvb, 4.0, dFdx( uvb ), dFdy( uvb ) ), g = layer( uv, vAux.y > 7.5 ? 2.0 : 0.0, dFdx( uv ), dFdy( uv ) );
    float wob = ( b.h - 0.5 ) * 0.9; float rut = exp( - pow( ( abs( x + wob ) - 1.35 ) * 1.9, 2.0 ) );
    vec3 c = mix( a.c, b.c, 0.4 ); c = mix( c, c * vec3( 0.78, 0.7, 0.62 ), rut * 0.75 ); if ( vAux.y > 7.5 ) c = mix( c, c * vec3( 1.5, 1.15, 0.82 ), 0.8 );
    float mid = smoothstep( 0.75, 0.15, abs( x + wob ) ) * smoothstep( 0.45, 0.75, g.h + b.h * 0.5 ) * 0.8; c = mix( c, g.c, mid );
    c *= mix( 1.0, 0.6, uWet ); gR = mix( a.r, 0.4 - rut * 0.25, uWet );
    gN = normalize( gN + vec3( a.n.x + b.n.x, 0.0, a.n.y + b.n.y ) * mix( 0.8, 0.4, rut ) );
    diffuseColor.rgb = c; gO = a.o;
  `, 'varying vec2 vUvR; varying vec4 vAux;', 'vUvR = uv; vAux = aux;', 'attribute vec4 aux; varying vec2 vUvR; varying vec4 vAux;');
}

/** Verge that fades out over the terrain with a ragged edge. */
export function shoulderMaterial(t: GroundTextures) {
  return common(std({ transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false }), t.ground, 'shoulder', /* glsl */ `
    vec2 uv = vW.xz / 2.1, uvb = vW.xz / 13.0; Lay a = layer( uv, 4.0, dFdx( uv ), dFdy( uv ) ), b = layer( uvb, 4.0, dFdx( uvb ), dFdy( uvb ) ), d = layer( uv, 2.0, dFdx( uv ), dFdy( uv ) );
    float sandy = smoothstep( 0.3, 0.8, vAux.y ); vec3 c = mix( mix( a.c, b.c, 0.35 ), d.c * vec3( 0.86, 0.82, 0.78 ), sandy * 0.75 );
    c *= mix( 1.0, 0.6, uWet ); gR = mix( a.r, 0.5, uWet ); gN = normalize( gN + vec3( a.n.x, 0.0, a.n.y ) * 0.9 );
    diffuseColor.rgb = c; diffuseColor.a = smoothstep( 0.18, 0.62, vAux.x + ( a.h - 0.5 ) * 0.7 + ( b.h - 0.5 ) * 0.5 ); gO = a.o;
  `, 'varying vec4 vAux;', 'vAux = aux;', 'attribute vec4 aux; varying vec4 vAux;');
}

export function kerbMaterial(t: GroundTextures) {
  return common(std({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 }), t.ground, 'kerb', /* glsl */ `
    vec2 uv = vW.xz / 2.0; Lay a = layer( uv, 5.0, dFdx( uv ), dFdy( uv ) ); float aa = fwidth( vUvR.y ) * 0.6 + 0.01; float k = abs( fract( vUvR.y / 2.6 ) - 0.5 ) * 2.6;
    float red = smoothstep( 0.65 - aa, 0.65 + aa, k ); vec3 c = mix( vec3( 0.66, 0.65, 0.61 ), vec3( 0.52, 0.045, 0.03 ), red ); c *= 0.55 + 0.6 * a.h; c = mix( c, vec3( 0.05 ), smoothstep( 0.55, 0.2, vUvR.x + a.h * 0.4 ) * 0.4 );
    c *= mix( 1.0, 0.7, uWet ); diffuseColor.rgb = c; gR = mix( 0.6, 0.2, uWet ); gN = normalize( gN + vec3( a.n.x, 0.0, a.n.y ) * 0.4 );
  `, 'varying vec2 vUvR;', 'vUvR = uv;', 'varying vec2 vUvR;');
}

export function pavingMaterial(t: GroundTextures) {
  return common(std(), t.ground, 'paving', /* glsl */ `
    vec2 uv = vW.xz / 4.4, uvb = vW.xz / 31.0; Lay a = layer( uv, vAux.z > 1.5 ? 7.0 : 5.0, dFdx( uv ), dFdy( uv ) ), b = layer( uvb, 5.0, dFdx( uvb ), dFdy( uvb ) );
    vec3 c = a.c * ( 0.65 + 0.75 * b.h ); if ( vAux.z < 1.5 ) c *= 1.1; float wet = uWet * ( 0.6 + 0.5 * b.h ); c *= mix( 1.0, 0.6, uWet ); gR = mix( a.r, 0.2, clamp( wet, 0.0, 1.0 ) );
    gN = normalize( gN + vec3( a.n.x, 0.0, a.n.y ) * 0.7 * ( 1.0 - uWet * 0.6 ) ); diffuseColor.rgb = c; gO = a.o;
  `, 'varying vec4 vAux;', 'vAux = aux;', 'attribute vec4 aux; varying vec4 vAux;');
}

export function decalMaterial(t: GroundTextures) {
  return common(std({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), t.ground, 'decal', /* glsl */ `
    vec2 uv = vW.xz / 1.7; Lay a = layer( uv, 6.0, dFdx( uv ), dFdy( uv ) ); float aa = fwidth( vUvR.x ) + 0.01; float k = 1.0;
    if ( vAux.x < 0.5 ) { float q = abs( fract( vUvR.x / 1.1 ) - 0.5 ) * 1.1; k = 1.0 - smoothstep( 0.27 - aa, 0.27 + aa, q ); }
    diffuseColor.rgb = vec3( 0.62, 0.61, 0.57 ) * mix( 1.0, 0.7, uWet ); diffuseColor.a = k * smoothstep( 0.2, 0.55, a.h + 0.08 ) * 0.9; gR = mix( 0.65, 0.15, uWet );
  `, 'varying vec2 vUvR; varying vec4 vAux;', 'vUvR = uv; vAux = aux;', 'attribute vec4 aux; varying vec2 vUvR; varying vec4 vAux;');
}

/** Bridge, tunnel and quay. aux.x: 0 concrete, 1 tiles, 2 lamp, 3 painted steel. */
export function concreteMaterial(t: GroundTextures) {
  return common(std({ side: THREE.DoubleSide }), t.walls, 'concrete', /* glsl */ `
    float kind = vAux.x; vec2 uv = vUvR / 4.0; vec2 dx = dFdx( uv ), dy = dFdy( uv ); Lay a = layer( uv, kind < 0.5 ? 0.0 : kind < 1.5 ? 7.0 : 5.0, dx, dy ); vec3 c = a.c; gR = a.r;
    if ( ! gl_FrontFacing ) gN = - gN;
    float big = texture( tC, vec3( vW.xy / 23.0 + vW.z / 31.0, 0.0 ) ).a; c *= 0.7 + 0.5 * big;
    if ( kind > 2.5 ) { c = vec3( 0.13, 0.27, 0.25 ) * ( 0.75 + 0.5 * a.h ); gR = 0.45; gM = 0.0; }
    if ( kind > 1.5 && kind < 2.5 ) { gE = vec3( 1.0, 0.74, 0.42 ) * 7.0; c = vec3( 0.8 ); }
    if ( vW.y < 1.2 ) c *= mix( vec3( 0.35, 0.42, 0.3 ), vec3( 1.0 ), smoothstep( - 0.2, 1.2, vW.y + big * 0.6 ) );
    c *= mix( 1.0, 0.72, uWet ); gR = mix( gR, gR * 0.6, uWet ); diffuseColor.rgb = c; gO = a.o;
    vec3 t1 = normalize( dFdx( vW ) * dy.y - dFdy( vW ) * dx.y + 1e-6 ), t2 = normalize( cross( gN, t1 ) ); gN = normalize( gN + ( t1 * a.n.x + t2 * a.n.y ) * 0.4 );
  `, 'varying vec2 vUvR; varying vec4 vAux;', 'vUvR = uv; vAux = aux;', 'attribute vec4 aux; varying vec2 vUvR; varying vec4 vAux;');
}

export function railMaterial(t: GroundTextures) {
  return common(std({ side: THREE.DoubleSide }), t.walls, 'rail', /* glsl */ `
    vec2 uv = vUvR * vec2( 0.4, 0.3 ); Lay a = layer( uv, 5.0, dFdx( uv ), dFdy( uv ) ); if ( ! gl_FrontFacing ) gN = - gN;
    diffuseColor.rgb = a.c * 1.15; gR = a.r + 0.08; gM = 0.65; float bend = sin( vUvR.y * 18.85 ); if ( vAux.x < 0.5 ) gN = normalize( gN + vec3( 0.0, bend * 0.5, 0.0 ) );
    // Amber reflectors answer the headlights.
    if ( vAux.x < 0.5 ) { float k = abs( fract( vUvR.x / 12.0 ) - 0.5 ) * 12.0; if ( k < 0.09 && abs( vUvR.y - 0.5 ) < 0.13 ) { diffuseColor.rgb = vec3( 0.7, 0.35, 0.04 ); gM = 0.0; gE = vec3( 1.0, 0.45, 0.05 ) * uNight * 1.3; } }
  `, 'varying vec2 vUvR; varying vec4 vAux;', 'vUvR = uv; vAux = aux;', 'attribute vec4 aux; varying vec2 vUvR; varying vec4 vAux;');
}

/** Sea and inlet. Depth comes from the terrain height map. */
export function waterMaterial(t: GroundTextures) {
  const size = (CELL * (GRID - 1)).toFixed(1), org = ORIGIN.toFixed(1), n = GRID.toFixed(1);
  const m = std({ transparent: true, roughness: 0.06 });
  return common(m, t.ground, 'water', /* glsl */ `
    float dist = length( vW - cameraPosition ); vec2 p = vW.xz;
    vec2 cuv = ( ( p - ( ${org} ) ) / ${size} * ( ${n} - 1.0 ) + 0.5 ) / ${n}; float bed = texture2D( tHeight, cuv ).r; if ( cuv.x < 0.0 || cuv.y < 0.0 || cuv.x > 1.0 || cuv.y > 1.0 ) bed = - 18.0;
    float depth = max( - bed, 0.0 );
    // Three drifting ripple layers taken from the sand and rock normals.
    vec2 w = vec2( 0.0 ); float T = uTime;
    #define RIP( S, V, L, C, N, K ) { mat2 R = mat2( C, N, - ( N ), C ); vec2 q = R * p / S; w += K * ( transpose( R ) * ( textureGrad( tD, vec3( q + V * T, L ), dFdx( q ), dFdy( q ) ).xy * 2.0 - 1.0 ) ); }
    RIP( 7.0, vec2( 0.021, 0.034 ), 2.0, 0.93, 0.36, 0.7 ) RIP( 19.0, vec2( - 0.022, 0.016 ), 3.0, 0.42, 0.9, 0.7 ) RIP( 31.0, vec2( - 0.012, 0.016 ), 2.0, - 0.3, 0.95, 0.9 ) RIP( 97.0, vec2( 0.004, - 0.005 ), 3.0, 0.8, - 0.6, 0.8 )
    float calm = smoothstep( 1800.0, 80.0, dist ); gN = normalize( vec3( w.x * 0.2 * ( 0.25 + 0.75 * calm ), 1.0, w.y * 0.2 * ( 0.25 + 0.75 * calm ) ) );
    vec3 deep = vec3( 0.006, 0.035, 0.05 ), shallow = vec3( 0.05, 0.17, 0.15 ); vec3 c = mix( shallow, deep, smoothstep( 0.3, 7.0, depth ) );
    float swash = sin( T * 0.7 + p.y * 0.05 + p.x * 0.03 ) * 0.22; float foam = smoothstep( 0.75 + swash, 0.1 + swash, depth ) * smoothstep( 0.35, 0.7, texture( tC, vec3( p / 7.0 + vec2( T * 0.02, 0.0 ), 3.0 ) ).a + 0.12 );
    float crest = smoothstep( 0.62, 0.8, texture( tC, vec3( p / 90.0 + T * 0.004, 1.0 ) ).a ) * smoothstep( 0.72, 0.9, texture( tC, vec3( p / 14.0 - T * 0.012, 3.0 ) ).a ) * 0.35; foam = max( foam, crest );
    c = mix( c, vec3( 0.72, 0.76, 0.76 ), foam ); diffuseColor.rgb = c; gR = mix( mix( 0.09, 0.2, smoothstep( 200.0, 1500.0, dist ) ), 0.7, foam );
    diffuseColor.a = clamp( smoothstep( - 0.02, 1.7, depth ) * 0.5 + 0.45 * smoothstep( 0.0, 5.0, depth ) + foam * 0.5, 0.0, 1.0 ) * smoothstep( - 0.05, 0.08, depth );
  `, 'uniform sampler2D tHeight;', '', '', { tHeight: { value: t.height } });
}
export { G };
