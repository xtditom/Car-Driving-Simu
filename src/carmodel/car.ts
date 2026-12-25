import * as THREE from 'three';
import { clamp } from '../core/math';
import { carById, type CarDef } from '../data/cars';
import { stockStyle, type Styling } from '../data/setup';
import { DIAL } from './interior';
import { CarMaterials } from './materials';
import { bodies, bodyKey, buildBody, buildWheels, kitOf, wheelKey, wheelSets, type BodyGeometry, type WheelGeometry } from './model';

const _q = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), _z = new THREE.Vector3(0, 0, 1);

/** Pool of light under the car. One shader for all cars. */
const glowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const glowMat = (c: string) => new THREE.ShaderMaterial({
  uniforms: { uC: { value: new THREE.Color(c) }, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  // Bright along the sills, fading outward from a rounded rectangle.
  fragmentShader: 'varying vec2 vU; uniform vec3 uC; uniform float uK; void main() { vec2 q = abs( vU ) - vec2( 0.5, 0.66 ); float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) * 0.35; float a = d > 0.0 ? exp( - d * 6.0 ) : exp( d * 2.2 ); a *= smoothstep( 1.0, 0.72, max( abs( vU.x ), abs( vU.y ) ) ); gl_FragColor = vec4( uC * a * uK, 1.0 ); }',
});

/** One visible car. The node sits at the centre of gravity, as the physics body does. */
export class CarVisual {
  readonly node = new THREE.Group();
  readonly body = new THREE.Group();
  readonly def: CarDef;
  readonly mats: CarMaterials;
  geo!: BodyGeometry;
  private wheelGeo!: WheelGeometry;
  private keys = { body: '', wheels: '' };
  private wheels: { steer: THREE.Group; spin: THREE.Mesh; brake: THREE.Mesh | null; left: boolean; front: boolean }[] = [];
  private steering: THREE.Mesh | null = null;
  private needles: THREE.Mesh[] = [];
  private glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  readonly glass: THREE.Mesh;
  readonly paint: THREE.Mesh;
  readonly trim: THREE.Mesh;
  style: Styling;

  constructor(id: string, readonly detail: number, style?: Styling, hero = false) {
    this.def = carById(id);
    this.style = style ?? stockStyle(this.def);
    this.mats = new CarMaterials(hero);
    const p = this.def.physics, none = new THREE.BufferGeometry();
    this.paint = this.mesh(none, this.mats.paint); this.trim = this.mesh(none, this.mats.trim); this.glass = this.mesh(none, this.mats.glass, false);
    this.glass.receiveShadow = false;
    this.glass.renderOrder = 5;
    this.body.add(this.paint, this.trim, this.glass);
    // The model is centred on the wheelbase, the node on the centre of mass.
    const zc = p.wheelbase * (p.weightFront - 0.5);
    this.body.position.set(0, -p.cgHeight, zc);
    this.node.add(this.body);
    for (let i = 0; i < 4; i++) {
      const front = i < 2, left = i % 2 === 0, steer = new THREE.Group();
      const spin = this.mesh(none, this.mats.trim), brake = detail < 0.55 ? null : this.mesh(none, this.mats.trim, false);
      steer.position.set(0, (front ? p.radiusF : p.radiusR) - p.cgHeight, (front ? -p.wheelbase / 2 : p.wheelbase / 2) + zc);
      // Built for the right side; the left side is turned round.
      const hold = new THREE.Group();
      if (left) hold.rotation.y = Math.PI;
      hold.add(spin);
      if (brake) hold.add(brake);
      steer.add(hold);
      this.node.add(steer);
      this.wheels.push({ steer, spin, brake, left, front });
    }
    this.setStyle(this.style);
  }

  private mesh(geo: THREE.BufferGeometry, m: THREE.Material, cast = true) { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true; return o; }

  /** Applies a new look. Only what changed is rebuilt. */
  setStyle(s: Styling) {
    const id = this.def.id, k = kitOf(s), bk = bodyKey(id, this.detail, k), wk = wheelKey(id, this.detail, s.rim, s.rimSize, k.wide);
    this.style = s;
    if (bk !== this.keys.body) {
      const old = this.keys.body, g = (this.geo = bodies.take(bk, () => buildBody(id, this.detail, k)));
      this.keys.body = bk;
      if (old) bodies.give(old);
      this.paint.geometry = g.paint; this.trim.geometry = g.trim; this.glass.geometry = g.glass;
      this.wheels.forEach((w) => { w.steer.position.x = g.wheelX[w.front ? 0 : 1] * (w.left ? -1 : 1); });
      this.fitCockpit(g);
    }
    if (wk !== this.keys.wheels) {
      const old = this.keys.wheels, g = (this.wheelGeo = wheelSets.take(wk, () => buildWheels(id, this.detail, s.rim, s.rimSize, k.wide)));
      this.keys.wheels = wk;
      if (old) wheelSets.give(old);
      for (const w of this.wheels) { w.spin.geometry = w.front ? g.front : g.rear; if (w.brake) w.brake.geometry = (w.front ? g.brakeF : g.brakeR)!; }
    }
    this.mats.setStyle(s, this.geo.map);
    if (s.glow && !this.glow) { this.glow = new THREE.Mesh(glowGeo, glowMat(s.glow)); this.glow.renderOrder = 2; this.body.add(this.glow); }
    if (this.glow) { this.glow.visible = !!s.glow; if (s.glow) this.glow.material.uniforms.uC!.value.set(s.glow); const p = this.def.physics; this.glow.scale.set(p.width * 1.9, 1, p.length * 1.42); this.glow.position.set(0, 0.012 - s.height / 1000, -(this.geo.nose + this.geo.tail) / 2); }
  }

  private fitCockpit(g: BodyGeometry) {
    for (const o of [this.steering, ...this.needles]) o?.removeFromParent();
    this.needles = []; this.steering = null;
    if (g.steering) {
      this.steering = this.mesh(g.steering, this.mats.trim, false);
      this.steering.position.set(...g.steeringAt);
      this.steering.rotation.set(-0.42, 0, 0);
      this.body.add(this.steering);
    }
    if (g.needle) for (const d of g.dials) { const n = this.mesh(g.needle, this.mats.trim, false); n.position.set(...d.at); n.rotation.z = DIAL.from; this.body.add(n); this.needles.push(n); }
  }

  /** Applies wheel state: hub height in car space, steer angle to the left, spin in radians. */
  setWheel(i: number, hubY: number, steer: number, spin: number) {
    const w = this.wheels[i]!;
    w.steer.position.y = hubY;
    w.steer.rotation.y = steer;
    w.spin.rotation.x = w.left ? spin : -spin;
  }
  setSteeringWheel(a: number) { if (this.steering) { _q.setFromAxisAngle(_x, -0.42); this.steering.quaternion.copy(_q).multiply(_q.setFromAxisAngle(_z, a)); } }
  /** Shares of full scale for the rev counter and the speedometer. */
  setDials(rpm: number, speed: number) { this.needles.forEach((n, i) => { n.rotation.z = DIAL.from + DIAL.span * clamp(i ? speed : rpm, 0, 1.02); }); }
  /** Strength of the light under the car. */
  setGlow(k: number) { if (this.glow?.visible) this.glow.material.uniforms.uK!.value = k; }
  /** Puts the car on level ground at y = 0 for display. */
  pose(s: { height: number }, steer = 0, spin = 0.3) {
    const p = this.def.physics, y = p.cgHeight + s.height / 1000;
    this.node.position.y = y;
    for (let i = 0; i < 4; i++) this.setWheel(i, (i < 2 ? p.radiusF : p.radiusR) - y, i < 2 ? steer : 0, spin);
  }
  wheelWorld(i: number, o: THREE.Vector3) { return this.wheels[i]!.steer.getWorldPosition(o); }
  get triangles() { return this.geo.triangles + this.wheelGeo.triangles; }

  dispose() { this.node.removeFromParent(); this.mats.dispose(); this.glow?.material.dispose(); bodies.give(this.keys.body); wheelSets.give(this.keys.wheels); this.keys = { body: '', wheels: '' }; }
}
