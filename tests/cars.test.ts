import { beforeAll, describe, expect, it } from 'vitest';
import { CARS, POWER_SCALE } from '../src/data/cars';
import { initPhysics } from '../src/physics/world';
import { topSpeed, zeroTo100 } from '../tools/measure';

beforeAll(() => initPhysics());

describe.each(CARS.map((c) => [c.id, c] as const))('%s meets its figures', (id, c) => {
  it('top speed within 5%', () => {
    const v = topSpeed(c.physics, POWER_SCALE[id] ?? 1, c.target.topKmh);
    expect(Math.abs(v / c.target.topKmh - 1)).toBeLessThan(0.05);
  });
  it('0 to 100 km/h within 0.4 s', () => {
    expect(Math.abs(zeroTo100(c.physics, POWER_SCALE[id] ?? 1) - c.target.zeroTo100)).toBeLessThan(0.4);
  });
});
