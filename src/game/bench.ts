import { clamp01 } from '../core/math';
import type { PhysicsSpec } from '../physics/spec';
import { FlatGround } from '../physics/surfaces';
import { DT, PhysicsWorld } from '../physics/world';

/** What a car does on the test strip. Measured by driving it, not looked up. */
export interface Figures { top: number; zeroTo100: number; /** Seconds from 80 to 160 km/h. */ pull: number; grip: number; brake: number; /** Kilowatts per tonne. */ power: number; }

/** Drives the four tests and yields between short runs of steps, so a menu stays smooth while it works. */
export function* testDrive(spec: PhysicsSpec, power: number): Generator<void, Figures> {
  const run = function* (setup: (v: ReturnType<PhysicsWorld['addVehicle']>) => void, step: (v: ReturnType<PhysicsWorld['addVehicle']>, t: number) => boolean, max: number) {
    const w = new PhysicsWorld(new FlatGround()), v = w.addVehicle(spec, power);
    setup(v);
    let t = 0;
    for (let i = 0; t < max; i++) { w.step(); t += DT; if (step(v, t)) break; if (i % 240 === 239) yield; }
    w.dispose();
  };
  let zero = 30, at80 = 0, pull = 30, top = 0, grip = 0, brake = 0, g = 0, z0 = 0, v0 = 0;
  yield* run((v) => v.place(0, 0, 0), (v, t) => { if (t > 0.5) v.controls.throttle = 1; if (!at80 && v.speed >= 80 / 3.6) at80 = t; if (zero === 30 && v.speed >= 100 / 3.6) zero = t - 0.5; if (v.speed >= 160 / 3.6) { pull = t - at80; return true; } return false; }, 45);
  yield* run((v) => v.place(0, 0, 0, 1e4, 100 / 3.6), (v, t) => { if (t < 0.25) { z0 = v.pose.z; v0 = v.speed; } else v.controls.brake = 1; if (v.speed < 0.5) { brake = Math.abs(v.pose.z - z0) * (27.78 / v0) ** 2; return true; } return false; }, 8);
  yield* run((v) => v.place(0, 0, 0, 1e4, 25), (v, t) => { v.controls.steer = Math.min(1, t / 2.5); v.controls.throttle = v.speed < 25 ? 0.6 : 0; g += (Math.abs(v.accLat) - g) * 0.04; grip = Math.max(grip, g / 9.81); return false; }, 5);
  // Start near the answer and see where the speed settles.
  let guess = (Math.cbrt((spec.engine.kw * 1000 * power * 0.8) / (0.6 * spec.aero.cda)) || 40), last = 0;
  guess = Math.min(guess, spec.gearKmh.at(-1)! / 3.6 / spec.finalDrive) * 0.97;
  yield* run((v) => { v.place(0, 0, 0, 1e4, guess); v.controls.throttle = 1; }, (v, t) => { top = v.speed * 3.6; if (t % 3 < DT) { if (t > 6 && Math.abs(v.speed - last) < 0.12) return true; last = v.speed; } return false; }, 60);
  return { top, zeroTo100: zero, pull, grip, brake, power: (spec.engine.kw * power) / (spec.mass / 1000) };
}
export function testDriveNow(spec: PhysicsSpec, power: number): Figures { const it = testDrive(spec, power); for (;;) { const r = it.next(); if (r.done) return r.value; } }

/** Each figure as a share of the bar, better is longer. */
export const shares = (f: Figures) => ({ top: clamp01((f.top - 130) / 320), accel: clamp01(1 - (f.zeroTo100 - 1.6) / 9), pull: clamp01(1 - Math.log(f.pull / 1.2) / Math.log(20)), grip: clamp01((f.grip - 0.6) / 1.15), brake: clamp01((58 - f.brake) / 40), power: clamp01(f.power / 700) });

/** One number for how quick a car is round a mixed route, about 100 to 999. */
export function rate(f: Figures): number { const s = shares(f); return Math.round(100 + 899 * (0.26 * s.top + 0.2 * s.accel + 0.18 * s.pull + 0.24 * s.grip + 0.12 * s.brake)); }
