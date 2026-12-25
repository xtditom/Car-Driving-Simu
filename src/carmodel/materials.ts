import * as THREE from 'three';
import { hook, inject } from '../render/globals';

export type Finish = 'gloss' | 'metallic' | 'pearl' | 'satin';
export interface Look { paint: string; finish: Finish; rim: string; roughness?: number; }

/** Emissive strength per lamp kind, see LIGHT in soup.ts. */
export type LampLevels = Float32Array;
export const lampLevels = (): LampLevels => new Float32Array(9);

const PV = 'attribute vec3 tint; attribute vec4 aux; varying vec3 vTint; varying vec4 vPart; varying vec3 vObj;';
const PF = 'varying vec3 vTint; varying vec4 vPart; varying vec3 vObj;';

function dirtCode(c: string) {
  return `float grime = uDirt * clamp( 1.15 - vObj.y * 1.35, 0.0, 1.0 ); grime *= 0.55 + 0.45 * sin( vObj.x * 23.0 + sin( vObj.z * 11.0 ) * 2.0 ) * sin( vObj.z * 17.0 + vObj.y * 9.0 ); grime = clamp( grime, 0.0, 0.9 ); ${c}`;
}

/** Everything one car needs: body paint, trim with lamps, glass and wheels. */
export class CarMaterials {
  readonly lamps = lampLevels();
  readonly dirt = { value: 0 };
  private rimColor = { value: new THREE.Color('#aaaaaa') };
  readonly paint: THREE.MeshPhysicalMaterial;
  readonly trim: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshStandardMaterial;

  constructor(hero: boolean) {
    const u = { uDirt: this.dirt, uLamp: { value: this.lamps }, uRimColor: this.rimColor };
    this.paint = hook(new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.035, roughness: 0.4, metalness: 0.4 }), `paint${hero}`, (s) => {
      Object.assign(s.uniforms, u);
      inject(s, 'vertexShader', '#include <common>', 'varying vec3 vObj;');
      inject(s, 'vertexShader', '#include <begin_vertex>', 'vObj = position;');
      inject(s, 'fragmentShader', '#include <common>', `varying vec3 vObj; uniform float uDirt; float gGrime = 0.0;
        float h13( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }`);
      inject(s, 'fragmentShader', '#include <map_fragment>', `${dirtCode('gGrime = grime;')} diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.095, 0.06 ), gGrime );`, 'replace');
      inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'metalnessFactor *= 1.0 - gGrime; roughnessFactor = mix( roughnessFactor, 0.95, gGrime );');
      if (hero) inject(s, 'fragmentShader', '#include <normal_fragment_maps>', `{ // Metal flake, only where it is big enough to see.
        float fw = length( fwidth( vObj ) ) * 900.0; if ( metalness > 0.2 && fw < 1.6 ) { vec3 c = floor( vObj * 900.0 ); vec3 j = vec3( h13( c ), h13( c + 7.0 ), h13( c + 13.0 ) ) - 0.5; normal = normalize( normal + j * 0.16 * ( 1.0 - smoothstep( 0.6, 1.6, fw ) ) ); } }`);
      inject(s, 'fragmentShader', '#include <clearcoat_normal_fragment_maps>', 'material_grime();'.replace('material_grime();', ''));
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - gGrime;');
    });
    this.trim = hook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }), 'cartrim', (s) => {
      Object.assign(s.uniforms, u);
      inject(s, 'vertexShader', '#include <common>', PV);
      inject(s, 'vertexShader', '#include <begin_vertex>', 'vTint = tint; vPart = aux; vObj = position;');
      inject(s, 'fragmentShader', '#include <common>', `${PF} uniform float uDirt, uLamp[ 9 ]; uniform vec3 uRimColor; float gGrime = 0.0;`);
      inject(s, 'fragmentShader', '#include <map_fragment>', `${dirtCode('gGrime = grime * 0.8;')} diffuseColor.rgb = vTint * mix( vec3( 1.0 ), uRimColor, vPart.w ); if ( vPart.z > 0.5 ) gGrime *= 0.3; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.095, 0.06 ), gGrime );`, 'replace');
      inject(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = mix( vPart.y, 0.95, gGrime );', 'replace');
      inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = vPart.x * ( 1.0 - gGrime );', 'replace');
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= mix( 1.0, mix( 1.0, 0.3, smoothstep( 0.3, 0.75, roughnessFactor ) ), 1.0 - metalnessFactor );');
      inject(s, 'fragmentShader', '#include <emissivemap_fragment>', `{ int k = int( vPart.z + 0.5 ); if ( k > 0 ) { float e = uLamp[ k ]; vec3 lc = k == 3 || k == 4 ? vec3( 1.0, 0.035, 0.012 ) : k > 5 && k < 8 ? vec3( 1.0, 0.36, 0.02 ) : vTint; totalEmissiveRadiance += lc * e; } }`, 'replace');
    });
    this.glass = hook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.FrontSide }), 'carglass', (s) => {
      Object.assign(s.uniforms, u);
      inject(s, 'vertexShader', '#include <common>', PV);
      inject(s, 'vertexShader', '#include <begin_vertex>', 'vTint = tint; vPart = aux; vObj = position;');
      inject(s, 'fragmentShader', '#include <common>', PF);
      inject(s, 'fragmentShader', '#include <map_fragment>', 'diffuseColor.rgb = vTint;', 'replace');
      // Reflections keep full strength however clear the pane is.
      inject(s, 'fragmentShader', '#include <opaque_fragment>', `{ float a = vPart.y; float fr = pow( 1.0 - clamp( abs( dot( normal, normalize( vViewPosition ) ) ), 0.0, 1.0 ), 4.0 ); a = mix( a, 1.0, fr * 0.8 ); gl_FragColor = vec4( totalDiffuse * a + totalSpecular * 1.25, a ); }`, 'replace');
      inject(s, 'fragmentShader', '#include <premultiplied_alpha_fragment>', '', 'replace');
    });
  }

  setLook(l: Look) {
    this.paint.shadowSide = this.trim.shadowSide = THREE.DoubleSide;
    const p = this.paint;
    p.color.set(l.paint);
    this.rimColor.value.set(l.rim);
    const f = { gloss: [0.0, 0.42, 1], metallic: [0.62, 0.34, 1], pearl: [0.38, 0.3, 1], satin: [0.45, 0.5, 0] }[l.finish];
    p.metalness = f[0]!; p.roughness = f[1]!; p.clearcoat = f[2]!;
    p.iridescence = l.finish === 'pearl' ? 0.55 : 0; p.iridescenceIOR = 1.6;
    const before = p.defines?.PEARL;
    p.defines = { ...p.defines, ...(l.finish === 'pearl' ? { PEARL: 1 } : {}) };
    if (l.finish !== 'pearl') delete p.defines.PEARL;
    if (before !== p.defines.PEARL) p.needsUpdate = true;
  }

  dispose() { this.paint.dispose(); this.trim.dispose(); this.glass.dispose(); }
}
