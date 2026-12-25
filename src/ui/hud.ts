import { clamp01, lerp } from '../core/math';
import { h } from './dom';
import type { Blip, MiniMap } from './mapdraw';

export interface HudCar { speed: number; rpm: number; redline: number; gear: number; reversing: boolean; electric: boolean; auto: boolean; boost: number; abs: boolean; tc: boolean; load: number; }

/** Everything shown while driving. */
export class Hud {
  readonly root = h('div.hud.off');
  mph = false;
  private gauge = document.createElement('canvas');
  private g = this.gauge.getContext('2d')!;
  private speed = h('div.speed', '0'); private unit = h('div.unit', 'km/h'); private gearText = h('b', 'N'); private gear = h('div.gear', this.gearText);
  private abs = h('span', 'ABS'); private tc = h('span', 'TC');
  private place = h('div.place.sign', h('strong'), h('small'));
  readonly race = h('div.race'); readonly board = h('div.board'); readonly big = h('div.big'); readonly drift = h('div.drift'); private toastEl = h('div.toast'); readonly wrong = h('div.wrong', 'Wrong way');
  readonly perf = h('div.perf.hidden');
  /** What the interact key does here. Can be tapped. */
  private prompt = h('button.prompt.sign', { tabindex: '-1', onclick: () => this.onPrompt?.() }); private promptText = '';
  private hint = h('div.hint-plate');
  onPrompt: (() => void) | null = null;
  private placeT = 0; private toastT = 0; private bigT = 0; private rpmS = 0;
  private lastSpeed = -1; private lastGear = '';

  constructor(private map: MiniMap) {
    this.root.append(h('div.gauge', this.gauge, h('div.aids', this.abs, this.tc), this.speed, this.unit, this.gear), h('div.minimap', map.canvas), this.place, this.race, this.board, this.drift, this.big, this.toastEl, this.wrong, this.prompt, this.hint, this.perf);
  }

  setRoute(p: Path2D | null) { this.map.route = p; }
  /** Offers something to do. Null takes the offer away. */
  offer(o: { key: string; title: string; sub: string } | null) {
    const t = o ? `${o.key}|${o.title}|${o.sub}` : ''; if (t === this.promptText) return; this.promptText = t;
    if (o) this.prompt.replaceChildren(h('span.key', o.key), h('span', h('strong', o.title), h('small', o.sub)));
    this.prompt.classList.toggle('in', !!o);
  }
  /** Teaching line above the bottom edge. */
  teach(kids: (Node | string)[] | null) { this.hint.replaceChildren(...(kids ?? [])); this.hint.classList.toggle('in', !!kids); }

  show(on: boolean) { this.root.classList.toggle('off', !on); }
  setUnit(mph: boolean) { this.mph = mph; this.unit.textContent = mph ? 'mph' : 'km/h'; }

  sign(name: string, sub: string) { this.place.firstChild!.textContent = name; this.place.lastChild!.textContent = sub; this.place.classList.add('in'); this.placeT = 3.6; }
  toast(t: string, s = 2.6) { this.toastEl.textContent = t; this.toastEl.classList.add('in'); this.toastT = s; }
  shout(t: string, sub = '', s = 1) { this.big.replaceChildren(t, ...(sub ? [h('small', sub)] : [])); this.big.classList.remove('pop'); void this.big.offsetWidth; this.big.classList.add('pop'); this.bigT = s; }
  clearRace() { this.race.replaceChildren(); this.board.replaceChildren(); this.drift.replaceChildren(); this.big.replaceChildren(); this.wrong.classList.remove('in'); }

  update(dt: number, c: HudCar, m: { x: number; z: number; heading: number; blips: readonly Blip[] }, frame: number) {
    const v = Math.round(c.speed * (this.mph ? 2.23694 : 3.6));
    if (v !== this.lastSpeed) { this.lastSpeed = v; this.speed.textContent = String(v); }
    const gear = c.reversing ? 'R' : c.electric ? 'D' : String(Math.max(1, c.gear));
    const hot = !c.electric && !c.auto && c.rpm > c.redline * 0.94;
    if (gear !== this.lastGear) { this.lastGear = gear; this.gearText.textContent = gear; }
    this.gear.classList.toggle('shift', hot);
    this.abs.classList.toggle('on', c.abs && c.speed > 3); this.tc.classList.toggle('on', c.tc);
    this.rpmS = lerp(this.rpmS, c.electric ? c.speed / 118 : c.rpm / c.redline, 1 - Math.exp(-dt * 22));
    this.drawBand(this.rpmS, c.electric);
    if (frame % 2 === 0) this.map.draw(m.x, m.z, m.heading, c.speed, m.blips);
    if (this.placeT > 0 && (this.placeT -= dt) <= 0) this.place.classList.remove('in');
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toastEl.classList.remove('in');
    if (this.bigT > 0 && (this.bigT -= dt) <= 0) this.big.replaceChildren();
  }

  /** Rev band: lane dashes on a road that bends away over the speed figure. */
  private drawBand(x: number, electric: boolean) {
    const c = this.gauge, dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr);
    if (!w) return;
    if (c.width !== w || c.height !== H) { c.width = w; c.height = H; }
    const g = this.g, n = 26;
    g.clearRect(0, 0, w, H);
    const P = (t: number) => { const a = lerp(Math.PI * 1.02, Math.PI * 1.62, t); return [w * 0.86 + Math.cos(a) * w * 0.8, H * 1.02 + Math.sin(a) * H * 0.9] as const; };
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 0.66) / n, on = clamp01((x - t0) * n), hot = !electric && t0 > 0.86;
      const [ax, ay] = P(t0), [bx, by] = P(t1), wide = lerp(0.052, 0.09, t0) * H * (on ? 1 : 0.8);
      g.lineWidth = wide; g.lineCap = 'butt';
      g.strokeStyle = 'rgba(12,16,18,.42)'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineWidth = wide + 3 * dpr; g.stroke();
      g.lineWidth = wide; g.strokeStyle = on > 0 ? (hot ? '#e2412e' : t0 > 0.72 && !electric ? '#f7b500' : '#f3f1e7') : hot ? 'rgba(226,65,46,.42)' : 'rgba(243,241,231,.24)';
      g.globalAlpha = on > 0 ? lerp(0.35, 1, on) : 1; g.stroke(); g.globalAlpha = 1;
    }
  }
}
