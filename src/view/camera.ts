import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import { noise2 } from '../core/noise';

export type CameraMode = 'near' | 'far' | 'hood' | 'cockpit';
export const CAMERA_MODES: CameraMode[] = ['near', 'far', 'hood', 'cockpit'];
export const CAMERA_LABEL: Record<CameraMode, string> = { near: 'Chase', far: 'Chase, far', hood: 'Bonnet', cockpit: 'Cockpit' };

/** Interpolated state of the car being filmed. */
export interface Subject {
  pos: THREE.Vector3; quat: THREE.Quaternion;
  heading: number; beta: number; speed: number; accLong: number; accLat: number; grounded: number;
  length: number; height: number; cg: number; bodyMid: number;
  /** Anchors in model space (ground level, mid wheelbase). */
  eye: THREE.Vector3; hood: THREE.Vector3; zc: number;
}

export class ChaseCamera {
  mode: CameraMode = 'near';
  baseFov = 62;
  shakeScale = 1;
  lookBack = false;
  /** Radians of free look added by mouse or stick. */
  orbit = { yaw: 0, pitch: 0, idle: 9 };
  private yaw = 0;
  private height = 0;
  private dist = 0;
  private slope = 0;
  private shake = 0;
  private fov = 62;
  private t = 0;
  private fresh = true;
  private bodyY = 0;
  private roll = 0;
  private _v = new THREE.Vector3();
  private _q = new THREE.Quaternion();
  private _e = new THREE.Euler();

  constructor(readonly cam: THREE.PerspectiveCamera, private ground: (x: number, z: number, y: number) => number, private clear: (o: THREE.Vector3, d: THREE.Vector3, max: number) => number) {}

  cut() { this.fresh = true; }
  kick(k: number) { this.shake = Math.min(1.6, this.shake + k); }
  next() { this.mode = CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]!; this.cut(); }

  update(dt: number, s: Subject, drag: { x: number; y: number }, stick: { x: number; y: number }) {
    this.t += dt;
    const o = this.orbit, c = this.cam;
    if (drag.x || drag.y) { o.yaw -= drag.x * 0.005; o.pitch = clamp(o.pitch + drag.y * 0.004, -0.5, 1.1); o.idle = 0; }
    if (stick.x || stick.y) { o.yaw = damp(o.yaw, -stick.x * 2.6, 8, dt); o.pitch = damp(o.pitch, stick.y * 0.5, 8, dt); o.idle = 1.6; }
    o.idle += dt;
    if (o.idle > 1.8) { const k = s.speed > 3 ? 3 : 0.6; o.yaw = damp(wrapAngle(o.yaw), 0, k, dt); o.pitch = damp(o.pitch, 0, k, dt); }

    const v = s.speed, fast = smoothstep(8, 95, v);
    this.shake = damp(this.shake, 0, 5.5, dt);
    const rough = (0.0012 + 0.0045 * fast * fast) * (s.grounded ? 1 : 0.3) * this.shakeScale, hitK = this.shake * 0.05 * this.shakeScale;
    const nx = noise2(this.t * 11, 3.1) * rough + noise2(this.t * 23, 9.7) * hitK, ny = noise2(this.t * 13, 17.3) * rough + noise2(this.t * 27, 5.2) * hitK, nr = noise2(this.t * 9, 31.1) * (rough * 0.6 + hitK * 0.7);

    const inside = this.mode === 'cockpit', hood = this.mode === 'hood';
    const fovT = this.baseFov + (inside ? 8 : 0) + (hood ? 6 : 0) + 19 * smoothstep(10, 100, v) + clamp(s.accLong * 0.16, -2, 2.2);
    this.fov = this.fresh ? fovT : damp(this.fov, fovT, 4, dt);
    // Narrow windows see less sideways, so widen the lens for them.
    const wide = clamp(1.6 / c.aspect, 1, 1.35);
    c.fov = clamp(this.fov * lerp(1, wide, 0.6), 30, 110);

    if (inside || hood) {
      const a = inside ? s.eye : s.hood;
      this.bodyY = damp(this.bodyY, -s.accLong * 0.0016, 10, dt);
      this._v.set(a.x + clamp(-s.accLat * 0.0022, -0.03, 0.03), a.y - s.cg + this.bodyY, a.z + s.zc + clamp(s.accLong * 0.002, -0.03, 0.03)).applyQuaternion(s.quat);
      c.position.copy(s.pos).add(this._v);
      const yaw = o.yaw + (this.lookBack ? Math.PI : 0) + clamp(s.beta * 0.32, -0.2, 0.2);
      this._e.set(-0.045 - o.pitch * 0.6 + ny * 0.6, yaw + nx * 0.6, nr * 0.5, 'YXZ');
      c.quaternion.copy(s.quat).multiply(this._q.setFromEuler(this._e));
      this.fresh = false;
      c.near = inside ? 0.06 : 0.12;
      c.updateProjectionMatrix();
      return;
    }

    c.near = 0.25;
    const far = this.mode === 'far', size = s.length;
    // Look along the direction of travel more than the nose, so a drift is seen from the side.
    const yawT = s.heading + (v > 4 ? clamp(s.beta, -1.1, 1.1) * 0.52 : 0);
    this.yaw = this.fresh ? yawT : this.yaw + wrapAngle(yawT - this.yaw) * (1 - Math.exp(-dt * lerp(4.5, 9, clamp01(v / 40))));
    const fwd = this._v.set(0, 0, -1).applyQuaternion(s.quat), slopeT = clamp(Math.asin(clamp(fwd.y, -1, 1)), -0.35, 0.35);
    this.slope = this.fresh ? slopeT : damp(this.slope, slopeT, 3.2, dt);
    const dT = (far ? 5.6 : 3.0) + size * 0.66 + clamp(s.accLong * 0.035, -0.35, 0.5) - fast * 0.35;
    this.dist = this.fresh ? dT : damp(this.dist, dT, 5, dt);
    const hT = (far ? 2.35 : 1.42) + (s.height - 1.3) * 0.75;
    this.height = this.fresh ? hT : damp(this.height, hT, 6, dt);

    const yaw = this.yaw + o.yaw + (this.lookBack ? Math.PI : 0), pitch = 0.0 + o.pitch;
    const dirX = -Math.sin(yaw), dirZ = -Math.cos(yaw), sl = this.slope * (this.lookBack ? -1 : 1) * Math.cos(o.yaw);
    const back = this.dist * Math.cos(pitch), up = this.height + this.dist * Math.sin(pitch) - Math.sin(sl) * this.dist * 0.82;
    const focus = new THREE.Vector3(s.pos.x, s.pos.y - s.cg, s.pos.z);
    const p = new THREE.Vector3(focus.x - dirX * back, focus.y + up, focus.z - dirZ * back);
    // Keep walls and hills from coming between car and lens.
    const eye = new THREE.Vector3(focus.x, focus.y + 1.1, focus.z), ray = p.clone().sub(eye), L = ray.length();
    ray.divideScalar(L);
    const hit = this.clear(eye, ray, L + 0.35);
    if (hit < L + 0.3) p.copy(eye).addScaledVector(ray, Math.max(1.2, hit - 0.35));
    const g = this.ground(p.x, p.z, p.y + 1.5) + 0.42;
    if (p.y < g) p.y = g;
    c.position.copy(p);
    const look = new THREE.Vector3(focus.x + dirX * 5.5, focus.y + (far ? 0.9 : 0.98) + (s.height - 1.3) * 0.5 + Math.sin(sl) * 5.5 - o.pitch * 0.4, focus.z + dirZ * 5.5);
    c.up.set(0, 1, 0);
    c.lookAt(look);
    this.roll = damp(this.roll, clamp(s.accLat * 0.0016, -0.03, 0.03), 4, dt);
    c.quaternion.multiply(this._q.setFromEuler(this._e.set(ny, nx, nr + this.roll, 'YXZ')));
    c.updateProjectionMatrix();
    this.fresh = false;
  }
}
