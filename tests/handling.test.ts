import { beforeAll, describe, expect, it } from 'vitest';
import { carById, CARS, POWER_SCALE } from '../src/data/cars';
import { FlatGround, Surface } from '../src/physics/surfaces';
import { initPhysics, PhysicsWorld } from '../src/physics/world';

beforeAll(() => initPhysics());
const DEG = 180 / Math.PI;
const rig = (id: string, kmh: number, s = Surface.Asphalt, wet = 0) => {
  const g = new FlatGround(s); g.wetness = wet;
  const w = new PhysicsWorld(g), v = w.addVehicle(carById(id).physics, POWER_SCALE[id]);
  v.place(0, 0, 0, 1e4, kmh / 3.6);
  return { w, v, run: (n: number, f?: (i: number) => void) => { for (let i = 0; i < n; i++) { f?.(i); w.step(); } } };
};

describe.each(CARS.map((c) => c.id))('%s', (id) => {
  it('stays put when parked, stops in a sane distance, and does not roll over', () => {
    const a = rig(id, 0); a.run(360);
    expect(Math.hypot(a.v.pose.x, a.v.pose.z)).toBeLessThan(0.05);
    const b = rig(id, 100); b.run(20); const z0 = b.v.pose.z; b.v.controls.brake = 1;
    let n = 0; while (b.v.speed > 0.5 && n++ < 2000) b.w.step();
    expect(Math.abs(b.v.pose.z - z0)).toBeGreaterThan(21); expect(Math.abs(b.v.pose.z - z0)).toBeLessThan(62);
    const c = rig(id, 110); c.v.controls.steer = 1; c.v.controls.throttle = 1; let up = 1; c.run(600, () => { up = Math.min(up, c.v.upY); });
    expect(up).toBeGreaterThan(0.9);
  });
  it('settles after a slalom instead of spinning', () => {
    const a = rig(id, 120); a.v.controls.throttle = 0.6;
    let worst = 0; a.run(760, (i) => { a.v.controls.steer = i < 480 ? (Math.floor(i / 80) % 2 ? 1 : -1) : 0; worst = Math.max(worst, Math.abs(a.v.beta)); });
    expect(worst * DEG).toBeLessThan(40); expect(Math.abs(a.v.beta) * DEG).toBeLessThan(2);
  });
});

it('a rear-drive car holds a handbrake drift and recovers from it', () => {
  const a = rig('sway', 90); Object.assign(a.v.controls, { steer: 1, handbrake: 1, throttle: 0.7 });
  const b: number[] = []; a.run(480, (i) => { if (i === 60) { a.v.controls.handbrake = 0; a.v.controls.throttle = 1; } b.push(Math.abs(a.v.beta) * DEG); });
  expect(Math.min(...b.slice(220))).toBeGreaterThan(12); expect(Math.max(...b)).toBeLessThan(75);
  a.v.controls.steer = 0; a.v.controls.throttle = 0.5; a.run(240);
  expect(Math.abs(a.v.beta) * DEG).toBeLessThan(5);
});

it('wet and loose ground lengthen braking', () => {
  const dist = (s: Surface, wet: number) => { const a = rig('vale', 80, s, wet); a.run(10); const z = a.v.pose.z; a.v.controls.brake = 1; let n = 0; while (a.v.speed > 0.5 && n++ < 3000) a.w.step(); return Math.abs(a.v.pose.z - z); };
  const dry = dist(Surface.Asphalt, 0);
  expect(dist(Surface.Asphalt, 1)).toBeGreaterThan(dry * 1.15); expect(dist(Surface.Gravel, 0)).toBeGreaterThan(dry * 1.15);
});

it('reverses, shifts by hand, and never produces NaN on impact', () => {
  const a = rig('vale', 0); a.v.controls.brake = 1; a.run(400);
  expect(a.v.forwardSpeed).toBeLessThan(-2);
  const m = rig('tern', 0); m.v.drive.auto = false; m.v.controls.throttle = 1; m.run(600);
  expect(m.v.drive.gear).toBe(1); m.v.drive.request(1); m.run(60); expect(m.v.drive.gear).toBe(2);
  const h = rig('sable', 300); h.w.addBox({ x: 0, y: 1, z: -40, hx: 200, hy: 3, hz: 0.6, yaw: 0.2 });
  let past = -1e9; h.run(300, () => { past = Math.max(past, -(h.v.pose.x * Math.sin(0.2) + (h.v.pose.z + 40) * Math.cos(0.2))); });
  expect(Number.isFinite(h.v.pose.x + h.v.pose.y + h.v.speed)).toBe(true); expect(past).toBeLessThan(0);
});
