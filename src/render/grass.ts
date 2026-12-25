import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Clearance } from '../world/clearance';
import { CELL, GRID, ORIGIN } from '../world/terrain';
import { fieldTime } from './field';
import { G, hook, inject } from './globals';

/** Tufts of grass that wrap around the camera. Position and height come from textures, so nothing is uploaded per frame. */
export class Grass {
  readonly mesh: THREE.Mesh;
  private u = { uCam: { value: new THREE.Vector3() }, uClear: { value: null as THREE.Texture | null } };
  private clear: THREE.DataTexture;
  constructor(tuft: THREE.BufferGeometry, leaves: THREE.Texture, cover: THREE.Texture, height: THREE.Texture, clearance: Clearance, amount: number, a2c: boolean) {
    const n = Math.round(9000 * amount), box = 64, g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4), r = new Rng(77);
    g.index = tuft.index; for (const [k, v] of Object.entries(tuft.attributes)) g.setAttribute(k, v);
    for (let i = 0; i < a.length; i++) a[i] = r.next();
    g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    this.clear = new THREE.DataTexture(clearance.d, GRID, GRID, THREE.RedFormat); this.clear.minFilter = this.clear.magFilter = THREE.LinearFilter; this.clear.unpackAlignment = 1; this.clear.needsUpdate = true;
    this.u.uClear.value = this.clear;
    const m = hook(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: a2c }), 'grass', (s) => {
      Object.assign(s.uniforms, this.u, { uFieldTime: fieldTime, uLeaves: { value: leaves }, tCover: { value: cover }, tHeight: { value: height }, uWind: G.uTime });
      inject(s, 'vertexShader', '#include <common>', 'attribute vec4 iSeed; attribute vec4 leaf; uniform vec3 uCam; uniform float uFieldTime; uniform sampler2D tCover, tHeight, uClear; varying vec2 vUvL; varying vec2 vMix;');
      inject(s, 'vertexShader', '#include <beginnormal_vertex>', 'objectNormal = vec3( 0.0, 1.0, 0.0 );');
      inject(s, 'vertexShader', '#include <begin_vertex>', `
        vec2 gp = iSeed.xy * ${box.toFixed(1)}; gp = uCam.xz + mod( gp - uCam.xz, ${box.toFixed(1)} ) - ${(box / 2).toFixed(1)};
        vec2 tc = ( ( gp - ( ${ORIGIN.toFixed(1)} ) ) / ${CELL.toFixed(1)} + 0.5 ) / ${GRID.toFixed(1)};
        vec4 cv = texture2D( tCover, tc ); float cl = texture2D( uClear, tc ).r * 255.0; float hy = texture2D( tHeight, tc ).r;
        vec2 dd = vec2( 1.0 / ${GRID.toFixed(1)}, 0.0 ); float sl = abs( texture2D( tHeight, tc + dd.xy ).r - hy ) + abs( texture2D( tHeight, tc + dd.yx ).r - hy );
        float d = length( gp - uCam.xz ); float ok = step( cv.r, 0.4 + 0.2 * iSeed.w ) * step( cv.b, 0.35 ) * step( cv.a, 0.3 ) * smoothstep( 1.4, 2.6, cl + iSeed.w ) * step( sl, 3.4 ) * step( 1.4, hy ) * step( hy, 190.0 ) * smoothstep( ${(box / 2).toFixed(1)}, ${(box / 2 - 9).toFixed(1)}, d );
        float an = iSeed.z * 6.283, sc = ok * ( 0.55 + 0.75 * iSeed.w ) * mix( 1.0, 0.72, cv.g ); transformed = vec3( transformed.x * cos( an ) + transformed.z * sin( an ), transformed.y, - transformed.x * sin( an ) + transformed.z * cos( an ) ) * sc;
        float w = position.y * position.y * 0.32 * sc; transformed.x += sin( uFieldTime * 1.9 + gp.x * 0.35 + gp.y * 0.2 ) * w; transformed.z += cos( uFieldTime * 1.5 + gp.x * 0.2 ) * w * 0.6;
        transformed += vec3( gp.x, hy - 0.03, gp.y ); vUvL = uv; vMix = vec2( position.y, iSeed.w );`);
      inject(s, 'fragmentShader', '#include <common>', 'uniform sampler2D uLeaves; varying vec2 vUvL; varying vec2 vMix;');
      inject(s, 'fragmentShader', '#include <map_fragment>', 'vec4 lf = texture2D( uLeaves, vUvL ); float al = clamp( ( lf.a - 0.38 ) / max( fwidth( lf.a ), 0.02 ) + 0.5, 0.0, 1.0 ); diffuseColor = vec4( lf.rgb * mix( 0.5, 1.12, clamp( vMix.x * 2.2, 0.0, 1.0 ) ) * mix( vec3( 0.8, 0.95, 0.75 ), vec3( 1.3, 1.1, 0.8 ), vMix.y ) * mix( 1.0, 0.75, uWet ), al );', 'replace');
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
  }
  update(cam: THREE.Vector3) { this.u.uCam.value.copy(cam); }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.clear.dispose(); }
}
