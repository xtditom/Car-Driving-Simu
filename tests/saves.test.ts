import { describe, expect, it } from 'vitest';
import { carById } from '../src/data/cars';
import { cleanSetup, RIMS, stockSetup } from '../src/data/setup';
import { loadGhost, saveGhost } from '../src/game/ghost';
import { cleanProfile, Profile, START_CREDITS } from '../src/game/profile';
import { splitGates } from '../src/game/session';
import { store } from '../src/game/store';
import { cleanSettings, defaults } from '../src/game/settings';

describe('saves', () => {
  it('survive nonsense', () => {
    for (const bad of [null, 4, 'x', [], { credits: 'lots', owned: 'all', car: 'batmobile', setups: { pip: { style: { paint: 'red', rim: 99, tint: NaN }, parts: { engine: 44 } }, ghost: {} }, bought: { pip: { engine: 99 } }, splits: { a: [1, 'x'], b: 4, c: [1, 2] }, medals: { a: 9 }, best: { a: 'fast' } }]) {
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
  it('give nothing away when the unlock switch goes off again', () => {
    const p = new Profile(); p.data.credits = 1e6;
    expect(p.fit('pip', 'engine', 1)).toBe(true); const left = p.data.credits;
    p.setUnlock(true); p.fit('pip', 'engine', 3); p.fit('pip', 'brakes', 3); p.data.car = 'sable'; p.setUnlock(false);
    expect(p.data.credits).toBe(left); expect(p.data.car).toBe('pip');
    expect(p.setup('pip').parts).toMatchObject({ engine: 1, brakes: 0 });
    // Neither does a file written while it was on.
    const raw = JSON.parse(JSON.stringify(p.data)); raw.setups.pip.parts.turbo = 3; expect(cleanProfile(raw).setups.pip!.parts.turbo).toBe(0);
  });
  it('drop a ghost of a car that does not exist and mend a broken look', () => {
    const run = { car: 'pip', style: stockSetup(carById('pip')).style, time: 90, data: new Int16Array(28) };
    saveGhost('t', run); expect(loadGhost('t')).toMatchObject({ car: 'pip', style: run.style });
    const raw = store.json('merrow.ghost.t') as Record<string, unknown>;
    store.set('merrow.ghost.t', JSON.stringify({ ...raw, car: 'batmobile' })); expect(loadGhost('t')).toBeNull();
    store.set('merrow.ghost.t', JSON.stringify({ ...raw, style: 7 })); expect(loadGhost('t')!.style.paint).toMatch(/^#/);
  });
  it('do not keep keys that belong to the browser', () => {
    expect(cleanSettings({ bindings: { handbrake: ['ControlLeft', 'KeyX'] }, steerSpeed: 50 })).toMatchObject({ steerSpeed: 50, bindings: { handbrake: ['KeyX'] } });
  });
});

describe('split marks', () => {
  it('sit on the flags, inside the run and in order', () => {
    const checks = [380, 760, 1140, 1520, 1900];
    expect(splitGates({ loop: false, length: 2200 }, 1, checks, 2100)).toEqual([380, 1140, 1520]);
    expect(splitGates({ loop: true, length: 2200 }, 2, checks, 4400)).toEqual([760, 1520, 2200, 2960, 3720]);
    expect(splitGates({ loop: false, length: 500 }, 1, [], 400).length).toBeGreaterThan(0);
  });
});
