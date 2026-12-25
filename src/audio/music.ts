import type { Audio } from './audio';
import { Rng } from '../core/rng';

export type Mood = 'off' | 'menu' | 'race';
const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Chords as midi notes, one per bar: root for the bass, then the voicing. */
const MENU = [[45, 57, 64, 67, 72], [41, 57, 60, 64, 69], [48, 55, 60, 64, 71], [43, 55, 59, 62, 69]];
const RACE = [[40, 55, 59, 64, 66], [40, 55, 59, 62, 67], [36, 55, 60, 64, 67], [38, 54, 57, 62, 66], [40, 55, 59, 64, 71], [43, 55, 59, 62, 67], [36, 52, 59, 64, 67], [35, 54, 59, 63, 66]];
/** Lead line for the second half of the race tune: [sixteenth in two bars, note, length]. */
const LEAD: [number, number, number][][] = [
  [[0, 71, 6], [6, 74, 4], [10, 76, 6], [16, 74, 6], [22, 71, 4], [26, 69, 6]], [[0, 67, 6], [6, 71, 4], [10, 72, 6], [16, 74, 8], [26, 69, 4]],
  [[0, 71, 6], [6, 74, 4], [10, 79, 6], [16, 78, 6], [22, 74, 4], [26, 71, 6]], [[0, 72, 6], [6, 71, 4], [10, 67, 6], [16, 66, 10], [28, 63, 4]],
];

/** Original music, composed as data and played by a few oscillators. Slow and wide in the menus, driving in races. */
export class Music {
  private mood: Mood = 'off';
  private step = 0;
  private at = 0;
  private out: GainNode | null = null;
  private pump: GainNode | null = null;
  private echo: DelayNode | null = null;
  private timer = 0;
  private rng = new Rng(77);

  constructor(private a: Audio) {}

  play(m: Mood) {
    if (m === this.mood) return;
    this.mood = m; const c = this.a.ctx; if (!c) return;
    const old = this.out; if (old) { old.gain.cancelScheduledValues(c.currentTime); old.gain.setTargetAtTime(0, c.currentTime, 0.5); setTimeout(() => old.disconnect(), 3500); }
    this.out = null; clearInterval(this.timer); this.timer = 0;
  }

  /** Called every frame; starts once the browser lets sound play. */
  tick() {
    if (this.mood === 'off' || this.timer || !this.a.ready || this.a.vol.music <= 0) return;
    const c = this.a.ctx!, g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, c.currentTime, this.mood === 'menu' ? 1.2 : 0.2); g.connect(this.a.bus.music); this.out = g;
    this.pump = c.createGain(); this.pump.connect(g);
    const d = c.createDelay(1), fb = c.createGain(), lp = c.createBiquadFilter(); d.delayTime.value = (60 / this.bpm) * 0.75; fb.gain.value = 0.36; lp.type = 'lowpass'; lp.frequency.value = 2400; d.connect(lp).connect(fb).connect(d); d.connect(g); this.echo = d;
    this.step = 0; this.at = c.currentTime + 0.12;
    this.timer = window.setInterval(() => this.fill(), 60);
  }
  private get bpm() { return this.mood === 'race' ? 124 : 84; }

  private fill() {
    const c = this.a.ctx!; if (c.state !== 'running') return;
    if (this.at < c.currentTime - 0.3) this.at = c.currentTime + 0.05;
    // A hidden tab fires timers once a second.
    const ahead = document.hidden ? 0 : 0.25;
    while (this.at < c.currentTime + ahead) { if (this.mood === 'race') this.race(this.step, this.at); else this.menu(this.step, this.at); this.at += 60 / this.bpm / 4; this.step++; }
  }

  private note(t: number, n: number, len: number, gain: number, o: { type?: OscillatorType; cut?: number; sweep?: number; q?: number; detune?: number; attack?: number; echo?: number; dry?: boolean }) {
    const c = this.a.ctx!, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q ?? 0.8; f.frequency.setValueAtTime(o.cut ?? 1800, t); if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + (o.attack ?? 0.006)); g.gain.setValueAtTime(gain, t + Math.max(o.attack ?? 0.006, len * 0.5)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    for (const d of o.detune ? [-o.detune, o.detune] : [0]) { const s = c.createOscillator(); s.type = o.type ?? 'sawtooth'; s.frequency.value = hz(n); s.detune.value = d; s.connect(f); s.start(t); s.stop(t + len + 0.03); }
    f.connect(g); g.connect(o.dry ? this.out! : this.pump!); if (o.echo) { const e = c.createGain(); e.gain.value = o.echo; g.connect(e).connect(this.echo!); setTimeout(() => e.disconnect(), (t - c.currentTime + len + 0.2) * 1000); }
    setTimeout(() => g.disconnect(), (t - c.currentTime + len + 0.3) * 1000);
  }
  private hit(t: number, type: BiquadFilterType, freq: number, len: number, gain: number, q = 0.7) {
    const c = this.a.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.a.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(this.out!); s.start(t, this.rng.next() * 2, len + 0.02);
  }
  private kick(t: number, gain: number) {
    const c = this.a.ctx!, s = c.createOscillator(), g = c.createGain(); s.frequency.setValueAtTime(150, t); s.frequency.exponentialRampToValueAtTime(44, t + 0.11); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26); s.connect(g).connect(this.out!); s.start(t); s.stop(t + 0.28);
    // Everything tonal ducks under the kick.
    const p = this.pump!.gain; p.setValueAtTime(0.45, t); p.linearRampToValueAtTime(1, t + 0.2);
  }

  private menu(i: number, t: number) {
    const bar = Math.floor(i / 16), s = i % 16, ch = MENU[bar % 4]!, beat = 60 / this.bpm;
    if (s === 0) { for (const n of ch.slice(1)) this.note(t, n, beat * 4.3, 0.034, { cut: 520, sweep: 1100, detune: 8, attack: 0.9 }); this.note(t, ch[0]!, beat * 3.6, 0.11, { type: 'triangle', cut: 400, attack: 0.05 }); }
    if (bar >= 2 && (s % 3 === 0 || s === 14)) this.note(t, ch[1 + ((i * 5) % 4)]! + (s % 6 === 0 ? 12 : 24), beat * 0.5, 0.034, { type: 'triangle', cut: 2600, echo: 0.5 });
    if (bar >= 4) { if (s === 4 || s === 12) this.hit(t, 'bandpass', 1900, 0.13, 0.07, 0.9); if (s === 0 || s === 10) this.kick(t, 0.3); if (s % 2 === 0) this.hit(t, 'highpass', 8200, 0.035, s % 4 === 2 ? 0.032 : 0.015); }
  }

  private race(i: number, t: number) {
    const bar = Math.floor(i / 16), s = i % 16, part = Math.floor(bar / 8) % 4, ch = RACE[bar % 8]!, beat = 60 / this.bpm, last = bar % 8 === 7;
    if (s % 4 === 0 && !(part === 2 && bar % 8 < 4)) this.kick(t, 0.62);
    if (s === 4 || s === 12) { this.hit(t, 'bandpass', 1700, 0.17, 0.34, 0.6); this.hit(t, 'highpass', 4200, 0.09, 0.12); }
    if (s % 2 === 0) this.hit(t, 'highpass', 8800, s % 4 === 2 ? 0.075 : 0.03, s % 4 === 2 ? 0.09 : 0.045); else if (last && s > 8) this.hit(t, 'bandpass', 1500, 0.08, 0.13 + s * 0.008);
    if (i % 128 === 0) this.hit(t, 'highpass', 5200, 1.3, 0.16);
    const riff = [0, 0, 12, 0, 0, 7, 0, 12, 0, 0, 12, 0, 10, 0, 7, 3]; if (s % 4 !== 0 || part === 2) this.note(t, ch[0]! + (s % 8 === 6 ? 12 : riff[s]! === 12 ? 12 : 0), beat * 0.24, 0.17, { cut: 480 + 500 * (part === 3 ? 1 : 0.3), sweep: 170, q: 4, dry: false });
    if (part !== 0 || bar >= 4) this.note(t, ch[1 + [0, 2, 1, 3, 2, 0, 3, 1][i % 8]!]! + 12, beat * 0.22, s % 4 === 0 ? 0.052 : 0.036, { type: 'square', cut: 1300 + 900 * Math.sin(i / 40), echo: 0.32 });
    if (s === 0) for (const n of ch.slice(1)) this.note(t, n, beat * 3.9, 0.026, { cut: 900, sweep: 1700, detune: 11, attack: 0.05 });
    if (part === 1 || part === 3) { const l = LEAD[Math.floor((bar % 8) / 2)]!, k = (bar % 2) * 16 + s; for (const [q, n, len] of l) if (q === k) this.note(t, n + (part === 3 ? 12 : 0), beat * 0.25 * len, 0.06, { cut: 2100, sweep: 1200, detune: 7, attack: 0.02, echo: 0.4 }); }
  }
}
