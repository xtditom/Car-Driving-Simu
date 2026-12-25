import { QUALITY } from '../../data/quality';
import { ACTION_LABEL, DEFAULT_BINDINGS, keyName, type Action, type Input } from '../../game/input';
import type { Profile } from '../../game/profile';
import type { Settings, SettingsData } from '../../game/settings';
import { h } from '../dom';
import { block, choices, slider, toggle, uiSound } from '../widgets';
import type { Screen } from './screen';

type Tab = 'picture' | 'sound' | 'driving' | 'keys' | 'world' | 'save';
const TABS: [Tab, string][] = [['picture', 'Picture'], ['sound', 'Sound'], ['driving', 'Driving'], ['keys', 'Controls'], ['world', 'County'], ['save', 'Saved game']];
export interface SettingsDeps { settings: Settings; profile: Profile; input: Input; touch: boolean; /** Preset in use, and the one the game was loaded with. */ now(): { active: string; loaded: string }; clock: { get(): number; set(h: number): void }; done(): void; wiped(): void; }

export class SettingsScreen implements Screen {
  readonly el: HTMLElement;
  private tab: Tab = 'picture';
  private panel = h('div.scroll');
  private tabs = h('nav.tabs', { role: 'tablist' });
  private waiting: Action | null = null;

  constructor(private d: SettingsDeps) {
    for (const [id, name] of TABS) this.tabs.append(h('button', { role: 'tab', 'data-t': id, 'data-first': id === 'picture' ? '' : undefined, onclick: () => { uiSound.play('ok'); this.tab = id; this.stopWaiting(); this.draw(); this.panel.scrollTop = 0; } }, name));
    this.el = h('div.deck.settings', h('header', h('button.btn.quiet.back', { onclick: () => this.back() }, 'Back'), this.tabs), h('aside', this.panel));
    this.draw();
  }
  back() { if (this.waiting) { this.stopWaiting(); this.draw(); return; } uiSound.play('back'); this.d.done(); }
  leave() { this.stopWaiting(); }

  private draw() {
    for (const b of this.tabs.children) b.setAttribute('aria-selected', String((b as HTMLElement).dataset.t === this.tab));
    this.panel.replaceChildren(...{ picture: () => this.picture(), sound: () => this.sound(), driving: () => this.driving(), keys: () => this.keys(), world: () => this.world(), save: () => this.save() }[this.tab]());
  }
  private set<K extends keyof SettingsData>(k: K) { return (v: SettingsData[K]) => { this.d.settings.set(k, v); }; }
  private pct(label: string, k: 'renderScale' | 'view' | 'brightness' | 'master' | 'engine' | 'effects' | 'ambience' | 'music' | 'shake' | 'steering' | 'traffic' | 'steerSpeed', min: number, max: number, step = 5, low?: string, high?: string) {
    return slider(label, { min, max, step, value: this.d.settings.data[k], text: (v) => `${v}%`, ...(low ? { low } : {}), ...(high ? { high } : {}) }, this.set(k));
  }

  private picture() {
    const s = this.d.settings.data, n = this.d.now(), stale = h('p.hint', `Now running ${n.active}. Textures, trees and car detail follow when the game loads again.`), again = h('button.link', { onclick: () => location.reload() }, 'Load again now'), note = h('div.act', stale, again), show = () => { const q = this.d.now(); note.classList.toggle('hidden', q.active === q.loaded); stale.textContent = `Now running ${q.active}. Textures, trees and car detail follow when the game loads again.`; };
    show();
    return [
      block('Quality', choices<SettingsData['quality']>([{ id: 'auto', name: 'Automatic' }, { id: 'low', name: 'Low' }, { id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }, { id: 'ultra', name: 'Ultra' }], s.quality, (v) => { this.set('quality')(v); show(); }, { cols: 5 }), note),
      block('Resolution', this.pct('Sharpness', 'renderScale', 50, 100), toggle('Hold the frame rate', s.dynamicScale, this.set('dynamicScale'), 'Lowers the resolution for a moment when the picture gets slow')),
      block('Shadows', choices<SettingsData['shadows']>([{ id: 'preset', name: 'As preset' }, { id: 'off', name: 'Off' }, { id: 'low', name: 'Simple' }, { id: 'high', name: 'Fine' }], s.shadows, this.set('shadows'), { cols: 4 })),
      block('View', this.pct('Draw distance', 'view', 50, 150), slider('Field of view', { min: 48, max: 85, value: s.fov, text: (v) => `${v}°` }, this.set('fov')), this.pct('Brightness', 'brightness', 60, 150), this.pct('Camera shake', 'shake', 0, 100), toggle('Speed blur', s.motionBlur, this.set('motionBlur'), QUALITY[n.active as 'low']?.speedBlur === false ? 'The Low preset runs without it' : undefined)),
      block('Units', choices<SettingsData['units']>([{ id: 'kmh', name: 'Kilometres' }, { id: 'mph', name: 'Miles' }], s.units, this.set('units'))),
    ];
  }
  private sound() { return [block('Volume', this.pct('Everything', 'master', 0, 100), this.pct('Engines', 'engine', 0, 100), this.pct('Tyres, wind and impacts', 'effects', 0, 100), this.pct('Surroundings', 'ambience', 0, 100), this.pct('Music', 'music', 0, 100))]; }

  private driving() {
    const s = this.d.settings.data;
    return [
      block('Gearbox', choices([{ id: false, name: 'Automatic' }, { id: true, name: 'Manual', sub: this.d.touch && matchMedia('(pointer: coarse)').matches ? 'With two shift buttons' : `${keyName(s.bindings.shiftDown[0] ?? '')} and ${keyName(s.bindings.shiftUp[0] ?? '')}` }], s.manual, this.set('manual'))),
      block('Help', toggle('Anti-lock brakes', s.abs, this.set('abs')), toggle('Traction control', s.tc, this.set('tc'), 'Stops the driven wheels spinning'), toggle('Stability control', s.stability, this.set('stability'), 'Brakes single wheels before the car spins'), this.pct('Steering help', 'steering', 0, 100, 5, 'Raw', 'Catches slides for you'), this.pct('Steering speed on keys', 'steerSpeed', 50, 150)),
      block('Rivals', choices<SettingsData['difficulty']>([{ id: 'easy', name: 'Relaxed' }, { id: 'normal', name: 'Fair' }, { id: 'hard', name: 'Ruthless' }], s.difficulty, this.set('difficulty'), { cols: 3 })),
    ];
  }

  private world() {
    const s = this.d.settings.data, c = this.d.clock, text = (v: number) => `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.round((v % 1) * 60) % 60).padStart(2, '0')}`;
    return [
      block('Time of day', slider('Clock', { min: 0, max: 23.75, step: 0.25, value: Math.round(c.get() * 4) / 4, text }, (v) => c.set(v)), toggle('Let the clock run', s.clock, this.set('clock'), 'A whole day takes 48 minutes')),
      block('Weather', choices<SettingsData['weather']>([{ id: 'changing', name: 'Changing' }, { id: 'clear', name: 'Clear' }, { id: 'overcast', name: 'Overcast' }, { id: 'rain', name: 'Rain' }, { id: 'fog', name: 'Fog' }], s.weather, this.set('weather'), { cols: 3 })),
      block('Traffic', this.pct('Cars on the road', 'traffic', 0, 150, 10)), h('p.hint', 'Events set their own time and weather and close the roads.'),
    ];
  }

  private stopWaiting() { this.waiting = null; this.d.input.capture = this.d.input.onRefused = null; }
  private keys() {
    const s = this.d.settings.data, b = s.bindings, acts = Object.keys(ACTION_LABEL) as Action[];
    const row = (a: Action) => h('div.bind', h('span', ACTION_LABEL[a]), ...[0, 1].map((i) => {
      const on = this.waiting === a && this.slot === i;
      return h('button.keycap' + (on ? '.wait' : ''), { 'data-k': `${a}${i}`, 'aria-label': `${ACTION_LABEL[a]}, key ${i + 1}`, onclick: () => this.listen(a, i) }, on ? 'Press a key' : b[a][i] ? keyName(b[a][i]!) : '–');
    }));
    return [
      this.d.touch ? block('Touch', choices<SettingsData['touch']>([{ id: 'buttons', name: 'Arrows' }, { id: 'wheel', name: 'Slider' }, { id: 'tilt', name: 'Tilt' }], s.touch, this.set('touch'), { cols: 3 })) : null,
      block('Keyboard', h('p.hint', 'Pick a slot, then press the new key. Escape cancels. Ctrl, Alt and the system key stay with the browser.'), h('div.binds', ...acts.map(row)), h('button.link', { onclick: () => { uiSound.play('ok'); this.stopWaiting(); this.d.settings.set('bindings', structuredClone(DEFAULT_BINDINGS)); this.draw(); } }, 'Back to standard keys')),
      block('Gamepad', h('p.hint', 'Right trigger drives, left trigger brakes, left stick steers. A handbrake, X camera, Y reset, bumpers shift, right on the cross starts events, Menu pauses.'), toggle('Rumble', s.rumble, this.set('rumble'))),
    ].filter((x): x is HTMLElement => !!x);
  }
  private slot = 0;
  private listen(a: Action, i: number) {
    uiSound.play('move'); this.waiting = a; this.slot = i; const top = this.panel.scrollTop; this.draw(); this.panel.scrollTop = top;
    this.d.input.onRefused = () => { uiSound.play('deny'); const k = this.panel.querySelector('.keycap.wait'); if (k) k.textContent = 'Not that one'; };
    this.d.input.capture = (code) => {
      this.waiting = null; this.d.input.onRefused = null;
      const s = this.d.settings, b = structuredClone(s.data.bindings);
      if (code !== 'Escape') {
        // A key does one thing: it leaves the action that had it.
        for (const k of Object.keys(b) as Action[]) if (k !== a) b[k] = b[k].filter((c) => c !== code);
        const l = b[a].filter((c) => c !== code); l.splice(Math.min(i, l.length), i < b[a].length ? 1 : 0, code); b[a] = l.slice(0, 2);
        if (!b.pause.length) b.pause = ['Escape'];
        s.set('bindings', b); uiSound.play('ok');
      }
      const t = this.panel.scrollTop; this.draw(); this.panel.scrollTop = t; this.panel.querySelector<HTMLElement>(`[data-k="${a}${i}"]`)?.focus({ preventScroll: true });
    };
  }

  private save() {
    const p = this.d.profile, o = p.data.odo, s = this.d.settings, fact = (a: string, b: string) => h('div', h('small', a), h('b.num', b)); let armed = false;
    const wipe = h('button.btn.quiet', { onclick: () => { if (!armed) { armed = true; wipe.textContent = 'Really delete all progress?'; uiSound.play('deny'); return; } p.wipe(); this.d.wiped(); uiSound.play('back'); this.draw(); } }, 'Delete progress');
    return [
      block('So far', h('div.facts', fact('Driven', s.data.units === 'mph' ? `${(o.metres / 1609.344).toFixed(1)} mi` : `${(o.metres / 1000).toFixed(1)} km`), fact('At the wheel', `${Math.floor(o.seconds / 3600)} h ${Math.floor((o.seconds % 3600) / 60)} min`), fact('Top speed', `${Math.round(s.speed(o.topKmh))} ${s.unit}`), fact('Events', String(o.events)), fact('Wins', String(o.wins)), fact('Best slide', Math.round(o.bestDrift).toLocaleString('en')))),
      block('Everything unlocked', toggle('Unlock all cars and upgrades', p.data.unlockAll, (v) => { p.setUnlock(v); this.d.wiped(); }, 'For looking around. Your earned cars and credits stay as they are, and switching it off takes unpaid upgrades out again.')),
      block('Settings', h('p.hint', 'Puts picture, sound, driving, controls and county back to how they came. Progress stays.'), h('button.btn.quiet', { onclick: () => { uiSound.play('ok'); s.reset(); this.draw(); } }, 'Reset all settings')),
      block('Start over', h('p.hint', 'Progress lives in this browser only. Deleting it cannot be undone.'), wipe),
    ];
  }
}
