import * as THREE from 'three';
import type { Audio } from '../audio/audio';
import { Emitter } from '../core/events';
import { clamp, clamp01, damp, lerp, smoothstep, carDistance, wrapAngle } from '../core/math';
import type { Styling } from '../data/setup';
import type { PhysicsSpec } from '../physics/spec';
import { makeHit } from '../physics/surfaces';
import { Statics } from '../physics/statics';
import { DT, PhysicsWorld } from '../physics/world';
import { G } from '../render/globals';
import type { SceneryView } from '../render/sceneryview';
import type { Stage } from '../render/stage';
import { clockText } from '../render/sky';
import type { Hud } from '../ui/hud';
import type { Blip } from '../ui/mapdraw';
import { ChaseCamera } from '../view/camera';
import { Cinema } from '../view/cinema';
import { Fx } from '../view/fx';
import type { WorldData } from '../world';
import { coastX } from '../world/natural';
import { newPos, offsetPoint, roadAt, type Road } from '../world/network';
import { PROP } from '../world/scenery/types';
import { CarActor } from './actor';
import { Breakables } from './breakables';
import { signPosts } from './sites';
import type { Film } from './film';
import type { Action, Input } from './input';
import { RoadIndex } from './roadindex';
import { TrafficSystem } from './trafficsystem';

export interface DriveDeps { stage: Stage; world: WorldData; audio: Audio; input: Input; hud: Hud; roads: RoadIndex; scenery: SceneryView; }
export interface PlayerSetup { id: string; style: Styling; spec?: PhysicsSpec; power?: number; }

interface Events { action: Action; reset: { auto: boolean }; hit: { strength: number }; }

/** What a race, a drift run or free roam adds to plain driving. */
export interface Mode {
  /** Every physics step, before forces. */
  step?(dt: number): void;
  frame?(dt: number): void;
  /** True while the player must not move. */
  holds?(): boolean;
  /** True when something else than the player steers the player's car. */
  hands?(): boolean;
  /** Where to put the car on reset. Null means nearest road. */
  resetPoint?(): { x: number; z: number; y: number; heading: number } | null;
  blips?(out: Blip[]): void;
  dispose?(): void;
}

const hit = makeHit();

/** The running simulation around the player, whatever the event. */
export class Drive extends Emitter<Events> {
  readonly physics: PhysicsWorld;
  readonly cam: ChaseCamera;
  readonly cinema: Cinema;
  /** A recording that plays instead of the simulation. */
  replay: Film | null = null;
  readonly fx: Fx;
  player: CarActor;
  readonly others: CarActor[] = [];
  readonly statics: Statics;
  readonly breakables: Breakables;
  readonly traffic: TrafficSystem;
  /** False while an event closes the roads. */
  roadsOpen = true;
  mode: Mode = {};
  paused = false;
  /** Camera and player hands-off, for menus and replays. */
  external = false;
  timeScale = 1;
  frameNo = 0;
  auto = true;
  steps = 0;
  lampsAuto = true;
  private acc = 0;
  private alpha = 1;
  private stuck = 0;
  private road = -2;
  private roadT = 0;
  private blips: Blip[] = [];
  private hitCool = 0;

  constructor(readonly d: DriveDeps, setup: PlayerSetup) {
    super();
    const { world, stage } = d;
    this.physics = new PhysicsWorld(world.drive);
    for (const b of world.roads.boxes) this.physics.addBox(b);
    for (const b of world.scenery.boxes) this.physics.addBox(b);
    this.statics = new Statics(this.physics, [...world.scenery.cylinders, ...solidPosts(world), ...signPosts(world.net)], []);
    this.breakables = new Breakables(d.scenery, world.drive, d.audio); stage.scene.add(this.breakables.group);
    this.fx = new Fx(stage.scene, stage.quality);
    this.traffic = new TrafficSystem(this, stage.quality.carDetail * 0.8);
    this.player = new CarActor(this.physics, stage.scene, { id: setup.id, style: setup.style, detail: 1, player: true, spec: setup.spec, power: setup.power });
    this.cam = new ChaseCamera(stage.camera, this.ground, this.clear); this.cinema = new Cinema(stage.camera, this.ground, this.clear);
  }

  /** Height of the ground, and free distance along a ray, for cameras. */
  readonly ground = (x: number, z: number, y: number) => { this.d.world.drive.query(x, z, y, hit); return hit.y; };
  readonly clear = (o: THREE.Vector3, v: THREE.Vector3, m: number) => this.physics.castRay(o.x, o.y, o.z, v.x, v.y, v.z, m);

  /** Swaps the player's car for another where it stands. */
  setPlayer(setup: PlayerSetup) {
    const old = this.player, p = old.pos.clone(), h = old.vehicle.heading;
    old.dispose();
    this.player = new CarActor(this.physics, this.d.stage.scene, { id: setup.id, style: setup.style, detail: 1, player: true, spec: setup.spec, power: setup.power });
    this.place(p.x, p.z, p.y, h);
  }

  /** Puts the player on a road, in the right-hand lane for the direction of travel. */
  placeOnRoad(road: Road, s: number, dir: 1 | -1 = 1, speed = 0) {
    const p = roadAt(road, s, newPos()), u = road.cls.lanes ? (road.cls.lanes > 1 ? p.hw * 0.25 : p.hw * 0.5) : 0, q = offsetPoint(p, u * dir);
    this.place(q[0], q[2], q[1], Math.atan2(-p.tx * dir, -p.tz * dir), speed);
  }
  place(x: number, z: number, y: number, heading: number, speed = 0) {
    this.player.vehicle.place(x, z, heading, y + 1.5, speed);
    this.player.sync(1, 0); this.statics.step(0, true);
    this.cam.cut();
    this.stuck = 0;
  }

  reset(auto = false) {
    const m = this.mode.resetPoint?.();
    if (m) this.place(m.x, m.z, m.y, m.heading);
    else {
      const v = this.player.vehicle, n = this.d.roads.nearest(v.pose.x, v.pose.z, 1600);
      if (n) { const p = roadAt(n.road, n.s, newPos()), h = v.heading, along = -Math.sin(h) * p.tx - Math.cos(h) * p.tz; this.placeOnRoad(n.road, n.s, along >= 0 ? 1 : -1); }
    }
    this.emit('reset', { auto });
  }

  private actions() {
    for (const a of this.d.input.takeActions()) {
      const p = this.player;
      if (this.paused || this.external) { this.emit('action', a); continue; }
      switch (a) {
        case 'camera': this.cam.next(); this.d.audio.ui('move'); break;
        case 'reset': this.reset(); break;
        case 'lights': p.lightsOn = !p.lightsOn; this.lampsAuto = false; break;
        case 'shiftUp': if (!this.auto) p.vehicle.drive.request(1); break;
        case 'shiftDown': if (!this.auto) p.vehicle.drive.request(-1); break;
        case 'horn': if (!p.hornStop && this.d.audio.ready) p.hornStop = this.d.audio.horn(p.def.id); break;
        default: break;
      }
      this.emit('action', a);
    }
    if (this.player.hornStop && !this.d.input.held('horn')) { this.player.hornStop(); this.player.hornStop = null; }
  }

  private simulate(dt: number) {
    const v = this.player.vehicle, held = this.mode.holds?.() ?? false;
    if (this.external) {
      // Nobody at the wheel behind a menu: roll to a stop and stay there.
      v.controls.throttle = v.controls.steer = 0; v.controls.brake = v.forwardSpeed > 1 ? 0.6 : 0; v.controls.handbrake = v.speed < 1.5 ? 1 : 0;
    } else if (!this.mode.hands?.()) this.d.input.controls(v.controls);
    if (held) { v.controls.handbrake = 1; v.controls.brake = 0; }
    v.drive.auto = this.auto;
    this.acc += dt * this.timeScale;
    let n = 0;
    while (this.acc >= DT && n < 10) { this.step(); this.acc -= DT; n++; }
    // A long hitch slows the game instead of making it explode.
    if (this.acc >= DT) this.acc = 0;
    this.steps = n;
    this.alpha = this.acc / DT;
  }

  /** One physics step with everything that belongs to it. */
  step() {
    this.mode.step?.(DT); if (this.roadsOpen) this.traffic.step(DT); this.statics.step(DT); this.physics.step();
    const ear = this.d.stage.camera.position;
    this.breakables.collide(this.player.vehicle, ear); for (const c of this.others) this.breakables.collide(c.vehicle, ear);
    this.breakables.step(DT); this.watch(DT);
  }

  private watch(dt: number) {
    const v = this.player.vehicle, p = v.pose;
    const bad = p.y < -0.9 || Math.abs(p.x) > 1880 || Math.abs(p.z) > 1880 || !Number.isFinite(p.y) || v.upY < 0.25 && v.speed < 2.5;
    this.stuck = bad ? this.stuck + dt : 0;
    if (this.stuck > (v.upY < 0.25 ? 1.8 : 0.9)) this.reset(true);
    if (v.impact && v.impact.strength > 2.5 && this.hitCool <= 0) { this.hitCool = 0.25; this.cam.kick(v.impact.strength * 0.09); this.d.input.vibrate(v.impact.strength / 12, 0.5, 160); this.emit('hit', { strength: v.impact.strength }); }
    this.hitCool -= dt;
  }

  /** One displayed frame. */
  frame(dt: number) {
    const { stage, input, hud, audio } = this.d, p = this.player;
    this.frameNo++;
    input.poll();
    this.actions();
    if (!this.paused) { if (this.replay) this.replay.play(dt * this.timeScale); else this.simulate(dt); }
    const live = this.paused ? 0 : dt * this.timeScale;
    // Only now: a physics step may have taken cars away.
    let cars = [p, ...this.others];
    for (const c of cars) c.sync(this.alpha, live);
    const s = p.subject();
    if (this.replay) this.cinema.update(live, s, this.ahead);
    else if (!this.external) {
      this.cam.lookBack = input.held('lookBack');
      this.cam.update(live, s, this.paused ? { x: 0, y: 0 } : input.drag, input.look);
    }
    input.drag.x = input.drag.y = input.drag.wheel = 0;
    // A car right in front of the lens would hide everything, so it dissolves.
    const eye = stage.camera.position;
    for (const c of this.others) { const k = 1 - smoothstep(0.35, 1.5, carDistance(eye.x, eye.y, eye.z, c.pos.x, c.pos.y, c.pos.z, c.heading, c.vehicle.spec.length, c.vehicle.spec.width)); c.visual.mats.fade.value = k; c.visual.node.visible = k < 0.98; }
    if (!this.paused && !this.replay) { this.mode.frame?.(live); cars = [p, ...this.others]; }

    const night = G.uNight.value;
    if (this.lampsAuto && !this.replay) p.lightsOn = night > 0.25 || stage.sky.weather === 'fog' || stage.sky.weather === 'rain' || this.inTunnel(p.pos);
    this.headlights(p);
    this.shadeAndGlow(cars);
    if (live > 0) {
      for (const c of cars) { const d = c.pos.distanceTo(stage.camera.position); c.effects(live, this.fx, c === p ? 1 : clamp01(1.2 - d / 90)); c.exhaustFlame(live, this.fx); }
      this.fx.update(live, stage);
    }
    const vel = p.vehicle.body.linvel();
    this.fx.rain.update(stage.camera.position, vel, G.uRain.value * this.open(stage.camera.position));
    stage.pipeline.lensRain = G.uRain.value * this.open(stage.camera.position) * (this.external ? 0 : 1);
    this.physics.ground.wetness = G.uWet.value;
    this.breakables.frame(stage.camera.position);
    this.d.scenery.update(stage.camera, this.physics.time);
    if (!this.paused) this.sounds(dt, cars);
    if (!this.replay) this.readouts(dt, s.heading, hud);
    const pipe = stage.pipeline, inside = this.cam.mode === 'cockpit' || this.cam.mode === 'hood';
    pipe.blur = this.external ? 0 : smoothstep(24, 95, p.vehicle.speed) * 0.85;
    pipe.nearKeep = inside ? 2.5 : 9.5;
    stage.render(this.paused ? 0 : dt, p.pos);
    void audio;
  }

  startReplay(f: Film) { this.replay = f; f.t = 0; f.play(0); this.external = true; this.cinema.cut(); }
  stopReplay() { this.replay?.stop(); this.replay = null; }
  private future = new Float32Array(32); private aheadPos = new THREE.Vector3();
  /** Where the filmed car will be in a moment. */
  private ahead = (dt: number) => { const f = this.replay!; f.at(f.cars.indexOf(this.player), f.t + dt, this.future); return this.aheadPos.set(this.future[0]!, this.future[1]!, this.future[2]!); };

  private inTunnel(p: THREE.Vector3) { return this.open(p) < 0.6; }
  private open(p: THREE.Vector3) {
    const a = G.uPortalPos.value[0]!, b = G.uPortalPos.value[1]!, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
    if (l < 1) return 1;
    const rx = p.x - a.x, rz = p.z - a.z, t = (rx * dx + rz * dz) / l, w = Math.abs((rx * dz - rz * dx) / l), y = lerp(a.y, b.y, clamp01(t / l));
    if (w > 40 || p.y > y + 8.4 || p.y < y - 4) return 1;
    return 1 - smoothstep(-1, 26, Math.min(t, l - t));
  }

  private headlights(p: CarActor) {
    const c = G.uHeadColor.value;
    if (!p.lightsOn) { c.setRGB(0, 0, 0); return; }
    const y = p.visual.geo.lampF[1], z = -p.visual.geo.nose;
    const f = new THREE.Vector3(0, -0.012, -1).applyQuaternion(p.quat).normalize();
    G.uHeadPos.value.set(0, y, z - 0.06); p.visual.body.localToWorld(G.uHeadPos.value);
    G.uHeadDir.value.copy(f);
    c.setRGB(1, 0.93, 0.82).multiplyScalar(32 * (1 + G.uWet.value * 0.9));
  }

  private shadeAndGlow(cars: CarActor[]) {
    const { shade, glows } = this.fx, cam = this.d.stage.camera, night = lerp(0.25, 1, G.uNight.value), t = new THREE.Vector3(), f = new THREE.Vector3(), q = new THREE.Vector3();
    shade.begin(); glows.begin();
    for (const c of cars) {
      const v = c.vehicle, d = c.pos.distanceTo(cam.position);
      if (d < 180) {
        this.physics.ground.query(c.pos.x, c.pos.z, c.pos.y + 0.6, hit);
        const lift = Math.max(0, c.pos.y - v.spec.cgHeight - hit.y - 0.08);
        shade.put(c.pos.x, hit.y, c.pos.z, hit.nx, hit.ny, hit.nz, v.heading, v.spec.width, v.spec.length, lift);
      }
      if (d > 700) continue;
      const L = c.visual.mats.lamps, g = c.visual.geo;
      f.set(0, 0, -1).applyQuaternion(c.quat); q.copy(cam.position).sub(c.pos).normalize();
      const front = clamp01(f.dot(q)), back = clamp01(-f.dot(q)), hide = c.player && this.cam.mode === 'cockpit';
      if (hide) continue;
      for (const s of [-1, 1]) {
        if (L[1]! > 0.5 && front > 0.05) { t.set(g.lampF[0] * s, g.lampF[1], g.lampF[2]); c.visual.body.localToWorld(t); glows.put(t.x, t.y, t.z, 1.5, 1, 0.92, 0.8, front ** 3 * 2.6 * night); }
        const r = L[3]! * 0.07 + L[4]! * 0.05;
        if (r > 0.05 && back > 0.05) { t.set(g.lampR[0] * s, g.lampR[1], g.lampR[2]); c.visual.body.localToWorld(t); glows.put(t.x, t.y, t.z, 0.95, 1, 0.09, 0.04, back ** 1.5 * r * 1.7 * night); }
      }
    }
    this.traffic.frame(cam, this.d.stage.quality.view, glows, shade);
    this.d.scenery.glows(glows, cam.position, this.physics.time);
    shade.end(); glows.end();
  }

  private sounds(dt: number, cars: CarActor[]) {
    const a = this.d.audio;
    if (!a.ready) return;
    const cam = this.d.stage.camera, r = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), rl = Math.hypot(r.x, r.z) || 1, pv = this.player.vehicle.body.linvel();
    const ear = { x: cam.position.x, y: cam.position.y, z: cam.position.z, rx: r.x / rl, rz: r.z / rl, vx: pv.x, vz: pv.z };
    const near = cars.slice(1).map((c) => ({ c, d: c.pos.distanceTo(cam.position) })).sort((x, y) => x.d - y.d);
    this.player.sound(a, dt, this.cam.mode === 'cockpit' && !this.external, 1);
    near.forEach(({ c, d }, i) => { if (i < 5 && d < 260) c.sound(a, dt, false, 0.8, ear); else if (c.voice) { c.voice.dispose(); c.voice = null; } });
    const open = this.open(cam.position), x = cam.position.x, z = cam.position.z, town = this.tone(x, z, -680, 240, 330) + 0.5 * this.tone(x, z, -990, 940, 300);
    a.setEcho(1 - open);
    a.setAmbience({ sea: open * smoothstep(420, 30, x - coastX(z)), wind: open * (0.25 + 0.75 * smoothstep(60, 200, cam.position.y) + 0.4 * smoothstep(560, 900, x)), birds: open * (1 - town) * smoothstep(760, 480, x), city: open * town, rain: G.uRain.value * open, night: G.uNight.value });
  }
  /** 1 at a place, fading to 0 at twice the radius. */
  private tone(x: number, z: number, cx: number, cz: number, r: number) { return smoothstep(r * 1.8, r * 0.8, Math.hypot(x - cx, z - cz)); }

  private readouts(dt: number, heading: number, hud: Hud) {
    const v = this.player.vehicle, d = v.drive;
    this.blips.length = 0;
    this.mode.blips?.(this.blips);
    for (const c of this.others) this.blips.push({ x: c.pos.x, z: c.pos.z, color: c.hazard ? '#8f9396' : '#e2412e', r: c.hazard ? 3 : 4 });
    hud.update(dt, { speed: Math.abs(v.forwardSpeed) < 0.3 ? 0 : v.speed, rpm: d.rpm, redline: v.spec.engine.redline, gear: d.gear, reversing: v.reversing || d.gear < 0, electric: !!v.spec.engine.electric, auto: this.auto, boost: d.boost, abs: v.absActive > 0.2, tc: v.tcActive > 0.2, load: d.load }, { x: this.player.pos.x, z: this.player.pos.z, heading, blips: this.blips }, this.frameNo);
    // Name the road when it changes and stays changed.
    const r = v.wheels[0]!.road;
    if (r >= 0 && r !== this.road) { this.roadT += dt; if (this.roadT > 0.7) { const first = this.road === -2; this.road = r; this.roadT = 0; const road = this.d.world.net.roads[r]!; if (!this.quietSigns) hud.sign(road.def.name, first ? clockText(this.d.stage.sky.time) : districtOf(this.player.pos.x, this.player.pos.z)); } } else this.roadT = 0;
  }
  quietSigns = false;

  dispose() {
    this.mode.dispose?.(); this.traffic.dispose();
    this.fx.dispose(); this.breakables.dispose(); this.breakables.group.removeFromParent();
    this.player.dispose();
    this.others.forEach((c) => c.dispose());
    this.physics.dispose();
  }
}

/** Poles and shelters that do not give way. */
function solidPosts(w: WorldData) { return w.scenery.props.filter((p) => PROP[p.kind]?.solid).map((p) => ({ x: p.x, y: p.y + 2, z: p.z, r: p.kind === 'shelter' ? 0.9 : 0.2, hy: 2.4 })); }

export function districtOf(x: number, z: number): string {
  if (x > -1000 && x < -360 && z > -30 && z < 520) return 'Port Merrow';
  if (x > -1230 && x < -740 && z > 660 && z < 1240) return 'Kettle Dock';
  if (x > 60 && x < 1050 && z > 960) return 'Merrow Ring';
  if (z < -520 && x > -900 && x < 900) return 'Harrow Hills';
  if (x > 560) return 'Ember Flats';
  if (x < -980) return 'Merrow Coast';
  return 'Dunmere Woods';
}
export { damp, clamp, wrapAngle };
