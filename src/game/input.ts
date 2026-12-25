import { clamp, clamp01 } from '../core/math';

export type Action =
  | 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'shiftUp' | 'shiftDown' | 'reset' | 'camera' | 'lookBack'
  | 'horn' | 'lights' | 'interact' | 'map' | 'photo' | 'pause';

export const ACTION_LABEL: Record<Action, string> = {
  throttle: 'Accelerate', brake: 'Brake / reverse', left: 'Steer left', right: 'Steer right', handbrake: 'Handbrake', shiftUp: 'Shift up', shiftDown: 'Shift down',
  reset: 'Reset car', camera: 'Change camera', lookBack: 'Look back', horn: 'Horn', lights: 'Headlights', interact: 'Look at the event here', map: 'Map', photo: 'Photo mode', pause: 'Pause',
};
export type Bindings = Record<Action, string[]>;
export const DEFAULT_BINDINGS: Bindings = {
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], handbrake: ['Space'],
  shiftUp: ['KeyE'], shiftDown: ['KeyQ'], reset: ['KeyR'], camera: ['KeyC'], lookBack: ['KeyB'], horn: ['KeyH'], lights: ['KeyL'], interact: ['KeyF', 'Enter'], map: ['KeyM'], photo: ['KeyP'], pause: ['Escape'],
};
/** Standard gamepad mapping. */
const PAD: Partial<Record<Action, number>> = { handbrake: 0, reset: 3, camera: 2, lookBack: 10, shiftUp: 5, shiftDown: 4, horn: 11, lights: 12, interact: 15, map: 8, pause: 9, photo: 13 };

export const keyName = (c: string) =>
  c.replace(/^Key|^Digit/, '').replace(/^Arrow(.*)$/, (_, d: string) => ({ Up: '↑', Down: '↓', Left: '←', Right: '→' })[d] ?? d).replace('Escape', 'Esc').replace('ShiftLeft', 'L Shift').replace('ShiftRight', 'R Shift').replace('ControlLeft', 'L Ctrl').replace('Numpad', 'Num ');

/** Keys that would trigger browser commands together with others, such as closing the tab. */
export const BROWSER_KEY = /^(Control|Alt|Meta|OS)/;

export type Device = 'keys' | 'pad' | 'touch';

/** Keyboard, gamepad and touch merged into one set of actions. */
export class Input {
  bindings: Bindings = structuredClone(DEFAULT_BINDINGS);
  device: Device = 'keys';
  /** Written by the touch controls. */
  readonly touch = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  /** Mouse or finger drag on the view, in pixels since last read. */
  readonly drag = { x: 0, y: 0, wheel: 0 };
  /** While a dialog wants the next key. */
  capture: ((code: string) => void) | null = null;
  /** Called when the dialog gets a key that cannot be used. */
  onRefused: (() => void) | null = null;
  /** False while a menu has the keyboard. */
  driving = false;
  rumble = true;
  onDevice: ((d: Device) => void) | null = null;
  onGesture: (() => void) | null = null;

  private down = new Set<string>();
  private queue: Action[] = [];
  private navQueue: ('up' | 'down' | 'left' | 'right' | 'ok' | 'back')[] = [];
  private padWas: boolean[] = [];
  private padAxis = { steer: 0, throttle: 0, brake: 0, rx: 0, ry: 0 };
  private padHeld = new Set<Action>();
  private off: (() => void)[] = [];

  constructor(view: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(window, 'keydown', (e) => {
      this.onGesture?.();
      if (this.capture) { e.preventDefault(); if (BROWSER_KEY.test(e.code)) { this.onRefused?.(); return; } const f = this.capture; this.capture = null; f(e.code); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const typing = e.target instanceof HTMLInputElement && e.target.type === 'text';
      if (typing) return;
      this.use('keys');
      if (this.driving && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab')) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      for (const a of Object.keys(this.bindings) as Action[]) if (this.bindings[a].includes(e.code)) this.queue.push(a);
    });
    on(window, 'keyup', (e) => { this.down.delete(e.code); });
    on(window, 'blur', () => { this.down.clear(); });
    on(window, 'pointerdown', () => this.onGesture?.());
    on(window, 'touchend', () => this.onGesture?.());
    let last: { id: number; x: number; y: number } | null = null, pinch = 0;
    const pts = new Map<number, { x: number; y: number }>();
    on(view, 'pointerdown', (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { view.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } });
    on(view, 'pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) this.drag.wheel += (pinch - d) * 3; pinch = d; return; }
      if (last?.id === e.pointerId) { this.drag.x += e.clientX - last.x; this.drag.y += e.clientY - last.y; last.x = e.clientX; last.y = e.clientY; }
    });
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; if (last?.id === e.pointerId) last = null; };
    on(view, 'pointerup', up); on(view, 'pointercancel', up);
    on(view, 'wheel', (e) => { this.drag.wheel += e.deltaY; }, { passive: true });
    on(view, 'contextmenu', (e) => e.preventDefault());
  }

  private use(d: Device) { if (this.device !== d) { this.device = d; this.onDevice?.(d); } }
  useTouch() { this.use('touch'); }

  held(a: Action) { return this.bindings[a].some((c) => this.down.has(c)) || this.padHeld.has(a); }

  /** Press an action from the touch layer or a script. */
  push(a: Action) { this.queue.push(a); }
  takeActions(): Action[] { return this.queue.splice(0); }
  takeNav() { return this.navQueue.splice(0); }
  clear() { this.queue.length = 0; this.navQueue.length = 0; this.down.clear(); }

  /** Read the gamepad. Call once per frame. */
  poll() {
    const pads = navigator.getGamepads?.() ?? [];
    let p: Gamepad | null = null;
    for (const q of pads) if (q?.connected && q.mapping === 'standard') { p = q; break; }
    this.padHeld.clear();
    if (!p) { this.padAxis = { steer: 0, throttle: 0, brake: 0, rx: 0, ry: 0 }; return; }
    const dz = (v: number, d = 0.12) => (Math.abs(v) < d ? 0 : (Math.sign(v) * (Math.abs(v) - d)) / (1 - d));
    const ax = dz(p.axes[0] ?? 0), b = p.buttons.map((q) => q.pressed);
    // A little curve gives finer control near the centre.
    this.padAxis = { steer: Math.sign(ax) * Math.pow(Math.abs(ax), 1.5), throttle: p.buttons[7]?.value ?? 0, brake: p.buttons[6]?.value ?? 0, rx: dz(p.axes[2] ?? 0), ry: dz(p.axes[3] ?? 0) };
    if (b.some(Boolean) || Math.abs(ax) > 0.3) this.use('pad');
    for (const a of Object.keys(PAD) as Action[]) { const i = PAD[a]!; if (b[i]) { this.padHeld.add(a); if (!this.padWas[i]) this.queue.push(a); } }
    const edge = (i: number, now = b[i]) => !!now && !this.padWas[i];
    if (edge(12)) this.navQueue.push('up'); if (edge(13)) this.navQueue.push('down'); if (edge(14)) this.navQueue.push('left'); if (edge(15)) this.navQueue.push('right');
    if (edge(0)) this.navQueue.push('ok'); if (edge(1)) this.navQueue.push('back');
    const y = p.axes[1] ?? 0, x = p.axes[0] ?? 0;
    const was = this.padWas; b[60] = y < -0.6; b[61] = y > 0.6; b[62] = x < -0.6; b[63] = x > 0.6;
    if (b[60] && !was[60]) this.navQueue.push('up'); if (b[61] && !was[61]) this.navQueue.push('down'); if (b[62] && !was[62]) this.navQueue.push('left'); if (b[63] && !was[63]) this.navQueue.push('right');
    this.padWas = b;
  }

  get look() { return { x: this.padAxis.rx, y: this.padAxis.ry }; }

  controls(out: { steer: number; throttle: number; brake: number; handbrake: number }) {
    const k = (a: Action) => (this.bindings[a].some((c) => this.down.has(c)) ? 1 : 0), t = this.touch, p = this.padAxis;
    out.steer = clamp(k('right') - k('left') + p.steer + t.steer, -1, 1);
    out.throttle = clamp01(Math.max(k('throttle'), p.throttle, t.throttle));
    out.brake = clamp01(Math.max(k('brake'), p.brake, t.brake));
    out.handbrake = Math.max(this.held('handbrake') ? 1 : 0, t.handbrake);
  }

  vibrate(strong: number, weak: number, ms: number) {
    if (!this.rumble) return;
    if (this.device === 'pad') for (const p of navigator.getGamepads?.() ?? []) { const v = p?.vibrationActuator as unknown as { playEffect?: (t: string, o: object) => Promise<unknown> } | undefined; void v?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp01(strong), weakMagnitude: clamp01(weak) })?.catch(() => undefined); }
    else if (this.device === 'touch' && strong > 0.5) navigator.vibrate?.(Math.min(60, ms));
  }

  dispose() { this.off.forEach((f) => f()); }
}
