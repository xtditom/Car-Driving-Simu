import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math';
import { noise2 } from '../core/noise';
import type { Subject } from './camera';

type Kind = 'track' | 'wheel' | 'heli' | 'front' | 'orbit' | 'crane';
const ORDER: Kind[] = ['track', 'wheel', 'track', 'heli', 'front', 'track', 'crane', 'orbit'];
const HOLD: Record<Kind, number> = { track: 9, wheel: 5, heli: 6.5, front: 4.5, orbit: 6, crane: 7 };

/** Films a car like a race broadcast: cuts between fixed cameras, mounts and a helicopter. */
export class Cinema {
  private i = -1;
  private kind: Kind = 'orbit';
  private t = 0;
  private side = 1;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fov = 40;
  private fresh = true;
  private gone = 0;
  private time = 0;
  private f = new THREE.Vector3(); private r = new THREE.Vector3(); private v = new THREE.Vector3(); private p = new THREE.Vector3();

  constructor(private cam: THREE.PerspectiveCamera, private ground: (x: number, z: number, y: number) => number, private clear: (o: THREE.Vector3, d: THREE.Vector3, max: number) => number) {}

  /** Next camera. */
  cut() { this.t = 1e9; }

  private sees(a: THREE.Vector3, b: THREE.Vector3) { const d = this.v.copy(b).sub(a), l = d.length(); return l < 1 || this.clear(a, d.divideScalar(l), l) >= l - 2.6; }

  private choose(s: Subject, ahead: (dt: number) => THREE.Vector3) {
    this.t = 0; this.gone = 0; this.fresh = true; this.side = -this.side;
    for (let n = 0; n < ORDER.length; n++) {
      this.i = (this.i + 1) % ORDER.length; this.kind = ORDER[this.i]!;
      if (this.kind !== 'track' && this.kind !== 'crane') return;
      if (s.speed < 6) continue;
      const lead = this.kind === 'crane' ? 2.6 : 1.9, a = ahead(lead).clone(), b = ahead(lead + 0.3).clone(), tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz);
      if (l < 0.5) continue;
      for (const q of [this.side, -this.side]) {
        const off = this.kind === 'crane' ? 11 : 7.5, x = a.x - (tz / l) * off * q, z = a.z + (tx / l) * off * q, g = this.ground(x, z, a.y + 3);
        if (Math.abs(g - a.y) > 5) continue;
        this.pos.set(x, Math.max(g, a.y - 0.8) + (this.kind === 'crane' ? 6.5 : 0.9 + 0.9 * ((this.i * 5) % 3)), z);
        if (this.sees(this.pos, a) && this.sees(this.pos, this.p.copy(s.pos).setY(s.pos.y + 0.5))) { this.side = q; return; }
      }
    }
    this.kind = 'heli';
  }

  update(dt: number, s: Subject, ahead: (dt: number) => THREE.Vector3) {
    this.time += dt; this.t += dt;
    const c = this.cam, d0 = this.pos.distanceTo(s.pos);
    if (this.kind === 'track' || this.kind === 'crane') { this.gone = d0 > 34 && this.t > 1.2 && this.f.set(0, 0, -1).applyQuaternion(s.quat).dot(this.v.copy(this.pos).sub(s.pos)) < 0 ? this.gone + dt : 0; }
    if (this.i < 0 || this.t > HOLD[this.kind] || this.gone > 0.9 || d0 > 190 && (this.kind === 'track' || this.kind === 'crane')) this.choose(s, ahead);
    this.f.set(0, 0, -1).applyQuaternion(s.quat); this.r.set(1, 0, 0).applyQuaternion(s.quat);
    const base = this.p.copy(s.pos), t = this.t, sway = (k: number) => noise2(this.time * 0.8, k) * 0.012;
    let want = 42, snapLook = false; c.up.set(0, 1, 0);
    switch (this.kind) {
      case 'track': case 'crane': {
        const d = this.pos.distanceTo(s.pos); want = clamp(((2 * Math.atan(3.4 / Math.max(3, d))) * 180) / Math.PI, 11, 58);
        this.v.copy(base).addScaledVector(this.f, 0.6);
        break;
      }
      case 'heli': {
        const h = Math.atan2(-this.f.x, -this.f.z) + 0.5 * this.side + t * 0.05 * this.side;
        this.pos.set(base.x + Math.sin(h) * 15, base.y + 9.5 + t * 0.3, base.z + Math.cos(h) * 15); want = 38; this.v.copy(base).addScaledVector(this.f, 3.5); snapLook = true;
        break;
      }
      case 'orbit': {
        const h = Math.atan2(-this.f.x, -this.f.z) + this.side * (2.2 + t * 0.28), r = s.length * 1.45;
        this.pos.set(base.x + Math.sin(h) * r, base.y - s.cg + 0.95, base.z + Math.cos(h) * r); want = 40; this.v.copy(base); snapLook = true;
        break;
      }
      case 'wheel': {
        this.pos.copy(base).addScaledVector(this.r, this.side * 1.55).addScaledVector(this.f, -s.length * 0.42); this.pos.y += 0.12; want = 62;
        this.v.copy(base).addScaledVector(this.r, this.side * 1.0).addScaledVector(this.f, 6); snapLook = true;
        break;
      }
      case 'front': {
        this.pos.copy(base).addScaledVector(this.f, s.length * 0.5 + 3.1).addScaledVector(this.r, this.side * 1.0); this.pos.y += 0.32; want = 44; this.v.copy(base).addScaledVector(this.f, -1); this.v.y += 0.25; snapLook = true;
        break;
      }
    }
    if (this.kind !== 'track' && this.kind !== 'crane') {
      const g = this.ground(this.pos.x, this.pos.z, this.pos.y + 1.5) + 0.35; if (this.pos.y < g) this.pos.y = g;
      // Mounted and flying cameras come in when something is in the way.
      const o = this.v.clone(), e = this.p.copy(s.pos).setY(s.pos.y + 0.7), ray = this.pos.clone().sub(e), L = ray.length(), hit = this.clear(e, ray.divideScalar(L), L);
      if (hit < L - 0.1) this.pos.copy(e).addScaledVector(ray, Math.max(1.6, hit - 0.4));
      this.v.copy(o);
    }
    if (this.fresh || snapLook) this.look.copy(this.v); else this.look.lerp(this.v, 1 - Math.exp(-dt * 12));
    this.fov = this.fresh ? want : damp(this.fov, want, 3, dt);
    c.position.copy(this.pos); c.near = 0.2; c.fov = clamp(this.fov * lerp(1, clamp(1.6 / c.aspect, 1, 1.4), 0.6), 8, 90); c.lookAt(this.look);
    c.rotateX(sway(3)); c.rotateY(sway(9)); c.updateProjectionMatrix(); this.fresh = false;
  }
}
