import * as THREE from 'three';

/**
 * Uniforms shared by every lit material. The objects are shared by reference, so one write
 * per frame reaches all programs.
 */
export const G = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFogColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
  uFogGlow: { value: new THREE.Color(1, 0.7, 0.4) },
  /** density, height falloff, glow strength, start distance */
  uFogParams: { value: new THREE.Vector4(0.0002, 0.006, 0.6, 0) },
  uTime: { value: 0 },
  uWet: { value: 0 },
  uRain: { value: 0 },
  /** 0 day to 1 full night, drives lit windows and lamps. */
  uNight: { value: 0 },
  uLampMap: { value: null as THREE.Texture | null },
  uLampOn: { value: 0 },
  /** Player headlights: position, direction, colour times strength. */
  uHeadPos: { value: new THREE.Vector3() },
  uHeadDir: { value: new THREE.Vector3(0, 0, -1) },
  uHeadColor: { value: new THREE.Color(0, 0, 0) },
  /** Extra darkening of sky light, used inside the tunnel. */
  uSkyLight: { value: 1 },
  uPortalPos: { value: [new THREE.Vector3(0, -999, 0), new THREE.Vector3(0, -999, 0)] },
  uPortalDir: { value: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0)] },
  uPortalSize: { value: [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)] },
};

const DECL = /* glsl */ `
uniform vec3 uSunDir, uFogColor, uFogGlow, uHeadPos, uHeadDir, uHeadColor;
uniform vec4 uFogParams;
uniform float uTime, uWet, uRain, uNight, uLampOn, uSkyLight;
uniform sampler2D uLampMap;
uniform vec3 uPortalPos[ 2 ];
/** 1 under the open sky, 0 deep inside the tunnel. */
float skyOpen( vec3 p ) {
  vec2 a = uPortalPos[ 0 ].xz, d = uPortalPos[ 1 ].xz - a;
  float l = length( d );
  if ( l < 1.0 ) return 1.0;
  d /= l;
  vec2 r = p.xz - a;
  float t = dot( r, d ), w = abs( r.x * d.y - r.y * d.x );
  float y = mix( uPortalPos[ 0 ].y, uPortalPos[ 1 ].y, clamp( t / l, 0.0, 1.0 ) );
  if ( w > 40.0 || p.y > y + 8.4 || p.y < y - 4.0 ) return 1.0;
  float inside = min( t, l - t );
  return 1.0 - smoothstep( - 1.0, 26.0, inside );
}
vec3 atmosphere( vec3 dir ) {
  float g = max( dot( normalize( vec3( dir.x, dir.y * 0.4, dir.z ) ), uSunDir ), 0.0 );
  return uFogColor + uFogGlow * ( 0.35 * g * g + 0.65 * pow( g, 9.0 ) ) * uFogParams.z;
}
vec3 applyFog( vec3 col, vec3 toPoint ) {
  float d = length( toPoint );
  vec3 dir = toPoint / max( d, 1e-4 );
  float k = uFogParams.y;
  float dy = dir.y * d;
  float h = exp( - k * max( cameraPosition.y, 0.0 ) ) * ( abs( dy ) > 0.01 ? ( 1.0 - exp( - k * dy ) ) / ( k * dy ) : 1.0 );
  float f = 1.0 - exp( - max( d - uFogParams.w, 0.0 ) * uFogParams.x * h );
  return mix( col, atmosphere( dir ), clamp( f, 0.0, 1.0 ) );
}
`;

function patch(name: keyof typeof THREE.ShaderChunk, from: string | RegExp, to: string) {
  const src = THREE.ShaderChunk[name];
  const hit = typeof from === 'string' ? src.includes(from) : from.test(src);
  if (!hit) throw new Error(`three.js shader chunk ${name} changed, patch anchor missing`);
  THREE.ShaderChunk[name] = src.replace(from as string, () => to);
}

/**
 * Nine bilinear depth comparisons that add up to a smooth 5 x 5 texel tent. The usual rotated-noise sampling
 * turns soft edges into a halftone on smooth paint.
 */
const TENT = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
float tentShadow( sampler2DShadow map, vec2 size, float bias, float spread, vec3 p ) {
  p.z += bias; if ( p.z > 1.0 ) return 1.0;
  vec2 uv = p.xy * size, base = floor( uv + 0.5 ), f = uv + 0.5 - base; base = ( base - 0.5 ) / size; vec2 k = spread / size;
  vec3 wx = vec3( 4.0 - 3.0 * f.x, 7.0, 1.0 + 3.0 * f.x ), wy = vec3( 4.0 - 3.0 * f.y, 7.0, 1.0 + 3.0 * f.y );
  vec3 ox = vec3( ( 3.0 - 2.0 * f.x ) / wx.x - 2.0, ( 3.0 + f.x ) / 7.0, f.x / wx.z + 2.0 ), oy = vec3( ( 3.0 - 2.0 * f.y ) / wy.x - 2.0, ( 3.0 + f.y ) / 7.0, f.y / wy.z + 2.0 );
  #define TAP( I, J ) wx[ I ] * wy[ J ] * texture( map, vec3( base + vec2( ox[ I ], oy[ J ] ) * k, p.z ) )
  return ( TAP( 0, 0 ) + TAP( 1, 0 ) + TAP( 2, 0 ) + TAP( 0, 1 ) + TAP( 1, 1 ) + TAP( 2, 1 ) + TAP( 0, 2 ) + TAP( 1, 2 ) + TAP( 2, 2 ) ) / 144.0;
}
#endif
`;

const DIR_BLOCK = /#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/;

/**
 * All directional lights are cascades of one sun. They share colour and direction; the smallest
 * cascade that contains the point supplies its shadow and fades into the next one.
 */
const SUN_BLOCK = /* glsl */ `
vec3 gWorld = cameraPosition + transpose( mat3( viewMatrix ) ) * geometryPosition;
float gOpen = skyOpen( gWorld );
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  directLight.color *= smoothstep( 0.5, 0.95, gOpen );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  if ( receiveShadow && dot( geometryNormal, directLight.direction ) > -0.2 ) {
    // Nearest cascade first; the next one is read only where the first fades out.
    float sunShadow = 0.0, left = 1.0, cw; vec3 cs;
    #define CASCADE( I, FADE ) if ( left > 0.0 ) { cs = abs( vDirectionalShadowCoord[ I ].xyz - 0.5 ) * 2.0; cw = left * ( 1.0 - smoothstep( FADE, 0.98, max( cs.x, cs.y ) ) ); if ( cw > 0.0 ) sunShadow += cw * mix( 1.0, tentShadow( directionalShadowMap[ I ], directionalLightShadows[ I ].shadowMapSize, directionalLightShadows[ I ].shadowBias, directionalLightShadows[ I ].shadowRadius, vDirectionalShadowCoord[ I ].xyz ), directionalLightShadows[ I ].shadowIntensity ); left -= cw; }
    CASCADE( 0, 0.86 )
    #if NUM_DIR_LIGHT_SHADOWS > 1
      CASCADE( 1, 0.86 )
    #endif
    #if NUM_DIR_LIGHT_SHADOWS > 2
      CASCADE( 2, 0.8 )
    #endif
    sunShadow += left;
    directLight.color *= sunShadow;
  }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_Direct )
{
  mat3 v2w = transpose( mat3( viewMatrix ) );
  vec3 wPos = gWorld;
  if ( uHeadColor.r > 0.0 ) {
    vec3 L = uHeadPos - wPos;
    float dl = length( L );
    L /= dl;
    vec3 f = uHeadDir;
    float along = dot( - L, f );
    vec3 hn = v2w * geometryNormal, toP = wPos - uHeadPos;
    // What the eye gets back from the road right around the car, so that its edges can be read in the dark.
    float ahead = dot( toP, f ), aside = length( toP - f * ahead );
    float spill = exp( - pow( max( ahead - 3.0, - ahead * 0.55 ) / 9.0, 2.0 ) - aside * aside / 42.0 ) * ( 0.1 + 0.9 * max( hn.y, 0.0 ) );
    reflectedLight.directDiffuse += uHeadColor * 0.0092 * spill * diffuseColor.rgb;
    if ( along > 0.6 && dl < 160.0 ) {
      vec3 r = normalize( cross( f, vec3( 0.0, 1.0, 0.0 ) ) );
      float sx = dot( - L, r ) / along, sy = - L.y - f.y;
      // Two lobes side by side, cut off above the horizon like a dipped beam.
      float lobes = exp( - pow( ( abs( sx ) - 0.1 ) * 3.6, 2.0 ) ) + 0.3 * exp( - sx * sx * 5.0 );
      float cut = smoothstep( 0.075, - 0.01, sy ) * smoothstep( - 0.62, - 0.05, sy );
      float att = lobes * cut * smoothstep( 160.0, 40.0, dl ) / ( 1.0 + 0.004 * dl * dl );
      // Grazing light on a rough road scatters far more than a flat surface would.
      reflectedLight.directDiffuse += uHeadColor * att * 0.03 * smoothstep( 1.0, 7.0, dl ) * max( hn.y, 0.0 ) * diffuseColor.rgb;
      directLight.color = uHeadColor * att;
      directLight.direction = normalize( mat3( viewMatrix ) * L );
      directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
  if ( uLampOn > 0.0 ) {
    vec4 lamp = texture2D( uLampMap, wPos.xz / 3200.0 + 0.5 );
    float above = wPos.y - lamp.a * 255.0;
    vec3 wn = v2w * geometryNormal;
    float hemi = 0.5 + 0.5 * wn.y;
    vec3 lit = lamp.rgb * lamp.rgb * uLampOn * smoothstep( 15.0, 5.0, above );
    reflectedLight.directDiffuse += lit * 1.7 * hemi * diffuseColor.rgb;
    // Lamps mirrored in paint, glass and wet asphalt.
    vec3 rv = reflect( - normalize( v2w * geometryViewDir ), wn ); float gls = 1.0 - material.roughness, fres = 0.05 + 0.95 * pow( 1.0 - clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 ), 5.0 );
    #ifdef USE_CLEARCOAT
    gls = max( gls, material.clearcoat );
    #endif
    reflectedLight.directSpecular += lit * 2.4 * fres * gls * gls * smoothstep( - 0.05, 0.7, rv.y );
  }
  if ( gOpen < 0.99 ) {
    // Tunnel lamps: warm light from above.
    vec3 wn = v2w * geometryNormal;
    reflectedLight.directDiffuse += vec3( 1.0, 0.78, 0.5 ) * 0.5 * ( 1.0 - gOpen ) * ( 0.55 + 0.45 * wn.y ) * diffuseColor.rgb;
  }
}
#endif
`;

let done = false;
/** Must run before the first material compiles. */
export function installShaderPatches() {
  if (done) return;
  done = true;
  THREE.ShaderChunk.shadowmap_pars_fragment += TENT;
  patch('lights_fragment_begin', DIR_BLOCK, SUN_BLOCK);
  // The sun in polished paint is brighter than a half float can hold. Infinity would come out of the tone curve as a black dot.
  patch('opaque_fragment', 'vec4( outgoingLight,', 'vec4( clamp( outgoingLight, 0.0, 400.0 ),');
  // Sky light is dimmed where there is no sky.
  // Less blue in the shade than a clear sky would really give; reads closer to how the eye adapts.
  THREE.ShaderChunk.lights_fragment_end = `
  #if defined( RE_IndirectDiffuse )
  irradiance = mix( vec3( dot( irradiance, vec3( 0.3, 0.55, 0.15 ) ) ) * vec3( 1.04, 1.0, 0.96 ), irradiance, 0.5 );
  #endif
  ` + THREE.ShaderChunk.lights_fragment_end + /* glsl */ `
  float gSky = uSkyLight * mix( 0.05, 1.0, gOpen );
  reflectedLight.indirectDiffuse *= gSky;
  reflectedLight.indirectSpecular *= gSky;
  #ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= gSky;
  #endif
  `;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogView;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogView = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogView;\n#endif';
  THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = applyFog( gl_FragColor.rgb, vFogView );\n#endif';
  THREE.ShaderChunk.common += `\n#ifdef STANDARD\n#define HAS_GLOBALS\n#endif\n`;
  THREE.Material.prototype.onBeforeCompile = function (shader) { withGlobals(shader); };
}

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/** Adds the shared uniforms and helper functions. Custom hooks call this first. */
export function withGlobals(shader: Shader) {
  if (!shader.fragmentShader.includes('#include <common>')) return;
  Object.assign(shader.uniforms, G);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${DECL}`);
}

/** Shorthand for materials with their own shader edits. `key` separates cached programs. */
export function hook<M extends THREE.Material>(mat: M, key: string, fn: (s: Shader) => void): M {
  mat.onBeforeCompile = (s) => { withGlobals(s); fn(s); };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export function inject(s: Shader, where: 'vertexShader' | 'fragmentShader', anchor: string, code: string, mode: 'after' | 'before' | 'replace' = 'after') {
  if (!s[where].includes(anchor)) throw new Error(`shader anchor missing: ${anchor}`);
  s[where] = s[where].replace(anchor, () => (mode === 'after' ? `${anchor}\n${code}` : mode === 'before' ? `${code}\n${anchor}` : code));
}
