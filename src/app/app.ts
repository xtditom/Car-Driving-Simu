import { Audio } from '../audio/audio';
import { Music } from '../audio/music';
import { eventById, type EventDef } from '../data/events';
import { QUALITY, type Quality, type QualityName } from '../data/quality';
import { Input, keyName, type Action } from '../game/input';
import { Profile } from '../game/profile';
import { RoadIndex } from '../game/roadindex';
import { Settings } from '../game/settings';
import { initPhysics } from '../physics/world';
import { SceneryView } from '../render/sceneryview';
import { Showroom, wallSign } from '../render/showroom';
import { signAtlas } from '../render/signatlas';
import { Stage } from '../render/stage';
import { TextureLab } from '../render/texturelab';
import { WorldView } from '../render/worldview';
import { h } from '../ui/dom';
import { Hud } from '../ui/hud';
import { Loader, wordmark } from '../ui/loader';
import { drawCounty, MiniMap } from '../ui/mapdraw';
import { moveFocus } from '../ui/nav';
import { Garage } from '../ui/screens/garage';
import { Home } from '../ui/screens/home';
import { CountyMap } from '../ui/screens/map';
import { Pause } from '../ui/screens/pause';
import { Photo } from '../ui/screens/photo';
import { Results } from '../ui/screens/results';
import type { Screen } from '../ui/screens/screen';
import { SettingsScreen } from '../ui/screens/settings';
import { Touch } from '../ui/touch';
import { uiSound } from '../ui/widgets';
import { buildWorld, type WorldData } from '../world';
import { applySettings, driverAids, qualityFrom, type Targets } from './apply';
import { guessQuality, isTouch, webgl2 } from './device';
import { CarVisual } from '../carmodel/car';
import { Game, type Outcome } from './game';
import { Governor } from './governor';
import { savePicture } from './picture';

const breathe = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** Boots the game, runs the loop and decides which screen is up. */
export class App {
  stage!: Stage;
  world!: WorldData;
  view!: WorldView;
  scenery!: SceneryView;
  game!: Game;
  hud!: Hud;
  input!: Input;
  touch!: Touch;
  governor!: Governor;
  readonly audio = new Audio();
  readonly music = new Music(this.audio);
  readonly ui = document.getElementById('ui')!;
  readonly canvas = document.getElementById('view') as HTMLCanvasElement;
  readonly profile = new Profile();
  readonly settings = new Settings();
  state: 'home' | 'drive' | 'menu' = 'home';
  screen: Screen | null = null;
  private targets!: Targets;
  private last = 0;
  private room: Showroom | null = null;
  private orbitT = 0.6;
  private base!: HTMLCanvasElement;
  private loaded: QualityName = 'medium';
  private outcome: { o: Outcome; wait: number } | null = null;
  private veil = h('div.veil');
  private flash = h('div.flash');
  private teachT = 0;
  /** Never seen. Keeps the shaders of rivals and wrecks alive. */
  private spare = new CarVisual('pip', 0.4);

  get drive() { return this.game.drive; }

  async boot(params: URLSearchParams) {
    const load = new Loader();
    const gl = webgl2();
    if (!gl) { load.fail('This browser cannot show 3D graphics.', 'Merrow Run needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on.'); return; }
    const wanted = params.get('q'), guess = (wanted && wanted in QUALITY ? wanted : guessQuality(gl)) as QualityName;
    if (wanted) this.settings.data.quality = 'auto';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const quality: Quality = qualityFrom(this.settings, guess); this.loaded = quality.name;
    load.set(0.04, 'Starting the engine room'); await breathe();
    await initPhysics();
    this.stage = new Stage(this.canvas, quality);
    load.set(0.12, 'Mixing asphalt'); await breathe();
    const lab = new TextureLab(this.stage.renderer, quality.texture, quality.anisotropy);
    const ground = lab.ground(); await breathe();
    const walls = lab.walls();
    load.set(0.25, 'Raising the hills'); await breathe();
    const it = buildWorld();
    let t = performance.now();
    for (;;) {
      const r = it.next();
      if (r.done) { this.world = r.value; break; }
      if (performance.now() - t > 40) { load.set(0.25 + r.value * 0.45, r.value > 0.6 ? 'Laying the roads' : undefined); await breathe(); t = performance.now(); }
    }
    this.view = new WorldView(this.world, { ground, walls }, quality);
    this.stage.scene.add(this.view.group);
    load.set(0.74, 'Planting trees'); await breathe();
    const atlas = await signAtlas(quality.anisotropy, quality.texture < 512 ? 0.5 : 1);
    this.scenery = new SceneryView(this.world, this.view.textures, atlas, this.stage.renderer, quality);
    this.stage.scene.add(this.scenery.group);
    load.set(0.8, 'Printing the map'); await breathe();
    this.base = drawCounty(this.world, 1600);
    this.hud = new Hud(new MiniMap(this.base));
    this.input = new Input(this.canvas); this.touch = new Touch(this.input); this.governor = new Governor(this.stage);
    this.ui.prepend(this.hud.root, this.touch.el, this.flash); this.ui.append(this.hud.perf, this.veil, h('div.turn', h('div', wordmark(), h('p', 'Turn your phone sideways to drive.'))));
    load.set(0.86, 'Rolling the car out'); await breathe();
    this.stage.sky.time = 17.1; this.stage.sky.weather = this.settings.data.weather === 'changing' ? 'clear' : this.settings.data.weather; this.stage.sky.snap();
    this.game = new Game({ stage: this.stage, world: this.world, audio: this.audio, input: this.input, hud: this.hud, roads: new RoadIndex(this.world.net), scenery: this.scenery }, this.profile, this.settings, atlas, params.get('car'));
    this.targets = { stage: this.stage, drive: this.drive, audio: this.audio, input: this.input, hud: this.hud, touch: this.touch, governor: this.governor, quality, guess };
    applySettings(this.settings, this.targets, 'all'); this.drive.traffic.fill();
    this.view.update(this.drive.player.pos.x, this.drive.player.pos.z, 1e9);
    this.scenery.update(this.stage.camera, 0, true);
    load.set(0.94, 'Warming the tyres'); await breathe();
    // One of the other cars goes through the compiler too, so that the first crash in traffic does not stutter.
    this.stage.scene.add(this.spare.node); this.stage.renderer.compile(this.stage.scene, this.stage.camera); this.spare.node.removeFromParent();
    this.listen();
    this.home();
    this.tick(1 / 60); this.tick(1 / 60);
    load.set(1); load.done();
    if (!params.has('manual')) { this.last = performance.now(); requestAnimationFrame(this.loop); }
  }

  private listen() {
    addEventListener('resize', () => this.stage.resize());
    uiSound.play = (k) => this.audio.ui(k);
    this.settings.on('change', (k) => applySettings(this.settings, this.targets, k));
    this.drive.on('action', (a) => this.act(a));
    this.game.onOutcome = (o) => { this.outcome = { o, wait: 3.1 }; };
    this.hud.onPrompt = () => this.act('interact');
    this.input.onGesture = () => this.audio.start();
    this.input.onDevice = () => this.dress();
    addEventListener('keydown', (e) => {
      if (e.code === 'F3') { e.preventDefault(); this.governor.toggle(this.hud); return; }
      if (!this.screen || this.input.capture) return;
      const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, 'up' | 'down' | 'left' | 'right'>)[e.code], t = e.target;
      if (!dir || this.screen instanceof Photo || (t instanceof HTMLInputElement && (t.type !== 'range' || dir === 'left' || dir === 'right'))) return;
      e.preventDefault(); if (moveFocus(this.screen.el, dir)) this.audio.ui('move');
    });
    document.addEventListener('visibilitychange', () => { this.audio.sleep(document.hidden); if (document.hidden && this.state === 'drive' && !this.screen) this.pause(); });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.halt('The graphics driver restarted.'); });
    this.dress();
  }

  /** Shows the controls that fit the device in use. */
  private dress() {
    const touch = this.input.device === 'touch' || (isTouch() && this.input.device === 'keys' && matchMedia('(pointer: coarse)').matches);
    document.body.classList.toggle('touching', touch); this.touch.show(touch && this.state === 'drive' && !this.screen);
  }

  // Screens --------------------------------------------------------------

  private put(s: Screen | null) {
    this.screen?.leave?.(); const old = this.screen?.el; this.screen = s;
    if (old) { old.classList.add('gone'); old.inert = true; setTimeout(() => old.remove(), 170); }
    if (s) { this.ui.append(s.el); this.input.driving = false; (s.el.querySelector<HTMLElement>('[data-first]') ?? s.el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }); }
    this.dress();
  }
  /** A menu over the stopped game. */
  private open(s: Screen) { this.state = 'menu'; this.drive.paused = true; this.audio.setPaused(true); this.hud.show(false); this.put(s); }

  /** Goes dark, changes something big, comes back. */
  private cover(fn: () => void) {
    this.veil.classList.add('on');
    setTimeout(() => { fn(); this.view.update(this.drive.player.pos.x, this.drive.player.pos.z, 1e9); this.scenery.update(this.stage.camera, this.drive.physics.time, true); requestAnimationFrame(() => setTimeout(() => this.veil.classList.remove('on'), 60)); }, 190);
  }

  home() {
    this.state = 'home'; this.drive.paused = false; this.drive.external = true; this.hud.show(false); this.audio.setPaused(false); this.music.play('menu'); this.outcome = null;
    this.put(new Home({ profile: this.profile, drive: () => this.play(), events: () => this.map(() => this.home()), garage: () => this.garage(() => this.home()), settings: () => this.options(() => this.home()) }));
  }

  play() {
    this.audio.start(); this.state = 'drive'; this.put(null); this.input.clear();
    (document.activeElement as HTMLElement | null)?.blur();
    this.drive.paused = false; if (this.drive.external) { this.drive.external = false; this.drive.cam.cut(); }
    document.body.classList.toggle('racing', !!this.game.session);
    this.audio.setPaused(false); this.music.play(this.game.session ? 'race' : 'off'); this.hud.show(true); this.input.driving = true;
    if (document.body.classList.contains('touching') && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => undefined);
    if (!this.profile.data.seen.includes('drive')) { this.teach(); this.profile.data.seen.push('drive'); this.profile.save(); }
  }

  private teach() {
    const b = this.input.bindings, k = (a: Action) => h('span.key', keyName(b[a][0] ?? '')); this.teachT = 11;
    if (this.input.device === 'pad') this.hud.teach(['Right trigger drives, left trigger brakes. A is the handbrake.']);
    else if (document.body.classList.contains('touching')) this.hud.teach(['Arrows steer, Go and Brake are on the right. The round button is the handbrake.']);
    else this.hud.teach([h('span', k('throttle'), k('left'), k('brake'), k('right'), 'drive'), h('span', k('handbrake'), 'handbrake'), h('span', k('camera'), 'camera'), h('span', k('map'), 'map and events')]);
  }

  pause() {
    if (this.drive.replay) return;
    this.open(new Pause({
      event: this.game.session?.e ?? null, resume: () => this.play(), reset: () => { this.play(); this.drive.reset(); },
      restart: () => this.begin(this.game.session!.e), leave: () => this.cover(() => { this.outcome = null; this.game.leave(); this.play(); }),
      map: () => this.map(() => this.pause()), garage: () => this.garage(() => this.pause()), photo: () => this.photo(() => this.pause()), settings: () => this.options(() => this.pause()), home: () => this.cover(() => this.home()),
    }));
  }

  private begin(e: EventDef) { this.cover(() => { this.outcome = null; this.game.start(e); this.play(); }); }

  map(back: () => void, open?: EventDef) {
    const roaming = !!this.game.roam && this.state !== 'home', p = this.drive.player;
    this.open(new CountyMap({
      world: this.world, base: this.base, sites: this.game.sites, profile: this.profile, settings: this.settings, me: roaming || this.game.roam ? { x: p.pos.x, z: p.pos.z, heading: p.vehicle.heading } : null, course: this.game.roam?.course ?? null,
      start: (e) => this.begin(e), travel: (s) => this.cover(() => { this.game.travel(s); this.play(); }), setCourse: (c) => { this.game.roam?.setCourse(c); if (c && c.name !== 'your mark') { this.play(); this.hud.toast(`Follow the yellow line to ${c.name}`, 3.4); } },
      garage: () => this.garage(back), done: back,
    }, open));
  }

  garage(back: () => void) {
    this.room ??= new Showroom(this.stage, this.stage.quality, wallSign());
    const was = JSON.stringify(this.game.playerSetup());
    const leave = (then: () => void) => () => { if (JSON.stringify(this.game.playerSetup()) !== was) this.swap(); then(); };
    this.open(new Garage({ room: this.room, profile: this.profile, settings: this.settings, input: this.input, done: leave(back), drive: leave(() => this.play()) })); this.music.play('menu');
  }
  private swap() { this.game.swapCar(); driverAids(this.settings, this.drive); }

  options(back: () => void) {
    const sky = this.stage.sky;
    this.open(new SettingsScreen({ settings: this.settings, profile: this.profile, input: this.input, touch: isTouch(), now: () => ({ active: this.targets.quality.name, loaded: this.loaded }), clock: { get: () => sky.time, set: (t) => { sky.time = t; } }, done: back, wiped: () => { if (!this.game.session) this.swap(); } }));
  }

  photo(back: () => void) {
    this.open(new Photo({ drive: this.drive, stage: this.stage, input: this.input, shoot: () => savePicture(this.stage, this.drive.player.pos), done: () => { this.drive.cam.cut(); back(); } })); this.drive.external = true;
  }

  private results(o: Outcome) {
    const s = this.game.session!; this.state = 'menu'; this.hud.show(false); this.drive.startReplay(s.film); this.music.play('menu');
    let watching = false;
    const bar = h('div.replay-bar', h('span', 'Replay'), h('button.btn.quiet', { onclick: () => this.drive.cinema.cut() }, 'Next camera'), h('button.btn.quiet', { onclick: () => watch(false) }, 'Back to results')), watch = (on: boolean) => { watching = on; r.el.classList.toggle('watching', on); (on ? bar : r.el).querySelector<HTMLElement>(on ? 'button' : '[data-first]')?.focus(); };
    const go = (fn: () => void) => this.cover(() => { this.drive.external = false; fn(); });
    const r = new Results({ out: o, profile: this.profile, settings: this.settings, tick: () => this.audio.ui('move'), watch: () => { uiSound.play('ok'); watch(true); }, again: () => { uiSound.play('ok'); go(() => { this.game.start(o.event); this.play(); }); }, next: () => { uiSound.play('ok'); if (watching) { watch(false); return; } go(() => { this.game.leave(); this.play(); }); } });
    r.el.append(bar); this.put(r); this.audio.chime(o.award.medal > 0);
  }

  /** Key presses that the car does not use. */
  private act(a: Action) {
    if (this.screen) {
      if (a === 'pause') this.screen.back(); else if (a === 'camera' && this.drive.replay) this.drive.cinema.cut();
      return;
    }
    if (a === 'pause') this.pause();
    else if (a === 'camera') this.settings.set('camera', this.drive.cam.mode);
    else if (a === 'photo' && this.game.session?.state !== 'done') this.photo(() => this.play());
    else if (a === 'map') { if (this.game.roam) this.map(() => this.play()); else this.hud.toast('No map during an event. Pause to leave it.'); }
    else if (a === 'interact' && this.game.roam?.near) { this.audio.ui('ok'); this.map(() => this.play(), this.game.roam.near.events[0]); }
  }

  /** Test hook: starts an event by name. */
  startEvent(id: string) { const e = eventById(id); if (e) { this.game.start(e); this.play(); } }

  // Loop -----------------------------------------------------------------

  /** Something is beyond repair. Progress is already saved, so a reload is a fair offer. */
  private halt(why: string) {
    this.state = 'menu'; this.drive.paused = true; this.halted = true; this.input.driving = false; this.audio.setPaused(true);
    this.put({ el: h('div.title', wordmark(), h('p', why), h('button.btn', { onclick: () => location.reload() }, 'Reload the game')), back() {} });
  }
  private halted = false;
  /** Frames in a row that ended in an error. */
  private fails = 0;

  private loop = (now: number) => {
    requestAnimationFrame(this.loop);
    if (document.hidden) { this.last = now; return; }
    const real = (now - this.last) / 1000, dt = Math.min(0.1, real);
    this.last = now;
    if (this.halted) return;
    const t = performance.now();
    try { this.tick(dt); this.fails = 0; } catch (e) {
      if (this.fails++ < 3) console.error(e);
      if (this.fails > 30) this.halt('The game ran into an error it cannot get past.');
      return;
    }
    this.governor.frame(real, (performance.now() - t) / 1000, this.hud);
  };

  /** Gamepad presses while a menu has the focus. */
  private navigate() {
    for (const n of this.input.takeNav()) {
      const s = this.screen; if (!s) continue;
      if (n === 'ok') (document.activeElement as HTMLElement | null)?.click(); else if (n === 'back') s.back(); else if (moveFocus(s.el, n)) this.audio.ui('move');
    }
  }

  tick(dt: number) {
    this.navigate(); this.music.tick();
    const s = this.screen;
    if (s?.frame) {
      this.input.poll();
      for (const a of this.input.takeActions()) if (a === 'pause') { s.back(); break; }
      if (this.screen === s) s.frame(dt);
      return;
    }
    if (this.state === 'home') {
      // Slow walk around the parked car.
      this.orbitT += dt * 0.12;
      const c = this.stage.camera, p = this.drive.player.pos, a = this.drive.player.vehicle.heading + this.orbitT + 2.3, r = 6.6;
      c.fov = 42; c.near = 0.2; c.position.set(p.x + Math.sin(a) * r, p.y + 0.65 + 0.25 * Math.sin(this.orbitT * 0.7), p.z + Math.cos(a) * r); c.lookAt(p.x, p.y + 0.12, p.z);
      c.updateProjectionMatrix();
    }
    if (s instanceof Photo) s.move(dt);
    if (s instanceof Results) s.step(dt);
    this.drive.frame(dt);
    this.view.update(this.stage.camera.position.x, this.stage.camera.position.z, 2);
    const f = this.game.session?.flashLevel ?? 0; if (f > 0 || this.flash.style.opacity !== '0') this.flash.style.opacity = String(f * f);
    if (this.teachT > 0 && !this.screen && (this.teachT -= dt) <= 0) this.hud.teach(null);
    if (this.outcome && !this.drive.paused && (this.outcome.wait -= dt) <= 0) { const o = this.outcome.o; this.outcome = null; this.results(o); }
  }
}
