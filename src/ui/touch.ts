import type { Input } from '../game/input';
import { clamp } from '../core/math';
import { h, svg } from './dom';

export type SteerStyle = 'buttons' | 'wheel' | 'tilt';
const icon = (d: string, extra = '') => svg(`viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>${extra}`);
const ICON = {
  left: 'M15 5l-8 7 8 7', right: 'M9 5l8 7-8 7', pause: 'M8.5 5v14M15.5 5v14', camera: 'M3.5 8h4l1.6-2.6h5.8L16.5 8h4v10.6h-17ZM12 16a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8Z', reset: 'M19 12a7 7 0 1 1-2.2-5.1M19 3.6v4h-4', map: 'M3.5 6.2 9 4l6 2.2L20.500 4v13.800L15 20l-6-2.200-5.500 2.200ZM9 4v13.800M15 6.200V20', up: 'M6 14.500l6-6 6 6', down: 'M6 9.500l6 6 6-6', hand: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 8v5M12 16v.1',
};

/** Thumb controls for phones. Several fingers at once; nothing scrolls or zooms. */
export class Touch {
  readonly el: HTMLElement;
  private style: SteerStyle = 'buttons';
  private steer = h('div.t-steer');
  private shift: HTMLElement;
  private tiltOn = false;
  private tiltZero: number | null = null;

  constructor(private input: Input) {
    const pedal = (cls: string, key: 'throttle' | 'brake' | 'handbrake', kid: Node | string) => { const b = h(`div.t-pad.${cls}`, kid); this.hold(b, () => { input.touch[key] = 1; }, () => { input.touch[key] = 0; }); return b; };
    const tap = (act: 'pause' | 'camera' | 'reset' | 'map', label: string) => h('button.t-tap', { 'aria-label': label, 'data-a': act, tabindex: '-1', onpointerdown: (e: Event) => { e.preventDefault(); input.useTouch(); input.push(act); } }, icon(ICON[act]));
    const gear = (act: 'shiftUp' | 'shiftDown', label: string) => { const b = h('button.t-pad', { 'aria-label': label, tabindex: '-1' }, icon(ICON[act === 'shiftUp' ? 'up' : 'down'])); this.hold(b, () => input.push(act), () => undefined); return b; };
    this.shift = h('div.t-shift.hidden', gear('shiftDown', 'Shift down'), gear('shiftUp', 'Shift up'));
    this.el = h('div.touch.hidden', this.steer, this.shift, h('div.t-pedals', pedal('hand', 'handbrake', icon(ICON.hand)), pedal('brake', 'brake', 'Brake'), pedal('gas', 'throttle', 'Go')), h('div.t-bar', tap('reset', 'Put car on the road'), tap('camera', 'Change camera'), tap('map', 'Map'), tap('pause', 'Pause')));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.setStyle('buttons');
  }
  show(on: boolean) { this.el.classList.toggle('hidden', !on); if (!on) Object.assign(this.input.touch, { steer: 0, throttle: 0, brake: 0, handbrake: 0 }); }

  /** Shift buttons, for the manual gearbox. */
  set manual(on: boolean) { this.shift.classList.toggle('hidden', !on); }

  private hold(b: HTMLElement, down: () => void, up: () => void) {
    const ids = new Set<number>(), off = (e: PointerEvent) => { if (ids.delete(e.pointerId) && !ids.size) { b.classList.remove('on'); up(); } };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.useTouch(); ids.add(e.pointerId); b.setPointerCapture(e.pointerId); b.classList.add('on'); down(); });
    b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  }

  setStyle(s: SteerStyle) {
    this.style = s; this.input.touch.steer = 0; this.steer.className = `t-steer ${s}`; this.steer.replaceChildren();
    if (s === 'buttons') {
      // One zone, so a thumb can roll from one arrow to the other.
      const a = h('div.t-pad', icon(ICON.left)), b = h('div.t-pad', icon(ICON.right)), zone = h('div.t-zone', a, b), set = (e: PointerEvent | null) => { const r = zone.getBoundingClientRect(), v = e ? (e.clientX < r.left + r.width / 2 ? -1 : 1) : 0; this.input.touch.steer = v; a.classList.toggle('on', v < 0); b.classList.toggle('on', v > 0); };
      this.drag(zone, set); this.steer.append(zone);
    } else if (s === 'wheel') {
      const knob = h('i'), zone = h('div.t-slide', knob); let x0 = 0;
      this.drag(zone, (e, first) => { const w = zone.clientWidth * 0.36; if (first && e) x0 = clamp(e.clientX, zone.getBoundingClientRect().left + w, zone.getBoundingClientRect().right - w); const v = e ? clamp((e.clientX - x0) / w, -1, 1) : 0; this.input.touch.steer = Math.sign(v) * Math.pow(Math.abs(v), 1.3); knob.style.transform = `translateX(${v * w}px)`; });
      this.steer.append(zone);
    } else { this.steer.append(h('p.t-note', 'Tilt the phone to steer. Tap here to set the middle.')); this.steer.onpointerdown = () => { this.tiltZero = null; void this.enableTilt(); }; void this.enableTilt(); }
    if (s !== 'tilt') this.steer.onpointerdown = null;
  }

  private drag(z: HTMLElement, f: (e: PointerEvent | null, first?: boolean) => void) {
    let id = -1;
    z.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.useTouch(); id = e.pointerId; z.setPointerCapture(id); z.classList.add('on'); f(e, true); });
    z.addEventListener('pointermove', (e) => { if (e.pointerId === id) f(e); });
    const up = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; z.classList.remove('on'); f(null); } };
    z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up); z.addEventListener('lostpointercapture', up);
  }

  private async enableTilt() {
    if (this.tiltOn) return;
    // iPhones ask the player first, and only after a tap.
    const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    try { if (D?.requestPermission && (await D.requestPermission()) !== 'granted') return; } catch { return; }
    this.tiltOn = true;
    addEventListener('deviceorientation', (e) => {
      if (this.style !== 'tilt' || e.beta === null || e.gamma === null) return;
      const a = screen.orientation?.angle ?? 90, v = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : e.gamma; this.tiltZero ??= v;
      const d = clamp((v - this.tiltZero) / 24, -1, 1); this.input.touch.steer = Math.abs(d) < 0.05 ? 0 : d;
    });
  }
}
