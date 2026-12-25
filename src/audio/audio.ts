import { clamp, clamp01, lerp, smoothstep, TAU } from '../core/math';
import { Rng } from '../core/rng';
import type { CarDef } from '../data/cars';
import { engineLoops } from './engine-synth';

export interface Volumes { master: number; engine: number; effects: number; music: number; ambience: number; }

/** What the engine voice needs to know each frame. */
export interface CarNoise {
  rpm: number; throttle: number; boost: number; speed: number;
  /** Tyre slide 0..1 on hard ground, and rolling noise by surface. */
  squeal: number; gravel: number; grass: number; wet: number; airborne: boolean;
}

const rampTo = (p: AudioParam, v: number, t: number, k = 0.04) => p.setTargetAtTime(Number.isFinite(v) ? v : 0, t, k);

/** All sound. Nothing exists until the first user gesture calls `start`. */
export class Audio {
  ctx: AudioContext | null = null;
  readonly vol: Volumes = { master: 0.8, engine: 0.8, effects: 0.8, music: 0.5, ambience: 0.7 };
  bus!: { master: GainNode; engine: GainNode; effects: GainNode; music: GainNode; ambience: GainNode; reverb: GainNode; ui: GainNode };
  noise!: AudioBuffer;
  private loops = new Map<string, { rpm: number; load: AudioBuffer; coast: AudioBuffer }[]>();
  private amb: Record<'sea' | 'wind' | 'birds' | 'city' | 'rain' | 'rainIn' | 'crickets', GainNode> | null = null;
  private birdAt = 0;
  private rng = new Rng(5);
  muted = false;

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  /** iPhones also know 'interrupted', after a call for example. */
  private wake() { const c = this.ctx; if (c && c.state !== 'running' && c.state !== 'closed' && !document.hidden) void c.resume().catch(() => undefined); }
  /** Silence while the tab is out of sight. */
  sleep(on: boolean) { if (!on) this.wake(); else if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => undefined); }

  /** Call from a click, key or touch handler. */
  start() {
    if (this.ctx) { this.wake(); return; }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    let c: AudioContext;
    try { c = new Ctor({ latencyHint: 'interactive' }); } catch { return; }
    this.ctx = c;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
    comp.connect(c.destination);
    const g = (to: AudioNode) => { const n = c.createGain(); n.connect(to); return n; };
    const master = g(comp);
    const conv = c.createConvolver();
    conv.buffer = this.impulse(c);
    conv.connect(master);
    const reverb = c.createGain(); reverb.gain.value = 0; reverb.connect(conv);
    this.bus = { master, engine: g(master), effects: g(master), music: g(master), ambience: g(master), reverb, ui: g(master) };
    this.bus.engine.connect(reverb); this.bus.effects.connect(reverb);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0), r = new Rng(11);
    for (let i = 0; i < d.length; i++) d[i] = r.next() * 2 - 1;
    this.apply();
    this.ambience();
  }

  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = this.vol;
    rampTo(this.bus.master.gain, this.muted ? 0 : v.master * 0.9, t);
    rampTo(this.bus.music.gain, v.music * 1.15, t); rampTo(this.bus.ui.gain, v.effects, t);
    this.setPaused(this.paused);
  }

  private paused = false;
  setPaused(p: boolean) {
    this.paused = p;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    rampTo(this.bus.engine.gain, p ? 0 : this.vol.engine, t, 0.08); rampTo(this.bus.effects.gain, p ? 0 : this.vol.effects, t, 0.08); rampTo(this.bus.ambience.gain, p ? this.vol.ambience * 0.3 : this.vol.ambience, t, 0.2);
  }

  /** Tunnel echo, 0..1. */
  setEcho(k: number) { if (this.ctx) rampTo(this.bus.reverb.gain, k * 0.55, this.ctx.currentTime, 0.12); }

  private impulse(c: AudioContext) {
    const n = Math.round(c.sampleRate * 1.7), b = c.createBuffer(2, n, c.sampleRate), r = new Rng(3);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / n; y += ((r.next() * 2 - 1) - y) * lerp(0.75, 0.12, t); d[i] = y * Math.pow(1 - t, 2.6) * 0.5; } }
    return b;
  }

  engineBuffers(def: CarDef) {
    const hit = this.loops.get(def.id);
    if (hit) return hit;
    const c = this.ctx!, sr = c.sampleRate;
    const wrap = (f: Float32Array) => { const b = c.createBuffer(1, f.length, sr); b.getChannelData(0).set(f); return b; };
    const out = engineLoops(def.sound, Math.max(600, def.physics.engine.idle), def.physics.engine.redline, sr).map((l) => ({ rpm: l.rpm, load: wrap(l.load), coast: wrap(l.coast) }));
    this.loops.set(def.id, out);
    // Keep only a few sets around.
    if (this.loops.size > 9) this.loops.delete(this.loops.keys().next().value!);
    return out;
  }

  loopNoise(type: BiquadFilterType, freq: number, q: number, to: AudioNode, rate = 1): { gain: GainNode; filter: BiquadFilterNode; src: AudioBufferSourceNode } {
    const c = this.ctx!, src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = this.noise; src.loop = true; src.playbackRate.value = rate; src.loopStart = 0; src.loopEnd = 3;
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q; gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(to);
    src.start(0, this.rng.next() * 2.5);
    return { gain, filter, src };
  }

  /** Short filtered burst. */
  burst(o: { type?: BiquadFilterType; f0: number; f1?: number; q?: number; t: number; gain: number; attack?: number; to?: AudioNode; pan?: number; delay?: number }) {
    if (!this.ready) return;
    const c = this.ctx!, t0 = c.currentTime + (o.delay ?? 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 ?? o.f0), t0 + o.t);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(o.gain, t0 + (o.attack ?? 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.t);
    s.connect(f).connect(g).connect(o.to ?? this.bus.effects);
    s.start(t0, this.rng.next() * 2, o.t + 0.05);
  }

  tone(o: { f0: number; f1?: number; t: number; gain: number; type?: OscillatorType; to?: AudioNode; delay?: number; attack?: number }) {
    if (!this.ready) return;
    const c = this.ctx!, t0 = c.currentTime + (o.delay ?? 0), s = c.createOscillator(), g = c.createGain();
    s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(o.f0, t0); s.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 ?? o.f0), t0 + o.t);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(o.gain, t0 + (o.attack ?? 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.t);
    s.connect(g).connect(o.to ?? this.bus.effects);
    s.start(t0); s.stop(t0 + o.t + 0.05);
  }

  impact(strength: number, metal = true) {
    const k = clamp01(strength / 14);
    this.tone({ f0: 95 + 40 * this.rng.next(), f1: 36, t: 0.16 + k * 0.22, gain: 0.25 + 0.7 * k });
    this.burst({ type: 'lowpass', f0: 900 + 2600 * k, f1: 180, t: 0.14 + 0.25 * k, gain: 0.25 + 0.7 * k });
    if (metal) for (let i = 0; i < 2 + k * 4; i++) this.burst({ f0: 900 + this.rng.next() * 4200, q: 9, t: 0.05 + this.rng.next() * 0.22, gain: (0.12 + 0.4 * k) * this.rng.next(), delay: this.rng.next() * 0.08 * k });
    if (k > 0.55) for (let i = 0; i < 7; i++) this.burst({ f0: 4500 + this.rng.next() * 5000, q: 14, t: 0.06 + this.rng.next() * 0.1, gain: 0.12, delay: 0.04 + this.rng.next() * 0.35 });
  }
  shift(up: boolean, power: number) {
    this.burst({ type: 'lowpass', f0: 420, f1: 90, t: 0.07, gain: 0.22 });
    this.tone({ f0: up ? 120 : 150, f1: 60, t: 0.06, gain: 0.12 });
    if (up && power > 0.6) this.burst({ f0: 1500, f1: 500, q: 0.8, t: 0.09, gain: 0.16 * power });
  }
  blowOff(k: number) { this.burst({ f0: 3600, f1: 1500, q: 1.4, t: 0.22 + 0.16 * k, gain: 0.16 * k, attack: 0.012 }); }
  pop(k: number) { const n = 1 + Math.floor(this.rng.next() * 3); for (let i = 0; i < n; i++) { const d = i * (0.05 + this.rng.next() * 0.07); this.burst({ type: 'lowpass', f0: 1700, f1: 200, t: 0.07, gain: 0.5 * k, delay: d }); this.tone({ f0: 130, f1: 50, t: 0.07, gain: 0.3 * k, delay: d }); } }
  ui(kind: 'move' | 'ok' | 'back' | 'deny' | 'buy') {
    const e = { move: () => this.tone({ to: this.bus?.ui, f0: 620, f1: 560, t: 0.035, gain: 0.05, type: 'triangle' }), ok: () => { this.tone({ to: this.bus?.ui, f0: 520, f1: 540, t: 0.07, gain: 0.09, type: 'triangle' }); this.tone({ to: this.bus?.ui, f0: 780, f1: 790, t: 0.1, gain: 0.08, type: 'triangle', delay: 0.05 }); }, back: () => this.tone({ to: this.bus?.ui, f0: 480, f1: 330, t: 0.09, gain: 0.08, type: 'triangle' }), deny: () => { this.tone({ to: this.bus?.ui, f0: 190, f1: 170, t: 0.12, gain: 0.12, type: 'square' }); }, buy: () => { [660, 880, 1320].forEach((f, i) => this.tone({ to: this.bus?.ui, f0: f, t: 0.18, gain: 0.09, type: 'triangle', delay: i * 0.07 })); } }[kind];
    e();
  }
  beep(go: boolean) { this.tone({ to: this.bus?.ui, f0: go ? 880 : 440, t: go ? 0.6 : 0.2, gain: 0.22, type: 'triangle' }); this.tone({ to: this.bus?.ui, f0: go ? 1760 : 880, t: go ? 0.4 : 0.12, gain: 0.07 }); }
  chime(good: boolean) { (good ? [523, 659, 784, 1046] : [392, 370, 330]).forEach((f, i) => this.tone({ to: this.bus?.ui, f0: f, t: 0.5, gain: 0.1, type: 'triangle', delay: i * 0.09 })); }
  horn(id: string): () => void {
    if (!this.ready) return () => undefined;
    const c = this.ctx!, g = c.createGain(), f = c.createBiquadFilter(), low = id === 'drover' || id === 'tarn' || id === 'ironside';
    f.type = 'lowpass'; f.frequency.value = 2400; g.gain.value = 0; rampTo(g.gain, 0.14, c.currentTime, 0.01);
    const os = (low ? [311, 370] : [415, 494]).map((h) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(f); o.start(); return o; });
    f.connect(g).connect(this.bus.effects);
    return () => { rampTo(g.gain, 0, c.currentTime, 0.02); os.forEach((o) => o.stop(c.currentTime + 0.15)); };
  }

  private ambience() {
    const b = this.bus.ambience;
    const sea = this.loopNoise('lowpass', 420, 0.4, b, 0.8), wind = this.loopNoise('bandpass', 320, 0.5, b, 0.6), city = this.loopNoise('lowpass', 150, 0.5, b, 0.5), rain = this.loopNoise('highpass', 1800, 0.3, b), rainIn = this.loopNoise('bandpass', 700, 0.6, b, 0.9);
    const c = this.ctx!, cr = c.createGain(); cr.gain.value = 0; cr.connect(b);
    // Swell on the shore.
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 220; lfo.connect(lg).connect(sea.filter.frequency); lfo.start();
    const o = c.createOscillator(), am = c.createGain(), l2 = c.createOscillator(), lg2 = c.createGain(); o.frequency.value = 4300; o.type = 'sine'; am.gain.value = 0.5; l2.type = 'square'; l2.frequency.value = 17; lg2.gain.value = 0.5; l2.connect(lg2).connect(am.gain); o.connect(am).connect(cr); o.start(); l2.start();
    const birds = c.createGain(); birds.gain.value = 0; birds.connect(b);
    this.amb = { sea: sea.gain, wind: wind.gain, birds, city: city.gain, rain: rain.gain, rainIn: rainIn.gain, crickets: cr };
  }

  /** Levels 0..1 for each place sound. */
  setAmbience(a: { sea: number; wind: number; birds: number; city: number; rain: number; night: number }) {
    if (!this.ready || !this.amb) return;
    const t = this.ctx!.currentTime, m = this.amb;
    rampTo(m.sea.gain, a.sea * 0.35, t, 0.5); rampTo(m.wind.gain, a.wind * 0.22, t, 0.5); rampTo(m.city.gain, a.city * 0.5, t, 0.5); rampTo(m.rain.gain, a.rain * 0.07, t, 0.5); rampTo(m.rainIn.gain, a.rain * 0.13, t, 0.5);
    rampTo(m.birds.gain, a.birds * (1 - a.night) * (1 - a.rain) * 0.6, t, 0.5); rampTo(m.crickets.gain, a.birds * a.night * (1 - a.rain) * 0.012, t, 0.5);
    if (a.birds * (1 - a.night) > 0.1 && t > this.birdAt) {
      this.birdAt = t + 0.6 + this.rng.next() * 3.5;
      const f = 2400 + this.rng.next() * 2600, n = 2 + Math.floor(this.rng.next() * 4);
      for (let i = 0; i < n; i++) this.tone({ f0: f * (1 + this.rng.next() * 0.2), f1: f * (0.8 + this.rng.next() * 0.5), t: 0.07 + this.rng.next() * 0.08, gain: 0.05 + 0.05 * this.rng.next(), to: m.birds, delay: i * 0.13 });
    }
  }
}

/** Continuous sound of one car: engine layers, induction, tyres, wind. */
export class CarVoice {
  private layers: { src: AudioBufferSourceNode[]; gain: GainNode[]; rpm: number }[] = [];
  private out: GainNode;
  private filter: BiquadFilterNode;
  private panner: PannerNode | null = null;
  private tyre: ReturnType<Audio['loopNoise']>[] = [];
  private squeal: { o: OscillatorNode[]; g: GainNode; f: BiquadFilterNode } | null = null;
  private turbo: { o: OscillatorNode; g: GainNode } | null = null;
  private t = 0;

  /** `full` is the player's car; others get a positioned engine only. */
  constructor(private a: Audio, private def: CarDef, private full: boolean) {
    const c = a.ctx!;
    this.out = c.createGain(); this.out.gain.value = 0;
    this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 9000; this.filter.Q.value = 0.3;
    this.filter.connect(this.out);
    if (full) this.out.connect(a.bus.engine);
    else { this.panner = c.createPanner(); this.panner.panningModel = 'equalpower'; this.panner.distanceModel = 'inverse'; this.panner.refDistance = 7; this.panner.rolloffFactor = 1.3; this.panner.maxDistance = 400; this.out.connect(this.panner).connect(a.bus.engine); }
    for (const b of a.engineBuffers(def)) {
      const mk = (buf: AudioBuffer) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = true; g.gain.value = 0; s.connect(g).connect(this.filter); s.start(0, Math.random() * buf.duration); return [s, g] as const; };
      const l = mk(b.load), q = full ? mk(b.coast) : null;
      this.layers.push({ src: q ? [l[0], q[0]] : [l[0]], gain: q ? [l[1], q[1]] : [l[1]], rpm: b.rpm });
    }
    if (full) {
      const fx = a.bus.effects;
      this.tyre = [a.loopNoise('lowpass', 260, 0.7, fx, 0.7), a.loopNoise('bandpass', 1300, 0.7, fx), a.loopNoise('lowpass', 520, 0.8, fx, 0.55), a.loopNoise('bandpass', 520, 0.45, fx, 0.8), a.loopNoise('highpass', 2600, 0.4, fx)];
      const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 0.9; g.gain.value = 0; f.connect(g).connect(fx);
      const os = [820, 1040, 1290].map((h, i) => { const o = c.createOscillator(); o.type = i ? 'triangle' : 'sawtooth'; o.frequency.value = h; const og = c.createGain(); og.gain.value = [0.35, 0.5, 0.25][i]!; o.connect(og).connect(f); o.start(); return o; });
      this.squeal = { o: os, g, f };
      if (def.physics.engine.turbo > 0) { const o = c.createOscillator(), tg = c.createGain(); o.type = 'sine'; o.frequency.value = 4000; tg.gain.value = 0; o.connect(tg).connect(a.bus.engine); o.start(); this.turbo = { o, g: tg }; }
    }
  }

  place(x: number, y: number, z: number, lx: number, ly: number, lz: number, rx: number, rz: number) {
    // The listener stays at the origin; positions are given relative to the camera.
    if (!this.panner) return;
    const dx = x - lx, dy = y - ly, dz = z - lz, side = dx * rx + dz * rz, fwd = dx * rz - dz * rx;
    const t = this.a.ctx!.currentTime;
    rampTo(this.panner.positionX, side, t, 0.03); rampTo(this.panner.positionY, dy, t, 0.03); rampTo(this.panner.positionZ, -fwd, t, 0.03);
  }

  update(n: CarNoise, dt: number, inside = false, level = 1, doppler = 1) {
    const c = this.a.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime, L = this.layers, e = this.def.physics.engine, el = !!this.def.sound.electric;
    this.t += dt;
    const rpm = Math.max(el ? 60 : e.idle * 0.85, n.rpm) * (1 + 0.004 * Math.sin(this.t * 31) + 0.003 * Math.sin(this.t * 47)) * doppler;
    let i = 0;
    while (i < L.length - 2 && rpm > L[i + 1]!.rpm) i++;
    const k = clamp01((rpm - L[i]!.rpm) / (L[i + 1]!.rpm - L[i]!.rpm)), th = clamp01(n.throttle), x = rpm / e.redline;
    L.forEach((l, j) => {
      const w = j === i ? Math.cos((k * Math.PI) / 2) : j === i + 1 ? Math.sin((k * Math.PI) / 2) : 0;
      l.src.forEach((s) => rampTo(s.playbackRate, clamp(rpm / l.rpm, 0.25, 4), t, 0.015));
      if (l.gain.length === 2) { rampTo(l.gain[0]!.gain, w * Math.sqrt(th), t, 0.03); rampTo(l.gain[1]!.gain, w * Math.sqrt(1 - th) * 0.75, t, 0.03); } else rampTo(l.gain[0]!.gain, w * lerp(0.45, 1, th), t, 0.03);
    });
    const evGain = el ? smoothstep(1, 14, n.speed) * lerp(0.35, 0.8, th) : lerp(0.5, 1, clamp01(x)) * lerp(0.72, 1, th);
    rampTo(this.out.gain, evGain * 0.62 * level, t, 0.04);
    rampTo(this.filter.frequency, (inside ? 1500 : 5200) + (inside ? 2600 : 9000) * clamp01(x * 0.5 + th * 0.5), t, 0.05);
    if (!this.full) return;
    const v = n.speed, g = (q: number, val: number) => rampTo(this.tyre[q]!.gain.gain, val, t, 0.05), hard = n.airborne ? 0 : 1 - Math.max(n.gravel, n.grass);
    const open = inside ? 0.5 : 1;
    g(0, hard * clamp01(v / 55) * 0.42);
    g(1, (n.airborne ? 0 : n.gravel) * clamp01(v / 22) * 0.42 * open); rampTo(this.tyre[1]!.filter.frequency, 900 + v * 26, t);
    g(2, (n.airborne ? 0 : Math.max(n.grass, n.gravel * 0.8)) * clamp01(v / 25) * 0.7);
    g(3, clamp01((v - 12) / 95) ** 1.7 * 0.62 * (inside ? 0.7 : 1)); rampTo(this.tyre[3]!.filter.frequency, 280 + v * 11, t);
    g(4, hard * n.wet * clamp01(v / 30) * 0.17 * open);
    if (this.squeal) {
      const q = n.squeal * hard * (1 - n.wet * 0.75) * clamp01(v / 6);
      rampTo(this.squeal.g.gain, q * q * 0.3 * open, t, 0.04);
      const wob = 1 + 0.035 * Math.sin(this.t * 19) + 0.02 * Math.sin(this.t * 53) - 0.12 * (1 - q) + clamp01(v / 60) * 0.12;
      [820, 1040, 1290].forEach((h, j) => rampTo(this.squeal!.o[j]!.frequency, h * wob, t, 0.03));
    }
    if (this.turbo) { rampTo(this.turbo.g.gain, n.boost * th * 0.022 * (0.4 + this.def.sound.whine), t, 0.06); rampTo(this.turbo.o.frequency, 2600 + n.boost * 5200 * (0.5 + 0.5 * x), t, 0.05); }
  }

  silence() { if (this.a.ctx) { const t = this.a.ctx.currentTime; rampTo(this.out.gain, 0, t, 0.05); this.tyre.forEach((q) => rampTo(q.gain.gain, 0, t, 0.05)); if (this.squeal) rampTo(this.squeal.g.gain, 0, t, 0.03); if (this.turbo) rampTo(this.turbo.g.gain, 0, t, 0.03); } }

  dispose() {
    this.silence();
    const c = this.a.ctx!, at = c.currentTime + 0.3;
    this.layers.forEach((l) => l.src.forEach((s) => s.stop(at)));
    this.tyre.forEach((q) => q.src.stop(at));
    this.squeal?.o.forEach((o) => o.stop(at)); this.turbo?.o.stop(at);
    setTimeout(() => { this.out.disconnect(); this.panner?.disconnect(); this.tyre.forEach((q) => q.gain.disconnect()); this.squeal?.g.disconnect(); this.turbo?.g.disconnect(); }, 500);
  }
}
export { TAU };
