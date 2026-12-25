import type { EventDef } from '../data/events';
import type { Medal, Profile } from './profile';
import type { Difficulty } from './settings';

export const MEDAL_NAME = ['No medal', 'Bronze', 'Silver', 'Gold'] as const;
/** Share of the prize for no medal, bronze, silver and gold. */
const SHARE = [0.1, 0.4, 0.65, 1];
const RACE_BONUS: Record<Difficulty, number> = { easy: 0.8, normal: 1, hard: 1.3 };
/** What is left of the prize for a medal already on the shelf. */
const AGAIN = 0.4;

/** True when `a` beats `b` in this event. */
export const beats = (e: EventDef, a: number, b: number) => (e.mode === 'drift' || e.mode === 'trap' ? a > b : a < b);

export function medalFor(e: EventDef, place: number, value: number): Medal {
  if (e.rivals) return place <= 3 ? ((4 - place) as Medal) : 0;
  for (const m of [3, 2, 1] as const) { const g = e.goals![m - 1]!; if (value === g || beats(e, value, g)) return m; }
  return 0;
}

export interface Award { medal: Medal; /** Medal held before. */ was: Medal; credits: number; /** Value of the earlier best, if any. */ before: number | null; record: boolean; }

/** Works out what a result is worth without changing anything. */
export function award(e: EventDef, place: number, value: number, o: { was: Medal; before: number | null; difficulty: Difficulty }): Award {
  const medal = medalFor(e, place, value), prize = (m: number) => e.reward * SHARE[m]!;
  // A better medal pays the full step up; the rest pays the smaller rate.
  // An empty run earns nothing, a weak one its share.
  const share = medal || e.rivals || e.mode === 'trial' ? 1 : Math.min(1, value / e.goals![0]);
  const fresh = medal > o.was ? prize(medal) - (o.was ? prize(o.was) * (1 - AGAIN) : 0) : prize(medal) * (medal ? AGAIN : 1);
  return { medal, was: o.was, credits: Math.round((fresh * share * (e.rivals ? RACE_BONUS[o.difficulty] : 1)) / 10) * 10, before: o.before, record: value > 0 && (o.before === null || beats(e, value, o.before)) };
}

/** Books a result in the profile. */
export function settle(p: Profile, e: EventDef, place: number, value: number, difficulty: Difficulty): Award {
  const d = p.data, a = award(e, place, value, { was: d.medals[e.id] ?? 0, before: d.best[e.id] ?? null, difficulty });
  if (a.medal > a.was) d.medals[e.id] = a.medal;
  if (a.record) d.best[e.id] = value;
  d.odo.events++; if (e.rivals && place === 1) d.odo.wins++;
  if (e.mode === 'drift') d.odo.bestDrift = Math.max(d.odo.bestDrift, Math.round(value));
  p.earn(a.credits); p.save();
  return a;
}
