import type { Audio } from '../audio/audio';
import { QUALITY, type Quality, type QualityName } from '../data/quality';
import type { Drive } from '../game/drive';
import type { Input } from '../game/input';
import type { Settings } from '../game/settings';
import type { Stage } from '../render/stage';
import type { Hud } from '../ui/hud';
import type { Touch } from '../ui/touch';
import type { Governor } from './governor';

/** The preset with the player's own changes on top. */
export function qualityFrom(s: Settings, guess: QualityName): Quality {
  const d = s.data, q = structuredClone(QUALITY[d.quality === 'auto' ? guess : d.quality]);
  q.view *= d.view / 100; q.speedBlur &&= d.motionBlur;
  if (d.shadows === 'off') { q.shadowSizes = [0]; q.shadowRadii = [46]; } else if (d.shadows === 'low') { q.shadowSizes = [1024]; q.shadowRadii = [46]; } else if (d.shadows === 'high') { q.shadowSizes = [2048, 2048, 2048]; q.shadowRadii = [20, 72, 260]; }
  return q;
}

export interface Targets { stage: Stage; drive: Drive; audio: Audio; input: Input; hud: Hud; touch: Touch; governor: Governor; quality: Quality; guess: QualityName; }

/** Hands every setting to the part of the game that it changes. */
export function applySettings(s: Settings, t: Targets, key: string) {
  const d = s.data, any = key === 'all', is = (...k: string[]) => any || k.includes(key);
  if (is('quality', 'shadows', 'view', 'motionBlur')) {
    const q = qualityFrom(s, t.guess), heavy = JSON.stringify([q.shadowSizes, q.msaa, q.ao, q.bloom, q.maxDpr]) !== JSON.stringify([t.quality.shadowSizes, t.quality.msaa, t.quality.ao, t.quality.bloom, t.quality.maxDpr]);
    // Everybody holds this same object, so its numbers change in place.
    Object.assign(t.quality, q); if (heavy) t.stage.setQuality(t.quality);
  }
  if (is('renderScale', 'dynamicScale')) { t.governor.base = d.renderScale / 100; t.governor.dynamic = d.dynamicScale; }
  if (is('brightness')) t.stage.brightness = d.brightness / 100;
  if (is('units')) t.hud.setUnit(d.units === 'mph');
  if (is('master', 'engine', 'effects', 'ambience', 'music')) { for (const k of ['master', 'engine', 'effects', 'ambience', 'music'] as const) t.audio.vol[k] = d[k] / 100; t.audio.apply(); }
  if (is('fov')) t.drive.cam.baseFov = d.fov;
  if (is('shake')) t.drive.cam.shakeScale = d.shake / 100;
  if (any) t.drive.cam.mode = d.camera;
  if (is('manual')) { t.drive.auto = !d.manual; t.touch.manual = d.manual; }
  if (is('abs', 'tc', 'stability', 'steering', 'steerSpeed')) driverAids(s, t.drive);
  if (is('traffic')) { t.drive.traffic.count = (t.quality.traffic * d.traffic) / 100; }
  if (is('rumble')) t.input.rumble = d.rumble;
  if (is('bindings')) t.input.bindings = structuredClone(d.bindings);
  if (is('touch')) t.touch.setStyle(d.touch);
}
/** Assists belong to the car, so a new car needs them again. */
export function driverAids(s: Settings, drive: Drive) {
  const d = s.data, v = drive.player.vehicle; v.assists = { abs: d.abs, tc: d.tc, stability: d.stability, steering: d.steering / 100 }; v.steerPace = d.steerSpeed / 100;
}
