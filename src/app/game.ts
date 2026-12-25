import * as THREE from 'three';
import { carById, CARS, POWER_SCALE } from '../data/cars';
import type { EventDef } from '../data/events';
import { buildSpec, stockSetup } from '../data/setup';
import type { Weather } from '../data/weather';
import { settle, type Award } from '../game/awards';
import { testDriveNow, type Figures } from '../game/bench';
import { Drive, type DriveDeps } from '../game/drive';
import { FreeRoam } from '../game/freeroam';
import { loadGhost, saveGhost } from '../game/ghost';
import { Navigator } from '../game/navigate';
import type { Profile } from '../game/profile';
import { Session, type SessionResult } from '../game/session';
import type { Settings } from '../game/settings';
import { eventSites, type Site } from '../game/sites';
import { EventSigns } from '../render/eventsigns';

export interface Outcome { event: EventDef; result: SessionResult; award: Award; ghostSaved: boolean; }

/** The county with the player in it: free roam, events and the way between them. */
export class Game {
  readonly drive: Drive;
  readonly sites: Site[];
  session: Session | null = null;
  roam: FreeRoam | null = null;
  onOutcome: ((o: Outcome) => void) | null = null;
  private signs: EventSigns;
  private nav: Navigator;
  private figures = new Map<string, Figures>();
  /** Sky to come back to after an event. */
  private outside: { time: number; weather: Weather } | null = null;
  private entry: Site | null = null;

  constructor(readonly deps: DriveDeps, readonly profile: Profile, readonly settings: Settings, private atlas: THREE.Texture, private wanted: string | null) {
    this.drive = new Drive(deps, this.playerSetup());
    this.sites = eventSites(deps.world.net);
    this.signs = new EventSigns(deps.world.net, this.sites, deps.stage.quality.anisotropy); deps.stage.scene.add(this.signs.mesh);
    this.nav = new Navigator(deps.world.net, deps.roads);
    this.drive.placeOnRoad(deps.world.net.roads.find((r) => r.def.id === 'shoreline')!, 1300);
    this.enterRoam();
  }

  /** The current car with everything fitted to it. */
  playerSetup() {
    const id = this.wanted && CARS.some((c) => c.id === this.wanted) ? this.wanted : this.profile.data.car, def = carById(id);
    const s = this.profile.owns(id) ? this.profile.setup(id) : stockSetup(def);
    return { id, style: s.style, spec: buildSpec(def, s), power: POWER_SCALE[id] ?? 1, setup: s };
  }
  private figuresFor(p: ReturnType<Game['playerSetup']>) {
    const k = `${p.id}${JSON.stringify([p.setup.parts, p.setup.tune, p.setup.style])}`; let f = this.figures.get(k);
    if (!f) this.figures.set(k, (f = testDriveNow(p.spec, p.power)));
    return f;
  }
  swapCar() { if (this.session) return; this.drive.setPlayer(this.playerSetup()); this.wanted = null; }

  private setMode(m: Session | FreeRoam) { this.drive.stopReplay(); this.drive.mode.dispose?.(); this.drive.mode = m; }

  private enterRoam() {
    const d = this.drive; this.session = null;
    this.roam = new FreeRoam(d, this.sites, this.nav, this.profile, this.settings); this.setMode(this.roam);
    d.roadsOpen = true; d.traffic.fill(); this.signs.mesh.visible = true;
  }

  /** Puts the player on the grid. */
  start(e: EventDef) {
    const d = this.drive, sky = this.deps.stage.sky;
    this.outside ??= { time: sky.time, weather: sky.weather };
    this.entry = this.sites.find((q) => q.events.includes(e)) ?? null;
    // Everything of the previous mode goes first, so that the grid is empty.
    d.stopReplay(); d.mode.dispose?.(); d.mode = {}; this.session = null; this.roam = null;
    d.roadsOpen = false; d.traffic.clear(); this.signs.mesh.visible = false; d.breakables.restore();
    sky.time = e.time; sky.weather = e.weather; sky.wet = e.weather === 'rain' ? 1 : 0; sky.snap(); d.physics.ground.wetness = sky.wet;
    d.lampsAuto = true; d.external = false; d.paused = false;
    const p = this.playerSetup(), f = this.figuresFor(p);
    const s = new Session(d, e, { difficulty: this.settings.data.difficulty, rating: this.profile.rating(p.id), setup: p.setup, spec: p.spec, power: p.power, figures: f, ghost: e.mode === 'trial' ? loadGhost(e.id) : null, best: this.profile.data.best[e.id] ?? null, splits: this.profile.data.splits[e.id] ?? null, atlas: this.atlas, mph: this.settings.data.units === 'mph' });
    d.mode = s; this.session = s;
    const line = new Path2D(); for (let i = 0; i < s.route.n; i += 2) line.lineTo(s.route.x[i]!, s.route.z[i]!); if (s.route.loop) line.closePath();
    this.deps.hud.setRoute(line);
    s.onFinish = (r) => {
      const a = settle(this.profile, e, r.place, r.value, this.settings.data.difficulty);
      const saved = !!r.ghost && a.record && saveGhost(e.id, r.ghost);
      if (a.record && r.splits.length) { this.profile.data.splits[e.id] = r.splits.map((q) => Math.round(q.time * 1000) / 1000); this.profile.save(); }
      this.onOutcome?.({ event: e, result: r, award: a, ghostSaved: saved });
    };
    this.view();
  }

  /** Back to free roam at the place where the event began. */
  leave() {
    const d = this.drive, sky = this.deps.stage.sky, q = this.entry;
    d.stopReplay(); d.mode.dispose?.(); d.mode = {}; d.external = false; d.paused = false; d.breakables.restore();
    if (this.outside) { sky.time = this.outside.time; sky.weather = this.outside.weather; sky.wet = 0; sky.snap(); this.outside = null; }
    this.deps.hud.setRoute(null);
    if (q) d.placeOnRoad(this.deps.world.net.roads[q.road]!, q.s, q.dir);
    this.enterRoam(); this.view();
  }

  /** Moves the player to an event's start. */
  travel(q: Site) { this.drive.placeOnRoad(this.deps.world.net.roads[q.road]!, q.s, q.dir); this.drive.traffic.fill(); this.view(); }

  private view() { this.drive.cam.cut(); }
}
