import { CARS, carById, POWER_SCALE } from '../../data/cars';
import {
  aeroIdle, ARCHES, buildSpec, DECALS, FINISHES, FRONTS, GLOWS, heightRange, HOODS, isOffroad, PAINTS, partsFor, REARS, RIM_COLORS, RIM_SIZES, RIMS, SKIRTS, SPOILERS, stockSetup, stockTune, STRIPES, TINTS, TUNES,
  type CarSetup, type Part, type Styling,
} from '../../data/setup';
import { rate, shares, testDrive, type Figures } from '../../game/bench';
import type { Input } from '../../game/input';
import type { Profile } from '../../game/profile';
import type { Settings } from '../../game/settings';
import type { Focus, Showroom } from '../../render/showroom';
import { fmtNum, h } from '../dom';
import { block, choices, colours, slider, statBars, stepper, uiSound, type Choice } from '../widgets';
import type { Screen } from './screen';

type Tab = 'cars' | 'paint' | 'body' | 'wheels' | 'parts' | 'tune';
const TABS: { id: Tab; name: string }[] = [{ id: 'cars', name: 'Cars' }, { id: 'paint', name: 'Paint' }, { id: 'body', name: 'Body' }, { id: 'wheels', name: 'Wheels' }, { id: 'parts', name: 'Upgrades' }, { id: 'tune', name: 'Tuning' }];
const FOCUS: Record<Tab, Focus> = { cars: 'all', paint: 'all', body: 'all', wheels: 'wheel', parts: 'all', tune: 'low' };
const DRIVE = { FWD: 'Front-wheel drive', RWD: 'Rear-wheel drive', AWD: 'All-wheel drive' };

export interface GarageDeps { room: Showroom; profile: Profile; settings: Settings; input: Input; done(): void; drive(): void; }

/** Choose, buy, paint, upgrade and tune. Everything shows on the car at once. */
export class Garage implements Screen {
  readonly el: HTMLElement;
  private tab: Tab = 'cars';
  private id: string;
  private panel = h('div.scroll');
  private plate = h('div.plate.sign');
  private stats = h('div.stats');
  private credits = h('div.credits.num');
  private tabs = h('nav.tabs', { role: 'tablist' });
  private figures = new Map<string, Figures>();
  private jobs: { key: string; it: Generator<void, Figures> }[] = [];
  /** Setup the bars compare against. */
  private base: CarSetup;
  /** Upgrade under consideration, not yet paid for. */
  private pick: { part: Part; level: number } | null = null;

  constructor(private d: GarageDeps) {
    this.id = d.profile.data.car;
    this.base = structuredClone(this.setup);
    for (const t of TABS) this.tabs.append(h('button', { role: 'tab', 'data-t': t.id, onclick: () => { uiSound.play('ok'); this.open(t.id); } }, t.name));
    this.el = h('div.deck.garage', h('header', h('button.btn.quiet.back', { onclick: () => this.back() }, 'Back'), this.tabs, this.credits), h('aside', this.panel), h('div.foot', this.plate, this.stats));
    d.room.show(this.id, this.setup.style); this.open('cars');
  }

  private get def() { return carById(this.id); }
  private get owned() { return this.d.profile.owns(this.id); }
  private get setup(): CarSetup { return this.owned ? this.d.profile.setup(this.id) : stockSetup(this.def); }

  back() { uiSound.play('back'); this.d.done(); }

  private open(t: Tab) {
    this.tab = t; this.pick = null;
    // The bars show what this visit to a tab changes; tuning compares with the untuned car.
    this.base = structuredClone(this.setup);
    if (t === 'tune') this.base.tune = stockTune();
    this.d.room.focus(FOCUS[t]); this.panel.scrollTop = 0;
    this.draw();
  }

  private draw(keepFocus = false) {
    const p = this.d.profile, key = keepFocus ? (document.activeElement as HTMLElement | null)?.dataset.k : undefined, top = this.panel.scrollTop;
    for (const b of this.tabs.children) { const id = (b as HTMLElement).dataset.t; b.setAttribute('aria-selected', String(id === this.tab)); (b as HTMLButtonElement).disabled = id !== 'cars' && !this.owned; }
    this.credits.replaceChildren(p.data.unlockAll ? 'All unlocked' : fmtNum(p.data.credits), p.data.unlockAll ? '' : h('small', 'credits'));
    this.panel.replaceChildren(...{ cars: () => this.cars(), paint: () => this.paint(), body: () => this.body(), wheels: () => this.wheels(), parts: () => this.parts(), tune: () => this.tune() }[this.tab]());
    if (keepFocus) { this.panel.scrollTop = top; if (key) this.panel.querySelector<HTMLElement>(`[data-k="${key}"]`)?.focus({ preventScroll: true }); }
    this.bars();
  }

  // Cars -----------------------------------------------------------------

  private cars() {
    const p = this.d.profile, rows = CARS.map((c) => {
      const own = p.owns(c.id), b = h('button.car', { 'data-k': c.id, 'aria-current': String(c.id === this.id), onclick: () => { uiSound.play('move'); this.select(c.id); } }, h('b.cls.num', c.cls), h('span', h('strong', `${c.make} ${c.model}`), h('small', c.type)), h('em.num', own ? (p.data.car === c.id ? 'In use' : 'Owned') : fmtNum(c.price)));
      if (c.id === this.id) b.dataset.first = '';
      return b;
    });
    const c = this.def, own = this.owned, can = p.data.credits >= c.price;
    const act = own
      ? h('button.btn', { 'data-k': 'use', onclick: () => { p.data.car = this.id; p.save(); uiSound.play('ok'); this.d.drive(); } }, `Drive the ${c.model}`)
      : h('button.btn', { 'data-k': 'use', disabled: !can, onclick: () => { if (p.buyCar(this.id)) { p.data.car = this.id; p.save(); uiSound.play('buy'); this.base = structuredClone(this.setup); this.draw(true); } else uiSound.play('deny'); } }, `Buy for ${fmtNum(c.price)}`);
    return [h('div.act', act, own || can ? null : h('small', `${fmtNum(c.price - p.data.credits)} credits short. Win events to earn more.`)), h('div.cars', ...rows)];
  }

  private select(id: string) {
    this.id = id; this.pick = null;
    if (this.owned) { this.d.profile.data.car = id; this.d.profile.save(); }
    this.base = structuredClone(this.setup);
    this.d.room.show(id, this.setup.style); this.d.room.focus('all');
    this.draw(true);
  }

  // Looks ----------------------------------------------------------------

  private set<K extends keyof Styling>(k: K, v: Styling[K], focus?: Focus, redraw = false) {
    const s = this.setup;
    s.style = { ...s.style, [k]: v };
    this.d.room.show(this.id, s.style);
    if (focus) this.d.room.focus(focus);
    this.d.profile.touched(this.id);
    if (redraw) this.draw(true); else this.bars();
  }
  /** Shows an option while it is only pointed at. */
  private peek<K extends keyof Styling>(k: K, focus?: Focus) { return (v: Styling[K] | null) => { const s = this.setup.style; this.d.room.show(this.id, v === null ? s : { ...s, [k]: v }); if (focus && v !== null) this.d.room.focus(focus); }; }
  private opts<K extends keyof Styling>(k: K, list: readonly Choice<Styling[K]>[], focus: Focus, cols = 2) { return choices(list, this.setup.style[k], (v) => this.set(k, v, focus), { cols, preview: this.peek(k, focus) }); }
  private byIndex(names: readonly string[]): Choice<number>[] { return names.map((name, id) => ({ id, name })); }

  private paint() {
    const s = this.setup.style, c = this.def;
    return [
      block('Colour', colours([...new Set([...c.paints, ...PAINTS])], s.paint, (v) => this.set('paint', v!), { mix: true })),
      block('Finish', this.opts('finish', FINISHES, 'all')),
      block('Stripes', this.opts('stripe', this.byIndex(STRIPES), 'side'), colours(['#f3f1e7', '#15191c', '#e2412e', '#f7b500', '#0f4c4a', '#1f5f9e', '#6fae3c', '#8f9396'], s.stripeColor, (v) => this.set('stripeColor', v!), { mix: true })),
      block('Decals', choices(this.byIndex(DECALS), s.decal, (v) => this.set('decal', v, 'side', true), { cols: 2, preview: this.peek('decal', 'side') }), s.decal === 1 || s.decal === 3 ? stepper('Race number', s.number, 0, 99, (v) => this.set('number', v, 'side')) : null),
      block('Window film', this.opts('tint', this.byIndex(TINTS), 'window')),
    ];
  }

  private body() {
    const s = this.setup.style, off = isOffroad(this.id), rename = <T extends string>(l: readonly Choice<T>[], m: Record<string, string>): Choice<T>[] => (off ? l.map((x) => ({ ...x, name: m[x.id] ?? x.name })) : [...l]), [lo, hi] = heightRange(this.id);
    return [
      block('Front', this.opts('front', rename(FRONTS, { lip: 'Skid plate', track: 'Bull bar and lamps' }), 'front')),
      block('Bonnet', this.opts('hood', HOODS, 'hood')),
      block('Sides', this.opts('skirts', rename(SKIRTS, { blade: 'Rock sliders' }), 'side')),
      block('Rear', this.opts('rear', rename(REARS, { diffuser: 'Step bumper', track: 'Recovery bumper' }), 'rear')),
      block('Spoiler', this.opts('spoiler', SPOILERS, 'rear')),
      block('Arches', this.opts('arches', ARCHES, 'low')),
      block('Ride height', slider('Height', { min: lo, max: hi, step: 5, value: s.height, text: (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} mm`, low: 'Low', high: 'High' }, (v) => this.set('height', v, 'low'))),
      block('Underglow', colours(GLOWS, s.glow, (v) => this.set('glow', v, 'low'), { none: 'Off', mix: true })),
    ];
  }

  private wheels() {
    const s = this.setup.style;
    return [
      block('Rim', this.opts('rim', [{ id: -1, name: 'Factory' }, ...this.byIndex(RIMS)], 'wheel')),
      block('Size', this.opts('rimSize', this.byIndex(RIM_SIZES), 'wheel', 3)),
      block('Rim colour', colours([...new Set([this.def.rimColor, ...RIM_COLORS])], s.rimColor, (v) => this.set('rimColor', v!, 'wheel'), { mix: true })),
      block('Brake callipers', colours(['#b3271c', '#f7b500', '#1f5f9e', '#6fae3c', '#f3f1e7', '#15191c'], s.caliper, (v) => this.set('caliper', v, 'wheel'), { none: 'Factory' })),
    ];
  }

  // Performance ----------------------------------------------------------

  private parts() {
    const p = this.d.profile, s = this.setup;
    return partsFor(this.def).map((q) => {
      const at = s.parts[q.id], sel = this.pick?.part === q.id ? this.pick.level : at, cost = p.priceTo(this.id, q.id, sel), have = p.boughtLevel(this.id, q.id);
      const pips = h('div.levels', ...[0, 1, 2, 3].map((l) => h('button.level' + (l <= have ? '.have' : ''), { 'data-k': `${q.id}${l}`, 'aria-pressed': String(l === at), 'aria-current': String(l === sel), 'aria-label': `${q.name}: ${l ? q.levels[l - 1] : 'Factory'}`, onclick: () => this.choose(q.id, l) }, l ? String(l) : 'Factory')));
      const pending = sel !== at;
      return h('section.block.part' + (pending ? '.pending' : ''), h('h3', q.name, h('span', sel ? q.levels[sel - 1]! : 'Factory')), pips,
        pending ? h('div.buy', h('button.btn', { 'data-k': `${q.id}buy`, disabled: cost > p.data.credits, onclick: () => { if (p.fit(this.id, q.id, sel)) { uiSound.play('buy'); this.pick = null; this.base = structuredClone(this.setup); this.draw(true); this.panel.querySelector<HTMLElement>(`[data-k="${q.id}${sel}"]`)?.focus(); } else uiSound.play('deny'); } }, `Fit for ${fmtNum(cost)}`), cost > p.data.credits ? h('small', `${fmtNum(cost - p.data.credits)} short`) : null) : h('p', q.what));
    });
  }

  private choose(part: Part, level: number) {
    const p = this.d.profile;
    if (p.priceTo(this.id, part, level) === 0) { p.fit(this.id, part, level); this.pick = null; uiSound.play('ok'); this.d.room.show(this.id, this.setup.style); } else { this.pick = { part, level }; uiSound.play('move'); }
    this.draw(true);
  }

  private tune() {
    const s = this.setup;
    return [
      ...TUNES.map((t) => {
        const idle = (t.id === 'aeroF' || t.id === 'aeroR') && aeroIdle(this.def, s, t.id);
        const el = slider(t.name, { min: -t.range, max: t.range, value: s.tune[t.id], text: (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0'), low: t.low, high: t.high, disabled: idle }, (v) => { s.tune[t.id] = v; this.d.profile.touched(this.id); this.bars(); });
        return idle ? h('div', el, h('small.hint', t.id === 'aeroF' ? 'This nose makes no downforce. Fit a lip or splitter first.' : 'This tail makes no downforce. Fit a spoiler first.')) : el;
      }),
      h('button.btn.quiet', { onclick: () => { s.tune = stockTune(); this.d.profile.touched(this.id); uiSound.play('ok'); this.draw(true); } }, 'Reset tuning'),
    ];
  }

  // Figures --------------------------------------------------------------

  private figure(s: CarSetup, first: boolean): Figures | null {
    const spec = buildSpec(this.def, s), key = `${this.id}${JSON.stringify(spec)}`, hit = this.figures.get(key);
    if (hit) return hit;
    if (!this.jobs.some((j) => j.key === key)) { const job = { key, it: testDrive(spec, POWER_SCALE[this.id] ?? 1) }; if (first) this.jobs.unshift(job); else this.jobs.push(job); }
    return null;
  }

  private bars() {
    const cur = this.setup, next = this.pick ? { ...cur, parts: { ...cur.parts, [this.pick.part]: this.pick.level } } : cur;
    // Only the pair on screen is worth measuring.
    this.jobs.length = Math.min(this.jobs.length, 1);
    const b = this.figure(next, false), a = this.figure(this.pick ? cur : this.base, true), c = this.def, S = this.d.settings;
    const was = a ?? b, now = b ?? a;
    this.plate.replaceChildren(h('b.cls.num', c.cls), h('div', h('strong', `${c.make} ${c.model}`), h('small', `${c.year}, ${DRIVE[c.physics.drive].toLowerCase()}`)), h('div.rating', h('b.num', now ? String(rate(now)) : '…'), h('small', 'Rating')));
    this.stats.classList.toggle('busy', !a || !b);
    if (!was || !now) { this.stats.replaceChildren(h('p', this.tab === 'cars' ? c.blurb : 'On the test strip…')); return; }
    if (!this.pick && b) this.d.profile.setRating(this.id, rate(b));
    const x = shares(was), y = shares(now), v = (f: Figures) => `${Math.round(S.speed(f.top))} ${S.unit}`;
    this.stats.replaceChildren(statBars([
      { name: 'Top speed', now: x.top, next: y.top, text: v(was), nextText: v(now) },
      { name: S.data.units === 'mph' ? '0 to 62 mph' : '0 to 100 km/h', now: x.accel, next: y.accel, text: `${was.zeroTo100.toFixed(1)} s`, nextText: `${now.zeroTo100.toFixed(1)} s` },
      { name: S.data.units === 'mph' ? '50 to 100 mph' : '80 to 160 km/h', now: x.pull, next: y.pull, text: `${was.pull.toFixed(1)} s`, nextText: `${now.pull.toFixed(1)} s` },
      { name: 'Power per tonne', now: x.power, next: y.power, text: `${was.power.toFixed(0)} kW`, nextText: `${now.power.toFixed(0)} kW` },
      { name: 'Cornering', now: x.grip, next: y.grip, text: `${was.grip.toFixed(2)} g`, nextText: `${now.grip.toFixed(2)} g` },
      { name: S.data.units === 'mph' ? 'Stop from 62' : 'Stop from 100', now: x.brake, next: y.brake, text: `${was.brake.toFixed(1)} m`, nextText: `${now.brake.toFixed(1)} m` },
    ]), this.tab === 'cars' ? h('p', c.blurb) : '');
  }

  frame(dt: number) {
    const job = this.jobs[0];
    if (job) {
      const end = performance.now() + 7;
      while (performance.now() < end) { const r = job.it.next(); if (r.done) { this.figures.set(job.key, r.value); this.jobs.shift(); this.bars(); break; } }
    }
    // Leave the panels' share of the window out of the picture's centre.
    const w = this.el.clientWidth || 1, side = this.panel.parentElement!.getBoundingClientRect();
    const below = side.width > w * 0.7; this.d.room.inset.right = below ? 0 : side.width / w; this.d.room.inset.bottom = below ? side.height / innerHeight : 0.1;
    this.d.room.update(dt, this.d.input.drag, this.d.input.look);
  }
}
