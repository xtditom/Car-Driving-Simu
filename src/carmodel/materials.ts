import * as THREE from 'three';
import type { Styling } from '../data/setup';
import { hook, inject } from '../render/globals';
import { Livery, LIVERY_GLSL } from './livery';
import type { LiveryMap } from './model';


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
  readonly livery: Livery;
  private rimColor = { value: new THREE.Color('#aaaaaa') };
  /** rgb and 1 when the owner chose a colour. */
  private caliper = { value: new THREE.Vector4() };
  private tint = { value: 0 };
  /** Other people's cars dissolve when they come too close to the lens, 0 to 1. */
  readonly fade = { value: 0 };
  readonly paint: THREE.MeshPhysicalMaterial;
  readonly trim: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshStandardMaterial;

  constructor(hero: boolean) {
    this.livery = new Livery(hero ? 512 : 256);
    const u = { uDirt: this.dirt, uLamp: { value: this.lamps }, uRimColor: this.rimColor, uCaliper: this.caliper, uTint: this.tint, uFade: this.fade };
    const thin = (s: { fragmentShader: string }) => { if (hero) return; s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `if ( uFade > 0.0 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) < uFade ) discard;\n#include <map_fragment>`).replace('#include <common>', '#include <common>\nuniform float uFade;'); };
    this.paint = hook(new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.035, roughness: 0.4, metalness: 0.4 }), `paint${hero}`, (s) => {
      Object.assign(s.uniforms, u, this.livery.u); thin(s);
      inject(s, 'vertexShader', '#include <common>', 'varying vec3 vObj, vObjN;');
      inject(s, 'vertexShader', '#include <begin_vertex>', 'vObj = position; vObjN = normal;');
      inject(s, 'fragmentShader', '#include <common>', `varying vec3 vObj, vObjN; uniform float uDirt; float gGrime = 0.0, gVinyl = 0.0; ${LIVERY_GLSL}
        float h13( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }`);
      inject(s, 'fragmentShader', '#include <map_fragment>', `{ vec3 on = normalize( vObjN );
        if ( uLivC.x > 0.5 ) { gVinyl = stripes( vObj, on ); diffuseColor.rgb = mix( diffuseColor.rgb, uStripeCol, gVinyl ); }
        if ( uLivC.y > 0.5 ) { vec4 d = decals( vObj, on ); diffuseColor.rgb = diffuseColor.rgb * ( 1.0 - d.a ) + d.rgb; gVinyl = max( gVinyl, d.a ); } }
        ${dirtCode('gGrime = grime;')} diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.095, 0.06 ), gGrime );`, 'replace');
      inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'metalnessFactor *= ( 1.0 - gGrime ) * ( 1.0 - gVinyl ); roughnessFactor = mix( roughnessFactor, 0.95, gGrime );');
      if (hero) inject(s, 'fragmentShader', '#include <normal_fragment_maps>', `{ // Metal flake, only where it is big enough to see.
        float fw = length( fwidth( vObj ) ) * 900.0; if ( metalness > 0.2 && fw < 1.6 ) { vec3 c = floor( vObj * 900.0 ); vec3 j = vec3( h13( c ), h13( c + 7.0 ), h13( c + 13.0 ) ) - 0.5; normal = normalize( normal + j * 0.16 * ( 1.0 - smoothstep( 0.6, 1.6, fw ) ) ); } }`);
      inject(s, 'fragmentShader', '#include <clearcoat_normal_fragment_maps>', 'material_grime();'.replace('material_grime();', ''));
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - gGrime;');
    });
    this.trim = hook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }), `cartrim${hero}`, (s) => {
      Object.assign(s.uniforms, u); thin(s);
      inject(s, 'vertexShader', '#include <common>', PV);
      inject(s, 'vertexShader', '#include <begin_vertex>', 'vTint = tint; vPart = aux; vObj = position;');
      inject(s, 'fragmentShader', '#include <common>', `${PF} uniform float uDirt, uLamp[ 9 ]; uniform vec3 uRimColor; uniform vec4 uCaliper; float gGrime = 0.0, gWeave = 0.0;`);
      inject(s, 'fragmentShader', '#include <map_fragment>', `${dirtCode('gGrime = grime * 0.8;')} diffuseColor.rgb = vTint;
        int tag = int( vPart.w + 0.5 );
        if ( tag == 1 ) diffuseColor.rgb *= uRimColor; else if ( tag == 2 ) diffuseColor.rgb = mix( diffuseColor.rgb, uCaliper.rgb, uCaliper.a );
        else if ( tag == 3 ) {
          // Two by two twill, seen from whichever side faces the eye. Fades to its mean before it can shimmer.
          vec3 an = abs( normalize( cross( dFdx( vObj ), dFdy( vObj ) ) ) ); vec2 q = ( an.y > an.x && an.y > an.z ? vObj.xz : an.x > an.z ? vObj.zy : vObj.xy ) * 170.0;
          float fw = max( fwidth( q.x ), fwidth( q.y ) ), t = mod( floor( q.x ) + floor( q.y ), 4.0 ); vec2 f = abs( fract( q ) - 0.5 );
          gWeave = ( t < 2.0 ? 1.0 - f.y * 0.9 : 0.25 - f.x * 0.2 ) - 0.42; gWeave *= 1.0 - smoothstep( 0.35, 0.95, fw ); diffuseColor.rgb *= 1.0 + gWeave * 1.7;
        } if ( vPart.z > 0.5 ) gGrime *= 0.3; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.095, 0.06 ), gGrime );`, 'replace');
      inject(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = mix( clamp( vPart.y - gWeave * 0.16, 0.05, 1.0 ), 0.95, gGrime );', 'replace');
      inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = vPart.x * ( 1.0 - gGrime );', 'replace');
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= mix( 1.0, mix( 1.0, 0.3, smoothstep( 0.3, 0.75, roughnessFactor ) ), 1.0 - metalnessFactor );');
      inject(s, 'fragmentShader', '#include <emissivemap_fragment>', `{ int k = int( vPart.z + 0.5 ); if ( k > 0 ) { float e = uLamp[ k ]; vec3 lc = k == 3 || k == 4 ? vec3( 1.0, 0.035, 0.012 ) : k > 5 && k < 8 ? vec3( 1.0, 0.36, 0.02 ) : vTint; totalEmissiveRadiance += lc * e; } }`, 'replace');
    });
    this.glass = hook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.FrontSide }), `carglass${hero}`, (s) => {
      Object.assign(s.uniforms, u); thin(s);
      inject(s, 'vertexShader', '#include <common>', PV);
      inject(s, 'vertexShader', '#include <begin_vertex>', 'vTint = tint; vPart = aux; vObj = position;');
      inject(s, 'fragmentShader', '#include <common>', `${PF} uniform float uTint;`);
      // Film goes on the windows; lamp lenses stay as they are and the windscreen gets half.
      inject(s, 'fragmentShader', '#include <map_fragment>', 'float film = vPart.y > 0.3 ? uTint * ( vObj.z < - 0.1 && abs( dFdx( vObj.x ) ) + abs( dFdy( vObj.x ) ) > 0.0 && abs( normalize( cross( dFdx( vObj ), dFdy( vObj ) ) ).x ) < 0.5 ? 0.45 : 1.0 ) : 0.0; diffuseColor.rgb = vTint * ( 1.0 - 0.6 * film );', 'replace');
      // Reflections keep full strength however clear the pane is.
      inject(s, 'fragmentShader', '#include <opaque_fragment>', `{ float a = mix( vPart.y, 0.985, film ); float fr = pow( 1.0 - clamp( abs( dot( normal, normalize( vViewPosition ) ) ), 0.0, 1.0 ), 4.0 ); a = mix( a, 1.0, fr * 0.8 ); gl_FragColor = vec4( min( totalDiffuse * a + totalSpecular * 1.25, vec3( 400.0 ) ), a ); }`, 'replace');
      inject(s, 'fragmentShader', '#include <premultiplied_alpha_fragment>', '', 'replace');
    });
  }

  setStyle(l: Styling, map: LiveryMap) {
    this.paint.shadowSide = this.trim.shadowSide = THREE.DoubleSide;
    const p = this.paint;
    p.color.set(l.paint);
    this.rimColor.value.set(l.rimColor);
    const c = new THREE.Color(l.caliper ?? '#000000');
    this.caliper.value.set(c.r, c.g, c.b, l.caliper ? 1 : 0);
    this.tint.value = [0, 0.45, 0.78, 1][l.tint] ?? 0;
    const f = { gloss: [0, 0.42, 1], metallic: [0.62, 0.34, 1], pearl: [0.38, 0.3, 1], matte: [0.12, 0.62, 0.03] }[l.finish];
    p.metalness = f[0]!; p.roughness = f[1]!; p.clearcoat = f[2]!; p.clearcoatRoughness = l.finish === 'matte' ? 0.6 : 0.035;
    p.iridescence = l.finish === 'pearl' ? 0.75 : 0; p.iridescenceIOR = 1.7; p.iridescenceThicknessMinimum = 260; p.iridescenceThicknessMaximum = 420;
    this.livery.set(l, map);
  }

  dispose() { this.livery.dispose(); this.paint.dispose(); this.trim.dispose(); this.glass.dispose(); }
}
