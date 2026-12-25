import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import { G } from '../render/globals';
import { TrafficView } from '../render/trafficview';
import { stockStyle } from '../data/setup';
import { carById } from '../data/cars';
import type { Glows } from '../view/fx';
import { CarActor } from './actor';
import type { Drive } from './drive';
import { overlap, Traffic, type Obstacle, type TrafficCar } from './traffic';

interface Wreck { actor: CarActor; t: number; heading: number; }

/** Civilian traffic in the running game: moves it, draws it and hands cars to the physics when they are hit. */
export class TrafficSystem {
  readonly flow: Traffic;
  readonly view: TrafficView;
  /** Cars that were hit and now obey the physics. */
  readonly wrecks: Wreck[] = [];
  private solid = new Map<number, RAPIER.RigidBody>();
  private obstacles: Obstacle[] = [];
  private tick = 0;

  constructor(private d: Drive, detail: number) {
    this.flow = new Traffic(d.d.world.net, (Date.now() / 1000) | 0);
    this.view = new TrafficView(detail); d.d.stage.scene.add(this.view.group);
  }

  /** Number of cars wanted around the player. */
  set count(n: number) { this.flow.want = Math.round(n); }
  fill() { this.flow.clear(); this.flow.time = this.d.physics.time; this.clearSolids(); const p = this.d.player.vehicle.pose; this.watch(); this.flow.fill(p.x, p.z, this.obstacles); }

  private watch() {
    const o = this.obstacles; o.length = 0;
    const add = (a: CarActor) => { const v = a.vehicle.body.linvel(), p = a.vehicle.pose; o.push({ x: p.x, z: p.z, vx: v.x, vz: v.z, r: a.vehicle.spec.length / 2 }); };
    add(this.d.player); for (const a of this.d.others) add(a);
  }

  step(dt: number) {
    const f = this.flow, p = this.d.player.vehicle.pose;
    this.watch();
    f.time = this.d.physics.time - dt; f.step(dt, p.x, p.z, this.obstacles);
    // Contact: anything the physics moves can knock a car out of the flow.
    const movers = [this.d.player, ...this.d.others];
    for (let i = f.cars.length - 1; i >= 0; i--) {
      const c = f.cars[i]!, heavy = c.model === 'van' || c.model === 'lorry';
      if (heavy) { this.heavy(c, p.x, p.z); if (c.wait < 0) { c.accel = -7.5; c.wait += dt; } }
      for (const m of movers) {
        const v = m.vehicle, q = v.pose; if (Math.abs(q.x - c.x) > 13 || Math.abs(q.z - c.z) > 13 || Math.abs(q.y - c.y) > 4) continue;
        const w = v.body.linvel(), rel = Math.hypot(w.x + Math.sin(c.heading) * c.speed, w.z + Math.cos(c.heading) * c.speed);
        if (!overlap(q.x, q.z, v.heading, v.spec.length, v.spec.width, c.x, c.z, c.heading, c.length, c.width, 0.12 + rel * 0.035)) continue;
        if (heavy) { if (rel > 2) c.wait = -9; } else { this.convert(c); break; }
      }
    }
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i]!, v = w.actor.vehicle; w.t += dt;
      // The shaken driver brakes to a stop and stays there.
      v.controls.throttle = 0; v.controls.brake = v.speed > 0.8 && v.forwardSpeed > 0 ? 0.55 : 0; v.controls.handbrake = v.speed < 1.2 ? 1 : 0; v.controls.steer = 0;
      const d = Math.hypot(v.pose.x - p.x, v.pose.z - p.z);
      if (d > 230 || (w.t > 25 && d > 90) || v.pose.y < -2) this.drop(i);
    }
  }

  /** Vans and lorries do not budge: they are moving walls. */
  private heavy(c: TrafficCar, px: number, pz: number) {
    const near = Math.abs(c.x - px) < 70 && Math.abs(c.z - pz) < 70, h = c.model === 'lorry' ? 1.5 : 1.0; let b = this.solid.get(c.id);
    if (!near) { if (b) { this.d.physics.world.removeRigidBody(b); this.solid.delete(c.id); } return; }
    const q = { x: 0, y: Math.sin(c.heading / 2), z: 0, w: Math.cos(c.heading / 2) }, t = { x: c.x, y: c.y + h + 0.25, z: c.z };
    if (!b) { b = this.d.physics.addKinematicBox(c.width / 2, h, c.length / 2); b.setTranslation(t, true); b.setRotation(q, true); this.solid.set(c.id, b); }
    b.setNextKinematicTranslation(t); b.setNextKinematicRotation(q);
  }

  private convert(c: TrafficCar) {
    this.flow.remove(c);
    const def = carById(c.model), a = new CarActor(this.d.physics, this.d.d.stage.scene, { id: c.model, style: { ...stockStyle(def), paint: c.color, stripe: 0 }, detail: Math.min(0.6, this.d.d.stage.quality.carDetail), player: false });
    a.vehicle.place(c.x, c.z, c.heading, c.y + 1.2, c.speed); a.sync(1, 0); a.hazard = true;
    this.d.others.push(a); this.wrecks.push({ actor: a, t: 0, heading: c.heading });
    if (this.wrecks.length > 6) this.drop(0);
  }
  private drop(i: number) { const w = this.wrecks.splice(i, 1)[0]!, k = this.d.others.indexOf(w.actor); if (k >= 0) this.d.others.splice(k, 1); w.actor.dispose(); }
  private clearSolids() { for (const b of this.solid.values()) this.d.physics.world.removeRigidBody(b); this.solid.clear(); }

  /** Empties the roads, for events that close them. */
  clear() { this.flow.clear(); this.clearSolids(); while (this.wrecks.length) this.drop(0); }

  frame(cam: THREE.Camera, view: number, glows: Glows, shade: { put(x: number, y: number, z: number, nx: number, ny: number, nz: number, h: number, w: number, l: number, lift: number): void }) {
    this.view.update(this.flow.cars, cam, view);
    if (this.tick++ % 120 === 0) for (const [id, b] of this.solid) if (!this.flow.cars.some((c) => c.id === id)) { this.d.physics.world.removeRigidBody(b); this.solid.delete(id); }
    const night = G.uNight.value, on = night > 0.2 || G.uRain.value > 0.3 || G.uWet.value > 0.6;
    for (const c of this.flow.cars) {
      const dx = cam.position.x - c.x, dy = cam.position.y - c.y, dz = cam.position.z - c.z, d = Math.hypot(dx, dy, dz);
      if (d < 130) shade.put(c.x, c.y, c.z, 0, 1, 0, c.heading, c.width, c.length, 0);
      if (d > 520 || (!on && !c.brake)) continue;
      const m = this.view.model(c.model), fx = -Math.sin(c.heading), fz = -Math.cos(c.heading), rx = -fz, rz = fx, face = (dx * fx + dz * fz) / d, k = 0.3 + 0.7 * night;
      for (const s of [-1, 1]) {
        if (on && face > 0.05) glows.put(c.x + rx * m.lampF[0] * s - fx * m.lampF[2], c.y + m.lampF[1], c.z + rz * m.lampF[0] * s - fz * m.lampF[2], 1.4, 1, 0.92, 0.8, face ** 3 * 2.2 * k);
        if (face < -0.05) glows.put(c.x + rx * m.lampR[0] * s - fx * m.lampR[2], c.y + m.lampR[1], c.z + rz * m.lampR[0] * s - fz * m.lampR[2], 0.85, 1, 0.09, 0.04, (-face) ** 1.5 * (c.brake ? 0.8 : 0.12) * k * 1.4);
      }
    }
  }
  dispose() { this.clear(); this.view.dispose(); }
}
