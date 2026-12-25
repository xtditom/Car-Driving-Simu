import { approach, clamp, clamp01, curve, damp, lerp } from '../core/math';
import type { PhysicsSpec } from './spec';

const EFFICIENCY = 0.88;

/** Engine, clutch and gearbox. Turns throttle into torque at the driven wheels. */
export class Drivetrain {
  /** -1 reverse, 0 neutral, 1.. forward. */
  gear = 1;
  rpm: number;
  auto = true;
  boost = 0;
  /** 1 while torque flows, 0 with the clutch open. */
  clutch = 1;
  shiftTimer = 0;
  shiftedUp = false;
  shiftedDown = false;
  limiter = false;
  /** Engine load 0..1, for sound. */
  load = 0;
  /** Reflected engine inertia at one driven wheel. */
  extraInertia = 0;

  private peakTorque: number;
  private ratios: number[];
  private sinceShift = 1;

  constructor(private spec: PhysicsSpec, private powerScale: number) {
    const e = spec.engine;
    this.rpm = e.idle;
    let best = 0;
    for (let i = 1; i <= 100; i++) best = Math.max(best, curve(e.curve, i / 100) * (i / 100));
    this.peakTorque = (e.kw * 1000) / (best * e.redline * (Math.PI / 30));
    const r = spec.drive === 'FWD' ? spec.radiusF : spec.radiusR;
    this.ratios = spec.gearKmh.map((k) => ((e.redline * Math.PI) / 30 / (k / 3.6 / r)) * spec.finalDrive);
  }

  get gears() { return this.ratios.length; }

  ratio(g: number) {
    if (g === 0) return 0;
    return g < 0 ? -this.ratios[0]! * 1.05 : this.ratios[g - 1]!;
  }

  /** Torque at the crank for the given rpm and throttle, before turbo lag. */
  crankTorque(rpm: number, throttle: number) {
    const e = this.spec.engine;
    const n = rpm / e.redline;
    const full = this.peakTorque * this.powerScale * curve(e.curve, n);
    const drag = e.electric ? this.peakTorque * 0.1 : this.peakTorque * (0.05 + 0.13 * n);
    return full * throttle - drag * (1 - throttle);
  }

  request(dir: number) {
    const g = clamp(this.gear + dir, -1, this.gears);
    if (g === this.gear) return;
    if (dir < 0 && g > 0) {
      // Refuse a downshift that would over-rev the engine.
      const rpmNext = (this.rpm * this.ratio(g)) / (this.ratio(this.gear) || this.ratio(g));
      if (rpmNext > this.spec.engine.redline * 1.08) return;
    }
    this.shiftTo(g);
  }

  shiftTo(g: number) {
    if (g === this.gear) return;
    this.shiftedUp = g > this.gear;
    this.shiftedDown = g < this.gear;
    this.gear = g;
    this.shiftTimer = this.spec.engine.electric ? 0.04 : this.spec.shiftTime * (g > 1 ? 1 : 0.8);
    this.sinceShift = 0;
  }

  /**
   * @param wheelOmega mean speed of the driven wheels, rad/s
   * @param roadOmega wheel speed that matches the road, rad/s
   * @returns total torque for all driven wheels
   */
  update(dt: number, throttle: number, wheelOmega: number, roadOmega: number, driven: number): number {
    const e = this.spec.engine;
    this.shiftedUp = false;
    this.shiftedDown = false;
    this.sinceShift += dt;
    if (this.auto && this.gear > 0 && this.shiftTimer <= 0) this.autoShift(throttle, wheelOmega, roadOmega);

    const ratio = this.ratio(this.gear);
    const wheelRpm = Math.abs(wheelOmega * ratio) * (30 / Math.PI);
    let torque = 0;
    this.extraInertia = 0;

    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      this.clutch = 0;
      this.rpm = approach(this.rpm, Math.max(e.idle, wheelRpm), (e.redline * dt) / 0.16);
      this.load = damp(this.load, 0, 25, dt);
      this.boost = damp(this.boost, 0.35 * this.boost, 4, dt);
      return 0;
    }

    // Turbo: boost follows load and rpm with lag, and scales the upper part of the torque.
    const boostTarget = throttle * clamp01((this.rpm / e.redline - 0.2) / 0.3);
    this.boost = damp(this.boost, boostTarget, boostTarget > this.boost ? lerp(12, 3.2, e.turbo) : 6, dt);
    const boostMul = 1 - e.turbo * 0.38 * (1 - this.boost) * throttle;

    const launchRpm = lerp(e.idle, e.redline * 0.62, throttle);
    const slipping = !e.electric && this.gear !== 0 && Math.abs(this.gear) === 1 && wheelRpm < launchRpm;
    if (this.gear === 0 || slipping) {
      // Open or slipping clutch: the engine revs on its own, the clutch passes its torque on.
      const target = this.gear === 0 ? lerp(e.idle, e.redline * 1.01, throttle) : Math.max(launchRpm, wheelRpm);
      this.rpm = damp(this.rpm, target, this.gear === 0 ? 5 : 9, dt);
      this.clutch = this.gear === 0 ? 0 : 0.5;
      this.load = damp(this.load, throttle, 14, dt);
      if (this.gear === 0) return 0;
      torque = throttle > 0.02 ? this.crankTorque(this.rpm, throttle) * boostMul : wheelRpm > e.idle ? this.crankTorque(wheelRpm, 0) : 0;
    } else {
      this.clutch = 1;
      const target = Math.max(e.electric ? 0 : e.idle * 0.95, wheelRpm);
      this.rpm = approach(this.rpm, target, (e.redline * dt) / 0.08);
      this.limiter = wheelRpm > e.redline * 1.005 && throttle > 0.1;
      const t = this.limiter ? 0 : throttle;
      torque = this.crankTorque(this.rpm, t) * (t > 0 ? boostMul : 1);
      if (torque < 0 && wheelRpm < e.idle * 1.1) torque *= clamp01(wheelRpm / (e.idle * 1.1) - 0.3);
      this.load = damp(this.load, t, 18, dt);
      this.extraInertia = ((e.electric ? 0.05 : 0.12) * ratio * ratio) / driven;
    }
    // Engine drag always opposes the direction the driven wheels turn.
    const sign = torque < 0 ? Math.sign(wheelOmega || 1) : Math.sign(ratio);
    return Math.abs(torque) * (torque < 0 ? -1 : 1) * Math.abs(ratio) * EFFICIENCY * sign;
  }

  private autoShift(throttle: number, wheelOmega: number, roadOmega: number) {
    const e = this.spec.engine;
    if (this.gears === 1) return;
    const spinning = Math.abs(wheelOmega) > Math.abs(roadOmega) * 1.25 + 4;
    const red = e.redline;
    const now = Math.abs(wheelOmega * this.ratio(this.gear)) * (30 / Math.PI);
    const road = Math.abs(roadOmega) * (30 / Math.PI);
    const up = red * lerp(0.52, 0.965, clamp01(throttle * 1.15));
    if (this.gear < this.gears && now > up && this.sinceShift > 0.35) {
      // While the tyres spin, only shift if the car is really that fast or the engine is at the limit for a while.
      if (!spinning || (now > red * 0.99 && this.sinceShift > 1.2 && road * this.ratio(this.gear) > red * 0.55)) this.shiftTo(this.gear + 1);
    } else if (this.gear > 1 && this.sinceShift > 0.4) {
      const lower = road * this.ratio(this.gear - 1);
      const want = red * lerp(0.34, 0.8, clamp01(throttle));
      if (lower < want) this.shiftTo(this.gear - 1);
    }
  }
}
