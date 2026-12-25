import { beforeAll, expect, it } from 'vitest';
import { CARS, POWER_SCALE } from '../src/data/cars';
import { buildSpec, heightRange, PARTS, stockSetup, TUNES } from '../src/data/setup';
import { testDriveNow } from '../src/game/bench';
import { initPhysics } from '../src/physics/world';

beforeAll(() => initPhysics());

it.each(CARS.map((c) => [c.id, c] as const))('%s: every slider changes the spec', (_, c) => {
  const s = stockSetup(c); s.style.spoiler = 'gt'; s.style.front = 'track';
  const base = JSON.stringify(buildSpec(c, s));
  for (const t of TUNES) for (const v of [-t.range, t.range]) { if (t.id === 'aeroF' && (c.id === 'tarn' || c.id === 'drover')) continue; expect(JSON.stringify(buildSpec(c, { ...s, tune: { ...s.tune, [t.id]: v } })), t.id).not.toBe(base); }
  const [lo, hi] = heightRange(c.id);
  expect(buildSpec(c, { ...s, style: { ...s.style, height: lo } }).cgHeight).toBeLessThan(buildSpec(c, { ...s, style: { ...s.style, height: hi } }).cgHeight);
});
it('fully built and extreme cars still drive', () => {
  for (const c of CARS) for (const v of [-1, 1]) {
    const s = stockSetup(c); PARTS.forEach((p) => (s.parts[p.id] = 3)); TUNES.forEach((t) => (s.tune[t.id] = v * t.range)); s.style.height = heightRange(c.id)[v < 0 ? 0 : 1]; s.style.spoiler = 'gt';
    const f = testDriveNow(buildSpec(c, s), POWER_SCALE[c.id]!);
    expect(f.top, c.id).toBeGreaterThan(120); expect(f.zeroTo100, c.id).toBeLessThan(14); expect(f.brake, c.id).toBeLessThan(75); expect(f.brake, c.id).toBeGreaterThan(10);
  }
});
