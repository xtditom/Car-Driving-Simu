import type { Drive } from '../../game/drive';
import { keyName, type Input } from '../../game/input';
import type { Stage } from '../../render/stage';
import { PhotoCam } from '../../view/photocam';
import { h } from '../dom';
import { choices, slider, uiSound } from '../widgets';
import type { Screen } from './screen';

interface Look { sat: number; contrast: number; tint: [number, number, number]; shadow: [number, number, number]; }
const LOOKS: Record<string, Look | null> = {
  Natural: null, Warm: { sat: 1.1, contrast: 0.24, tint: [1.08, 1, 0.88], shadow: [1.02, 0.98, 0.98] }, Cold: { sat: 0.94, contrast: 0.26, tint: [0.93, 1, 1.09], shadow: [0.9, 1, 1.12] },
  Faded: { sat: 0.72, contrast: 0.02, tint: [1.03, 1, 0.95], shadow: [1.1, 1.04, 1.06] }, Punch: { sat: 1.3, contrast: 0.42, tint: [1.02, 1, 0.98], shadow: [0.95, 0.99, 1.06] }, Mono: { sat: 0, contrast: 0.4, tint: [1.01, 1, 0.98], shadow: [1, 1, 1.02] },
};
export interface PhotoDeps { drive: Drive; stage: Stage; input: Input; /** Draws one large picture and hands over the file. */ shoot(): Promise<boolean>; done(): void; }

export class Photo implements Screen {
  readonly el: HTMLElement;
  private cam: PhotoCam;
  private saved;
  private lens = 0;
  private msg = h('p.hint');
  private strip: HTMLElement;

  constructor(private d: PhotoDeps) {
    const s = d.stage, g = s.pipeline.grade;
    this.saved = { grade: { ...g, tint: g.tint.clone(), shadow: g.shadow.clone() }, time: s.sky.time, bright: s.brightness };
    this.cam = new PhotoCam(s.camera, d.drive.ground, d.drive.clear); this.cam.begin(d.drive.player.pos);
    const b = d.input.bindings, k = (a: 'throttle' | 'left' | 'brake' | 'right' | 'shiftUp' | 'shiftDown') => keyName(b[a][0] ?? '–');
    this.msg.textContent = d.input.device === 'touch' ? 'Drag to look around, pinch to move in.' : d.input.device === 'pad' ? 'Right stick looks around, left stick and triggers move, bumpers lower and raise.' : `Drag to look around, scroll to move in. ${k('throttle')} ${k('left')} ${k('brake')} ${k('right')} move the camera, ${k('shiftUp')} raises it and ${k('shiftDown')} lowers it.`;
    this.strip = h('div.photo-strip',
      slider('Lens', { min: 12, max: 75, value: Math.round(this.cam.fov), text: (v) => `${Math.round(18 / Math.tan((v * Math.PI) / 360) / 1.5)} mm` }, (v) => { this.cam.fov = v; }),
      slider('Blur', { min: 0, max: 100, step: 5, value: 0, text: (v) => (v ? `${v}%` : 'Off') }, (v) => { this.lens = v / 100; }),
      slider('Tilt', { min: -30, max: 30, value: 0, text: (v) => `${v}°` }, (v) => { this.cam.roll = v; }),
      slider('Time', { min: 0, max: 23.75, step: 0.25, value: Math.round(s.sky.time * 4) / 4, text: (v) => `${String(Math.floor(v)).padStart(2, '0')}:${String((v % 1) * 60).padStart(2, '0')}` }, (v) => { s.sky.time = v; }),
      slider('Light', { min: 50, max: 170, step: 5, value: 100, text: (v) => `${v}%` }, (v) => { s.brightness = this.saved.bright * (v / 100); }),
      choices(Object.keys(LOOKS).map((k) => ({ id: k, name: k })), 'Natural', (k) => this.look(k), { cols: 6 }));
    this.el = h('div.deck.photo', h('header', h('button.btn.quiet.back', { onclick: () => this.back() }, 'Back'), h('button.btn', { 'data-first': '', onclick: () => void this.shoot() }, 'Save picture'), h('button.btn.quiet', { onclick: () => { uiSound.play('ok'); this.el.classList.toggle('bare'); } }, 'Hide controls')), this.strip, this.msg);
  }
  private look(k: string) {
    const g = this.d.stage.pipeline.grade, l = LOOKS[k] ?? null, o = this.saved.grade;
    g.sat = l?.sat ?? o.sat; g.contrast = l?.contrast ?? o.contrast; if (l) { g.tint.setRGB(...l.tint); g.shadow.setRGB(...l.shadow); } else { g.tint.copy(o.tint); g.shadow.copy(o.shadow); }
  }
  private async shoot() { uiSound.play('ok'); this.msg.textContent = (await this.d.shoot()) ? 'Saved to your downloads.' : 'This browser would not make a picture file.'; }

  /** The world still draws; this only moves the camera and the lens. */
  move(dt: number) {
    const i = this.d.input, c = { steer: 0, throttle: 0, brake: 0, handbrake: 0 }; i.controls(c);
    this.cam.update(dt, i.drag, i.look, { x: c.steer, y: c.throttle - c.brake, up: (i.held('shiftUp') ? 1 : 0) - (i.held('shiftDown') ? 1 : 0) });
    this.d.stage.pipeline.lens.set(this.lens * 1.6, this.d.stage.camera.position.distanceTo(this.d.drive.player.pos) - 1.1);
  }
  back() { uiSound.play('back'); this.d.done(); }
  leave() { const s = this.d.stage; Object.assign(s.pipeline.grade, this.saved.grade); s.pipeline.lens.set(0, 0); s.sky.time = this.saved.time; s.brightness = this.saved.bright; }
}
