import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import type { PhysicsSpec } from '../physics/spec';
import { Surface, SURFACES } from '../physics/surfaces';
import type { Vehicle } from '../physics/vehicle';
import type { Figures } from './bench';
import { idx, STEP, Tracker, type Route } from './route';

const G = 9.81;

/** How well a rival drives. */
export interface Skill { /** Share of the grip used in corners. */ corner: number; /** Share of the braking used. */ brake: number; /** Engine power left. */ power: number; /** Wandering off the line, metres. */ wander: number; }
export const SKILL: Record<'easy' | 'normal' | 'hard', Skill> = {
  easy: { corner: 0.76, brake: 0.62, power: 0.86, wander: 0.55 },
  normal: { corner: 0.88, brake: 0.76, power: 0.96, wander: 0.3 },
  hard: { corner: 0.965, brake: 0.88, power: 1, wander: 0.12 },
};

/** Fastest sensible speed at every sample for one car. */
export function speedPlan(r: Route, spec: PhysicsSpec, f: Figures, power: number, sk: Skill, wet = 0): Float32Array {
  const n = r.n, v = new Float32Array(n), m = spec.mass, kd = (0.6 * (spec.aero.dfF + spec.aero.dfR)) / m, top = f.top / 3.6;
  const mu = (i: number) => { const S = SURFACES[r.loose[i]! ? Surface.Gravel : Surface.Asphalt]!; return lerp(S.road, S.knobby, clamp01(spec.tyre.terrain)) * lerp(1, S.wet, wet); };
  // Lateral grip was measured at 25 m/s, so take the downforce of that speed out again.
  const base = f.grip * G - kd * 625 * f.grip, latAt = (i: number, q: number) => (base + kd * q * q * f.grip) * mu(i), brk = (27.78 ** 2 / (2 * f.brake)) * sk.brake;
  for (let i = 0; i < n; i++) {
    const k = Math.abs(r.k[i]!) + 1e-5, g = f.grip * mu(i) * kd, a = base * mu(i) * sk.corner;
    // v²k = a + g v² solved for v.
    const den = k - g * sk.corner; v[i] = den <= 1e-5 ? top : Math.min(top, Math.sqrt(a / den));
  }
  const room = (i: number, q: number) => { const lat = (q * q * Math.abs(r.k[i]!)) / latAt(i, q); return Math.sqrt(Math.max(0.05, 1 - Math.min(1, lat) ** 2)); };
  const slope = (i: number) => { const a = idx(r, i - 3), b = idx(r, i + 3); return ((r.y[b]! - r.y[a]!) / (6 * STEP)) * G; };
  // Twice round so that closed routes meet up.
  for (let p = 0; p < (r.loop ? 2 : 1); p++) for (let i = n - 1; i >= 0; i--) {
    if (!r.loop && i === n - 1) continue;
    const j = idx(r, i + 1), q = v[j]!, a = Math.max(1.5, brk * mu(i) * room(i, q) + (kd * q * q) * sk.brake * 0.6 + slope(i));
    v[i] = Math.min(v[i]!, Math.sqrt(q * q + 2 * a * STEP));
  }
  void power;
  return v;
}

/** Rough lap or stage time of a plan, with the car's own acceleration. */
export function planTime(r: Route, plan: Float32Array, spec: PhysicsSpec, f: Figures, power: number, laps = 1, start = 0): number {
  let v = start, t = 0;
  for (let l = 0; l < laps; l++) for (let i = 0; i < r.n - (r.loop ? 0 : 1); i++) {
    const a = Math.max(0, Math.min(f.grip * 7, (spec.engine.kw * 850 * power) / (spec.mass * Math.max(4, v))) - (0.6 * spec.aero.cda * v * v) / spec.mass - 0.15);
    const nv = Math.min(plan[idx(r, i + 1)]!, Math.sqrt(v * v + 2 * a * STEP)); t += (2 * STEP) / Math.max(1, v + nv); v = nv;
  }
  return t;
}

/** What drivers know about each other. */
export interface Rival { s: number; u: number; speed: number; length: number; width: number; lap: number; }

/** Rule-based racing driver: follows the line, brakes for corners, passes and gets itself unstuck. */
export class Driver implements Rival {
  readonly track: Tracker;
  s = 0; u = 0; lap = 0; speed = 0;
  readonly length: number; readonly width: number;
  /** Sideways shift from the racing line for passing or giving room. */
  private shift = 0;
  private wantShift = 0;
  private stuck = 0;
  private reverse = 0;
  private lost = 0;
  private phase = Math.random() * 50;
  private t = 0;
  private side: -1 | 0 | 1 = 0;
  /** Set when the driver gives up and wants to be put back on the road. */
  helpless = false;
  /** Lifts off, for cooling down after the finish. */
  limit = Infinity;
  /** Small pace change from the mode, 1 is normal. */
  pace = 1;

  constructor(readonly v: Vehicle, readonly r: Route, private plan: Float32Array, private sk: Skill) {
    this.track = new Tracker(r); this.length = v.spec.length; this.width = v.spec.width;
    v.directSteer = true; v.powerCut = sk.power; v.drive.auto = true;
    v.assists = { ...v.assists, tc: true, abs: true, stability: true };
  }

  relocate() { const p = this.v.pose; this.track.find(p.x, p.z, p.y); this.shift = this.wantShift = this.track.u - this.r.u[this.track.i]!; this.stuck = this.reverse = this.lost = 0; this.helpless = false; this.s = this.track.s; }

  step(dt: number, others: readonly Rival[]) {
    const v = this.v, r = this.r, c = v.controls, p = v.pose, V = v.speed;
    this.t += dt;
    const was = this.track.s;
    this.track.update(p.x, p.z);
    if (r.loop) { if (was > r.length * 0.75 && this.track.s < r.length * 0.25) this.lap++; else if (was < r.length * 0.25 && this.track.s > r.length * 0.75) this.lap--; }
    this.s = this.track.s; this.u = this.track.u; this.speed = V;
    const i = this.track.i;

    // Speed to hold here, looking a moment ahead.
    const ahead = idx(r, i + Math.round((V * 0.14) / STEP)), after = idx(r, ahead + 4);
    let want = Math.min(this.plan[i]!, this.plan[ahead]!) * this.pace, need = Math.max(0, (this.plan[ahead]! ** 2 - this.plan[after]! ** 2) / (16 * 1));
    want = Math.min(want, this.limit);
    want = this.traffic(others, want, i);
    // Running wide: slow down until the car is back on the road.
    const wide = Math.abs(this.u) - r.hw[i]! + this.width / 2; if (wide > 0.4) want = Math.min(want, Math.max(9, V + 1 - wide * 1.4));

    // Ease the shift so that lane changes stay smooth at speed.
    const rate = lerp(2.2, 3.6, smoothstep(5, 40, V));
    this.shift += clamp(this.wantShift - this.shift, -rate * dt, rate * dt);
    const L = clamp(3.5 + V * 0.42, 6, 46), j = idx(r, i + Math.round(L / STEP)), roomy = Math.max(0.3, r.hw[j]! - this.width / 2 - 0.35);
    const w = Math.sin((this.t + this.phase) * 0.35) * this.sk.wander, uT = clamp(r.u[j]! + this.shift + w, -roomy, roomy);
    const gx = r.x[j]! - r.tz[j]! * uT - p.x, gz = r.z[j]! + r.tx[j]! * uT - p.z;
    const h = v.heading, fx = -Math.sin(h), fz = -Math.cos(h), fwd = gx * fx + gz * fz, right = gx * -fz + gz * fx, d2 = Math.max(9, gx * gx + gz * gz);
    // Pure pursuit gives the bend; the tyre model gives the slip angle that makes it.
    const S = v.spec, bend = fwd > 0 ? (2 * right) / d2 : Math.sign(right || 1) * 0.3, surf = SURFACES[v.wheels[0]!.surface]!, mu = S.tyre.mu * lerp(surf.road, surf.knobby, clamp01(S.tyre.terrain)) * lerp(1, surf.wet, v.wet);
    const lock = (S.steer.lock * Math.PI) / 180, geo = Math.atan(S.wheelbase * bend), use = clamp((bend * V * V) / (mu * G * 0.98), -1, 1);
    const lf = -v.wheels[0]!.z, align = Math.atan2(v.lateralSpeed + v.yawRate * lf, Math.max(3, v.forwardSpeed)), slip = v.slipFor(use);
    const k = smoothstep(4, 11, v.forwardSpeed);
    c.steer = clamp(lerp(geo, align + slip * 1.05, k) / lock, -1, 1);

    // Pedals.
    const err = want - V, slide = smoothstep(0.1, 0.35, Math.abs(v.beta)) * k;
    // Easing off before a braking point only makes sense close to the planned speed.
    // Only the grip that the bend leaves over can go into the throttle. Matters for strong cars and on loose ground.
    const push = (S.engine.kw * 1000) / (S.mass * Math.max(9, V)), left = Math.sqrt(Math.max(0.05, 1 - use * use)) * mu * G * 1.15, foot = lerp(1, clamp01(left / push), k);
    if (err > -0.4) { c.throttle = Math.min(foot, clamp01(0.32 + err * 0.6)) * (1 - slide * 0.6) * (need > 2 && err < 2.5 ? 0.4 : 1); c.brake = 0; }
    else { c.throttle = 0; c.brake = clamp01((-err - 0.4) * 0.28 + need * 0.055); }
    c.handbrake = 0;
    if (this.limit <= 0 && V < 1) { c.brake = 0; c.throttle = 0; c.handbrake = 1; return; }
    this.recover(dt, right);
  }

  /** Works out who is in the way and where to go. Returns the speed to hold. */
  private traffic(others: readonly Rival[], want: number, i: number): number {
    const r = this.r, hw = r.hw[i]!, V = this.speed;
    let shift = 0, block: Rival | null = null, gap = 1e9;
    let lo = -1e9, hi = 1e9;
    for (const o of others) {
      if (o === this) continue;
      let ds = o.s - this.s;
      if (r.loop) { if (ds > r.length / 2) ds -= r.length; else if (ds < -r.length / 2) ds += r.length; }
      const len = (o.length + this.length) / 2, wid = (o.width + this.width) / 2 + 0.55;
      if (Math.abs(ds) < len + 1.2) {
        // Alongside: hold a gap.
        if (o.u > this.u) hi = Math.min(hi, o.u - wid); else lo = Math.max(lo, o.u + wid);
      } else if (ds > 0 && ds < len + 8 + Math.max(0, V - o.speed) * 2.6 + V * 0.25 && ds < gap && Math.abs(o.u - (r.u[i]! + this.shift)) < wid + 0.4) { gap = ds; block = o; }
    }
    if (block) {
      const wid = (block.width + this.width) / 2 + 0.9, left = block.u - wid + hw - this.width / 2, right = hw - this.width / 2 - (block.u + wid), line = r.u[idx(r, i + 12)]!;
      if (!this.side || (this.side < 0 ? left : right) < 0) this.side = left < 0 && right < 0 ? 0 : right < 0 ? -1 : left < 0 ? 1 : Math.abs(block.u - wid - line) < Math.abs(block.u + wid - line) ? -1 : 1;
      if (this.side) shift = block.u + this.side * wid - r.u[i]!;
      const clear = Math.abs(this.u - block.u) > (block.width + this.width) / 2 + 0.25, close = gap - (block.length + this.length) / 2;
      // Follow at a safe distance until there is room.
      if (!clear) want = Math.min(want, block.speed + Math.max(-4, (close - 1.5 - V * 0.09) * 0.9));
    } else this.side = 0;
    if (lo > -1e8 || hi < 1e8) { const at = r.u[i]! + shift; if (at < lo) shift = lo - r.u[i]!; else if (at > hi) shift = hi - r.u[i]!; }
    this.wantShift = clamp(shift, -2 * hw, 2 * hw);
    return want;
  }

  private recover(dt: number, right: number) {
    const v = this.v, c = v.controls, off = Math.abs(this.u) > this.r.hw[this.track.i]! + 9;
    if (this.reverse > 0) {
      this.reverse -= dt;
      c.throttle = 0; c.brake = 0.8; c.steer = clamp(-Math.sign(right), -1, 1) * 0.8;
      return;
    }
    this.stuck = v.speed < 1.6 && this.limit > 2 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
    this.lost = off || v.upY < 0.3 || this.stuck > 0.5 ? this.lost + dt : Math.max(0, this.lost - dt);
    if (this.stuck > 1.9) { this.reverse = 1.3; this.stuck = 0; }
    if (this.lost > 5) this.helpless = true;
  }
}
