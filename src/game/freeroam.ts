import { MODE_NAME } from '../data/events';
import type { Weather } from '../data/weather';
import { fmtNum, h } from '../ui/dom';
import type { Blip } from '../ui/mapdraw';
import type { Drive, Mode } from './drive';
import { DriftScore } from './drift';
import { keyName } from './input';
import type { Navigator } from './navigate';
import type { Profile } from './profile';
import type { Settings } from './settings';
import type { Site } from './sites';

/** Driving around: events by the road, a course to follow, slides for fun, and a clock and weather that move. */
export class FreeRoam implements Mode {
  near: Site | null = null;
  course: { x: number; z: number; name: string } | null = null;
  private line: [number, number][] | null = null;
  private planT = 0;
  private lookT = 0;
  private saveT = 0;
  private drift = new DriftScore();
  private weatherT = 200 + Math.random() * 200;

  constructor(private d: Drive, private sites: readonly Site[], private nav: Navigator, private profile: Profile, private settings: Settings) { d.d.hud.clearRace(); }

  setCourse(c: { x: number; z: number; name: string } | null) { this.course = c; this.planT = 0; this.line = null; if (!c) this.d.d.hud.setRoute(null); }

  step(dt: number) {
    const v = this.d.player.vehicle, w = v.wheels, on = w.some((q) => q.road >= 0);
    this.drift.step(v, dt, on);
  }

  frame(dt: number) {
    const { hud, stage, input } = this.d.d, p = this.d.player.pos, v = this.d.player.vehicle, o = this.profile.data.odo;
    // Clock and weather.
    const s = this.settings.data, sky = stage.sky;
    if (s.clock) sky.time = (sky.time + (dt * 24) / 2880) % 24;
    if (s.weather === 'changing') { if ((this.weatherT -= dt) <= 0) { this.weatherT = 150 + Math.random() * 260; const r = Math.random(); sky.weather = (r < 0.5 ? 'clear' : r < 0.74 ? 'overcast' : r < 0.9 ? 'rain' : 'fog') as Weather; } } else sky.weather = s.weather;
    // Odometer.
    o.metres += v.speed * dt; o.seconds += dt; if (v.grounded > 2) o.topKmh = Math.max(o.topKmh, v.speed * 3.6); if (!v.grounded) o.airTime += dt;
    if ((this.saveT += dt) > 20) { this.saveT = 0; this.profile.save(); }
    // Slides.
    const m = this.drift.takeMessage(); if (m?.good && this.drift.best > 600) hud.toast(`Slide ${m.text}`, 1.6);
    if (this.drift.best > o.bestDrift) o.bestDrift = this.drift.best;
    hud.drift.replaceChildren(...(this.drift.chain > 60 ? [h('span', fmtNum(this.drift.chain)), h('small.bank', this.drift.multiplier > 1 ? `×${this.drift.multiplier}` : `${Math.round(this.drift.angle)}°`)] : []));
    if ((this.lookT -= dt) > 0) return;
    this.lookT = 0.12;
    let best = 24, near: Site | null = null;
    for (const q of this.sites) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < best && Math.abs(q.y - p.y) < 6) { best = d; near = q; } }
    this.near = near;
    hud.offer(near ? { key: input.device === 'pad' ? '→' : input.device === 'touch' ? '!' : keyName(input.bindings.interact[0] ?? ''), title: near.events.length > 1 ? `${near.events.length} events start here` : near.events[0]!.name, sub: near.events.length > 1 ? near.events.map((e) => e.name).join(', ') : MODE_NAME[near.events[0]!.mode] } : null);
    this.guide();
  }

  /** Keeps the yellow line on the small map going from the car to the goal. */
  private guide() {
    const c = this.course, p = this.d.player.pos; if (!c) return;
    if (Math.hypot(c.x - p.x, c.z - p.z) < 26) { this.d.d.hud.toast(`You have reached ${c.name}`); this.d.d.audio.chime(true); this.setCourse(null); return; }
    this.planT -= 0.12;
    let i = 0;
    if (this.line) { let d = 1e9; this.line.forEach(([x, z], k) => { const q = Math.hypot(x - p.x, z - p.z); if (q < d) { d = q; i = k; } }); if (d > 45 && this.planT < -1) this.line = null; else if (i > 3) this.line.splice(0, i); }
    if (!this.line && this.planT <= 0) { this.planT = 1.5; this.line = this.nav.path(p.x, p.z, c.x, c.z); }
    if (this.line) { const q = new Path2D(); this.line.forEach(([x, z], k) => (k ? q.lineTo(x, z) : q.moveTo(x, z))); this.d.d.hud.setRoute(q); }
  }

  blips(out: Blip[]) {
    const p = this.d.player.pos;
    for (const q of this.sites) if (Math.hypot(q.x - p.x, q.z - p.z) < 420) out.push({ x: q.x, z: q.z, color: '#f7b500', r: 5, shape: 'sign' });
    if (this.course) out.push({ x: this.course.x, z: this.course.z, color: '#e2412e', r: 6, shape: 'ring' });
  }
  dispose() { this.d.d.hud.offer(null); this.d.d.hud.setRoute(null); this.d.d.hud.drift.replaceChildren(); this.profile.save(); }
}
