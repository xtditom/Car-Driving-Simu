import { beforeAll, expect, it } from 'vitest';
import { CARS, POWER_SCALE } from '../src/data/cars';
import { buildSpec, partsFor, stockSetup } from '../src/data/setup';
import { shares, testDriveNow, type Figures } from '../src/game/bench';
import { initPhysics } from '../src/physics/world';

const total = (f: Figures) => { const x = shares(f); return x.top + x.accel + x.pull + x.grip + x.brake; };

/** Every part at its highest level must make a measurable difference. Split over files so they run side by side. */
export function upgradesHelp(share: number, of: number) {
  beforeAll(() => initPhysics());
  it.each(CARS.filter((_, i) => i % of === share).map((c) => [c.id, c] as const))('%s: every upgrade helps', (id, c) => {
    const stock = total(testDriveNow(buildSpec(c, stockSetup(c)), POWER_SCALE[id]!)), bad: string[] = [];
    for (const p of partsFor(c)) {
      const s = stockSetup(c);
      s.parts[p.id] = 3;
      const got = total(testDriveNow(buildSpec(c, s), POWER_SCALE[id]!)) - stock;
      if (got < 0.002) bad.push(`${p.id} ${got.toFixed(4)}`);
    }
    expect(bad).toEqual([]);
  });
}
