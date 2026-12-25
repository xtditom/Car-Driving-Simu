import * as THREE from 'three';
import { fleetModel, PAINT_TAG, type FleetModel } from '../carmodel/fleet';
import { TRAFFIC_MODELS, type TrafficCar } from '../game/traffic';
import { carDistance } from '../core/math';
import { G, hook, inject } from './globals';

const CAP = 64;
/** Beyond this distance in metres the coarse model is drawn. */
const NEAR = 42;
interface Batch { mesh: THREE.InstancedMesh; model: FleetModel; state: THREE.InstancedBufferAttribute; more: THREE.InstancedBufferAttribute; }

/** Draws all civilian cars, one call per model and distance. Wheels turn in the vertex shader. */
export class TrafficView {
  readonly group = new THREE.Group();
  private batches = new Map<string, [near: Batch, far: Batch]>();
  private mat: THREE.MeshStandardMaterial;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); private c = new THREE.Color();

  constructor(detail: number) {
    this.mat = hook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 }), 'fleet', (s) => {
      inject(s, 'vertexShader', '#include <common>', `attribute vec3 tint; attribute vec4 aux, hub, iState, iMore; varying vec3 vTint; varying vec4 vPart, vState; varying float vTurn, vLow;
        vec3 aboutHub( vec3 v ) { float a = - iState.x; float c = cos( a ), s = sin( a ); v = vec3( v.x, c * v.y - s * v.z, s * v.y + c * v.z ); if ( hub.w < 1.5 ) { c = cos( iState.y ); s = sin( iState.y ); v = vec3( c * v.x + s * v.z, v.y, - s * v.x + c * v.z ); } return v; }`);
      inject(s, 'vertexShader', '#include <beginnormal_vertex>', 'if ( hub.w > 0.5 ) objectNormal = aboutHub( objectNormal );');
      inject(s, 'vertexShader', '#include <begin_vertex>', `if ( hub.w > 0.5 ) transformed = aboutHub( transformed - hub.xyz ) + hub.xyz; vTint = aux.w > ${PAINT_TAG - 0.5} ? iMore.rgb : tint; vPart = aux; vState = iState; vTurn = iMore.w; vLow = position.y;`);
      inject(s, 'fragmentShader', '#include <common>', 'varying vec3 vTint; varying vec4 vPart, vState; varying float vTurn, vLow;');
      inject(s, 'fragmentShader', '#include <map_fragment>', 'float road = clamp( 0.75 - vLow, 0.0, 0.6 ); diffuseColor.rgb = mix( vTint, vec3( 0.12, 0.095, 0.07 ), road * 0.55 * step( 0.5, 1.0 - vPart.z ) );', 'replace');
      inject(s, 'fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = mix( vPart.y, 0.9, road * 0.6 );', 'replace');
      inject(s, 'fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = vPart.x * ( 1.0 - road );', 'replace');
      inject(s, 'fragmentShader', '#include <emissivemap_fragment>', `{ int k = int( vPart.z + 0.5 ); if ( k > 0 ) { float on = vState.z, br = vState.w, blink = step( 0.5, fract( uTime * 1.4 ) ), e = k == 1 ? on * 8.0 : k == 2 ? 1.6 + on * 3.0 : k == 3 ? on * 0.9 + br * 4.0 : k == 4 ? br * 6.0 : k == 6 ? ( vTurn < - 0.5 || vTurn > 1.5 ? blink * 6.0 : 0.0 ) : k == 7 ? ( vTurn > 0.5 ? blink * 6.0 : 0.0 ) : 0.0;
        totalEmissiveRadiance += ( k == 3 || k == 4 ? vec3( 1.0, 0.035, 0.012 ) : k > 5 ? vec3( 1.0, 0.36, 0.02 ) : vTint ) * e; } }`, 'replace');
    });
    for (const t of TRAFFIC_MODELS) {
      const model = fleetModel(t.id, detail);
      const batch = (geo: THREE.BufferGeometry): Batch => {
        const g = new THREE.BufferGeometry(); g.index = geo.index; for (const [k, v] of Object.entries(geo.attributes)) g.setAttribute(k, v);
        const state = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage), more = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('iState', state); g.setAttribute('iMore', more);
        const mesh = new THREE.InstancedMesh(g, this.mat, CAP); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0;
        this.group.add(mesh); return { mesh, model, state, more };
      };
      this.batches.set(t.id, [batch(model.geo), batch(model.far)]);
    }
  }
  model(id: string) { return this.batches.get(id)![0].model; }

  /** Writes the cars that the camera can see. */
  update(cars: readonly TrafficCar[], cam: THREE.Camera, view: number) {
    for (const p of this.batches.values()) for (const b of p) b.mesh.count = 0;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), lamps = G.uNight.value > 0.2 || G.uRain.value > 0.3 || G.uWet.value > 0.6 ? 1 : 0;
    for (const c of cars) {
      const dx = c.x - cam.position.x, dy = c.y - cam.position.y, dz = c.z - cam.position.z, d = Math.hypot(dx, dy, dz);
      if (d > 480 * view || (d > 26 && dx * f.x + dy * f.y + dz * f.z < -8)) continue;
      if (d < 9 && carDistance(cam.position.x, cam.position.y, cam.position.z, c.x, c.y + 0.6, c.z, c.heading, c.length, c.width) < 0.6) continue;
      const b = this.batches.get(c.model)?.[d < NEAR ? 0 : 1]; if (!b || b.mesh.count >= CAP) continue;
      const i = b.mesh.count++; this.q.setFromEuler(this.e.set(c.pitch, c.heading, 0, 'YXZ')); this.m.compose(this.p.set(c.x, c.y, c.z), this.q, this.one); b.mesh.setMatrixAt(i, this.m);
      this.c.set(c.color); b.state.setXYZW(i, c.spin % 6.28318, c.steer, c.parked ? 0 : lamps, c.brake && !c.parked ? 1 : 0); b.more.setXYZW(i, this.c.r, this.c.g, this.c.b, c.turn);
    }
    for (const p of this.batches.values()) for (const b of p) if (b.mesh.count) { b.mesh.instanceMatrix.needsUpdate = b.state.needsUpdate = b.more.needsUpdate = true; }
  }
  dispose() { this.group.removeFromParent(); for (const p of this.batches.values()) for (const b of p) b.mesh.dispose(); this.mat.dispose(); }
}
