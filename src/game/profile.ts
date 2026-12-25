import { clamp } from '../core/math';
import { Emitter } from '../core/events';
import { CARS, carById, POWER_SCALE } from '../data/cars';
import { buildSpec, cleanSetup, partPrice, PARTS, stockParts, stockSetup, type CarSetup, type Part, type Upgrades } from '../data/setup';
import { rate, testDriveNow } from './bench';
import { store } from './store';

const KEY = 'merrow.profile';
const VERSION = 1;
export const START_CREDITS = 6000;

export type Medal = 0 | 1 | 2 | 3;
export interface Odometer { metres: number; seconds: number; topKmh: number; bestDrift: number; wins: number; events: number; airTime: number; }
export interface ProfileData {
  v: number;
  credits: number;
  car: string;
  owned: string[];
  setups: Record<string, CarSetup>;
  /** Highest level bought of each part, which may be above the one fitted. */
  bought: Record<string, Upgrades>;
  medals: Record<string, Medal>;
  /** Best result per event: seconds, points or km/h. */
  best: Record<string, number>;
  /** Times at the marks of the best run of each timed event. */
  splits: Record<string, number[]>;
  unlockAll: boolean;
  odo: Odometer;
  /** Ways of teaching that were already shown. */
  seen: string[];
}

const blank = (): ProfileData => ({ v: VERSION, credits: START_CREDITS, car: 'pip', owned: ['pip'], setups: {}, bought: {}, medals: {}, best: {}, splits: {}, unlockAll: false, odo: { metres: 0, seconds: 0, topKmh: 0, bestDrift: 0, wins: 0, events: 0, airTime: 0 }, seen: [] });
const num = (v: unknown, d: number, lo = 0, hi = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Takes parts off that were fitted while everything was free. */
function onlyBought(d: ProfileData) { for (const [id, s] of Object.entries(d.setups)) for (const p of PARTS) s.parts[p.id] = Math.min(s.parts[p.id], d.bought[id]?.[p.id] ?? 0); }

/** Rebuilds a profile from anything, keeping whatever still makes sense. */
export function cleanProfile(raw: unknown): ProfileData {
  const d = blank(), r = obj(raw), known = new Set(CARS.map((c) => c.id));
  d.credits = Math.round(num(r.credits, d.credits));
  if (Array.isArray(r.owned)) d.owned = [...new Set(['pip', ...r.owned.filter((x): x is string => typeof x === 'string' && known.has(x))])];
  d.unlockAll = r.unlockAll === true;
  for (const [id, s] of Object.entries(obj(r.setups))) if (known.has(id)) d.setups[id] = cleanSetup(id, s);
  for (const [id, b] of Object.entries(obj(r.bought))) if (known.has(id)) { const u = stockParts(), q = obj(b); for (const p of PARTS) u[p.id] = Math.round(num(q[p.id], 0, 0, 3)); d.bought[id] = u; }
  for (const [id, m] of Object.entries(obj(r.medals))) d.medals[id] = Math.round(num(m, 0, 0, 3)) as Medal;
  for (const [id, b] of Object.entries(obj(r.best))) if (typeof b === 'number' && Number.isFinite(b)) d.best[id] = b;
  for (const [id, l] of Object.entries(obj(r.splits))) if (Array.isArray(l) && l.length < 40 && l.every((t) => typeof t === 'number' && Number.isFinite(t))) d.splits[id] = l as number[];
  if (!d.unlockAll) onlyBought(d);
  const o = obj(r.odo); for (const k of Object.keys(d.odo) as (keyof Odometer)[]) d.odo[k] = num(o[k], 0, 0, 1e12);
  if (Array.isArray(r.seen)) d.seen = r.seen.filter((x): x is string => typeof x === 'string').slice(0, 50);
  if (typeof r.car === 'string' && known.has(r.car) && (d.unlockAll || d.owned.includes(r.car))) d.car = r.car;
  return d;
}

/** The player's progress. Every change is written at once. */
export class Profile extends Emitter<{ change: null }> {
  data: ProfileData;
  /** Set when the last save could not be read, so the menu can say so. */
  readonly recovered: boolean;
  private ratings = new Map<string, number>();

  constructor() {
    super();
    const text = store.get(KEY), raw = store.json(KEY), v = num(obj(raw).v, 0);
    this.recovered = !!text && (raw === null || v > VERSION || v === 0);
    // A save this build cannot read is kept aside, never overwritten.
    if (this.recovered) store.set(`${KEY}.backup`, text!);
    this.data = cleanProfile(this.recovered && v > VERSION ? null : raw);
  }

  save() { store.set(KEY, JSON.stringify(this.data)); this.emit('change', null); }

  owns(id: string) { return this.data.unlockAll || this.data.owned.includes(id); }
  setup(id: string): CarSetup { return (this.data.setups[id] ??= stockSetup(carById(id))); }
  boughtLevel(id: string, p: Part) { return this.data.unlockAll ? 3 : (this.data.bought[id]?.[p] ?? 0); }

  /** The switch that opens everything. Turning it off gives nothing away. */
  setUnlock(on: boolean) {
    const d = this.data; d.unlockAll = on;
    if (!on) { onlyBought(d); if (!d.owned.includes(d.car)) d.car = 'pip'; this.ratings.clear(); }
    this.save();
  }

  /** Buys a car. Returns false when it is too expensive. */
  buyCar(id: string): boolean {
    const c = carById(id);
    if (this.owns(id)) return true;
    if (this.data.credits < c.price) return false;
    this.data.credits -= c.price; this.data.owned.push(id); this.save();
    return true;
  }
  /** Price of the steps still missing up to this level. */
  priceTo(id: string, p: Part, level: number) { let sum = 0; for (let l = this.boughtLevel(id, p) + 1; l <= level; l++) sum += partPrice(carById(id), p, l); return sum; }
  fit(id: string, p: Part, level: number): boolean {
    const cost = this.priceTo(id, p, level);
    if (cost > this.data.credits) return false;
    this.data.credits -= cost;
    const b = (this.data.bought[id] ??= stockParts());
    if (!this.data.unlockAll) b[p] = Math.max(b[p], level);
    this.setup(id).parts[p] = level; this.ratings.delete(id); this.save();
    return true;
  }
  /** Call after editing a setup in place. */
  touched(id: string) { this.ratings.delete(id); this.save(); }

  rating(id: string): number {
    let r = this.ratings.get(id);
    if (r === undefined) { r = rate(testDriveNow(buildSpec(carById(id), this.setup(id)), POWER_SCALE[id] ?? 1)); this.ratings.set(id, r); }
    return r;
  }
  setRating(id: string, r: number) { this.ratings.set(id, r); }
  get medalCount() { return Object.values(this.data.medals).reduce<number>((a, m) => a + (m > 0 ? 1 : 0), 0); }
  earn(n: number) { this.data.credits = Math.round(this.data.credits + n); }
  wipe() { this.data = blank(); this.ratings.clear(); this.save(); }
}
