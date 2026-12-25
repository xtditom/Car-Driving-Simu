import { carById, POWER_SCALE } from '../src/data/cars';
import type { EventDef } from '../src/data/events';
import { buildSpec, stockSetup, type CarSetup } from '../src/data/setup';
import { testDriveNow } from '../src/game/bench';
import { Driver, SKILL, speedPlan, type Skill } from '../src/game/driver';
import { buildRoute, finishAt, idx, sampleS } from '../src/game/route';
import { DT, PhysicsWorld } from '../src/physics/world';
import type { WorldData } from '../src/world';

export interface SimCar { id: string; skill?: keyof typeof SKILL; level?: number; setup?: CarSetup; }
export interface SimResult { id: string; time: number; finished: boolean; resets: number; offroad: number; hits: number; laps: number; top: number; }

/** Races AI drivers over an event without any graphics. */
export function simulate(w: WorldData, e: EventDef, cars: SimCar[], limit = 420, trace?: (t: number, d: Driver[]) => void): SimResult[] {
  const phys = new PhysicsWorld(w.drive), r = buildRoute(w.net, e.legs, e.loop, e.shift);
  for (const b of [...w.roads.boxes, ...w.scenery.boxes]) phys.addBox(b);
  phys.ground.wetness = e.weather === 'rain' ? 1 : 0;
  const goal = finishAt(r, e.laps);
  const list = cars.map((c, n) => {
    const def = carById(c.id), s = c.setup ?? stockSetup(def), sk: Skill = SKILL[c.skill ?? 'hard'], pw = POWER_SCALE[c.id]!;
    if (c.level) for (const k in s.parts) s.parts[k as 'engine'] = c.level;
    const spec = buildSpec(def, s), f = testDriveNow(spec, pw), v = phys.addVehicle(spec, pw), d = new Driver(v, r, speedPlan(r, spec, f, pw, sk, phys.ground.wetness), { ...sk });
    const at = e.loop ? r.length - 8 - n * 7 : 6 + (cars.length - 1 - n) * 7, i = sampleS(r, at), side = (n % 2 ? 1 : -1) * (r.hw[i]! * 0.42);
    v.place(r.x[i]! - r.tz[i]! * side, r.z[i]! + r.tx[i]! * side, Math.atan2(-r.tx[i]!, -r.tz[i]!), r.y[i]! + 1.5); d.relocate(); d.lap = e.loop ? -1 : 0;
    return { d, v, res: { id: c.id, time: 0, finished: false, resets: 0, offroad: 0, hits: 0, laps: 0, top: 0 } as SimResult };
  });
  const drivers = list.map((q) => q.d);
  let t = 0;
  while (t < limit && list.some((q) => !q.res.finished)) {
    for (const q of list) {
      q.d.step(DT, drivers);
      if (q.res.finished) continue;
      if (q.d.helpless) {
        q.res.resets++; const i = idx(r, q.d.track.i + 2);
        q.v.place(r.x[i]!, r.z[i]!, Math.atan2(-r.tx[i]!, -r.tz[i]!), r.y[i]! + 1.5, 5); q.d.relocate();
      }
      if (Math.abs(q.d.u) > r.hw[q.d.track.i]! + 1) q.res.offroad += DT;
      if (q.v.impact && q.v.impact.strength > 1.5) q.res.hits++;
      q.res.top = Math.max(q.res.top, q.v.speed * 3.6);
      if (!q.res.finished && q.d.lap * r.length + q.d.s >= goal) { q.res.finished = true; q.res.time = t; q.d.limit = 0; }
    }
    phys.step(); t += DT;
    trace?.(t, drivers);
  }
  phys.dispose();
  return list.map((q) => q.res);
}
