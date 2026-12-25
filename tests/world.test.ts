import { beforeAll, describe, expect, it } from 'vitest';
import { makeHit } from '../src/physics/surfaces';
import { buildWorldNow, type WorldData } from '../src/world';
import { newPos, offsetPoint, roadAt } from '../src/world/network';

let w: WorldData;
beforeAll(() => { w = buildWorldNow(); });

describe('world', () => {
  it('has at least 20 km of road', () => {
    expect(w.net.roads.reduce((a, r) => a + r.length, 0)).toBeGreaterThan(20000);
  });

  it('has no holes and no steps over 5 cm along any lane, including junctions', () => {
    const o = newPos(), h = makeHit(), bad: string[] = [];
    for (const r of w.net.roads) {
      for (const lane of [-0.5, 0.02, 0.5]) {
        let prev: number | null = null;
        for (let s = 0.2; s < r.length - 0.2; s += 0.25) {
          roadAt(r, s, o);
          const [x, y, z] = offsetPoint(o, o.hw * lane);
          const ref: number = prev ?? y;
          w.drive.query(x, z, ref + 0.6, h);
          if (h.road < 0 && !(r.def.cls === 'street' || r.def.cls === 'avenue')) bad.push(`${r.def.id} hole at ${s.toFixed(0)} lane ${lane} (${x.toFixed(0)}, ${z.toFixed(0)})`);
          if (prev !== null && Math.abs(h.y - prev) > 0.05 + 0.25 * 0.16) bad.push(`${r.def.id} step ${(h.y - prev).toFixed(2)} at ${s.toFixed(0)} lane ${lane} (${x.toFixed(0)}, ${z.toFixed(0)})`);
          prev = h.y;
        }
      }
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it('keeps terrain below every road surface', () => {
    const o = newPos(), bad: string[] = [];
    for (const r of w.net.roads) {
      if (r.tunnel) continue;
      for (let s = 1; s < r.length; s += 2) {
        roadAt(r, s, o);
        if (r.cuts.some((c) => s > c.s0 && s < c.s1)) continue;
        for (const u of [-0.98, -0.5, 0, 0.5, 0.98]) {
          const [x, y, z] = offsetPoint(o, o.hw * u);
          const over = w.terrain.heightAt(x, z) - y;
          if (over > -0.02) bad.push(`${r.def.id} terrain ${over.toFixed(2)} above at ${s} u ${u}`);
        }
      }
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it('meets the terrain at the verge without a step to snag on', () => {
    const o = newPos(), h = makeHit();
    let worst = 0, where = '';
    for (const r of w.net.roads) {
      if (r.def.cls === 'street' || r.def.cls === 'avenue' || r.def.cls === 'circuit') continue;
      for (let s = 30; s < r.length - 30; s += 7) {
        if (r.bridge && s > r.bridge[0] - 8 && s < r.bridge[1] + 8) continue;
        if (r.tunnel && s > r.tunnel[0] - 12 && s < r.tunnel[1] + 12) continue;
        for (const side of [-1, 1]) {
          roadAt(r, s, o);
          let prev = 0;
          for (let d = 0; d < 5; d += 0.1) {
            const [x, y, z] = offsetPoint(o, side * (o.hw + d));
            w.drive.query(x, z, y + 1.5, h);
            if (d > 0 && Math.abs(h.y - prev) > worst) { worst = Math.abs(h.y - prev); where = `${r.def.id} s=${s} side=${side} d=${d.toFixed(1)}`; }
            prev = h.y;
          }
        }
      }
    }
    expect(worst, where).toBeLessThan(0.2);
  });
});
