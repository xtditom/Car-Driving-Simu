import type { CarActor } from './actor';

const RATE = 20;
/** Numbers kept per car and frame. */
export const FILM = { x: 0, y: 1, z: 2, qx: 3, qy: 4, qz: 5, qw: 6, steer: 7, speed: 8, hub: 9, rpm: 13, load: 14, slip: 15, flags: 16, loose: 17, size: 18 } as const;
const S = FILM.size;

/** Records what every car does, so that it can be watched again. Keeps the last few minutes. */
export class Film {
  readonly cars: CarActor[] = [];
  private data: Float32Array[] = [];
  private head = 0;
  private count = 0;
  private acc = 0;
  private readonly cap: number;
  /** Position while playing, seconds from the start of the film. */
  t = 0;
  rate = 1;

  constructor(cars: readonly CarActor[], seconds = 300) {
    this.cap = seconds * RATE;
    for (const c of cars) { this.cars.push(c); this.data.push(new Float32Array(this.cap * S)); }
  }
  get length() { return Math.max(0, (this.count - 1) / RATE); }

  record(dt: number) {
    if ((this.acc += dt) < 1 / RATE - 1e-6) return;
    this.acc = Math.max(0, this.acc - 1 / RATE);
    const o = this.head * S;
    this.cars.forEach((c, i) => {
      const d = this.data[i]!, v = c.vehicle, p = v.pose; let slip = 0, loose = 0;
      for (const w of v.wheels) if (w.contact) { slip = Math.max(slip, Math.min(1, Math.max(0, (w.rho - 1.05) / 1.05)) * Math.min(1, w.slide / 3.5)); if (w.surface > 2) loose = Math.max(loose, w.surface); }
      d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = p.qx; d[o + 4] = p.qy; d[o + 5] = p.qz; d[o + 6] = p.qw;
      d[o + 7] = v.wheels[0]!.steer; d[o + 8] = v.forwardSpeed; for (let k = 0; k < 4; k++) d[o + 9 + k] = v.wheels[k]!.hubY;
      d[o + 13] = v.drive.rpm; d[o + 14] = v.drive.load; d[o + 15] = slip; d[o + 16] = (v.controls.brake > 0.05 && !v.reversing ? 1 : 0) + (c.lightsOn ? 2 : 0); d[o + 17] = loose;
    });
    this.head = (this.head + 1) % this.cap; this.count = Math.min(this.cap, this.count + 1);
  }

  /** Values of car `i` at `t` seconds. */
  at(i: number, t: number, out: Float32Array): Float32Array {
    const f = Math.min(Math.max(0, t * RATE), Math.max(0, this.count - 1.001)), k = Math.floor(f), u = f - k, start = (this.head - this.count + this.cap) % this.cap, d = this.data[i]!, a = ((start + k) % this.cap) * S, b = ((start + Math.min(k + 1, this.count - 1)) % this.cap) * S;
    const flip = d[a + 3]! * d[b + 3]! + d[a + 4]! * d[b + 4]! + d[a + 5]! * d[b + 5]! + d[a + 6]! * d[b + 6]! < 0 ? -1 : 1;
    // A reset jumps; blending across it would show a flying car.
    const jump = Math.hypot(d[b]! - d[a]!, d[b + 2]! - d[a + 2]!) > 9, w = jump ? (u < 0.5 ? 0 : 1) : u;
    for (let n = 0; n < S; n++) { const g = n >= 3 && n <= 6 ? flip : 1; out[n] = d[a + n]! + (d[b + n]! * g - d[a + n]!) * w; }
    out[16] = d[a + 16]!; out[17] = d[a + 17]!;
    return out;
  }

  /** Moves on and hands every car its frame. Starts again at the end. */
  play(dt: number) {
    this.t += dt * this.rate;
    if (this.t > this.length) this.t = 0; else if (this.t < 0) this.t = 0;
    this.cars.forEach((c, i) => { this.at(i, this.t, (c.film ??= new Float32Array(S))); });
  }
  stop() { for (const c of this.cars) c.film = null; }
}
