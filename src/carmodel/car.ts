import * as THREE from 'three';
import { carById, type CarDef } from '../data/cars';
import { CarMaterials, type Look } from './materials';
import { carGeometry, type CarGeometry } from './model';

export interface CarPose { px: number; py: number; pz: number; q: THREE.Quaternion; }

const _q = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0);

/** One visible car. The node sits at the centre of gravity, as the physics body does. */
export class CarVisual {
  readonly node = new THREE.Group();
  readonly body = new THREE.Group();
  readonly def: CarDef;
  readonly geo: CarGeometry;
  readonly mats: CarMaterials;
  private wheels: { steer: THREE.Group; spin: THREE.Mesh; brake: THREE.Mesh | null; left: boolean; front: boolean }[] = [];
  readonly steering: THREE.Mesh | null = null;
  readonly glass: THREE.Mesh;
  readonly paint: THREE.Mesh;
  readonly trim: THREE.Mesh;

  constructor(id: string, detail: number, look: Look, hero = false, mats?: CarMaterials) {
    this.def = carById(id);
    const g = (this.geo = carGeometry(id, detail)), p = this.def.physics;
    this.mats = mats ?? new CarMaterials(hero);
    this.mats.setLook(look);
    const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true; return o; };
    this.paint = mesh(g.paint, this.mats.paint); this.trim = mesh(g.trim, this.mats.trim); this.glass = mesh(g.glass, this.mats.glass, false);
    this.glass.receiveShadow = false;
    this.glass.renderOrder = 5;
    this.body.add(this.paint, this.trim, this.glass);
    // The model is centred on the wheelbase, the node on the centre of mass.
    const zc = p.wheelbase * (p.weightFront - 0.5);
    this.body.position.set(0, -p.cgHeight, zc);
    this.node.add(this.body);
    for (let i = 0; i < 4; i++) {
      const front = i < 2, left = i % 2 === 0, steer = new THREE.Group();
      const spin = mesh(front ? g.wheelF : g.wheelR, this.mats.trim);
      const bg = front ? g.brakeF : g.brakeR, brake = bg ? mesh(bg, this.mats.trim, false) : null;
      const x = g.wheelX[front ? 0 : 1];
      steer.position.set(left ? -x : x, (front ? p.radiusF : p.radiusR) - p.cgHeight, (front ? -p.wheelbase / 2 : p.wheelbase / 2) + zc);
      // Built for the right side; the left side is turned round.
      const hold = new THREE.Group();
      if (left) hold.rotation.y = Math.PI;
      hold.add(spin);
      if (brake) hold.add(brake);
      steer.add(hold);
      this.node.add(steer);
      this.wheels.push({ steer, spin, brake, left, front });
    }
    if (g.steering) {
      this.steering = mesh(g.steering, this.mats.trim, false);
      this.steering.position.set(...g.steeringAt);
      this.steering.rotation.set(-0.42, 0, 0);
      this.body.add(this.steering);
    }
  }

  /** Applies wheel state: hub height in car space, steer angle to the left, spin in radians. */
  setWheel(i: number, hubY: number, steer: number, spin: number) {
    const w = this.wheels[i]!;
    w.steer.position.y = hubY;
    w.steer.rotation.y = steer;
    w.spin.rotation.x = w.left ? spin : -spin;
  }
  setSteeringWheel(a: number) { if (this.steering) { _q.setFromAxisAngle(_x, -0.42); this.steering.quaternion.copy(_q).multiply(_q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a)); } }
  wheelWorld(i: number, o: THREE.Vector3) { return this.wheels[i]!.steer.getWorldPosition(o); }

  dispose() { this.node.removeFromParent(); this.mats.dispose(); }
}
void _y;
