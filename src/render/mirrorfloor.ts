import * as THREE from 'three';
import type { Quality } from '../data/quality';
import { hook, inject } from './globals';

/** Sealed concrete floor that shows a soft mirror image of what stands on it. */
export class MirrorFloor {
  readonly mesh: THREE.Mesh;
  private rt: THREE.WebGLRenderTarget;
  private cam = new THREE.PerspectiveCamera();
  private mat4 = new THREE.Matrix4();
  private share: number;

  constructor(q: Quality) {
    this.share = q.name === 'low' ? 0.35 : q.name === 'medium' ? 0.5 : 0.75;
    this.rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const u = { tMirror: { value: this.rt.texture }, uMirror: { value: this.mat4 } };
    const m = hook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0 }), 'mirrorfloor', (s) => {
      Object.assign(s.uniforms, u);
      inject(s, 'vertexShader', '#include <common>', 'uniform mat4 uMirror; varying vec4 vMir; varying vec3 vP;');
      inject(s, 'vertexShader', '#include <begin_vertex>', 'vP = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vMir = uMirror * vec4( vP, 1.0 );');
      inject(s, 'fragmentShader', '#include <common>', `uniform sampler2D tMirror; varying vec4 vMir; varying vec3 vP; float gWear = 0.0;
        float fh( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
        float fn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( fh( i ), fh( i + vec2( 1, 0 ) ), f.x ), mix( fh( i + vec2( 0, 1 ) ), fh( i + 1.0 ), f.x ), f.y ); }
        float bar( float c, float h, float v ) { float w = fwidth( v ) + 1e-5; return 1.0 - smoothstep( h - w, h + w, abs( v - c ) ); }`);
      inject(s, 'fragmentShader', '#include <map_fragment>', `vec2 p = vP.xz; float a = fn( p * 1.3 ) * 0.5 + fn( p * 4.1 ) * 0.3 + fn( p * 17.0 ) * 0.2, sp = fh( floor( p * 260.0 ) );
        vec3 c = vec3( 0.135, 0.135, 0.13 ) * ( 0.72 + 0.55 * a ); c *= 1.0 + ( sp - 0.5 ) * 0.22 * ( 1.0 - smoothstep( 0.3, 1.0, fwidth( p.x ) * 260.0 ) );
        // Saw cuts every three metres, the bay marked out in yellow, and old tyre marks leading in.
        float cut = max( bar( 0.0, 0.004, mod( p.x + 1.5, 3.0 ) - 1.5 + step( 100.0, p.x ) ), bar( 0.0, 0.004, mod( p.y + 3.0, 3.0 ) - 1.5 ) );
        float edge = max( bar( 1.75, 0.05, abs( p.x ) ) * step( abs( p.y ), 3.2 ), bar( 3.15, 0.05, abs( p.y ) ) * step( abs( p.x ), 1.8 ) * step( 1.1, abs( p.x ) ) );
        float worn = smoothstep( 0.28, 0.5, fn( p * 6.0 ) * 0.6 + fn( p * 23.0 ) * 0.4 );
        c = mix( c, vec3( 0.62, 0.36, 0.01 ), edge * worn * 0.9 );
        float tracks = exp( - pow( ( abs( p.x ) - 0.78 ) / 0.1, 2.0 ) ) * smoothstep( 6.0, - 4.0, p.y ) * ( 0.3 + 0.7 * fn( vec2( p.x * 40.0, p.y * 1.5 ) ) );
        c *= 1.0 - 0.32 * tracks; c *= 1.0 - 0.7 * cut; gWear = max( tracks * 0.6, cut ) + ( a - 0.5 ) * 0.5; diffuseColor.rgb = c;`, 'replace');
      inject(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness + gWear * 0.3, 0.2, 0.9 );', 'replace');
      // The room's own reflection comes from the mirror picture, so the blurred cube is turned down.
      inject(s, 'fragmentShader', '#include <opaque_fragment>', `{ vec2 uv = vMir.xy / vMir.w; float cosT = clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), f = 0.05 + 0.62 * pow( 1.0 - cosT, 3.2 );
        float rough = 0.6 + gWear, j = fh( gl_FragCoord.xy ) * 6.283; vec3 r = vec3( 0.0 );
        for ( int i = 0; i < 6; i ++ ) { float an = j + float( i ) * 2.4, rd = sqrt( ( float( i ) + 0.5 ) / 6.0 ) * 0.0055 * ( 0.6 + rough ); r += textureLod( tMirror, uv + vec2( cos( an ), sin( an ) * 1.7 ) * rd, 1.4 ).rgb; }
        outgoingLight = totalDiffuse + min( r / 6.0, vec3( 5.0 ) ) * f * clamp( 1.0 - gWear * 0.7, 0.25, 1.1 ); }`, 'before');
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(18, 16.8).rotateX(-Math.PI / 2), m);
    this.mesh.receiveShadow = true;
  }

  /** Takes the mirror picture for this camera. Call before drawing the scene. */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const s = r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(64, Math.round(s.x * this.share)), h = Math.max(64, Math.round(s.y * this.share));
    if (w !== this.rt.width || h !== this.rt.height) this.rt.setSize(w, h);
    // Look from below the floor at the same things, upside down.
    const v = this.cam, e = cam.matrixWorld.elements, dir = new THREE.Vector3(-e[8]!, -e[9]!, -e[10]!);
    v.position.set(cam.position.x, -cam.position.y, cam.position.z); v.up.set(0, -1, 0);
    v.lookAt(v.position.x + dir.x, v.position.y - dir.y, v.position.z + dir.z);
    v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert();
    this.mat4.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    this.mesh.visible = false;
    const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, v); r.setRenderTarget(null);
    r.shadowMap.autoUpdate = auto; this.mesh.visible = true;
  }
}
