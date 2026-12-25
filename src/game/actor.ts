import * as THREE from 'three';
import type { Audio } from '../audio/audio';
import { CarVoice, type CarNoise } from '../audio/audio';
import { CarVisual } from '../carmodel/car';
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { carById, POWER_SCALE, type CarDef } from '../data/cars';
import type { Styling } from '../data/setup';
import type { PhysicsSpec } from '../physics/spec';
import { Surface, SURFACES } from '../physics/surfaces';
import type { Vehicle } from '../physics/vehicle';
import type { PhysicsWorld } from '../physics/world';
import { G } from '../render/globals';
import type { Subject } from '../view/camera';
import type { Fx } from '../view/fx';
import { FILM } from './film';

const DUST: Partial<Record<number, [number, number, number]>> = {
  [Surface.Dirt]: [0.34, 0.24, 0.16], [Surface.Gravel]: [0.4, 0.37, 0.32], [Surface.Sand]: [0.62, 0.47, 0.31], [Surface.Grass]: [0.22, 0.2, 0.12], [Surface.Rock]: [0.36, 0.34, 0.31],
};
let serial = 0;

export interface ActorOptions { id: string; style: Styling; detail: number; player: boolean; spec?: PhysicsSpec; power?: number; }

/** A driven car: physics body, picture, sound and the marks it leaves. */
export class CarActor {
  readonly key = serial++;
  readonly def: CarDef;
  readonly vehicle: Vehicle;
  visual: CarVisual;
  voice: CarVoice | null = null;
  readonly player: boolean;
  /** Interpolated pose. */
  readonly pos = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  lightsOn = false;
  /** Warning lights. */
  hazard = false;
  hornStop: (() => void) | null = null;
  /** While a recording plays: the frame to show instead of the physics. See FILM. */
  film: Float32Array | null = null;
  private filmSpin = 0;
  private emitAcc = 0;
  private lastGear = 1;
  private lastThrottle = 0;
  private lastHit = -1;
  private time = 0;
  private hubs = [0, 0, 0, 0];
  private q2 = new THREE.Quaternion();
  private v = new THREE.Vector3();

  constructor(private world: PhysicsWorld, private scene: THREE.Scene, o: ActorOptions) {
    this.def = carById(o.id);
    this.player = o.player;
    this.vehicle = world.addVehicle(o.spec ?? this.def.physics, o.power ?? POWER_SCALE[o.id] ?? 1);
    this.visual = new CarVisual(o.id, o.detail, o.style, o.player);
    scene.add(this.visual.node);
  }

  subject(): Subject {
    const v = this.vehicle, g = this.visual.geo, s = v.spec, f = this.film;
    return {
      pos: this.pos, quat: this.quat, heading: Math.atan2(2 * (this.quat.w * this.quat.y + this.quat.x * this.quat.z), 1 - 2 * (this.quat.x ** 2 + this.quat.y ** 2)),
      beta: f ? 0 : v.beta, speed: f ? Math.abs(f[FILM.speed]!) : v.speed, accLong: f ? 0 : v.accLong, accLat: f ? 0 : v.accLat, grounded: v.grounded, length: s.length, height: s.height, cg: s.cgHeight, bodyMid: v.bodyMid,
      eye: new THREE.Vector3(...g.eye), hood: new THREE.Vector3(0, g.hoodY + 0.3, -this.visual.def.physics.wheelbase * 0.2), zc: s.wheelbase * (s.weightFront - 0.5),
    };
  }

  /** Direction of the picture, also during a replay. */
  get heading() { const q = this.quat; return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)); }

  /** Moves the picture to the physics pose between the last two steps. */
  sync(alpha: number, dt: number) {
    if (this.film) { this.show(this.film, dt); return; }
    const v = this.vehicle, a = v.prev, b = v.pose, vis = this.visual;
    this.time += dt;
    this.pos.set(lerp(a.x, b.x, alpha), lerp(a.y, b.y, alpha), lerp(a.z, b.z, alpha));
    this.quat.set(a.qx, a.qy, a.qz, a.qw).slerp(this.q2.set(b.qx, b.qy, b.qz, b.qw), alpha);
    vis.node.position.copy(this.pos);
    vis.node.quaternion.copy(this.quat);
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!;
      this.hubs[i] = lerp(this.hubs[i]!, w.hubY, Math.min(1, dt * 40));
      vis.setWheel(i, this.hubs[i]!, w.steer, w.spin);
    }
    vis.setSteeringWheel(clamp(v.steerAngle * 7, -7, 7));
    if (this.player) vis.setDials(v.drive.rpm / v.spec.engine.redline / 1.12, v.speed / (Math.max(60, v.spec.gearKmh.at(-1)! * 1.02) / 3.6));
    vis.setGlow(lerp(0.1, 0.34, G.uNight.value));
    const L = vis.mats.lamps, on = this.lightsOn ? 1 : 0, night = lerp(1, 1.0, G.uNight.value);
    const braking = (v.reversing && v.drive.auto ? v.controls.throttle : v.controls.brake) > 0.05 || v.controls.handbrake > 0.5;
    L[1] = on * 9 * night; L[2] = on ? 5 : 1.6; L[3] = on * 0.9 + (braking ? 4.5 : 0); L[4] = braking ? 7 : 0; L[5] = v.reversing ? 4 : 0; L[8] = 2; L[6] = L[7] = this.hazard && this.time % 0.8 < 0.4 ? 6 : 0;
  }

  private show(f: Float32Array, dt: number) {
    const vis = this.visual, L = vis.mats.lamps, flags = f[FILM.flags]!, on = flags & 2 ? 1 : 0, braking = !!(flags & 1), spec = this.vehicle.spec;
    this.time += dt; this.pos.set(f[0]!, f[1]!, f[2]!); this.quat.set(f[3]!, f[4]!, f[5]!, f[6]!).normalize();
    vis.node.position.copy(this.pos); vis.node.quaternion.copy(this.quat);
    this.filmSpin += (f[FILM.speed]! * dt) / spec.radiusF;
    for (let i = 0; i < 4; i++) vis.setWheel(i, f[FILM.hub + i]!, i < 2 ? f[FILM.steer]! : 0, i < 2 ? this.filmSpin : (this.filmSpin * spec.radiusF) / spec.radiusR);
    L[1] = on * 9; L[2] = on ? 5 : 1.6; L[3] = on * 0.9 + (braking ? 4.5 : 0); L[4] = braking ? 7 : 0; L[5] = L[6] = L[7] = 0;
  }
  private showEffects(f: Float32Array, dt: number, fx: Fx, near: number) {
    this.emitAcc += dt * 60 * near * fx.density; const n = Math.floor(this.emitAcc); this.emitAcc -= n;
    const slip = f[FILM.slip]!, loose = f[FILM.loose]!, sp = Math.abs(f[FILM.speed]!), wet = this.world.ground.wetness, r = Math.random, d = DUST[loose], spec = this.vehicle.spec, w = this.v.set(0, 0, -1).applyQuaternion(this.quat), vx = w.x * sp * 0.22, vz = w.z * sp * 0.22;
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
      const spray = wet > 0.35 && sp > 9 && !d, amt = d ? clamp01(sp / 26) * 0.6 + slip * 0.9 : spray ? clamp01(sp / 40) * wet * 0.8 : slip * 0.95;
      if ((!d && !spray && slip < 0.12) || r() > amt) continue;
      const q = new THREE.Vector3(s * spec.track * 0.5, 0.12 - spec.cgHeight, spec.wheelbase * spec.weightFront).applyQuaternion(this.quat).add(this.pos), c = 0.8 + r() * 0.1, col = d ?? [c, c, c];
      fx.smoke.emit({ ground: q.y - 0.1, x: q.x, y: q.y, z: q.z, vx: vx + (r() - 0.5) * 1.6, vy: 0.5 + r(), vz: vz + (r() - 0.5) * 1.6, life: spray ? 0.6 : 1 + r() * 1.2, size: 0.45, grow: 2.2, r: col[0], g: col[1], b: col[2], a: spray ? 0.12 : d ? 0.3 : 0.32 * slip });
    }
  }

  /** Smoke, dust, spray and tyre marks. `near` scales with distance to the camera. */
  effects(dt: number, fx: Fx, near: number) {
    if (this.film) { this.showEffects(this.film, dt, fx, near); return; }
    const v = this.vehicle, wet = this.world.ground.wetness, vel = v.body.linvel();
    this.emitAcc += dt * 60 * near * fx.density;
    const n = Math.floor(this.emitAcc);
    this.emitAcc -= n;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i]!, hard = SURFACES[w.surface]!.loose < 0.2, key = this.key * 4 + i;
      if (!w.contact) { fx.skids.add(key, 0, 0, 0, 0, 0, 0); continue; }
      const press = clamp01(w.load / (v.spec.mass * 2.4)), slip = smoothstep(1.05, 2.1, w.rho) * smoothstep(0.8, 3.5, w.slide);
      const mark = hard ? slip * lerp(0.86, 0.3, wet) * clamp01(0.35 + press) : clamp01(v.speed / 9) * lerp(0.28, 0.62, slip) * (w.surface === Surface.Rock ? 0.3 : 1);
      if (near > 0.15) fx.skids.add(key, w.cx, w.cy, w.cz, i < 2 ? 0.21 : 0.24, mark, hard ? 0 : 1);
      for (let k = 0; k < n; k++) {
        const r = Math.random, side = (r() - 0.5) * 0.3;
        if (hard && wet < 0.5 && slip > 0.12) {
          if (r() < slip * 0.95) {
            const c = 0.78 + r() * 0.12;
            fx.smoke.emit({ ground: w.cy, x: w.cx + side, y: w.cy + 0.12, z: w.cz + side, vx: vel.x * 0.22 + (r() - 0.5) * 1.6, vy: 0.5 + r() * 0.9, vz: vel.z * 0.22 + (r() - 0.5) * 1.6, life: 0.9 + r() * 1.5 * slip + 0.3, size: 0.45, grow: 2.1 + slip * 1.1, r: c, g: c, b: c, a: 0.2 + 0.32 * slip, drag: 1.3, rise: 0.35 });
          }
        } else if (hard && wet >= 0.35 && v.speed > 9) {
          if (r() < clamp01(v.speed / 40) * wet * 0.8) fx.smoke.emit({ ground: w.cy, x: w.cx + side, y: w.cy + 0.15, z: w.cz + side, vx: vel.x * 0.42 + (r() - 0.5) * 2, vy: 1 + r() * 1.6 * clamp01(v.speed / 30), vz: vel.z * 0.42 + (r() - 0.5) * 2, life: 0.45 + r() * 0.5, size: 0.35, grow: 2.6, r: 0.75, g: 0.8, b: 0.86, a: 0.15 * wet, drag: 1.8, rise: -3 });
        } else if (!hard) {
          const d = DUST[w.surface] ?? [0.4, 0.35, 0.3], amt = clamp01(v.speed / 26) * 0.6 + slip * 0.9;
          if (r() < amt * (1 - wet * 0.75) * (w.surface === Surface.Grass ? 0.35 : 0.9)) fx.smoke.emit({ ground: w.cy, x: w.cx + side, y: w.cy + 0.1, z: w.cz + side, vx: vel.x * 0.25 + (r() - 0.5) * 1.8, vy: 0.5 + r() * 1.3, vz: vel.z * 0.25 + (r() - 0.5) * 1.8, life: 0.8 + r() * 1.5, size: 0.5, grow: 2.4, r: d[0], g: d[1], b: d[2], a: 0.24 + 0.2 * slip, drag: 1.4, rise: 0.15 });
          if ((slip > 0.1 || v.speed > 14) && r() < 0.5 * amt) fx.grit.emit({ x: w.cx, y: w.cy + 0.08, z: w.cz, vx: vel.x * 0.55 + (r() - 0.5) * 3, vy: 1.5 + r() * 3.2, vz: vel.z * 0.55 + (r() - 0.5) * 3, life: 0.5 + r() * 0.4, size: 0.035 + r() * 0.05, grow: 0, r: d[0] * 0.5, g: d[1] * 0.5, b: d[2] * 0.5, a: 0.95, drag: 0.4, rise: -9.8 });
        }
      }
    }
    const hit = v.impact;
    if (hit && this.time - this.lastHit > 0.07) {
      this.lastHit = this.time;
      const k = clamp01(hit.strength / 12), cnt = Math.round((hit.scrape > 4 ? 8 : 4 + 26 * k) * fx.density * near);
      for (let i = 0; i < cnt; i++) { const r = Math.random; fx.grit.emit({ x: hit.x, y: hit.y, z: hit.z, vx: vel.x * 0.6 + hit.nx * 3 + (r() - 0.5) * 7, vy: 1 + r() * 4, vz: vel.z * 0.6 + hit.nz * 3 + (r() - 0.5) * 7, life: 0.25 + r() * 0.5, size: 0.02, grow: 0, r: 1, g: 0.62 + r() * 0.2, b: 0.25, a: 1, drag: 0.8, rise: -9.8, sprite: 1, glow: 9 }); }
    }
  }

  /** Sound for this frame. Returns the strength of a new impact for camera and rumble. */
  sound(a: Audio, dt: number, inside: boolean, level: number, listener?: { x: number; y: number; z: number; rx: number; rz: number; vx: number; vz: number }) {
    if (!a.ready) return;
    this.voice ??= new CarVoice(a, this.def, this.player);
    const v = this.vehicle, d = v.drive, sp = v.speed;
    let squeal = 0, gravel = 0, grass = 0;
    for (const w of v.wheels) if (w.contact) {
      const s = SURFACES[w.surface]!;
      if (s.loose < 0.2) squeal = Math.max(squeal, smoothstep(0.92, 1.9, w.rho) * smoothstep(1.2, 6, w.slide)); else if (w.surface === Surface.Grass || w.surface === Surface.Sand) grass += 0.25; else gravel += 0.25;
    }
    const f = this.film, noise: CarNoise = f ? { rpm: f[FILM.rpm]!, throttle: f[FILM.load]!, boost: 0, speed: Math.abs(f[FILM.speed]!), squeal: f[FILM.loose]! ? 0 : smoothstep(0.1, 0.8, f[FILM.slip]!), gravel: f[FILM.loose]! ? 0.8 : 0, grass: 0, wet: this.world.ground.wetness, airborne: false } : { rpm: d.rpm, throttle: d.load, boost: d.boost, speed: sp, squeal, gravel, grass, wet: this.world.ground.wetness, airborne: v.grounded === 0 };
    let dop = 1;
    if (listener) {
      const vel = v.body.linvel(), dx = this.pos.x - listener.x, dz = this.pos.z - listener.z, l = Math.hypot(dx, dz) || 1;
      dop = clamp(1 - ((vel.x - listener.vx) * dx + (vel.z - listener.vz) * dz) / l / 343, 0.8, 1.25);
      this.voice.place(this.pos.x, this.pos.y, this.pos.z, listener.x, listener.y, listener.z, listener.rx, listener.rz);
    }
    this.voice.update(noise, dt, inside, level, dop);
    if (this.player && !f) {
      if (d.gear !== this.lastGear) { if (this.def.physics.gearKmh.length > 1) a.shift(d.gear > this.lastGear, d.load); this.lastGear = d.gear; }
      const lift = this.lastThrottle > 0.7 && v.controls.throttle < 0.2;
      if (lift && d.boost > 0.5) a.blowOff(d.boost);
      if (lift && this.def.sound.rasp > 0.5 && !this.def.sound.electric && d.rpm > this.def.physics.engine.redline * 0.68 && Math.random() < 0.7) { a.pop(this.def.sound.rasp * 0.4); this.flame = 0.12; }
      this.lastThrottle = lift ? 0 : Math.max(v.controls.throttle, this.lastThrottle * 0.9);
    }
    if (!f && v.impact && this.time - this.soundHit > 0.11) { this.soundHit = this.time; if (level > 0.2) a.impact(v.impact.strength * level); }
  }
  private soundHit = -1;
  flame = 0;

  exhaustFlame(dt: number, fx: Fx) {
    if (this.flame <= 0) return;
    this.flame -= dt;
    const e = this.visual.geo.exhaust;
    for (const s of [-1, 1]) { this.v.set(e[0] * s, e[1], e[2]); this.visual.body.localToWorld(this.v); const vel = this.vehicle.body.linvel(); fx.grit.emit({ x: this.v.x, y: this.v.y, z: this.v.z, vx: vel.x, vy: 0.3, vz: vel.z, life: 0.07, size: 0.16 + Math.random() * 0.12, grow: 1, r: 1, g: 0.5, b: 0.18, a: 0.9, drag: 0, sprite: 0, glow: 5 }); }
  }

  dispose() {
    this.hornStop?.();
    this.world.removeVehicle(this.vehicle);
    this.visual.dispose();
    this.voice?.dispose();
    void this.scene;
  }
}
