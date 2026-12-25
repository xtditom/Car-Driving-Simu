import type { Outcome } from '../../app/game';
import { MEDAL_NAME } from '../../game/awards';
import type { Profile } from '../../game/profile';
import type { Settings } from '../../game/settings';
import { fmtNum, fmtTime, h } from '../dom';
import { MEDAL_COLOR } from '../pictos';
import type { Screen } from './screen';

export interface ResultsDeps { out: Outcome; profile: Profile; settings: Settings; again(): void; next(): void; watch(): void; tick(): void; }

const ORD = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/** What came of an event, beside the replay. */
export class Results implements Screen {
  readonly el: HTMLElement;
  private money = h('b.num', '0');
  private t = 0;
  private shownCredits = -1;
  constructor(private d: ResultsDeps) {
    const { event: e, result: r, award: a } = d.out, val = (v: number) => (e.mode === 'drift' ? `${fmtNum(v)} points` : e.mode === 'trap' ? `${Math.round(d.settings.speed(v))} ${d.settings.unit}` : fmtTime(v));
    const head = e.rivals ? (r.place === 1 ? 'You won' : `${ORD(r.place)} of ${r.field}`) : val(r.value);
    const next = !e.rivals && a.medal < 3 ? e.goals![a.medal as 0 | 1 | 2]! : null;
    const gap = next === null ? null : e.mode === 'trial' ? `${(r.value - next).toFixed(2)} s` : e.mode === 'trap' ? `${Math.max(1, Math.ceil(d.settings.speed(next - r.value)))} ${d.settings.unit}` : `${fmtNum(next - r.value)} points`;
    const note = next !== null ? `${gap} short of ${MEDAL_NAME[(a.medal + 1) as 1 | 2 | 3].toLowerCase()}.` : e.rivals && a.medal === 0 ? 'The first three get a medal.' : a.medal > a.was ? (a.was ? 'Better than your last medal here.' : 'First medal here.') : 'You had this medal already.';
      this.el = h('div.deck.results', h('aside', h('div.scroll',
      h('div.res-head', h('i.medal.big' + (a.medal ? '.has' : ''), { style: { background: MEDAL_COLOR[a.medal] } }), h('div', h('small', e.name), h('h1.num', head), h('p', a.medal ? `${MEDAL_NAME[a.medal]}. ${note}` : note))),
      h('div.facts', h('div', h('small', 'Credits earned'), this.money), e.rivals ? h('div', h('small', 'Your time'), h('b.num', fmtTime(r.value))) : null, h('div', h('small', a.record ? (a.before === null ? 'First result' : 'Old best') : 'Your best'), h('b.num', a.before === null ? (a.record ? 'New best' : 'None yet') : val(a.before)))),
      a.record && a.before !== null ? h('p.good-news', d.out.ghostSaved ? 'New best. Your ghost was replaced by this run.' : 'New best.') : d.out.ghostSaved ? h('p.good-news', 'This run is now your ghost.') : null,
      e.rivals ? h('ol.standings', ...r.standings.map((q, i) => h('li' + (q.me ? '.me' : ''), h('b.num', String(i + 1)), h('span', h('strong', q.name), h('small', q.car)), h('em.num', i === 0 && q.time !== null ? fmtTime(q.time) : `+${Math.max(0, q.gap).toFixed(2)}`)))) : null,
      r.laps.length > 1 ? h('section.block', h('h3', 'Laps'), h('ol.laps', ...r.laps.map((t, i) => h('li' + (t === Math.min(...r.laps) ? '.best' : ''), `Lap ${i + 1}`, h('b.num', fmtTime(t)))))) : null,
      r.laps.length < 2 && r.splits.length ? h('section.block', h('h3', 'Splits'), h('ol.laps.splits', ...r.splits.map((q, i) => h('li', `Split ${i + 1}`, h('b.num', fmtTime(q.time)), h('em.num' + (q.delta === null ? '' : q.delta < 0 ? '.good' : '.bad'), q.delta === null ? '' : `${q.delta < 0 ? '−' : '+'}${Math.abs(q.delta).toFixed(2)}`))))) : null,
      h('div.act', h('button.btn.wide', { 'data-first': '', onclick: () => d.next() }, 'Continue'), h('div.pair', h('button.btn.quiet', { onclick: () => d.again() }, 'Run it again'), h('button.btn.quiet', { onclick: () => d.watch() }, 'Watch replay'))))));
  }
  back() { this.d.next(); }
  /** Counts the money up. The replay behind is drawn by the app. */
  step(dt: number) {
    this.t += dt; const n = Math.round((this.d.out.award.credits * Math.min(1, Math.max(0, this.t - 0.4) / 0.9)) / 10) * 10;
    if (n !== this.shownCredits) { if (n > 0 && this.shownCredits >= 0) this.d.tick(); this.shownCredits = n; this.money.textContent = fmtNum(n); }
  }
}
