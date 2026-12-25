import type { PhysicsSpec } from '../src/physics/spec';
import { FlatGround } from '../src/physics/surfaces';
import { DT, PhysicsWorld } from '../src/physics/world';

export function zeroTo100(spec: PhysicsSpec, power: number): number {
  const w = new PhysicsWorld(new FlatGround());
  const v = w.addVehicle(spec, power);
  v.place(0, 0, 0);
  for (let i = 0; i < 60; i++) w.step();
  v.controls.throttle = 1;
  let t = 0;
  while (v.speed < 100 / 3.6 && t < 30) { w.step(); t += DT; }
  w.dispose();
  return t;
}

export function topSpeed(spec: PhysicsSpec, power: number, start: number): number {
  const w = new PhysicsWorld(new FlatGround());
  const v = w.addVehicle(spec, power);
  v.place(0, 0, 0, 1e4, (start / 3.6) * 0.85);
  v.controls.throttle = 1;
  let last = 0;
  for (let i = 0; i < 120 * 240; i++) {
    w.step();
    if (i % 600 === 599) {
      if (Math.abs(v.speed - last) < 0.02) break;
      last = v.speed;
    }
  }
  const r = v.speed * 3.6;
  w.dispose();
  return r;
}
