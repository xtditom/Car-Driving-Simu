import { Audio } from '../audio/audio';
import { carById, CARS, POWER_SCALE } from '../data/cars';
import { QUALITY, type QualityName } from '../data/quality';
import { buildSpec, stockSetup } from '../data/setup';
import { Drive } from '../game/drive';
import { Input, keyName } from '../game/input';
import { Profile } from '../game/profile';
import { Settings } from '../game/settings';
import { RoadIndex } from '../game/roadindex';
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
import type { Screen } from '../ui/screens/screen';
import { uiSound } from '../ui/widgets';
import { buildWorld, type WorldData } from '../world';
import { guessQuality, webgl2 } from './device';

const breathe = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export class App {
  stage!: Stage;
  world!: WorldData;
  view!: WorldView;
  scenery!: SceneryView;
  drive!: Drive;
  hud!: Hud;
  input!: Input;
  readonly audio = new Audio();
  readonly ui = document.getElementById('ui')!;
  readonly canvas = document.getElementById('view') as HTMLCanvasElement;
  readonly profile = new Profile();
  readonly settings = new Settings();
  state: 'title' | 'drive' | 'menu' = 'title';
  /** Test hook: the loop only runs when told to. */
  manual = false;
  private last = 0;
  private screen: HTMLElement | null = null;
  private menu: Screen | null = null;
  private room: Showroom | null = null;
  private orbitT = 0.6;

  async boot(params: URLSearchParams) {
    const load = new Loader(this.ui);
    const gl = webgl2();
    if (!gl) { load.fail('This browser cannot show 3D graphics.', 'Merrow Run needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on.'); return; }
    const wanted = params.get('q');
    const quality = QUALITY[(wanted && wanted in QUALITY ? wanted : guessQuality(gl)) as QualityName];
    gl.getExtension('WEBGL_lose_context')?.loseContext();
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
    this.scenery = new SceneryView(this.world, this.view.textures, await signAtlas(quality.anisotropy, quality.texture < 512 ? 0.5 : 1), this.stage.renderer, quality);
    this.stage.scene.add(this.scenery.group);
    load.set(0.8, 'Printing the map'); await breathe();
    this.hud = new Hud(new MiniMap(drawCounty(this.world, 1600)));
    this.ui.prepend(this.hud.root);
    this.input = new Input(this.canvas);
    this.input.onGesture = () => this.audio.start();
    load.set(0.86, 'Rolling the car out'); await breathe();
    this.newDrive();
    this.stage.sky.time = 17.1; this.stage.sky.weather = 'clear'; this.stage.sky.snap();
    this.view.update(this.drive.player.pos.x, this.drive.player.pos.z, 1e9);
    this.scenery.update(this.stage.camera, 0, true);
    load.set(0.94, 'Warming the tyres'); await breathe();
    this.stage.renderer.compile(this.stage.scene, this.stage.camera);
    this.title();
    this.tick(1 / 60); this.tick(1 / 60);
    load.set(1); load.done();
    this.listen();
    if (!params.has('manual')) { this.last = performance.now(); requestAnimationFrame(this.loop); }
  }

  /** The current car with everything fitted to it. */
  private playerSetup() {
    const want = new URLSearchParams(location.search).get('car'), id = want && CARS.some((c) => c.id === want) ? want : this.profile.data.car, def = carById(id);
    const s = this.profile.owns(id) ? this.profile.setup(id) : stockSetup(def);
    return { id, style: s.style, spec: buildSpec(def, s), power: POWER_SCALE[id] ?? 1 };
  }

  private newDrive() {
    this.drive = new Drive({ stage: this.stage, world: this.world, audio: this.audio, input: this.input, hud: this.hud, roads: new RoadIndex(this.world.net), scenery: this.scenery }, this.playerSetup());
    const road = this.world.net.roads.find((r) => r.def.id === 'shoreline')!;
    this.drive.placeOnRoad(road, 1300);
    this.drive.on('action', (a) => { if (a === 'pause') { if (this.menu) this.menu.back(); else if (this.state === 'drive') this.pause(!this.drive.paused); } });
  }

  private listen() {
    addEventListener('resize', () => this.stage.resize());
    uiSound.play = (k) => this.audio.ui(k);
    addEventListener('keydown', (e) => {
      if (this.state === 'drive' && !this.drive.paused) return;
      const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, 'up' | 'down' | 'left' | 'right'>)[e.code], t = e.target;
      if (!dir || (t instanceof HTMLInputElement && (t.type !== 'range' || dir === 'left' || dir === 'right'))) return;
      e.preventDefault(); if (moveFocus(this.ui, dir)) this.audio.ui('move');
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'drive') this.pause(true); });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.show(h('div.title', wordmark(), h('p', 'The graphics driver restarted.'), h('button.btn', { onclick: () => location.reload() }, 'Reload the game'))); });
  }

  /** Opens a menu that takes over the window. */
  private open(m: Screen) { this.menu?.leave?.(); this.state = 'menu'; this.input.driving = false; this.menu = m; this.show(m.el); }

  garage(back: () => void) {
    this.audio.setPaused(true);
    this.room ??= new Showroom(this.stage, this.stage.quality, wallSign());
    const was = JSON.stringify(this.playerSetup());
    const leave = (then: () => void) => () => { this.menu = null; this.audio.setPaused(false); if (JSON.stringify(this.playerSetup()) !== was) this.drive.setPlayer(this.playerSetup()); then(); };
    this.open(new Garage({ room: this.room, profile: this.profile, settings: this.settings, input: this.input, done: leave(back), drive: leave(() => this.play()) }));
  }

  private show(el: HTMLElement | null) { this.screen?.remove(); this.screen = el; if (el) { this.ui.append(el); (el.querySelector<HTMLElement>('[data-first]') ?? el.querySelector<HTMLElement>('.btn'))?.focus(); } }

  private controlsList() {
    const b = this.input.bindings, row = (l: string, ...k: string[]) => h('li', ...k.map((x) => h('span.key', keyName(x))), l);
    return h('ul.keys', row('Accelerate', b.throttle[0]!), row('Brake, reverse', b.brake[0]!), row('Steer', b.left[0]!, b.right[0]!), row('Handbrake', b.handbrake[0]!), row('Camera', b.camera[0]!), row('Reset car', b.reset[0]!), row('Lights', b.lights[0]!), row('Pause', b.pause[0]!));
  }

  title() {
    this.state = 'title';
    this.drive.external = true; this.hud.show(false); this.input.driving = false;
    this.show(h('div.title', wordmark(), h('div.row', h('button.btn.go', { onclick: () => this.play() }, 'Drive'), h('button.btn.quiet', { onclick: () => { this.audio.start(); this.audio.ui('ok'); this.garage(() => this.title()); } }, 'Garage')), this.controlsList()));
    (this.screen!.querySelector('.go') as HTMLElement).focus();
  }

  play() {
    this.audio.start(); this.audio.ui('ok');
    this.state = 'drive'; this.show(null); this.input.clear();
    (document.activeElement as HTMLElement | null)?.blur();
    this.drive.external = false; this.drive.cam.cut(); this.hud.show(true); this.input.driving = true;
  }

  pause(on: boolean) {
    if (on === this.drive.paused) return;
    this.drive.paused = on; this.input.driving = !on; this.audio.setPaused(on);
    this.show(on ? h('div.title', h('h1', 'Paused'), h('button.btn', { onclick: () => this.pause(false) }, 'Resume'), h('button.btn.quiet', { onclick: () => { this.pause(false); this.drive.reset(); } }, 'Reset car'), h('button.btn.quiet', { onclick: () => { this.pause(false); this.title(); } }, 'Back to title'), this.controlsList()) : null);
  }

  private loop = (now: number) => {
    requestAnimationFrame(this.loop);
    if (document.hidden) { this.last = now; return; }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.tick(dt);
  };

  /** Gamepad presses while a menu has the focus. */
  private navigate() {
    for (const n of this.input.takeNav()) {
      if (this.state === 'drive' && !this.drive.paused) continue;
      if (n === 'ok') (document.activeElement as HTMLElement | null)?.click(); else if (n === 'back') { if (this.menu) this.menu.back(); else if (this.drive.paused) this.pause(false); } else if (moveFocus(this.ui, n)) this.audio.ui('move');
    }
  }

  tick(dt: number) {
    this.navigate();
    if (this.menu?.frame) {
      this.input.poll();
      for (const a of this.input.takeActions()) if (a === 'pause') { this.menu.back(); break; }
      this.menu?.frame?.(dt);
      return;
    }
    if (this.state === 'title') {
      // Slow walk around the parked car.
      this.orbitT += dt * 0.12;
      const c = this.stage.camera, p = this.drive.player.pos, a = this.drive.player.vehicle.heading + this.orbitT + 2.3, r = 6.6;
      c.fov = 42; c.position.set(p.x + Math.sin(a) * r, p.y + 0.65 + 0.25 * Math.sin(this.orbitT * 0.7), p.z + Math.cos(a) * r); c.lookAt(p.x, p.y + 0.12, p.z);
      c.updateProjectionMatrix();
    }
    this.drive.frame(dt);
    this.view.update(this.stage.camera.position.x, this.stage.camera.position.z, 2);
  }
}
