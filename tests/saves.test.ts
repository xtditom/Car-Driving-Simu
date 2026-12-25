import { describe, expect, it } from 'vitest';
import { carById } from '../src/data/cars';
import { cleanSetup, RIMS, stockSetup } from '../src/data/setup';
import { cleanProfile, START_CREDITS } from '../src/game/profile';
import { cleanSettings, defaults } from '../src/game/settings';

describe('saves', () => {
  it('survive nonsense', () => {
    for (const bad of [null, 4, 'x', [], { credits: 'lots', owned: 'all', car: 'batmobile', setups: { pip: { style: { paint: 'red', rim: 99, tint: NaN }, parts: { engine: 44 } }, ghost: {} }, medals: { a: 9 }, best: { a: 'fast' } }]) {
      const p = cleanProfile(bad);
      expect(p.car).toBe('pip'); expect(p.owned).toContain('pip'); expect(p.credits).toBe(START_CREDITS);
      if (p.setups.pip) { expect(p.setups.pip.style.paint).toMatch(/^#/); expect(p.setups.pip.style.rim).toBe(RIMS.length - 1); expect(p.setups.pip.parts.engine).toBe(3); }
      cleanSettings(bad);
    }
    expect(cleanSettings({ quality: 'potato', fov: 900, bindings: { throttle: ['KeyI'] } })).toMatchObject({ quality: 'auto', fov: 85, bindings: { ...defaults().bindings, throttle: ['KeyI'] } });
  });
  it('keep a setup unchanged through storage', () => {
    const s = stockSetup(carById('sway')); s.style.glow = '#22d3c5'; s.style.height = -30; s.parts.turbo = 2; s.tune.bias = -4;
    expect(cleanSetup('sway', JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});
