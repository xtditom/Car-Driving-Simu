import { beforeAll, expect, it } from 'vitest';
import { clamp } from '../src/core/math';
import { carById, POWER_SCALE } from '../src/data/cars';
import { eventById } from '../src/data/events';
import { buildSpec, stockSetup } from '../src/data/setup';
import { DriftScore } from '../src/game/drift';
import { buildRoute, finishAt, idx, sampleS, Tracker } from '../src/game/route';
import { DT, initPhysics, PhysicsWorld } from '../src/physics/world';
import { buildWorldNow, type WorldData } from '../src/world';

let w: WorldData;
beforeAll(async () => { await initPhysics(); w = buildWorldNow(); }, 60000);

/** Drives a drift event with player inputs only: a flick of handbrake into each bend, then the slide is held on the road with steering and throttle. */
function slideRun(event: string, id: string, tightest: number) {
  const e = eventById(event)!, r = buildRoute(w.net, e.legs, e.loop, e.shift), world = new PhysicsWorld(w.drive);
  for (const b of [...w.roads.boxes, ...w.scenery.boxes]) world.addBox(b);
  world.ground.wetness = e.weather === 'rain' ? 1 : 0;
  const def = carById(id), spec = buildSpec(def, stockSetup(def)), v = world.addVehicle(spec, POWER_SCALE[id]!), score = new DriftScore(), track = new Tracker(r), start = e.loop ? 0 : sampleS(r, 16), c = v.controls;
  v.place(r.x[start]!, r.z[start]!, Math.atan2(-r.tx[start]!, -r.tz[start]!), r.y[start]! + 1.5); track.find(v.pose.x, v.pose.z, v.pose.y);
  const grip = spec.tyre.mu * (world.ground.wetness ? 0.78 : 1) * 9.8, step = r.length / r.n, goal = finishAt(r, e.laps);
  let t = 0, lap = 0, flick = 0, drops = 0;
  for (; t < 200; t += DT) {
    const was = track.s; track.update(v.pose.x, v.pose.z);
    if (r.loop && was > r.length * 0.75 && track.s < r.length * 0.25) lap++;
    if (lap * r.length + track.s >= goal && (!r.loop || lap >= e.laps)) break;
    const speed = v.speed, vel = v.body.linvel(), i = track.i;
    /** How far the road ahead turns away from where the car is going. */
    const away = (k: number) => (speed > 2 ? (vel.x * r.tz[k]! - vel.z * r.tx[k]!) / speed : 0);
    const ahead = r.k[idx(r, i + 4 + Math.round(speed * 0.45))]!, side = Math.sign(ahead), safe = clamp(Math.sqrt((grip * 0.8) / Math.max(1e-3, Math.abs(ahead))), 9, 26), sliding = Math.abs(v.beta) > 0.17;
    let limit = 99;
    for (let q = 0; q < 46; q++) limit = Math.min(limit, Math.sqrt((grip * 0.8) / Math.max(1e-3, Math.abs(r.k[idx(r, i + q)]!)) + 1.33 * grip * Math.max(0, q * step - 4)));
    c.brake = 0;
    if (Math.abs(ahead) > 1 / 130) {
      if (!sliding && Math.abs(r.k[idx(r, i + Math.round(speed * 0.25))]!) > 1 / tightest && speed > 9 && speed < limit * 1.15 && flick <= -0.8 && track.u * side < 2.5) flick = 0.38;
      if (sliding || flick > 0) {
        const near = idx(r, i + 1 + Math.round(speed * 0.12)), pull = side * (speed * speed * r.k[near]! + speed * 1.5 * away(near) - 0.6 * track.u);
        c.steer = flick > 0 ? side : side * clamp(0.95 * (1 - (1 - pull / grip) / 0.74), 0, 1); c.throttle = speed < safe * 1.05 ? 1 : 0.5;
      } else { c.steer = clamp(away(idx(r, i + 3 + Math.round(speed * 0.3))) * 2.6 - track.u * 0.1 + ahead * 6, -1, 1); c.throttle = speed < safe ? 1 : 0.2; }
    } else { c.steer = clamp(away(idx(r, i + 3 + Math.round(speed * 0.3))) * 2.6 - track.u * 0.08, -1, 1); c.throttle = speed < 26 ? 1 : 0.2; }
    if (speed > limit * (sliding ? 1.25 : 1)) { c.brake = 0.9; c.throttle = 0; }
    flick -= DT; c.handbrake = flick > 0 ? 1 : 0;
    world.step(); score.step(v, DT, Math.abs(track.u) < r.hw[track.i]! + 3);
    const m = score.takeMessage(); if (m && !m.good) drops++;
  }
  score.bank(); world.dispose();
  return { points: score.total, drops, time: t, goals: e.goals! };
}

it('hairpins can be linked in one slide each, for a medal', () => {
  const run = slideRun('hairpins', 'sway', 70);
  expect(run.time).toBeLessThan(60); expect(run.drops).toBe(0); expect(run.points).toBeGreaterThan(run.goals[0]!);
}, 60000);

it('the wet dock loop can be drifted for a medal', () => {
  const run = slideRun('dockslide', 'sorrel', 170);
  expect(run.time).toBeLessThan(130); expect(run.drops).toBe(0); expect(run.points).toBeGreaterThan(run.goals[0]!);
}, 60000);
