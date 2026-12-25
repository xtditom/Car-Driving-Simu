import { beforeAll, describe, expect, it } from 'vitest';
import { EVENTS } from '../src/data/events';
import { initPhysics } from '../src/physics/world';
import { buildWorldNow, type WorldData } from '../src/world';
import { simulate } from '../tools/racesim';

/** The autopilot drives every event alone, with the slowest car, a fast one and an off-roader. Split over files so they run side by side. */
export function soloRuns(part: number, of: number) {
  describe('autopilot completes the route', () => {
    let w: WorldData;
    beforeAll(async () => { await initPhysics(); w = buildWorldNow(); }, 60000);
    EVENTS.forEach((e, i) => {
      if (i % of !== part) return;
      it(e.name, () => {
        // The strongest car on the loosest road once ran wide on every try.
        for (const id of ['pip', 'falce', 'tarn', ...(e.id === 'drywash' ? ['sable'] : [])]) {
          const [r] = simulate(w, { ...e, laps: 1 }, [{ id, skill: 'hard' }], 260);
          expect(r!.finished, `${id} finished`).toBe(true);
          expect(r!.resets, `${id} resets`).toBe(0);
        }
      }, 60000);
    });
  });
}

/** Full grids, as in the game. */
export function gridRuns(part: number, of: number) {
  describe('full grid finishes', () => {
    let w: WorldData;
    beforeAll(async () => { await initPhysics(); w = buildWorldNow(); }, 60000);
    EVENTS.filter((e) => e.rivals).forEach((e, i) => {
      if (i % of !== part) return;
      it(e.name, () => {
        const ids = e.field ?? ['vale', 'sway', 'tern', 'sorrel', 'meridian'];
        const res = simulate(w, { ...e, laps: Math.min(2, e.laps) }, Array.from({ length: e.rivals + 1 }, (_, k) => ({ id: ids[k % ids.length]!, skill: (['hard', 'normal', 'easy'] as const)[k % 3]! })), 330);
        for (const r of res) expect(r.finished, `${r.id} finished`).toBe(true);
        // A rescue now and then is fine in a pack, a pile-up is not.
        expect(res.reduce((a, r) => a + r.resets, 0)).toBeLessThanOrEqual(2);
      }, 90000);
    });
  });
}
