import { beforeAll, describe, expect, it, vi } from 'vitest';
import { EVENTS, eventById } from '../src/data/events';
import { carById, POWER_SCALE } from '../src/data/cars';
import { buildSpec, stockSetup } from '../src/data/setup';
import { award, beats, medalFor, settle } from '../src/game/awards';
import { testDriveNow } from '../src/game/bench';
import { Driver, SKILL, speedPlan } from '../src/game/driver';
import { GhostPlayer, GhostRecorder, loadGhost, saveGhost } from '../src/game/ghost';
import { Navigator } from '../src/game/navigate';
import { Profile } from '../src/game/profile';
import { RoadIndex } from '../src/game/roadindex';
import { buildRoute, finishAt, sampleS } from '../src/game/route';
import { eventSites } from '../src/game/sites';
import { DT, initPhysics, PhysicsWorld } from '../src/physics/world';
import { buildWorldNow, type WorldData } from '../src/world';

let w: WorldData;
// Node has no localStorage of its own.
const box = new Map<string, string>();
beforeAll(() => { vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } }); });
beforeAll(async () => { await initPhysics(); w = buildWorldNow(); }, 60000);

describe('event list', () => {
  it('covers every mode and at least 12 events', () => {
    expect(EVENTS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(EVENTS.map((e) => e.mode))).toEqual(new Set(['circuit', 'sprint', 'trial', 'drift', 'trap']));
    expect(Math.max(...EVENTS.map((e) => e.rivals))).toBe(7);
  });
  it('has goals that get harder towards gold', () => {
    for (const e of EVENTS) if (!e.rivals) { expect(e.goals, e.id).toBeDefined(); expect(beats(e, e.goals![1], e.goals![0]) && beats(e, e.goals![2], e.goals![1]), e.id).toBe(true); }
  });
  it('starts at a sign beside the road', () => {
    const sites = eventSites(w.net), at = sites.flatMap((s) => s.events.map((e) => e.id));
    expect(at.sort()).toEqual(EVENTS.map((e) => e.id).sort());
    for (const s of sites) for (const e of s.events) { const r = buildRoute(w.net, e.legs, e.loop, e.shift); expect(Math.hypot(r.x[0]! - s.x, r.z[0]! - s.z), e.id).toBeLessThan(60); }
  });
});

describe('awards', () => {
  const race = eventById('kettle')!, trap = EVENTS.find((e) => e.mode === 'trap')!, trial = EVENTS.find((e) => e.mode === 'trial')!, drift = EVENTS.find((e) => e.mode === 'drift')!;
  it('gives medals by place and by goal', () => {
    expect([1, 2, 3, 4].map((p) => medalFor(race, p, 100))).toEqual([3, 2, 1, 0]);
    expect(medalFor(trap, 1, trap.goals![2])).toBe(3); expect(medalFor(trap, 1, trap.goals![0] - 1)).toBe(0);
    expect(medalFor(trial, 1, trial.goals![1])).toBe(2); expect(medalFor(trial, 1, trial.goals![0] + 1)).toBe(0);
  });
  it('pays more for better medals, less for repeats and nothing for an empty run', () => {
    const a = (p: number, was: 0 | 1 | 2 | 3) => award(race, p, 100, { was, before: null, difficulty: 'normal' }).credits;
    expect(a(1, 0)).toBe(race.reward); expect(a(1, 0)).toBeGreaterThan(a(2, 0)); expect(a(2, 0)).toBeGreaterThan(a(3, 0)); expect(a(3, 0)).toBeGreaterThan(a(4, 0));
    expect(a(1, 3)).toBeLessThan(a(1, 0) / 2);
    const none = award(drift, 1, 0, { was: 0, before: null, difficulty: 'normal' }); expect(none.credits).toBe(0); expect(none.record).toBe(false);
  });
  it('books results and keeps the best', () => {
    const p = new Profile(), start = p.data.credits;
    settle(p, trial, 1, trial.goals![0], 'normal'); expect(p.data.medals[trial.id]).toBe(1); expect(p.data.credits).toBeGreaterThan(start);
    settle(p, trial, 1, trial.goals![0] + 20, 'normal'); expect(p.data.medals[trial.id]).toBe(1); expect(p.data.best[trial.id]).toBe(trial.goals![0]);
    settle(p, trial, 1, trial.goals![2], 'normal'); expect(p.data.medals[trial.id]).toBe(3); expect(p.data.odo.events).toBe(3);
  });
});

describe('ghost', () => {
  it('records a run, survives saving and knows its split times', () => {
    const e = eventById('drywash')!, r = buildRoute(w.net, e.legs, e.loop, e.shift), phys = new PhysicsWorld(w.drive), def = carById('tarn'), set = stockSetup(def), spec = buildSpec(def, set), pw = POWER_SCALE.tarn!, v = phys.addVehicle(spec, pw), d = new Driver(v, r, speedPlan(r, spec, testDriveNow(spec, pw), pw, SKILL.hard, 0), { ...SKILL.hard }), i = sampleS(r, 6), rec = new GhostRecorder();
    v.place(r.x[i]!, r.z[i]!, Math.atan2(-r.tx[i]!, -r.tz[i]!), r.y[i]! + 1.5); d.relocate();
    let t = 0, half = 0; const mid = r.length / 2, goal = finishAt(r, 1), path: [number, number, number][] = [];
    while (d.s < goal && t < 120) { d.step(DT, [d]); phys.step(); t += DT; rec.step(t, v); if (!half && d.s >= mid) half = t; if (path.length < t) path.push([t, v.pose.x, v.pose.z]); }
    expect(saveGhost('test', rec.finish('tarn', set.style, t))).toBe(true);
    const back = loadGhost('test')!; expect(back.time).toBeCloseTo(t, 2);
    const g = new GhostPlayer(back, r, 1), o = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
    for (const [at, x, z] of path) { g.pose(at, o); expect(Math.hypot(o.x - x, o.z - z)).toBeLessThan(3); }
    expect(Math.abs(g.timeAt(mid) - half)).toBeLessThan(0.4);
    phys.dispose();
  });
  it('ignores damaged files', () => { localStorage.setItem('merrow.ghost.bad', '{"v":1,"car":"pip","time":3,"style":{},"data":"%%%"}'); expect(loadGhost('bad')).toBeNull(); expect(loadGhost('none')).toBeNull(); });
});

describe('rivals', () => {
  it('get away from the line, also in rain and with a bend ahead', () => {
    for (const id of ['cross', 'shore', 'exchange']) {
      const e = eventById(id)!, r = buildRoute(w.net, e.legs, e.loop, e.shift), phys = new PhysicsWorld(w.drive), def = carById('vale'), spec = buildSpec(def, stockSetup(def)), pw = POWER_SCALE.vale!, v = phys.addVehicle(spec, pw);
      phys.ground.wetness = e.weather === 'rain' ? 1 : 0;
      const d = new Driver(v, r, speedPlan(r, spec, testDriveNow(spec, pw), pw, SKILL.normal, phys.ground.wetness), { ...SKILL.normal }), i = sampleS(r, 60);
      v.place(r.x[i]!, r.z[i]!, Math.atan2(-r.tx[i]!, -r.tz[i]!), r.y[i]! + 1.5); d.relocate();
      for (let n = 0; n < 4 / DT; n++) { d.step(DT, [d]); phys.step(); }
      expect(v.speed * 3.6, id).toBeGreaterThan(38);
      phys.dispose();
    }
  });
});

describe('navigator', () => {
  it('finds a road from every event to every other', () => {
    const nav = new Navigator(w.net, new RoadIndex(w.net)), sites = eventSites(w.net);
    for (const a of sites) for (const b of sites) {
      if (a === b) continue;
      const p = nav.path(a.x, a.z, b.x, b.z); expect(p, `${a.id} to ${b.id}`).not.toBeNull();
      const end = p!.at(-1)!; expect(Math.hypot(end[0] - b.x, end[1] - b.z), `${a.id} to ${b.id}`).toBeLessThan(40);
    }
  });
});
