import * as THREE from 'three';
import { CarVisual } from '../carmodel/car';
import { clamp } from '../core/math';
import type { EventDef } from '../data/events';
import type { CarSetup } from '../data/setup';
import type { PhysicsSpec } from '../physics/spec';
import { RouteMarks } from '../render/routemarks';
import { fmtNum, fmtTime, h } from '../ui/dom';
import type { Blip } from '../ui/mapdraw';
import { CarActor } from './actor';
import type { Figures } from './bench';
import type { Drive, Mode } from './drive';
import { DriftScore } from './drift';
import { Film } from './film';
import { Driver, SKILL, speedPlan, type Rival } from './driver';
import { GhostPlayer, GhostRecorder, type GhostPose, type GhostRun } from './ghost';
import { pickField, specOf, type RivalCar } from './rivals';
import { buildRoute, finishAt, sampleS, Tracker, type Route } from './route';
import type { Difficulty } from './settings';

export interface Standing { name: string; car: string; me: boolean; time: number | null; gap: number; }
export interface SessionResult { place: number; field: number; /** Seconds, points or km/h. */ value: number; laps: number[]; /** Times at the marks, and how far off the best run they were. */ splits: { time: number; delta: number | null }[]; standings: Standing[]; ghost: GhostRun | null; }
export interface SessionOptions { difficulty: Difficulty; rating: number; setup: CarSetup; spec: PhysicsSpec; power: number; figures: Figures; ghost: GhostRun | null; best: number | null; /** Mark times of the best run. */ splits: number[] | null; atlas: THREE.Texture; mph: boolean; traffic?: boolean; }

interface Entry { actor: CarActor; name: string; driver: Driver | null; done: number | null; progress: number; }

const GO = 3.4;

/** One attempt at an event, from the grid to the flag. */
export class Session implements Mode {
  readonly route: Route;
  state: 'grid' | 'run' | 'done' = 'grid';
  /** Race clock in seconds, negative before the start. */
  time = -GO;
  result: SessionResult | null = null;
  onFinish: ((r: SessionResult) => void) | null = null;
  readonly entries: Entry[] = [];
  readonly drift: DriftScore | null = null;
  readonly film: Film;
  private me: Entry;
  private track: Tracker;
  private lap = 0;
  private lapStart = 0;
  private laps: number[] = [];
  private marks: RouteMarks;
  /** Progress at which a split is taken, and the splits so far. */
  private gates: number[] = [];
  private splits: SessionResult['splits'] = [];
  private splitText = ''; private splitGood = ''; private splitT = 0;
  private player: Rival;
  private finish: number;
  private count = 4;
  private wrong = 0;
  private away = 0;
  private recorder = new GhostRecorder();
  private ghost: GhostPlayer | null = null;
  private ghostCar: CarVisual | null = null;
  private pose: GhostPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  private hudT = 0;
  private trapSpeed = 0;
  private cells: Record<string, HTMLElement> = {};
  private flash = 0;
  private after = 0;

  constructor(private d: Drive, readonly e: EventDef, private o: SessionOptions) {
    const r = (this.route = buildRoute(d.d.world.net, e.legs, e.loop, e.shift)), wet = d.physics.ground.wetness;
    this.finish = e.trapAt ?? finishAt(r, e.laps);
    this.track = new Tracker(r);
    const slots = e.rivals + 1, mine = slots > 1 ? Math.ceil(slots / 2) : 0, field: RivalCar[] = e.rivals ? pickField(e, o.rating, o.difficulty, (Date.now() / 1000) | 0) : [];
    // Fastest rivals start in front.
    field.sort((a, b) => b.rating - a.rating);
    for (let i = 0, k = 0; i < slots; i++) {
      if (i === mine) continue;
      const q = field[k++]!, { spec, power } = specOf(q), a = new CarActor(d.physics, d.d.stage.scene, { id: q.id, style: q.setup.style, detail: d.d.stage.quality.carDetail, player: false, spec, power }), v = a.vehicle, sk = { ...SKILL[o.difficulty] };
      // Nobody drives exactly the same.
      const own = 1 + (((i * 7) % 5) - 2) * 0.006; sk.corner *= own; sk.brake *= own;
      // A car that is too good for this field is driven with more care.
      sk.power *= 1 - Math.min(0.2, q.over * 0.0032); sk.corner *= 1 - Math.min(0.08, q.over * 0.0012);
      const dr = new Driver(v, r, speedPlan(r, spec, q.figures, power, sk, wet), sk);
      this.slot(v, i); dr.relocate(); dr.lap = e.loop ? -1 : 0;
      d.others.push(a); this.entries.push({ actor: a, name: q.name, driver: dr, done: null, progress: 0 });
    }
    this.slot(d.player.vehicle, mine); d.player.sync(1, 0); d.cam.cut(); d.statics.step(0, true);
    this.track.find(d.player.vehicle.pose.x, d.player.vehicle.pose.z, d.player.vehicle.pose.y);
    this.lap = e.loop ? -1 : 0;
    this.me = { actor: d.player, name: 'You', driver: null, done: null, progress: 0 }; this.entries.push(this.me);
    this.player = { s: 0, u: 0, speed: 0, lap: 0, length: d.player.vehicle.spec.length, width: d.player.vehicle.spec.width };
    if (e.mode === 'drift') this.drift = new DriftScore();
    if (e.mode === 'trial' && o.ghost) {
      this.ghost = new GhostPlayer(o.ghost, r, e.laps); this.ghostCar = new CarVisual(o.ghost.car, 0.5, o.ghost.style);
      for (const m of [this.ghostCar.paint, this.ghostCar.trim, this.ghostCar.glass]) { m.material = ghostMaterial; m.castShadow = false; m.renderOrder = 6; }
      this.ghostCar.node.traverse((q) => { if (q instanceof THREE.Mesh) { q.material = ghostMaterial; q.castShadow = false; } });
      d.d.stage.scene.add(this.ghostCar.node);
    }
    // Places on the grid count from the first moment.
    for (const q of this.entries) { const p = q.actor.vehicle.pose; this.track.find(p.x, p.z, p.y); q.progress = this.track.s - (e.loop ? r.length : 0); }
    this.track.find(d.player.vehicle.pose.x, d.player.vehicle.pose.z, d.player.vehicle.pose.y);
    const checks: number[] = [], gap = r.length / Math.max(2, Math.round(r.length / 380)); for (let s = gap; s < (e.trapAt ?? r.length - (r.loop ? 60 : 160)); s += gap) checks.push(s);
    if (e.mode !== 'drift' && e.mode !== 'trap') this.gates = splitGates(r, e.laps, checks, this.finish);
    this.marks = new RouteMarks(r, o.atlas, { gate: e.legs[0]!.road !== 'ring', start: this.startLine, finish: this.finish, trap: e.trapAt, checks }); d.d.stage.scene.add(this.marks.group);
    this.film = new Film(this.entries.map((q) => q.actor));
    this.buildHud();
  }

  private get startLine() { return 14 + (this.e.rivals + 1) * 8; }

  private slot(v: CarActor['vehicle'], i: number) {
    const r = this.route, s = r.loop ? r.length - 7 - i * 8 : this.startLine - 6 - i * 8, k = sampleS(r, s), side = this.e.rivals ? (i % 2 ? 1 : -1) * Math.min(2.6, r.hw[k]! * 0.45) : 0;
    v.place(r.x[k]! - r.tz[k]! * side, r.z[k]! + r.tx[k]! * side, Math.atan2(-r.tx[k]!, -r.tz[k]!), r.y[k]! + 1.5);
  }

  holds() { return this.state === 'grid'; }
  hands() { return this.state === 'done'; }

  resetPoint() {
    const r = this.route, i = this.track.i;
    if (this.state === 'grid') return null;
    this.away = 0;
    return { x: r.x[i]!, y: r.y[i]!, z: r.z[i]!, heading: Math.atan2(-r.tx[i]!, -r.tz[i]!) };
  }

  step(dt: number) {
    const v = this.d.player.vehicle, r = this.route, p = v.pose;
    this.time += dt;
    // A moment after the flag belongs to the film as well.
    if (this.time > -1.2 && (this.state !== 'done' || (this.after += dt) < 2.6)) this.film.record(dt);
    if (this.state === 'grid') {
      for (const q of this.entries) if (q.driver) { q.actor.vehicle.controls.handbrake = 1; q.actor.vehicle.controls.throttle = this.time > -0.9 ? 0.6 : 0; }
      if (this.time >= 0) { this.state = 'run'; for (const q of this.entries) q.actor.vehicle.controls.handbrake = 0; }
      return;
    }
    // The player's place on the route.
    const was = this.track.s;
    this.track.update(p.x, p.z);
    if (r.loop) { if (was > r.length * 0.75 && this.track.s < r.length * 0.25) this.crossed(1); else if (was < r.length * 0.25 && this.track.s > r.length * 0.75) this.lap--; }
    const me = this.player; me.s = this.track.s; me.u = this.track.u; me.speed = v.speed; me.lap = this.lap;
    this.me.progress = Math.max(this.me.done === null ? -1e9 : this.me.progress, this.lap * r.length + this.track.s);

    while (this.state === 'run' && this.splits.length < this.gates.length && this.me.progress >= this.gates[this.splits.length]!) this.split();

    const racers: Rival[] = [me];
    for (const q of this.entries) if (q.driver) racers.push(q.driver);
    for (const q of this.entries) {
      const d = q.driver; if (!d) continue;
      d.step(dt, racers); q.progress = d.lap * r.length + d.s;
      if (q.done === null && q.progress >= this.finish) { q.done = this.time; d.limit = 0; }
      if (d.helpless && q.done === null) this.rescue(q, racers);
      else if (d.helpless) d.helpless = false;
    }
    if (this.me.driver) this.me.driver.limit = 0;
    this.slipstream();

    if (this.state !== 'run') return;
    if (this.e.mode === 'trial') this.recorder.step(this.time, v);
    this.drift?.step(v, dt, Math.abs(this.track.u) < r.hw[this.track.i]! + 3);
    const off = Math.hypot(p.x - r.x[this.track.i]!, p.z - r.z[this.track.i]!); this.away = off > r.hw[this.track.i]! + 45 ? this.away + dt : 0;
    const vel = v.body.linvel(), along = vel.x * r.tx[this.track.i]! + vel.z * r.tz[this.track.i]!; this.wrong = along < -4 ? this.wrong + dt : 0;
    if (this.e.trapAt) this.trapSpeed = v.speed * 3.6;
    if (this.me.progress >= this.finish && (!r.loop || this.lap >= this.e.laps)) this.complete();
  }

  private crossed(n: number) {
    this.lap += n;
    if (this.lap > this.laps.length && this.lap >= 1) { this.laps.push(this.time - this.lapStart); this.lapStart = this.time; if (this.lap < this.e.laps) this.d.d.hud.toast(`Lap ${this.lap}: ${fmtTime(this.laps.at(-1)!)}`); }
  }

  /** Takes the time at a mark and compares it with the ghost or the best run. */
  private split() {
    const i = this.splits.length, best = this.ghost ? this.ghost.timeAt(this.gates[i]!) : this.o.splits?.length === this.gates.length ? this.o.splits[i]! : null, delta = best === null ? null : this.time - best;
    this.splits.push({ time: this.time, delta });
    this.splitText = `Split ${i + 1}  ${fmtTime(this.time)}${delta === null ? '' : `  ${signed(delta)}`}`; this.splitGood = delta === null ? '' : delta < 0 ? 'good' : 'bad'; this.splitT = 3.6;
  }

  /** Puts a lost rival back when nobody is in the way. */
  private rescue(q: Entry, racers: Rival[]) {
    const r = this.route, i = q.driver!.track.i, x = r.x[i]!, z = r.z[i]!;
    if (racers.some((o) => o !== q.driver && Math.abs(o.s - q.driver!.s) < 14)) return;
    q.actor.vehicle.place(x, z, Math.atan2(-r.tx[i]!, -r.tz[i]!), r.y[i]! + 1.5, 4); q.driver!.relocate();
  }

  /** Cars close behind another one punch a smaller hole in the air. */
  private slipstream() {
    for (const a of this.entries) {
      let k = 0; const p = a.actor.vehicle.pose, h0 = a.actor.vehicle.heading, fx = -Math.sin(h0), fz = -Math.cos(h0);
      for (const b of this.entries) { if (a === b) continue; const dx = b.actor.vehicle.pose.x - p.x, dz = b.actor.vehicle.pose.z - p.z, f = dx * fx + dz * fz, w = Math.abs(dx * -fz + dz * fx); if (f > 3 && f < 28 && w < 1.7) k = Math.max(k, (1 - (f - 3) / 25) * (1 - w / 1.7)); }
      a.actor.vehicle.draft = k;
    }
  }

  private complete() {
    this.drift?.bank();
    const e = this.e, t = this.time; this.me.done = t; this.state = 'done';
    const rank = this.ranking(), place = rank.indexOf(this.me) + 1;
    const value = e.mode === 'drift' ? this.drift!.total : e.mode === 'trap' ? this.trapSpeed : t;
    this.result = {
      place, field: rank.length, value, laps: this.laps, splits: this.splits,
      // Those still on the road get the time they are heading for.
      standings: rank.map((q) => ({ name: q.name, car: q.actor.def.model, me: q === this.me, time: q.done ?? null, gap: (q.done ?? t * (this.finish / Math.max(this.finish * 0.3, q.progress))) - (rank[0]!.done ?? t) })),
      ghost: e.mode === 'trial' ? this.recorder.finish(this.d.player.def.id, structuredClone(this.o.setup.style), t) : null,
    };
    // The car drives itself to a stop.
    const p = this.d.player.vehicle, dr = new Driver(p, this.route, speedPlan(this.route, this.o.spec, this.o.figures, this.o.power, SKILL.easy), { ...SKILL.easy });
    this.restore = { directSteer: false, assists: p.assists, power: 1 }; p.powerCut = 1; dr.relocate(); dr.limit = 0; this.me.driver = dr;
    if (e.mode === 'trap') { this.flash = 1; this.d.d.audio.ui('ok'); }
    this.d.d.audio.beep(true); this.d.d.hud.shout(e.rivals ? (place === 1 ? 'Winner' : `${place}${['th', 'st', 'nd', 'rd'][place < 4 ? place : 0]}`) : e.mode === 'trap' ? this.speedText(value) : 'Finish', '', 2.4);
    this.onFinish?.(this.result);
  }
  private restore: { directSteer: boolean; assists: CarActor['vehicle']['assists']; power: number } | null = null;

  ranking(): Entry[] {
    return [...this.entries].sort((a, b) => (a.done !== null && b.done !== null ? a.done - b.done : a.done !== null ? -1 : b.done !== null ? 1 : b.progress - a.progress));
  }
  private speedText(kmh: number) { return this.o.mph ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`; }

  // Display --------------------------------------------------------------

  private buildHud() {
    const hud = this.d.d.hud, e = this.e, cell = (id: string, label: string) => { const b = h('b'), i = h('i'); this.cells[id] = b; this.cells[`${id}s`] = i; return h('div.cell', h('small', label), b, i); };
    hud.clearRace();
    hud.race.append(...(e.rivals ? [cell('pos', 'Position')] : []), ...(e.laps > 1 ? [cell('lap', 'Lap')] : []), ...(e.mode === 'drift' ? [cell('pts', 'Points')] : e.mode === 'trap' ? [cell('spd', 'Camera')] : [cell('time', 'Time')]));
  }

  frame(dt: number) {
    const hud = this.d.d.hud;
    // Countdown.
    const c = Math.ceil(-this.time);
    if (this.state === 'grid' && c < this.count && c <= 3 && c >= 1) { this.count = c; hud.shout(String(c), c === 3 ? this.e.name : '', 0.95); this.d.d.audio.beep(false); }
    if (this.state !== 'grid' && this.count > 0) { this.count = 0; hud.shout('Go', '', 0.9); this.d.d.audio.beep(true); }
    if (this.ghost && this.ghostCar) {
      const t = clamp(this.time, 0, this.ghost.done), n = this.ghostCar.node, p = this.ghost.pose(t, this.pose);
      n.visible = this.time < this.ghost.done + 0.5 && this.state !== 'done'; n.position.set(p.x, p.y, p.z); n.quaternion.set(p.qx, p.qy, p.qz, p.qw);
      ghostMaterial.uniforms.uK!.value = clamp((n.position.distanceTo(this.d.d.stage.camera.position) - 4) / 9, 0.12, 1);
    }
    const cars = this.entries.map((q) => { const v = q.actor.vehicle.body.linvel(); return { x: q.actor.pos.x, z: q.actor.pos.z, vx: v.x, vz: v.z }; });
    if (this.marks.update(dt, cars)) this.d.d.audio.impact(1.6);
    this.flash = Math.max(0, this.flash - dt * 1.8); this.splitT -= dt;
    hud.wrong.classList.toggle('in', this.wrong > 1 && this.state === 'run');
    if (this.away > 2.5 && this.state === 'run') { this.away = -4; hud.toast('Off the route. Reset puts you back.', 3.4); }

    const dm = this.drift?.takeMessage();
    if (dm) hud.toast(dm.text, 1.6);
    if ((this.hudT -= dt) > 0) return;
    this.hudT = 0.066;
    const t = Math.max(0, this.time), set = (id: string, v: string, sub?: string, cls = '') => { const b = this.cells[id]; if (b && b.dataset.v !== v) { b.dataset.v = v; const [a, z] = v.split('/'); b.replaceChildren(a!, ...(z ? [h('sub', `/${z}`)] : [])); } if (sub !== undefined) { const i = this.cells[`${id}s`]!; if (i.textContent !== sub) i.textContent = sub; i.className = cls; } };
    if (this.state === 'run' || this.state === 'grid') {
      if (this.e.mode !== 'drift' && this.e.mode !== 'trap') {
        const prog = this.me.progress, delta = this.ghost && this.state === 'run' && prog > 30 ? this.time - this.ghost.timeAt(prog) : null, last = this.laps.length && this.e.laps > 1 ? `Best lap ${fmtTime(Math.min(...this.laps))}` : this.o.best !== null ? `Best ${fmtTime(this.o.best)}` : '';
        if (this.splitT > 0) set('time', fmtTime(t), this.splitText, this.splitGood); else set('time', fmtTime(t), delta === null ? last : signed(delta), delta === null ? '' : delta < 0 ? 'good' : 'bad');
      }
      if (this.e.laps > 1) set('lap', `${clamp(this.lap + 1, 1, this.e.laps)}/${this.e.laps}`);
      if (this.e.mode === 'trap') set('spd', `${Math.max(0, Math.round(this.finish - this.track.s))} m`, this.o.best !== null ? `Best ${this.speedText(this.o.best)}` : '');
      if (this.drift) { set('pts', fmtNum(this.drift.total), this.e.goals ? `Gold ${fmtNum(this.e.goals[2])}` : ''); const d = this.drift; hud.drift.replaceChildren(...(d.chain > 30 ? [h('span', fmtNum(d.chain)), h('small.bank', d.multiplier > 1 ? `×${d.multiplier}` : `${Math.round(d.angle)}°`)] : [])); }
    } else hud.drift.replaceChildren();
    if (this.e.rivals) {
      const o = this.ranking(), i = o.indexOf(this.me); set('pos', `${i + 1}/${o.length}`);
      let far = 0; const short = document.body.classList.contains('touching');
      hud.board.replaceChildren(...o.flatMap((q, n) => {
        const lead = o[0]!; far = Math.max(far, q.done !== null && lead.done !== null ? q.done - lead.done : (lead.progress - q.progress) / Math.max(12, q.actor.vehicle.speed));
        // Thumbs cover the lower rows on a phone: the leader, you and your neighbours are enough.
        if (short && n && Math.abs(n - i) > 1) return [];
        const me = q === this.me ? 'me' : '', c = (v: string) => h('span', { className: me }, v); return [c(String(n + 1)), c(q.name), c(this.time > 4 && n ? `+${far.toFixed(1)}` : '')];
      }));
    }
  }

  /** Brightness of the camera flash, 0 to 1. */
  get flashLevel() { return this.flash; }
  blips(out: Blip[]) { const i = sampleS(this.route, Math.min(this.route.length - 1, this.route.loop ? 0 : this.finish)); out.push({ x: this.route.x[i]!, z: this.route.z[i]!, color: '#f3f1e7', r: 5, shape: 'ring' }); if (this.ghostCar?.node.visible) out.push({ x: this.pose.x, z: this.pose.z, color: '#7fe3d8', r: 4 }); }

  dispose() {
    const p = this.d.player.vehicle; p.draft = 0; p.directSteer = false; p.powerCut = 1; if (this.restore) p.assists = this.restore.assists; p.controls.handbrake = 0;
    for (const q of this.entries) if (q !== this.me) { q.actor.dispose(); const i = this.d.others.indexOf(q.actor); if (i >= 0) this.d.others.splice(i, 1); }
    this.marks.dispose(); this.ghostCar?.dispose(); this.d.d.hud.clearRace();
  }
}

const signed = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;

/** Marks nearest to the quarters of a sprint, or the thirds of a lap plus the line itself. */
export function splitGates(r: Pick<Route, 'loop' | 'length'>, laps: number, checks: readonly number[], finish: number): number[] {
  const near = (s: number) => checks.reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a), checks[0] ?? s), out = new Set<number>();
  if (r.loop) for (let l = 0; l < laps; l++) { if (l) out.add(l * r.length); for (const k of [1 / 3, 2 / 3]) out.add(l * r.length + near(r.length * k)); }
  else for (const k of [1, 2, 3]) out.add(near((finish * k) / 4));
  return [...out].filter((s) => s > 0 && s < finish - 20).sort((a, b) => a - b);
}

/** See-through car with a bright outline. */
const ghostMaterial = new THREE.ShaderMaterial({
  uniforms: { uK: { value: 1 } }, transparent: true, depthWrite: false,
  vertexShader: 'varying vec3 vN, vV; void main() { vec4 p = modelViewMatrix * vec4( position, 1.0 ); vN = normalMatrix * normal; vV = - p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec3 vN, vV; uniform float uK; void main() { float f = 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) ); gl_FragColor = vec4( vec3( 0.35, 1.15, 1.05 ), ( 0.05 + 0.5 * f * f ) * uK ); }',
});
