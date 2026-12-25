import { Rng } from '../core/rng';
import { CARS, carById, POWER_SCALE } from '../data/cars';
import type { EventDef } from '../data/events';
import { RATED, type Row } from '../data/ratings';
import { buildSpec, PAINTS, stockSetup, type CarSetup } from '../data/setup';
import type { Figures } from './bench';
import type { Difficulty } from './settings';

export const figuresOf = (r: Row): Figures => ({ top: r[1], zeroTo100: r[2], pull: r[3], grip: r[4], brake: r[5], power: r[6] });

const NAMES = ['Ida Marsh', 'Tomas Reve', 'Kofi Lund', 'Greta Voss', 'Sunil Barrow', 'Mina Okafor', 'Pascal Dray', 'Ruth Ember', 'Yuki Tarrant', 'Oren Pike', 'Lena Costa', 'Davit Holm', 'Nell Archer', 'Rafi Quill', 'Bea Lockhart', 'Emil Farrow', 'Zora Finch', 'Hugo Petrie'];

export interface RivalCar { name: string; id: string; setup: CarSetup; level: number; figures: Figures; rating: number; /** Rating points by which the car is better than it should be. The slowest cars have nothing below them. */ over: number; }

/** How much better or worse the rivals' cars are than the player's. */
const OFFSET: Record<Difficulty, number> = { easy: -28, normal: 0, hard: 14 };

/** Picks a field that suits the player's car, with a spread around it. */
export function pickField(e: EventDef, rating: number, difficulty: Difficulty, seed: number): RivalCar[] {
  const G = new Rng(seed), R = () => G.next(), all = CARS.filter((c) => !e.field || e.field.includes(c.id)).flatMap((c) => RATED[c.id]!.map((row, level) => ({ c, row, level })));
  const names = [...NAMES].sort(() => R() - 0.5), used = new Map<string, number>(), out: RivalCar[] = [];
  for (let i = 0; i < e.rivals; i++) {
    const want = rating + OFFSET[difficulty] + ((i / Math.max(1, e.rivals - 1)) * 2 - 1) * 34;
    // The same model again costs as much as being further from the wanted rating.
    const best = [...all].sort((a, b) => Math.abs(a.row[0] - want) + (used.get(a.c.id) ?? 0) * 24 + R() * 6 - (Math.abs(b.row[0] - want) + (used.get(b.c.id) ?? 0) * 24 + R() * 6))[0]!;
    used.set(best.c.id, (used.get(best.c.id) ?? 0) + 1);
    const s = stockSetup(best.c); for (const k in s.parts) s.parts[k as 'engine'] = best.level;
    const pal = [...best.c.paints, ...PAINTS]; s.style.paint = pal[Math.floor(R() * pal.length)]!;
    if (R() < 0.55) { s.style.stripe = 1 + Math.floor(R() * 11); s.style.stripeColor = PAINTS[Math.floor(R() * PAINTS.length)]!; }
    s.style.decal = R() < 0.7 ? 3 : 1; s.style.number = 2 + Math.floor(R() * 97);
    if (best.level >= 2 && R() < 0.5) s.style.rim = Math.floor(R() * 11);
    out.push({ name: names[i]!, id: best.c.id, setup: s, level: best.level, figures: figuresOf(best.row), rating: best.row[0], over: Math.max(0, best.row[0] - want) });
  }
  return out;
}
export const specOf = (q: { id: string; setup: CarSetup }) => ({ spec: buildSpec(carById(q.id), q.setup), power: POWER_SCALE[q.id] ?? 1 });
