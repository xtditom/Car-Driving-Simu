import * as THREE from 'three';
import { clamp } from '../core/math';

/** Free camera around a point, for taking pictures. */
export class PhotoCam {
  yaw = 0; pitch = 0.12; dist = 6.5; fov = 42; roll = 0;
  readonly target = new THREE.Vector3();
  private home = new THREE.Vector3();
  private dir = new THREE.Vector3();
  constructor(private cam: THREE.PerspectiveCamera, private ground: (x: number, z: number, y: number) => number, private clear: (o: THREE.Vector3, d: THREE.Vector3, max: number) => number) {}

  /** Starts from where the camera already is. */
  begin(car: THREE.Vector3) {
    this.home.copy(car).setY(car.y + 0.15); this.target.copy(this.home);
    const d = this.dir.copy(this.cam.position).sub(this.target); this.dist = clamp(d.length(), 2.2, 30); this.yaw = Math.atan2(d.x, d.z); this.pitch = clamp(Math.asin(clamp(d.y / d.length(), -1, 1)), -0.2, 1.45); this.fov = clamp(this.cam.fov, 14, 75); this.roll = 0;
  }
  update(dt: number, drag: { x: number; y: number; wheel: number }, stick: { x: number; y: number }, move: { x: number; y: number; up: number }) {
    const k = this.fov / 50;
    this.yaw -= drag.x * 0.0046 * k + stick.x * dt * 1.5; this.pitch = clamp(this.pitch + drag.y * 0.004 * k + stick.y * dt * 1.1, -0.35, 1.45); this.dist = clamp(this.dist * Math.exp(drag.wheel * 0.0011), 1.4, 60);
    const s = dt * (1.5 + this.dist * 0.45), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    // Forward is away from the camera.
    this.target.x += (rx * move.x - Math.sin(this.yaw) * move.y) * s; this.target.z += (rz * move.x - Math.cos(this.yaw) * move.y) * s; this.target.y += move.up * s;
    const off = this.dir.copy(this.target).sub(this.home); if (off.length() > 40) this.target.copy(this.home).addScaledVector(off.normalize(), 40);
    const g0 = this.ground(this.target.x, this.target.z, this.target.y + 2) + 0.15; if (this.target.y < g0) this.target.y = g0;
    const c = this.cam, cp = Math.cos(this.pitch), d = this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp), hit = this.clear(this.target, d, this.dist);
    c.position.copy(this.target).addScaledVector(d, Math.max(1.2, Math.min(this.dist, hit - 0.25)));
    const g = this.ground(c.position.x, c.position.z, c.position.y + 1.5) + 0.12; if (c.position.y < g) c.position.y = g;
    c.near = 0.08; c.fov = this.fov; c.up.set(0, 1, 0); c.lookAt(this.target); c.rotateZ((this.roll * Math.PI) / 180); c.updateProjectionMatrix();
  }
}
