import { carById } from '../../data/cars';
import { EVENTS, MODE_NAME, type EventDef, type EventMode } from '../../data/events';
import { MEDAL_NAME } from '../../game/awards';
import type { Profile } from '../../game/profile';
import { buildRoute, type Route } from '../../game/route';
import type { Difficulty, Settings } from '../../game/settings';
import type { Site } from '../../game/sites';
import { clockText } from '../../render/sky';
import type { WorldData } from '../../world';
import { fmtNum, fmtTime, h } from '../dom';
import { roadPainter } from '../mapdraw';
import { drawPicto, medalDot, MEDAL_COLOR, picto } from '../pictos';
import { choices, uiSound } from '../widgets';
import type { Screen } from './screen';

export interface MapDeps {
  world: WorldData; base: HTMLCanvasElement; sites: readonly Site[]; profile: Profile; settings: Settings;
  /** The player's car, or null when the map is opened from the main menu. */
  me: { x: number; z: number; heading: number } | null; course: { x: number; z: number } | null;
  start(e: EventDef): void; travel(s: Site): void; setCourse(c: { x: number; z: number; name: string } | null): void; garage(): void; done(): void;
}
type Filter = 'all' | 'race' | 'trial' | 'drift' | 'trap';
const FILTERS: { id: Filter; name: string; has: (m: EventMode) => boolean }[] = [
  { id: 'all', name: 'All events', has: () => true }, { id: 'race', name: 'Races', has: (m) => m === 'circuit' || m === 'sprint' }, { id: 'trial', name: 'Time trials', has: (m) => m === 'trial' }, { id: 'drift', name: 'Drift', has: (m) => m === 'drift' }, { id: 'trap', name: 'Speed traps', has: (m) => m === 'trap' },
];
const PLACES: [string, number, number, number][] = [['Port Merrow', -680, 225, 1], ['Kettle Dock', -965, 860, 1], ['Merrow Ring', 520, 930, 1], ['Harrow Hills', 230, -760, 1], ['Dunmere Woods', -190, -380, 1], ['Ember Flats', 960, 250, 1], ['Gannet Bridge', -1330, -560, 0], ['Salt Mile', 1390, -120, 0], ['Merrow Pier', -1330, 330, 0]];
const WEATHER = { clear: 'Clear', overcast: 'Overcast', rain: 'Rain', fog: 'Fog' } as const;

const routes = new Map<string, Route>();
const routeOf = (w: WorldData, e: EventDef) => { let r = routes.get(e.id); if (!r) routes.set(e.id, (r = buildRoute(w.net, e.legs, e.loop, e.shift))); return r; };

/** The whole county with every event, and the start panel of the one selected. */
export class CountyMap implements Screen {
  readonly el: HTMLElement;
  private cv = document.createElement('canvas');
  private panel = h('div.scroll');
  private tabs = h('nav.tabs', { role: 'tablist' });
  private filter: Filter = 'all';
  private pick: EventDef | null = null;
  private hover: EventDef | null = null;
  /** World point in the middle of the free part of the window, and pixels per metre. */
  private cx = 0; private cz = 0; private k = 0.3; private tx = 0; private tz = 0; private tk = 0.3;
  private roads: (g: CanvasRenderingContext2D) => void;
  private lines = new Map<string, Path2D>();
  private dirty = true;
  private t = 0;
  private off: (() => void)[] = [];

  constructor(private d: MapDeps, open?: EventDef) {
    this.roads = roadPainter(d.world);
    for (const f of FILTERS) this.tabs.append(h('button', { role: 'tab', 'data-t': f.id, onclick: () => { uiSound.play('ok'); this.filter = f.id; this.select(null); } }, f.name));
    this.el = h('div.deck.map', this.cv, h('header', h('button.btn.quiet.back', { onclick: () => this.back() }, 'Back'), this.tabs), h('aside', this.panel));
    this.gestures(); this.draw();
    const fit = () => { this.dirty = true; if (this.first) { this.first = false; if (open) this.select(open); else this.home(); this.cx = this.tx; this.cz = this.tz; this.k = this.tk; } };
    const ro = new ResizeObserver(fit); ro.observe(this.cv); this.off.push(() => ro.disconnect());
  }
  private first = true;

  back() { uiSound.play('back'); if (this.pick) this.select(null); else this.d.done(); }
  leave() { this.off.forEach((f) => f()); }

  private get free() { const a = this.el.querySelector('aside')!.getBoundingClientRect(), w = this.cv.clientWidth, side = a.width < w * 0.8 && a.left > 80; return { w: side ? a.left : w, h: this.cv.clientHeight }; }
  private home() { const f = this.free; this.tx = 0; this.tz = -20; this.tk = Math.min(f.w / 3050, f.h / 2950); this.dirty = true; }

  private select(e: EventDef | null) {
    this.pick = e; this.hover = null;
    if (e) {
      const r = routeOf(this.d.world, e), f = this.free; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < r.n; i++) { x0 = Math.min(x0, r.x[i]!); x1 = Math.max(x1, r.x[i]!); z0 = Math.min(z0, r.z[i]!); z1 = Math.max(z1, r.z[i]!); }
      this.tx = (x0 + x1) / 2; this.tz = (z0 + z1) / 2; this.tk = Math.min(1.5, (f.w * 0.72) / Math.max(200, x1 - x0), (f.h * 0.66) / Math.max(200, z1 - z0));
    } else this.home();
    this.draw(); this.panel.scrollTop = 0;
    requestAnimationFrame(() => (this.panel.querySelector<HTMLElement>('[data-first]') ?? this.panel.querySelector('button'))?.focus({ preventScroll: true }));
  }

  // Panel ----------------------------------------------------------------

  private draw() {
    for (const b of this.tabs.children) b.setAttribute('aria-selected', String((b as HTMLElement).dataset.t === this.filter));
    this.panel.replaceChildren(...(this.pick ? this.detail(this.pick) : this.list()));
    this.dirty = true;
  }

  private list() {
    const p = this.d.profile.data, f = FILTERS.find((q) => q.id === this.filter)!;
    return [h('div.events', ...EVENTS.filter((e) => f.has(e.mode)).map((e, i) => {
      const m = p.medals[e.id] ?? 0, b = h('button.event', { 'data-first': i === 0 ? '' : undefined, onclick: () => { uiSound.play('ok'); this.select(e); } }, picto(e.mode), h('span', h('strong', e.name), h('small', `${MODE_NAME[e.mode]}, ${this.length(e)}`)), medalDot(m, MEDAL_NAME[m]));
      const on = () => { this.hover = e; this.dirty = true; }, out = () => { if (this.hover === e) { this.hover = null; this.dirty = true; } };
      b.addEventListener('focus', on); b.addEventListener('pointerenter', on); b.addEventListener('blur', out); b.addEventListener('pointerleave', out);
      return b;
    }))];
  }

  private length(e: EventDef) {
    const m = (e.trapAt ?? routeOf(this.d.world, e).length) * (e.loop ? e.laps : 1), mph = this.d.settings.data.units === 'mph';
    const t = mph ? `${(m / 1609.344).toFixed(1)} mi` : `${(m / 1000).toFixed(1)} km`;
    return e.laps > 1 ? `${e.laps} laps, ${t}` : t;
  }
  private value(e: EventDef, v: number) { return e.mode === 'drift' ? `${fmtNum(v)} points` : e.mode === 'trap' ? `${Math.round(this.d.settings.speed(v))} ${this.d.settings.unit}` : fmtTime(v); }

  private detail(e: EventDef) {
    const { profile, settings } = this.d, p = profile.data, best = p.best[e.id], medal = p.medals[e.id] ?? 0, car = carById(p.car), rating = profile.rating(p.car), site = this.d.sites.find((s) => s.events.includes(e))!;
    const fact = (a: string, b: string) => h('div', h('small', a), h('b.num', b));
    const targets = ([3, 2, 1] as const).map((m) => h('li' + (medal >= m ? '.got' : ''), h('i.medal.has', { style: { background: MEDAL_COLOR[m] } }), MEDAL_NAME[m], h('b.num', e.rivals ? ['', '3rd', '2nd', '1st'][m]! : this.value(e, e.goals![m - 1]!))));
    const gap = rating - e.suits, advice = gap < -90 ? 'Your car is far below what this event asks for.' : gap < -35 ? 'A faster car or some upgrades would help here.' : e.rivals ? 'Rivals bring cars that match yours.' : 'Your car is up to this.';
    return [
      h('div.ev-head', picto(e.mode), h('div', h('h2', e.name), h('p', `${MODE_NAME[e.mode]}. ${e.about}`))),
      h('div.facts', fact('Distance', this.length(e)), e.rivals ? fact('Rivals', String(e.rivals)) : null, fact('Start', clockText(e.time)), fact('Sky', WEATHER[e.weather]), fact('Prize', fmtNum(e.reward)), best !== undefined ? fact('Your best', this.value(e, best)) : null),
      h('ul.targets', ...targets),
      e.rivals ? h('section.block', h('h3', 'Rivals'), choices<Difficulty>([{ id: 'easy', name: 'Relaxed', sub: 'Prize −20%' }, { id: 'normal', name: 'Fair', sub: 'Full prize' }, { id: 'hard', name: 'Ruthless', sub: 'Prize +30%' }], settings.data.difficulty, (v) => settings.set('difficulty', v), { cols: 3 })) : null,
      h('section.block', h('h3', `${car.make} ${car.model}, rated ${rating}`), h('p', advice), h('button.link', { onclick: () => { uiSound.play('ok'); this.d.garage(); } }, 'Change or upgrade it')),
      h('div.act', h('button.btn.wide', { 'data-first': '', onclick: () => { uiSound.play('ok'); this.d.start(e); } }, 'Start event'),
        this.d.me ? h('div.pair', h('button.btn.quiet', { onclick: () => { uiSound.play('ok'); this.d.setCourse({ x: site.x, z: site.z, name: e.name }); } }, 'Show me the way'), h('button.btn.quiet', { onclick: () => { uiSound.play('ok'); this.d.travel(site); } }, 'Jump there')) : null),
    ].filter((x): x is HTMLElement => !!x);
  }

  // Map ------------------------------------------------------------------

  private toWorld(px: number, py: number): [number, number] { const f = this.free; return [(px - f.w / 2) / this.k + this.cx, (py - f.h / 2) / this.k + this.cz]; }

  private gestures() {
    const c = this.cv, pts = new Map<number, { x: number; y: number }>(); let moved = 0, pinch = 0;
    c.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); moved = 0; pinch = 0; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.offsetX - p.x, dy = e.offsetY - p.y; p.x = e.offsetX; p.y = e.offsetY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 1) { this.tx = this.cx -= dx / this.k; this.tz = this.cz -= dy / this.k; this.dirty = true; } else if (pts.size === 2) { const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) this.zoom(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d; }
    });
    const up = (e: PointerEvent) => { if (pts.delete(e.pointerId) && moved < 8 && e.type === 'pointerup' && !pts.size) this.tap(e.offsetX, e.offsetY); pinch = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0014), e.offsetX, e.offsetY); }, { passive: false });
  }
  private zoom(q: number, px: number, py: number) { const [wx, wz] = this.toWorld(px, py), f = this.free, k = Math.min(3, Math.max(0.16, this.k * q)); this.k = this.tk = k; this.cx = this.tx = wx - (px - f.w / 2) / k; this.cz = this.tz = wz - (py - f.h / 2) / k; this.dirty = true; }

  private shown() { const f = FILTERS.find((q) => q.id === this.filter)!; return this.d.sites.map((s) => ({ s, list: s.events.filter((e) => f.has(e.mode)) })).filter((q) => q.list.length); }

  private tap(px: number, py: number) {
    const [x, z] = this.toWorld(px, py); let best = 26 / this.k, hit: EventDef[] | null = null;
    for (const q of this.shown()) { const d = Math.hypot(q.s.x - x, q.s.z - z); if (d < best) { best = d; hit = q.list; } }
    if (hit) { uiSound.play('ok'); const i = this.pick ? hit.indexOf(this.pick) : -1; this.select(hit[(i + 1) % hit.length]!); return; }
    if (this.d.me && !this.pick) { uiSound.play('move'); this.d.course = { x, z }; this.d.setCourse({ x, z, name: 'your mark' }); this.dirty = true; }
  }

  frame(dt: number) {
    this.t += dt;
    const e = 1 - Math.exp(-dt * 9);
    if (Math.abs(this.tx - this.cx) * this.k > 0.3 || Math.abs(this.tz - this.cz) * this.k > 0.3 || Math.abs(this.tk / this.k - 1) > 0.002) { this.cx += (this.tx - this.cx) * e; this.cz += (this.tz - this.cz) * e; this.k *= Math.pow(this.tk / this.k, e); this.dirty = true; }
    if (this.dirty) { this.dirty = false; this.paint(); }
  }

  private paint() {
    const c = this.cv, dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr); if (!W) return;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d')!, f = this.free, k = this.k * dpr, X = (x: number) => (x - this.cx) * k + (f.w / 2) * dpr, Z = (z: number) => (z - this.cz) * k + (f.h / 2) * dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0b2935'; g.fillRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, X(0), Z(0)); g.imageSmoothingQuality = 'high'; g.drawImage(this.d.base, -1600, -1600, 3200, 3200); this.roads(g);
    const show = this.hover ?? this.pick;
    if (show) {
      let p = this.lines.get(show.id); if (!p) { const r = routeOf(this.d.world, show), end = show.trapAt ? show.trapAt / 2 : r.n; p = new Path2D(); for (let i = 0; i < Math.min(end, r.n); i += 2) p.lineTo(r.x[i]!, r.z[i]!); if (r.loop) p.closePath(); this.lines.set(show.id, p); }
      g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#15191c'; g.lineWidth = 26; g.stroke(p); g.strokeStyle = '#f7b500'; g.lineWidth = 15; g.stroke(p);
      const r = routeOf(this.d.world, show), z = show.trapAt ? Math.round(show.trapAt / 2) : r.n - 1; if (!r.loop) { g.beginPath(); g.arc(r.x[z]!, r.z[z]!, 20, 0, 7); g.fillStyle = '#f3f1e7'; g.fill(); g.strokeStyle = '#15191c'; g.lineWidth = 9; g.stroke(); }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const [name, x, z, big] of PLACES) { if (!big && this.k < 0.34) continue; g.font = `700 ${(big ? 17 : 13) * dpr}px "Overpass Variable", sans-serif`; g.lineWidth = 5 * dpr; g.strokeStyle = 'rgba(13,28,30,.72)'; g.strokeText(name, X(x), Z(z)); g.fillStyle = '#f3f1e7'; g.fillText(name, X(x), Z(z)); }
    const S = 15 * dpr;
    for (const { s, list } of this.shown()) {
      const on = show && list.includes(show), medal = Math.min(...list.map((e) => this.d.profile.data.medals[e.id] ?? 0)) as 0 | 1 | 2 | 3;
      drawPicto(g, (on ? show : list[0]!).mode, X(s.x), Z(s.z), S * (on ? 1.4 : 1), { fill: on ? '#f3f1e7' : '#f7b500', alpha: show && !on ? 0.55 : 1 });
      if (list.length > 1 || medal) { const x = X(s.x) + S * 0.8, y = Z(s.z) - S * 0.8; g.beginPath(); g.arc(x, y, 7.5 * dpr, 0, 7); g.fillStyle = medal ? MEDAL_COLOR[medal] : '#f3f1e7'; g.fill(); g.lineWidth = 2 * dpr; g.strokeStyle = '#15191c'; g.stroke(); if (list.length > 1) { g.fillStyle = '#15191c'; g.font = `700 ${11 * dpr}px "Barlow Condensed", sans-serif`; g.fillText(String(list.length), x, y + dpr); } }
    }
    const q = this.d.course; if (q) { g.beginPath(); g.arc(X(q.x), Z(q.z), 9 * dpr, 0, 7); g.strokeStyle = '#e2412e'; g.lineWidth = 5 * dpr; g.stroke(); }
    const m = this.d.me; if (m) { const z = 11 * dpr; g.translate(X(m.x), Z(m.z)); g.rotate(-m.heading); g.beginPath(); g.moveTo(0, -z * 1.3); g.lineTo(z * 0.9, z); g.lineTo(0, z * 0.5); g.lineTo(-z * 0.9, z); g.closePath(); g.lineWidth = 4 * dpr; g.strokeStyle = '#15191c'; g.stroke(); g.fillStyle = '#e2412e'; g.fill(); }
  }
}
