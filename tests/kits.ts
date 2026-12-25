import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { buildBody, kitOf } from '../src/carmodel/model';
import { CARS, carById } from '../src/data/cars';
import { ARCHES, FRONTS, HOODS, REARS, SKIRTS, SPOILERS, stockSetup, type Styling } from '../src/data/setup';

export const print = (...g: BufferGeometry[]) => g.map((q) => { const p = q.getAttribute('position').array; let a = 0; for (let i = 0; i < p.length; i++) a = (a * 31 + Math.round(p[i]! * 1e4)) | 0; return `${p.length}:${a}`; }).join('|');
const body = (id: string, s: Partial<Styling>) => { const b = buildBody(id, 0.4, kitOf({ ...stockSetup(carById(id)).style, ...s })); return print(b.paint, b.trim); };

/** Every body option of every car, split over files so they run side by side. */
export function kitsDiffer(share: number, of: number) {
  describe.each(CARS.filter((_, i) => i % of === share).map((c) => c.id))('%s', (id) => {
    it('every body part changes the mesh', () => {
      const seen = new Map([[body(id, {}), 'stock']]);
      const list: Partial<Styling>[] = [...SPOILERS.map((x) => ({ spoiler: x.id })), ...FRONTS.map((x) => ({ front: x.id })), ...REARS.map((x) => ({ rear: x.id })), ...SKIRTS.map((x) => ({ skirts: x.id })), ...HOODS.map((x) => ({ hood: x.id })), ...ARCHES.map((x) => ({ arches: x.id }))];
      for (const s of list) {
        if (Object.values(s)[0] === 'stock') continue;
        const k = body(id, s);
        // Cars that leave the works without a spoiler have nothing to remove.
        if (s.spoiler === 'none') continue;
        expect(seen.get(k), `${id} ${JSON.stringify(s)}`).toBeUndefined();
        seen.set(k, JSON.stringify(s));
      }
    });
  });
}
