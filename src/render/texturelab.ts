import * as THREE from 'three';

/**
 * Bakes tiling textures on the GPU at load. Every layer is one GLSL function that returns colour,
 * height and roughness for a periodic uv. Colour is stored with gamma 2 and squared on read.
 *
 * colour array: rgb = colour, a = height. detail array: rg = normal, b = roughness, a = cavity.
 */
const LIB = /* glsl */ `
precision highp float;
vec2 h22( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
float h21( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float vn( vec2 p, float per ) { vec2 i = floor( p ), f = fract( p ); f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
  #define H( o ) h21( mod( i + o, per ) + per * 0.37 )
  return mix( mix( H( vec2( 0, 0 ) ), H( vec2( 1, 0 ) ), f.x ), mix( H( vec2( 0, 1 ) ), H( vec2( 1, 1 ) ), f.x ), f.y ); }
float fbm( vec2 uv, float f, int oct, float gain ) { float a = 1.0, s = 0.0, n = 0.0; for ( int i = 0; i < 8; i ++ ) { if ( i >= oct ) break; s += a * vn( uv * f + float( i ) * 7.0, f ); n += a; a *= gain; f *= 2.0; } return s / n; }
/** Nearest and second distance, and cell id. */
vec3 worley( vec2 p, float per, float jit ) { vec2 i = floor( p ), f = fract( p ); float a = 9.0, b = 9.0, id = 0.0;
  for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) { vec2 g = vec2( x, y ); vec2 c = mod( i + g, per ); vec2 o = mix( vec2( 0.5 ), h22( c + per ), jit );
    float d = length( g + o - f ); if ( d < a ) { b = a; a = d; id = h21( c + 0.5 ); } else if ( d < b ) b = d; }
  return vec3( a, b, id ); }
/** Dashes thrown on the tile in random directions: grass blades, needles, scratches. */
float blades( vec2 uv, float cells, float len, float wid, float seed ) { vec2 p = uv * cells, i = floor( p ), f = fract( p ); float r = 0.0;
  for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) { vec2 g = vec2( x, y ), c = mod( i + g, cells ) + seed; vec2 o = h22( c ); float a = h21( c + 9.1 ) * 6.283;
    vec2 d = f - g - o, t = vec2( cos( a ), sin( a ) ); float l = dot( d, t ), w = abs( dot( d, vec2( - t.y, t.x ) ) );
    r = max( r, ( 1.0 - smoothstep( wid * 0.3, wid, w ) ) * smoothstep( len, len * 0.4, abs( l ) ) * ( 0.4 + 0.6 * h21( c + 3.3 ) ) ); }
  return r; }
`;

const GROUND: string[] = [
  // 0 meadow grass
  `float a = blades( uv, 26.0, 0.9, 0.13, 1.0 ), b = blades( uv, 40.0, 0.8, 0.16, 5.0 ), d = blades( uv, 18.0, 0.8, 0.09, 11.0 );
   float n = fbm( uv, 5.0, 5, 0.55 ); h = max( max( a, b * 0.8 ), d ) * 0.8 + n * 0.3;
   c = mix( vec3( 0.045, 0.06, 0.018 ), vec3( 0.16, 0.205, 0.055 ), h ); c = mix( c, vec3( 0.27, 0.25, 0.095 ), d * 0.55 * n + b * 0.12 ); r = 0.93;`,
  // 1 forest floor: needles, leaf litter, moss
  `float n = fbm( uv, 6.0, 6, 0.55 ), a = blades( uv, 34.0, 0.7, 0.09, 2.0 ), b = blades( uv, 22.0, 0.6, 0.1, 8.0 ), m = smoothstep( 0.5, 0.68, fbm( uv + 0.3, 4.0, 4, 0.5 ) );
   vec3 w = worley( uv * 20.0, 20.0, 1.0 ); h = n * 0.5 + max( a, b ) * 0.45 + ( 1.0 - w.x ) * 0.15;
   c = mix( vec3( 0.055, 0.037, 0.02 ), vec3( 0.17, 0.105, 0.05 ), n ); c += vec3( 0.13, 0.075, 0.03 ) * max( a, b ) * 0.7; c = mix( c, vec3( 0.07, 0.1, 0.025 ) * ( 0.6 + n ), m * 0.8 ); r = 0.95;`,
  // 2 sand with wind ripples
  `float w = fbm( uv, 3.0, 4, 0.5 ), g = fbm( uv, 64.0, 2, 0.6 ); float rip = sin( ( uv.y * 14.0 + uv.x * 3.0 + w * 2.2 ) * 6.2831853 ) * 0.5 + 0.5;
   h = rip * 0.45 + w * 0.4 + g * 0.18; c = mix( vec3( 0.42, 0.285, 0.155 ), vec3( 0.62, 0.45, 0.27 ), w * 0.55 + rip * 0.18 + g * 0.28 ); r = 0.92;`,
  // 3 broken rock: folded noise stretched along the bedding, with a few open joints
  `vec2 q = uv + ( vec2( fbm( uv, 5.0, 4, 0.55 ), fbm( uv + 0.37, 5.0, 4, 0.55 ) ) - 0.5 ) * 0.18; float n = fbm( uv, 8.0, 6, 0.6 );
   float r1 = clamp( abs( fbm( q * vec2( 1.0, 2.0 ), 4.0, 5, 0.55 ) - 0.5 ) * 5.5, 0.0, 1.0 ), r2 = clamp( abs( fbm( q * vec2( 1.0, 3.0 ) + 0.5, 9.0, 4, 0.6 ) - 0.5 ) * 5.0, 0.0, 1.0 ); float bed = fbm( q * vec2( 1.0, 6.0 ), 3.0, 4, 0.5 ), joint = smoothstep( 0.0, 0.16, r1 );
   h = 0.12 + r1 * 0.34 + r2 * 0.2 + n * 0.3 + bed * 0.14; c = mix( vec3( 0.12, 0.108, 0.095 ), vec3( 0.36, 0.33, 0.29 ), clamp( n * 0.6 + bed * 0.55 + r1 * 0.2 - 0.12, 0.0, 1.0 ) ); c *= 0.62 + 0.26 * joint + 0.16 * r2; r = 0.93 - 0.08 * n;`,
  // 4 gravel and packed dirt
  `vec3 w = worley( uv * 34.0, 34.0, 0.95 ), w2 = worley( uv * 15.0 + 0.2, 15.0, 1.0 ); float n = fbm( uv, 5.0, 5, 0.55 ); float st = smoothstep( 0.5, 0.2, w.x ), s2 = smoothstep( 0.36, 0.14, w2.x ) * step( 0.55, w2.z );
   h = n * 0.35 + st * 0.35 * w.z + s2 * 0.6; c = mix( vec3( 0.2, 0.145, 0.095 ), vec3( 0.35, 0.275, 0.2 ), n ); c = mix( c, vec3( 0.36, 0.33, 0.29 ) * ( 0.5 + 0.8 * w.z ), st * 0.6 ); c = mix( c, vec3( 0.42, 0.39, 0.35 ) * ( 0.5 + 0.7 * w2.z ), s2 ); r = 0.93;`,
  // 5 poured yard concrete with stains
  `float n = fbm( uv, 4.0, 6, 0.6 ), g = fbm( uv, 70.0, 2, 0.6 ); vec2 j = abs( fract( uv * 2.0 ) - 0.5 ); float jo = smoothstep( 0.494, 0.499, max( j.x, j.y ) ); float st = smoothstep( 0.55, 0.8, fbm( uv + 0.21, 3.0, 5, 0.6 ) );
   h = 0.6 + g * 0.18 + n * 0.12 - jo * 0.6; c = vec3( 0.3, 0.29, 0.27 ) * ( 0.62 + 0.45 * n + 0.18 * g ); c *= 1.0 - st * 0.42; c *= 1.0 - jo * 0.6; r = 0.82 - st * 0.16;`,
  // 6 asphalt
  `vec3 w = worley( uv * 90.0, 90.0, 0.9 ); float g = fbm( uv, 100.0, 2, 0.6 ), n = fbm( uv, 4.0, 5, 0.55 ); float ag = smoothstep( 0.5, 0.15, w.x );
   vec2 q = uv + ( vec2( vn( uv * 9.0, 9.0 ), vn( uv * 9.0 + 4.0, 9.0 ) ) - 0.5 ) * 0.09; vec3 k = worley( q * 3.0, 3.0, 1.0 ); float crack = 1.0 - smoothstep( 0.0, 0.012, k.y - k.x ); crack *= smoothstep( 0.52, 0.62, vn( uv * 3.0 + 1.0, 3.0 ) );
   h = 0.55 + ag * 0.3 * w.z + g * 0.15 - crack * 0.6; c = vec3( 0.062, 0.062, 0.066 ) * ( 0.7 + 0.6 * n ) + vec3( 0.075, 0.074, 0.072 ) * ag * w.z * w.z; c *= 1.0 - crack * 0.75; r = 0.86 - 0.08 * n;`,
  // 7 city paving slabs
  `vec2 s = uv * vec2( 6.0, 6.0 ); s.x += 0.5 * mod( floor( s.y ), 2.0 ); vec2 id = mod( floor( s ), 6.0 ), f = abs( fract( s ) - 0.5 ); float jo = smoothstep( 0.47, 0.493, max( f.x, f.y ) ); float n = fbm( uv, 6.0, 6, 0.6 ), v = h21( id + 2.0 );
   h = 0.6 + n * 0.15 - jo * 0.5 + v * 0.05; c = vec3( 0.36, 0.34, 0.31 ) * ( 0.66 + 0.24 * v + 0.3 * n ); c *= 1.0 - jo * 0.62; r = 0.8;`,
];

const WALLS: string[] = [
  // 0 cast concrete with shutter lines
  `float n = fbm( uv, 5.0, 6, 0.6 ), g = fbm( uv, 60.0, 2, 0.5 ), v = fbm( vec2( uv.x, uv.y * 0.12 ), 24.0, 3, 0.5 ); float jo = smoothstep( 0.49, 0.498, abs( fract( uv.y * 4.0 ) - 0.5 ) ); vec2 p = abs( fract( uv * vec2( 4.0, 4.0 ) + 0.5 ) - 0.5 ); float hole = 1.0 - smoothstep( 0.018, 0.026, length( p ) );
   h = 0.6 + g * 0.12 + n * 0.1 - jo * 0.35 - hole * 0.6; c = vec3( 0.4, 0.385, 0.36 ) * ( 0.62 + 0.42 * n + 0.1 * g ) * ( 0.86 + 0.22 * v ); c *= ( 1.0 - jo * 0.35 ) * ( 1.0 - hole * 0.6 ); r = 0.84;`,
  // 1 brick
  `vec2 s = uv * vec2( 8.0, 24.0 ); s.x += 0.5 * mod( floor( s.y ), 2.0 ); vec2 id = mod( floor( s ), vec2( 8.0, 24.0 ) ), f = fract( s ); float mx = min( f.x, 1.0 - f.x ) * 3.0, my = min( f.y, 1.0 - f.y ); float br = smoothstep( 0.05, 0.13, min( mx, my ) ); float n = fbm( uv, 8.0, 5, 0.6 ), v = h21( id + 1.0 );
   h = br * ( 0.7 + v * 0.12 ) + n * 0.15; c = mix( vec3( 0.36, 0.33, 0.29 ) * ( 0.6 + 0.5 * n ), mix( vec3( 0.3, 0.1, 0.055 ), vec3( 0.44, 0.19, 0.1 ), v ) * ( 0.6 + 0.6 * n ), br ); r = 0.88;`,
  // 2 corrugated sheet, tint in shader
  `float wv = sin( uv.x * 6.2831853 * 16.0 ) * 0.5 + 0.5; float n = fbm( uv, 5.0, 6, 0.6 ), dr = fbm( vec2( uv.x, uv.y * 0.1 ), 40.0, 3, 0.55 ); float jo = smoothstep( 0.49, 0.497, abs( fract( uv.y * 2.0 ) - 0.5 ) ); float rust = smoothstep( 0.63, 0.8, n * 0.6 + dr * 0.5 );
   h = wv * 0.8 - jo * 0.15; c = vec3( 0.62 ) * ( 0.7 + 0.3 * dr ) * ( 0.75 + 0.25 * wv ); c = mix( c, vec3( 0.24, 0.1, 0.045 ), rust * 0.75 ); c *= 1.0 - jo * 0.3; r = 0.48 + rust * 0.4;`,
  // 3 render / plaster
  `float n = fbm( uv, 4.0, 6, 0.6 ), g = fbm( uv, 48.0, 3, 0.6 ), v = fbm( vec2( uv.x, uv.y * 0.15 ), 16.0, 4, 0.5 ); h = 0.5 + g * 0.35 + n * 0.1; c = vec3( 0.66, 0.64, 0.6 ) * ( 0.72 + 0.3 * n ) * ( 0.84 + 0.24 * v ); r = 0.9;`,
  // 4 timber boards
  `vec2 s = uv * vec2( 8.0, 1.0 ); float id = floor( s.x ), f = fract( s.x ); float gr = fbm( vec2( uv.x * 1.0, uv.y * 0.08 ) + id * 0.13, 64.0, 3, 0.6 ), n = fbm( uv, 5.0, 5, 0.6 ); float jo = smoothstep( 0.44, 0.49, abs( f - 0.5 ) ); float v = h21( vec2( id, 4.0 ) );
   h = 0.6 + gr * 0.25 - jo * 0.6; c = mix( vec3( 0.2, 0.13, 0.075 ), vec3( 0.4, 0.29, 0.18 ), gr * 0.7 + v * 0.3 ) * ( 0.7 + 0.4 * n ); c *= 1.0 - jo * 0.7; r = 0.85;`,
  // 5 galvanised steel
  `float n = fbm( uv, 6.0, 5, 0.6 ); vec3 w = worley( uv * 26.0, 26.0, 1.0 ); h = 0.5 + n * 0.08; c = vec3( 0.46, 0.48, 0.5 ) * ( 0.76 + 0.2 * w.z + 0.16 * n ); r = 0.42 + 0.18 * n;`,
  // 6 roof felt and gravel
  `float g = fbm( uv, 64.0, 2, 0.6 ), n = fbm( uv, 4.0, 5, 0.6 ); float jo = smoothstep( 0.48, 0.496, abs( fract( uv.x * 3.0 ) - 0.5 ) ); h = 0.5 + g * 0.3 - jo * 0.2; c = vec3( 0.2, 0.195, 0.19 ) * ( 0.6 + 0.5 * n + 0.3 * g ); c *= 1.0 - jo * 0.35; r = 0.95;`,
  // 7 glazed tile
  `vec2 s = uv * 16.0; vec2 id = floor( s ), f = abs( fract( s ) - 0.5 ); float jo = smoothstep( 0.45, 0.48, max( f.x, f.y ) ); float v = h21( id ), n = fbm( uv, 5.0, 5, 0.6 ); h = 0.7 - jo * 0.4; c = vec3( 0.62, 0.6, 0.54 ) * ( 0.85 + 0.12 * v ) * ( 0.7 + 0.35 * n ) * ( 1.0 - jo * 0.5 ); r = 0.35 + jo * 0.5;`,
];

export interface TexArray { color: THREE.DataArrayTexture; detail: THREE.DataArrayTexture; dispose(): void; }

const quadVert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

export class TextureLab {
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  constructor(private renderer: THREE.WebGLRenderer, private size: number, private aniso: number) {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  ground() { return this.bake(GROUND, 2.4); }
  walls() { return this.bake(WALLS, 2); }

  private bake(layers: string[], bump: number): TexArray {
    const make = () => {
      const rt = new THREE.WebGLArrayRenderTarget(this.size, this.size, layers.length, {
        depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: this.aniso, type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
      });
      rt.texture.mipmapsAutoUpdate = false;
      return rt;
    };
    const color = make(), detail = make();
    const prev = this.renderer.getRenderTarget();
    const tone = this.renderer.toneMapping;
    layers.forEach((body, i) => {
      const surf = `${LIB}
        varying vec2 vUv;
        void surf( vec2 uv, out vec3 c, out float h, out float r ) { c = vec3( 0.5 ); h = 0.5; r = 0.8; ${body} }`;
      const a = new THREE.ShaderMaterial({ vertexShader: quadVert, depthTest: false, depthWrite: false, fragmentShader: `${surf} void main() { vec3 c; float h, r; surf( vUv, c, h, r ); gl_FragColor = vec4( sqrt( clamp( c, 0.0, 1.0 ) ), clamp( h, 0.0, 1.0 ) ); }` });
      const b = new THREE.ShaderMaterial({
        vertexShader: quadVert, depthTest: false, depthWrite: false, fragmentShader: `${surf}
        void main() { vec3 c; float h, r, hx, hy, q, h2; float e = 1.0 / ${this.size.toFixed(1)}; surf( vUv, c, h, r ); surf( vUv + vec2( e, 0.0 ), c, hx, q ); surf( vUv + vec2( 0.0, e ), c, hy, q ); surf( vUv - vec2( e ) * 3.0, c, h2, q );
        vec2 n = vec2( h - hx, h - hy ) * ${(bump * (this.size / 512) * 3).toFixed(2)}; n /= sqrt( 1.0 + dot( n, n ) );
        gl_FragColor = vec4( n * 0.5 + 0.5, r, clamp( 0.72 + h * 0.4, 0.0, 1.0 ) ); }`,
      });
      const last = i === layers.length - 1;
      for (const [rt, m] of [[color, a], [detail, b]] as const) {
        rt.texture.mipmapsAutoUpdate = last;
        this.quad.material = m;
        this.renderer.setRenderTarget(rt, i);
        this.renderer.render(this.scene, this.cam);
        m.dispose();
      }
    });
    this.renderer.setRenderTarget(prev);
    this.renderer.toneMapping = tone;
    return {
      color: color.texture as THREE.DataArrayTexture, detail: detail.texture as THREE.DataArrayTexture,
      dispose() { color.dispose(); detail.dispose(); },
    };
  }

  dispose() { this.quad.geometry.dispose(); }
}

/** Reads one layer: returns linear colour with height, and perturbs a tangent-space normal. */
export const TEX_GLSL = /* glsl */ `
vec4 texC( sampler2DArray t, vec2 uv, float l ) { vec4 c = texture( t, vec3( uv, l ) ); c.rgb *= c.rgb; return c; }
`;

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, opts: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  draw(c, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = opts.aniso ?? 4;
  return t;
}
