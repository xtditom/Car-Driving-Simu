import { clamp } from '../core/math';
import { Emitter } from '../core/events';
import { QUALITY, type QualityName } from '../data/quality';
import type { CameraMode } from '../view/camera';
import { BROWSER_KEY, DEFAULT_BINDINGS, type Action, type Bindings } from './input';
import type { Weather } from '../data/weather';
import { store } from './store';

const KEY = 'merrow.settings';

export type Difficulty = 'easy' | 'normal' | 'hard';
export interface SettingsData {
  v: 1;
  quality: QualityName | 'auto';
  /** Percent of the preset resolution. */
  renderScale: number;
  dynamicScale: boolean;
  shadows: 'preset' | 'off' | 'low' | 'high';
  /** Percent of the preset draw distance. */
  view: number;
  motionBlur: boolean;
  brightness: number;
  units: 'kmh' | 'mph';
  master: number; engine: number; effects: number; ambience: number; music: number;
  camera: CameraMode;
  fov: number;
  shake: number;
  abs: boolean; tc: boolean; stability: boolean;
  /** Percent of steering help. */
  steering: number;
  manual: boolean;
  difficulty: Difficulty;
  /** Percent of normal traffic. */
  traffic: number;
  /** Free roam: does the clock run, and what the sky does. */
  clock: boolean;
  weather: Weather | 'changing';
  touch: 'buttons' | 'wheel' | 'tilt';
  rumble: boolean;
  steerSpeed: number;
  bindings: Bindings;
}

export const defaults = (): SettingsData => ({
  v: 1, quality: 'auto', renderScale: 100, dynamicScale: true, shadows: 'preset', view: 100, motionBlur: true, brightness: 100, units: 'kmh',
  master: 80, engine: 80, effects: 80, ambience: 70, music: 45, camera: 'near', fov: 62, shake: 100, abs: true, tc: true, stability: true, steering: 75, manual: false,
  difficulty: 'normal', traffic: 100, clock: true, weather: 'changing', touch: 'buttons', rumble: true, steerSpeed: 100, bindings: structuredClone(DEFAULT_BINDINGS),
});

export function cleanSettings(raw: unknown): SettingsData {
  const d = defaults(), r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pct = (k: 'renderScale' | 'view' | 'brightness' | 'master' | 'engine' | 'effects' | 'ambience' | 'music' | 'fov' | 'shake' | 'steering' | 'traffic' | 'steerSpeed', a: number, b: number) => { const v = r[k]; if (typeof v === 'number' && Number.isFinite(v)) d[k] = clamp(v, a, b); };
  const bool = (k: 'dynamicScale' | 'motionBlur' | 'abs' | 'tc' | 'stability' | 'manual' | 'rumble' | 'clock') => { if (typeof r[k] === 'boolean') d[k] = r[k]; };
  const pick = <K extends keyof SettingsData>(k: K, list: readonly SettingsData[K][]) => { if (list.includes(r[k] as SettingsData[K])) d[k] = r[k] as SettingsData[K]; };
  pct('renderScale', 50, 100); pct('view', 50, 150); pct('brightness', 60, 150); pct('master', 0, 100); pct('engine', 0, 100); pct('effects', 0, 100); pct('ambience', 0, 100); pct('music', 0, 100); pct('fov', 48, 85); pct('shake', 0, 100); pct('steering', 0, 100); pct('traffic', 0, 150); pct('steerSpeed', 50, 150);
  bool('dynamicScale'); bool('motionBlur'); bool('abs'); bool('tc'); bool('stability'); bool('manual'); bool('rumble'); bool('clock'); pick('weather', ['changing', 'clear', 'overcast', 'rain', 'fog']);
  pick('quality', ['auto', ...(Object.keys(QUALITY) as QualityName[])]); pick('shadows', ['preset', 'off', 'low', 'high']); pick('units', ['kmh', 'mph']); pick('camera', ['near', 'far', 'hood', 'cockpit']); pick('difficulty', ['easy', 'normal', 'hard']); pick('touch', ['buttons', 'wheel', 'tilt']);
  const b = r.bindings as Record<string, unknown> | undefined;
  if (b && typeof b === 'object') for (const a of Object.keys(d.bindings) as Action[]) { const v = b[a]; if (Array.isArray(v)) d.bindings[a] = v.filter((x): x is string => typeof x === 'string' && x.length < 30 && !BROWSER_KEY.test(x)).slice(0, 3); }
  return d;
}

export class Settings extends Emitter<{ change: keyof SettingsData | 'all' }> {
  data = cleanSettings(store.json(KEY));
  set<K extends keyof SettingsData>(k: K, v: SettingsData[K]) { this.data[k] = v; store.set(KEY, JSON.stringify(this.data)); this.emit('change', k); }
  reset() { this.data = defaults(); store.set(KEY, JSON.stringify(this.data)); this.emit('change', 'all'); }
  /** Speed in the unit the player reads. */
  speed(kmh: number) { return this.data.units === 'mph' ? kmh / 1.609344 : kmh; }
  get unit() { return this.data.units === 'mph' ? 'mph' : 'km/h'; }
}
