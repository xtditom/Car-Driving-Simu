import { expect, it } from 'vitest';
import { CarMaterials } from '../src/carmodel/materials';
import { bodies, buildBody, buildWheels, kitOf, wheelSets } from '../src/carmodel/model';
import { CarVisual } from '../src/carmodel/car';
import { CARS, carById } from '../src/data/cars';
import { FINISHES, RIMS, SPOILERS, stockSetup, STRIPES } from '../src/data/setup';
import { print } from './kits';

it('every rim is a different mesh and every size too', () => {
  const seen = new Set<string>();
  for (let r = 0; r < RIMS.length; r++) for (const z of [0, 1, 2]) seen.add(print(buildWheels('vale', 0.4, r, z, false).front));
  expect(seen.size).toBe(RIMS.length * 3);
});

it('every paint option reaches the shader', () => {
  const m = new CarMaterials(false), map = buildBody('pip', 0.4, kitOf()).map, base = stockSetup(carById('pip')).style, looks = new Set<string>();
  for (const f of FINISHES) { m.setStyle({ ...base, finish: f.id }, map); looks.add(`${m.paint.metalness} ${m.paint.roughness} ${m.paint.clearcoat} ${m.paint.iridescence}`); }
  expect(looks.size).toBe(FINISHES.length);
  STRIPES.forEach((_, i) => { m.setStyle({ ...base, stripe: i, stripeColor: '#123456' }, map); expect(m.livery.u.uLivC.value.x).toBe(i); });
  expect(m.livery.u.uStripeCol.value.getHexString()).toBe('123456');
});

it('meshes are shared and freed', () => {
  const s = stockSetup(carById('pip')).style, a = new CarVisual('pip', 0.4, s), b = new CarVisual('pip', 0.4, s);
  expect(a.geo).toBe(b.geo);
  a.dispose(); b.dispose();
  for (const c of CARS) for (const sp of SPOILERS) { const v = new CarVisual(c.id, 0.4, { ...stockSetup(c).style, spoiler: sp.id, rim: (sp.id.length + c.id.length) % RIMS.length }); v.dispose(); }
  expect(bodies.size).toBeLessThanOrEqual(5);
  expect(wheelSets.size).toBeLessThanOrEqual(8);
});
