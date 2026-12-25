import { clamp01, lerp, TAU } from '../core/math';
import { Rng } from '../core/rng';
import type { CarSound } from '../data/cars';

export interface EngineLoop { rpm: number; load: Float32Array; coast: Float32Array; }

/** Two-pole resonator run in place over a ring buffer; `passes` lets the loop reach a steady state. */
function resonate(src: Float32Array, out: Float32Array, f: number, q: number, gain: number, sr: number) {
  const w = (TAU * f) / sr, a = Math.sin(w) / (2 * q), cw = Math.cos(w), a0 = 1 + a;
  const b0 = a / a0, b2 = -a / a0, a1 = (-2 * cw) / a0, a2 = (1 - a) / a0, n = src.length;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let p = 0; p < 3; p++) for (let i = 0; i < n; i++) {
    const x = src[i]!, y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    if (p === 2) out[i]! += y * gain;
  }
}
function lowpass(b: Float32Array, f: number, sr: number) {
  const k = 1 - Math.exp((-TAU * f) / sr);
  let y = 0;
  for (let p = 0; p < 3; p++) for (let i = 0; i < b.length; i++) { y += (b[i]! - y) * k; if (p === 2) b[i] = y; }
}

/** Firing order offsets as shares of a cycle, uneven for lumpy engines. */
function firing(c: CarSound): number[] {
  const n = c.cylinders, r = new Rng(n * 97 + Math.round(c.lump * 100));
  return Array.from({ length: n }, (_, i) => {
    // A cross-plane V8 pairs its pulses on each bank, which is where the burble comes from.
    const pair = n === 8 ? (i % 4 === 1 ? 0.25 : i % 4 === 2 ? -0.18 : 0) : i % 2 ? 0.1 : 0;
    return (i + pair * c.lump + (r.next() - 0.5) * 0.12 * c.lump) / n;
  });
}

/**
 * Renders seamless engine loops at a few speeds. Every cylinder fires a pressure pulse with its own
 * strength into a set of pipe resonances; the coasting version is softer and duller with a flutter.
 */
export function engineLoops(c: CarSound, idle: number, redline: number, sr: number): EngineLoop[] {
  if (c.electric) return electricLoops(redline, sr);
  const steps = 5, order = firing(c), out: EngineLoop[] = [];
  for (let s = 0; s < steps; s++) {
    const t = s / (steps - 1), rpm = idle * Math.pow((redline * 0.97) / idle, Math.pow(t, 0.85));
    const cycle = (120 / rpm) * sr, cycles = Math.max(6, Math.round((0.75 * sr) / cycle)), n = Math.round(cycle * cycles), rng = new Rng(1000 + s * 17 + c.cylinders);
    const strength = order.map(() => 1 - c.lump * 0.38 * rng.next() - 0.04 * rng.next());
    const make = (load: number) => {
      const src = new Float32Array(n), noise = new Float32Array(n);
      const attack = lerp(0.0007, 0.00022, load) * sr * (1 + c.lump * 0.5), decay = lerp(0.0032, 0.0021, load * c.rasp) * sr * (110 / c.body) ** 0.35;
      for (let k = 0; k < cycles; k++) order.forEach((o, i) => {
        const at = ((k + o) / cycles) * n + (rng.next() - 0.5) * 0.0004 * sr, amp = strength[i]! * lerp(0.42, 1, load) * (1 + (rng.next() - 0.5) * lerp(0.35, 0.12, load));
        const len = Math.min(n, Math.round(decay * 7));
        for (let j = 0; j < len; j++) {
          const e = (j < attack ? j / attack : Math.exp(-(j - attack) / decay)) * amp, q = (((Math.floor(at) + j) % n) + n) % n;
          // Pressure wave followed by its reflection from the open end of the pipe.
          src[q]! += e * Math.cos((j / decay) * 0.9);
          noise[q]! += e * e * (rng.next() * 2 - 1);
        }
      });
      const y = new Float32Array(n), f = c.body;
      for (let i = 0; i < n; i++) y[i] = src[i]! * 0.42;
      resonate(src, y, f, 2.2, 2.4, sr);
      resonate(src, y, f * 2.13, 3, 1.5, sr);
      resonate(src, y, f * 3.9, 3.5, lerp(0.7, 1.5, c.rasp) * lerp(0.6, 1, load), sr);
      resonate(src, y, f * 7.3 + rpm * 0.035, 3.2, 1.6 * c.rasp * load, sr);
      resonate(noise, y, 1900 + rpm * 0.12, 1.1, 1.3 * c.rasp * lerp(0.25, 1, load), sr);
      resonate(noise, y, 5200, 0.9, 0.55 * c.rasp * load * t, sr);
      // Valve gear and gears.
      const w = Math.round((rpm / 60) * c.cylinders * 0.5 * (n / sr)) || 1;
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU * w; y[i]! += (Math.sin(a * 4) * 0.02 + Math.sin(a * 7) * 0.014) * c.whine * t * 3; }
      lowpass(y, lerp(lerp(900, 2400, t), lerp(3200, 11000, clamp01(t * 0.6 + c.rasp * 0.4)), load), sr);
      return finish(y, lerp(1.5, 2.3, load * c.rasp));
    };
    out.push({ rpm, load: make(1), coast: make(0) });
  }
  return out;
}

/** Remove offset, saturate like a hot microphone, and level by loudness. */
function finish(y: Float32Array, drive: number) {
  let mean = 0, sq = 0;
  for (const v of y) mean += v;
  mean /= y.length;
  for (const v of y) sq += (v - mean) ** 2;
  const k = 0.32 / Math.sqrt(sq / y.length || 1);
  let sq2 = 0;
  for (let i = 0; i < y.length; i++) { const v = Math.tanh((y[i]! - mean) * k * drive); y[i] = v; sq2 += v * v; }
  const g = 0.25 / Math.sqrt(sq2 / y.length || 1);
  for (let i = 0; i < y.length; i++) y[i]! *= g;
  return y;
}

/** Motor whine: gear mesh orders over a low electrical hum. */
function electricLoops(redline: number, sr: number): EngineLoop[] {
  return [0.06, 0.22, 0.45, 0.72, 1].map((t) => {
    const rpm = redline * t, n = Math.round(sr * 0.8), base = Math.round((rpm / 60) * (n / sr)), rng = new Rng(7 + Math.round(t * 100));
    const make = (load: number) => {
      const y = new Float32Array(n), orders: [number, number][] = [[1, 0.25], [2.5, 0.5], [4, 0.75], [4.1, 0.35], [8, 0.4 * load], [12, 0.18 * load], [0.5, 0.35]];
      for (const [o, a] of orders) { const k = Math.max(1, Math.round(base * o)), ph = rng.next() * TAU; if ((k * sr) / n > 9000) continue; for (let i = 0; i < n; i++) y[i]! += Math.sin((i / n) * TAU * k + ph + 0.3 * Math.sin((i / n) * TAU * 3)) * a; }
      const hiss = new Float32Array(n);
      for (let i = 0; i < n; i++) hiss[i] = rng.next() * 2 - 1;
      resonate(hiss, y, 700 + 1400 * t, 1.4, 1.2 * load, sr);
      return finish(y, lerp(0.7, 1.1, load));
    };
    return { rpm, load: make(1), coast: make(0.25) };
  });
}
