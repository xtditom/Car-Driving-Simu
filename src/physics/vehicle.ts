import type RAPIER from '@dimforge/rapier3d-compat';
import { approach, clamp, clamp01, damp, DEG, G, lerp, smoothstep } from '../core/math';
import { noise2 } from '../core/noise';
import { Drivetrain } from './drivetrain';
import { DEFAULT_ASSISTS, type Assists, type Controls, type PhysicsSpec, type WheelState } from './spec';
import { makeHit, Surface, SURFACES, type Ground } from './surfaces';
import { shape, tyreForce, V_MIN, type TyreOut } from './tyre';

const RHO_AIR = 1.225;
const SPIN_SUBSTEPS = 4;

export interface Pose { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; }
export interface Impact { strength: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; scrape: number; }

const tmpOut: TyreOut = { fx: 0, fy: 0, rho: 0 };
const hit = makeHit();

/**
 * One car. Local axes: +x right, +y up, -z forward. The body origin is the centre of mass.
 * Forces are summed here and handed to Rapier as one impulse and one torque impulse per step.
 */
export class Vehicle {
  readonly body: RAPIER.RigidBody;
  readonly drive: Drivetrain;
  readonly wheels: WheelState[] = [];
  readonly controls: Controls = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  assists: Assists = { ...DEFAULT_ASSISTS };
  /** The driver's own setting for how fast keys turn the wheel. */
  steerPace = 1;
  /** AI and replays set the wheel angle directly. */
  directSteer = false;

  readonly pose: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  readonly prev: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };

  // Telemetry, refreshed every step.
  speed = 0;
  forwardSpeed = 0;
  lateralSpeed = 0;
  yawRate = 0;
  /** Body slip angle in radians, negative when the nose points right of travel. */
  beta = 0;
  accLong = 0;
  accLat = 0;
  steerAngle = 0;
  grounded = 0;
  airTime = 0;
  driftIntent = 0;
  tcActive = 0;
  absActive = 0;
  reversing = false;
  upY = 1;
  impact: Impact | null = null;
  /** Extra force from slipstream, 0..1 drag reduction. */
  draft = 0;
  /** Set by AI difficulty and similar. */
  gripScale = 1;
  powerCut = 1;

  /** Middle of the bodywork behind the centre of mass, metres. */
  readonly bodyMid: number;

  private steerInput = 0;
  private inertia: { x: number; y: number; z: number };
  private shapeCache = SURFACES.map((s) => ({ c: 0, b: 0, s }));
  private lastV = { x: 0, y: 0, z: 0 };
  private expect = { x: 0, y: 0, z: 0 };
  private reverseHold = 0;

  constructor(
    readonly spec: PhysicsSpec,
    readonly ground: Ground,
    private world: RAPIER.World,
    R: typeof RAPIER,
    powerScale = 1,
    collisionGroups = 0xffffffff,
  ) {
    const { mass, length, width, height, cgHeight } = spec;
    const bodyDesc = R.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true);
    this.body = world.createRigidBody(bodyDesc);
    // Inertia of a box, slightly concentrated because the engine and cabin sit near the middle.
    const k = mass / 12;
    this.inertia = {
      x: k * (length * length * 0.92 + height * height),
      y: k * (length * length * 0.92 + width * width),
      z: k * (width * width + height * height) * 1.15,
    };
    this.body.setAdditionalMassProperties(mass, { x: 0, y: 0, z: 0 }, this.inertia, { x: 0, y: 0, z: 0, w: 1 }, true);
    // Middle of the bodywork relative to the centre of mass.
    const mid = (this.bodyMid = spec.wheelbase * spec.weightFront + (length - spec.wheelbase - spec.overhang) - length / 2);
    const floor = spec.clearance + 0.12;
    const waist = spec.clearance + (height - spec.clearance) * 0.62;
    const r = 0.1;
    const lower = R.ColliderDesc.roundCuboid(width / 2 - r, (waist - floor) / 2 - r, length / 2 - r, r)
      .setTranslation(0, (waist + floor) / 2 - cgHeight, mid);
    const cabin = R.ColliderDesc.roundCuboid(width * 0.36 - r, (height - waist) / 2 + 0.05 - r * 0.5, length * 0.22 - r, r)
      .setTranslation(0, (height + waist) / 2 - cgHeight - 0.05, mid + length * 0.05);
    for (const c of [lower, cabin]) {
      c.setDensity(0).setFriction(0.18).setRestitution(0.12).setCollisionGroups(collisionGroups);
      world.createCollider(c, this.body);
    }

    const a = spec.wheelbase * (1 - spec.weightFront), b = spec.wheelbase * spec.weightFront;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      this.wheels.push({
        x: (i % 2 === 0 ? -1 : 1) * (spec.track / 2), z: front ? -a : b,
        radius: front ? spec.radiusF : spec.radiusR, front,
        driven: spec.drive === 'AWD' || (spec.drive === 'FWD') === front,
        contact: false, surface: 0, road: -1, compression: 0, hubY: (front ? spec.radiusF : spec.radiusR) - cgHeight,
        load: 0, omega: 0, spin: 0, steer: 0, rho: 0, slipRatio: 0, slipAngle: 0, slide: 0, fx: 0, fy: 0, cx: 0, cy: 0, cz: 0,
      });
    }
    this.drive = new Drivetrain(spec, powerScale);
    for (const e of this.shapeCache) Object.assign(e, shape(spec.tyre.falloff, e.s.loose));
  }

  dispose() { this.world.removeRigidBody(this.body); }

  /** Put the car on the ground at x, z facing `heading` (0 faces north, positive turns left). */
  place(x: number, z: number, heading: number, yRef = 1e4, speed = 0) {
    this.ground.query(x, z, yRef, hit);
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    // Tilt the body to the ground plane.
    const nx = hit.nx, ny = hit.ny, nz = hit.nz;
    let qx = nz, qy = 0, qz = -nx, qw = 1 + ny;
    const l = Math.hypot(qx, qy, qz, qw);
    qx /= l; qy /= l; qz /= l; qw /= l;
    const hy = Math.sin(heading / 2), hw = Math.cos(heading / 2);
    const q = { x: qx * hw - qz * hy, y: qw * hy + qy * hw, z: qz * hw + qx * hy, w: qw * hw - qy * hy };
    const p = { x: x + nx * this.spec.cgHeight, y: hit.y + ny * this.spec.cgHeight + 0.02, z: z + nz * this.spec.cgHeight };
    this.body.setTranslation(p, true);
    this.body.setRotation(q, true);
    this.body.setLinvel({ x: fx * speed, y: 0, z: fz * speed }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of this.wheels) { w.omega = speed / w.radius; w.load = 0; }
    this.drive.gear = 1;
    this.drive.shiftTimer = 0;
    this.drive.rpm = this.spec.engine.idle;
    if (speed > 5) {
      while (this.drive.gear < this.drive.gears && speed * 3.6 > this.spec.gearKmh[this.drive.gear - 1]! * 0.8) this.drive.gear++;
    }
    this.steerInput = 0;
    this.steerAngle = 0;
    this.driftIntent = 0;
    this.airTime = 0;
    this.impact = null;
    this.lastV = { x: fx * speed, y: 0, z: fz * speed };
    this.expect = { ...this.lastV };
    this.readPose(this.pose);
    Object.assign(this.prev, this.pose);
    this.speed = speed;
    this.forwardSpeed = speed;
  }

  get wet() { return this.ground.wetness; }
  /** Front slip angle that makes this share (-1..1) of the grip on the surface under the front wheels. */
  slipFor(use: number) {
    const f = this.wheels[0]!.surface, { c, b } = this.shapeCache[f]!;
    return ((Math.sign(use) * Math.tan(Math.asin(Math.min(Math.abs(use), 0.985)) / c)) / b) * Math.atan(this.spec.tyre.peakAngle * SURFACES[f]!.peakScale);
  }
  get heading() {
    const p = this.pose;
    return Math.atan2(2 * (p.qw * p.qy + p.qx * p.qz), 1 - 2 * (p.qx * p.qx + p.qy * p.qy));
  }

  private readPose(o: Pose) {
    const t = this.body.translation(), r = this.body.rotation();
    o.x = t.x; o.y = t.y; o.z = t.z;
    o.qx = r.x; o.qy = r.y; o.qz = r.z; o.qw = r.w;
  }

  /** Call before the Rapier step. */
  step(dt: number) {
    const s = this.spec, body = this.body, m = s.mass;
    Object.assign(this.prev, this.pose);
    const p = this.pose;
    const v = body.linvel(), w = body.angvel();
    const { qx, qy, qz, qw } = p;
    // Rotation matrix columns: right, up, back.
    const rx = 1 - 2 * (qy * qy + qz * qz), ry = 2 * (qx * qy + qw * qz), rz = 2 * (qx * qz - qw * qy);
    const ux = 2 * (qx * qy - qw * qz), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qw * qx);
    const bx = 2 * (qx * qz + qw * qy), by = 2 * (qy * qz - qw * qx), bz = 1 - 2 * (qx * qx + qy * qy);
    const fx = -bx, fy = -by, fz = -bz;
    this.upY = uy;

    const vF = v.x * fx + v.y * fy + v.z * fz;
    const vR = v.x * rx + v.y * ry + v.z * rz;
    this.forwardSpeed = vF;
    this.lateralSpeed = vR;
    const speed = (this.speed = Math.hypot(v.x, v.y, v.z));
    const yawR = (this.yawRate = -(w.x * ux + w.y * uy + w.z * uz));
    this.beta = speed > 1.5 ? Math.atan2(vR, Math.abs(vF)) : 0;

    this.updateIntent(dt, vF, speed);
    const { throttle, brake } = this.pedals(dt, vF);
    const delta = this.updateSteer(dt, vF, vR, yawR);

    // Sums of force and torque in world space.
    let Fx = 0, Fy = 0, Fz = 0, Tx = 0, Ty = 0, Tz = 0;
    const add = (ax: number, ay: number, az: number, px: number, py: number, pz: number) => {
      Fx += ax; Fy += ay; Fz += az;
      Tx += py * az - pz * ay;
      Ty += pz * ax - px * az;
      Tz += px * ay - py * ax;
    };

    // Suspension.
    const wet = this.ground.wetness;
    let grounded = 0;
    const comp: number[] = [0, 0, 0, 0];
    const nrm: [number, number, number][] = [];
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i]!;
      const fr = wh.front ? s.susp.freqF : s.susp.freqR;
      const om = fr * Math.PI * 2;
      const sag = G / (om * om);
      // Lowest point of the tyre at full droop, relative to the centre of mass.
      const ly = -s.cgHeight - sag;
      const ox = rx * wh.x + ux * ly + bx * wh.z, oy = ry * wh.x + uy * ly + by * wh.z, oz = rz * wh.x + uz * ly + bz * wh.z;
      const px = p.x + ox, py = p.y + oy, pz = p.z + oz;
      this.ground.query(px + ux * sag, pz + uz * sag, p.y + oy + uy * (sag + wh.radius) + 0.35, hit);
      const sf = SURFACES[hit.surface]!;
      let gy = hit.y;
      if (sf.bump > 0) {
        const n = noise2(px * sf.bumpFreq, pz * sf.bumpFreq, 3) + 0.4 * noise2(px * sf.bumpFreq * 3.1, pz * sf.bumpFreq * 3.1, 9);
        gy += n * sf.bump * clamp01(speed / 4);
      }
      const un = ux * hit.nx + uy * hit.ny + uz * hit.nz;
      nrm.push([hit.nx, hit.ny, hit.nz]);
      wh.surface = hit.surface;
      wh.road = hit.road;
      const pen = un > 0.25 ? -((px - (px + ux * sag)) * hit.nx + (py - gy) * hit.ny + (pz - (pz + uz * sag)) * hit.nz) / un : -1;
      wh.contact = pen > 0;
      comp[i] = Math.max(0, pen);
    }
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i]!;
      const fr = wh.front ? s.susp.freqF : s.susp.freqR, zeta = wh.front ? s.susp.dampF : s.susp.dampR;
      const corner = (m * (wh.front ? s.weightFront : 1 - s.weightFront)) / 2;
      const om = fr * Math.PI * 2, k = corner * om * om, sag = G / (om * om);
      const c = comp[i]!;
      const shown = clamp(c, 0, s.susp.travel + 0.03);
      wh.compression = shown;
      wh.hubY = damp(wh.hubY, -s.cgHeight - sag + wh.radius + shown, wh.contact ? 60 : 14, dt);
      if (!wh.contact) { wh.load = 0; continue; }
      grounded++;
      const n = nrm[i]!;
      const ly = -s.cgHeight - sag + c;
      const ox = rx * wh.x + ux * ly + bx * wh.z, oy = ry * wh.x + uy * ly + by * wh.z, oz = rz * wh.x + uz * ly + bz * wh.z;
      wh.cx = p.x + ox; wh.cy = p.y + oy; wh.cz = p.z + oz;
      const vx = v.x + w.y * oz - w.z * oy, vy = v.y + w.z * ox - w.x * oz, vz = v.z + w.x * oy - w.y * ox;
      const vn = clamp(vx * n[0] + vy * n[1] + vz * n[2], -5, 5);
      const cc = 2 * zeta * corner * om * (vn > 0 ? 1.25 : 0.85);
      let N = k * c - cc * vn;
      const other = comp[i ^ 1]!;
      N += k * (wh.front ? s.susp.arbF : s.susp.arbR) * (c - other);
      if (c > s.susp.travel) N += k * 7 * (c - s.susp.travel) - corner * 14 * Math.min(0, vn);
      N = clamp(N, 0, m * G * 5);
      wh.load = N;
      add(n[0] * N, n[1] * N, n[2] * N, ox, oy, oz);
    }
    this.grounded = grounded;

    // Drivetrain.
    let sumW = 0, nd = 0;
    for (const wh of this.wheels) if (wh.driven) { sumW += wh.omega; nd++; }
    const rad = s.drive === 'FWD' ? s.radiusF : s.radiusR;
    const engineT = this.drive.update(dt, throttle * this.powerCut, sumW / nd, vF / rad, nd);
    const torque = [0, 0, 0, 0];
    const frontShare = s.drive === 'AWD' ? s.awdFront : s.drive === 'FWD' ? 1 : 0;
    const hb = this.controls.handbrake;
    let tcHit = 0, absHit = 0;

    // Tyres.
    let axL = 0, axR = 0, muAvg = 0;
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i]!;
      const share = wh.front ? frontShare : 1 - frontShare;
      torque[i] = (engineT * share) / 2;
      if (hb > 0.1 && s.drive === 'AWD' && !wh.front) torque[i] = 0;
    }
    // Locking between left and right, and front and rear for AWD.
    const lock = (a: number, b: number, c: number) => {
      const t = clamp((this.wheels[a]!.omega - this.wheels[b]!.omega) * c, -2500, 2500);
      torque[a]! -= t;
      torque[b]! += t;
    };
    const lk = 160 * s.diffLock;
    if (frontShare > 0) lock(0, 1, lk * 0.5);
    if (frontShare < 1) lock(2, 3, lk);
    if (s.drive === 'AWD' && hb < 0.1) { lock(0, 2, 40); lock(1, 3, 40); }

    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i]!;
      const sf = SURFACES[wh.surface]!;
      const inertia = 0.75 * 22 * wh.radius * wh.radius * (wh.radius / 0.33) + (wh.driven ? this.drive.extraInertia : 0);
      const brakeTotal = s.brakes.g * m * G * wh.radius;
      let brakeT = (brake * brakeTotal * (wh.front ? s.brakes.biasFront : 1 - s.brakes.biasFront)) / 2;
      const hbT = wh.front ? 0 : hb * m * G * wh.radius * 0.7;
      wh.steer = wh.front ? delta : 0;

      if (!wh.contact) {
        const T = torque[i]!;
        wh.omega += (dt * T) / inertia;
        const bt = brakeT + hbT + 6;
        wh.omega = approach(wh.omega, 0, (dt * bt) / inertia);
        wh.spin += wh.omega * dt;
        wh.rho = 0; wh.slide = 0; wh.fx = 0; wh.fy = 0; wh.slipRatio = 0; wh.slipAngle = 0;
        continue;
      }
      const n = nrm[i]!;
      const cs = Math.cos(wh.steer), sn = Math.sin(wh.steer);
      let wx = fx * cs + rx * sn, wy = fy * cs + ry * sn, wz = fz * cs + rz * sn;
      const d = wx * n[0] + wy * n[1] + wz * n[2];
      wx -= n[0] * d; wy -= n[1] * d; wz -= n[2] * d;
      const il = 1 / (Math.hypot(wx, wy, wz) || 1);
      wx *= il; wy *= il; wz *= il;
      // Side axis = forward x normal.
      const sx = wy * n[2] - wz * n[1], sy = wz * n[0] - wx * n[2], sz = wx * n[1] - wy * n[0];
      const ox = wh.cx - p.x, oy = wh.cy - p.y, oz = wh.cz - p.z;
      const vx = v.x + w.y * oz - w.z * oy, vy = v.y + w.z * ox - w.x * oz, vz = v.z + w.x * oy - w.y * ox;
      const vL = vx * wx + vy * wy + vz * wz, vS = vx * sx + vy * sy + vz * sz;

      const base = lerp(sf.road, sf.knobby, s.tyre.terrain);
      const wetMul = lerp(1, sf.wet, wet);
      const axleStatic = (m * G * (wh.front ? s.weightFront : 1 - s.weightFront)) / 2;
      const loadSens = clamp(1 - 0.1 * (wh.load / axleStatic - 1), 0.72, 1.12);
      const mu = s.tyre.mu * base * wetMul * loadSens * this.gripScale * (wh.front ? 2 / (1 + s.gripBalance) : (2 * s.gripBalance) / (1 + s.gripBalance));
      const muN = mu * wh.load;
      muAvg += (mu * s.tyre.mu) / 4;
      const { c, b } = this.shapeCache[wh.surface]!;
      const pS = s.tyre.peakSlip * sf.peakScale, pA = s.tyre.peakAngle * sf.peakScale;
      const vRef = Math.max(Math.abs(vL), V_MIN);
      const nySq = Math.min(0.85, (vS / vRef / pA) ** 2);
      const longCap = muN * wh.radius * Math.sqrt(1 - nySq);

      let T = torque[i]!;
      if (this.assists.tc && T * Math.sign(this.drive.ratio(this.drive.gear)) > 0) {
        const allow = 1 + this.driftIntent * 1.6;
        // Leave room for the torque that spins up the wheel and engine, and push harder below peak slip.
        const under = clamp01(1 - Math.abs(wh.slipRatio) / pS);
        const cap = longCap * allow * (0.96 + 0.5 * under) + (inertia * Math.max(0, this.accLong)) / wh.radius;
        if (Math.abs(T) > cap) {
          tcHit = Math.max(tcHit, 1 - cap / Math.abs(T));
          T = Math.sign(T) * cap;
          // Also bleed a wheel that is already spinning back to the road speed.
          const over = Math.abs(wh.omega * wh.radius) - Math.abs(vL) - pS * vRef * allow * 1.3;
          if (over > 0) T *= 0.6;
        }
      }
      if (this.assists.abs && brakeT > longCap * 0.985) {
        if (speed > 2.5) { absHit = Math.max(absHit, 1); brakeT = longCap * 0.985; }
      }
      const roll = sf.roll * wh.load * wh.radius * clamp01(Math.abs(vL) / 1.5);
      const bt = brakeT + hbT + roll;

      // Wheel spin, sub-stepped and semi-implicit because it is far stiffer than the body.
      let fxSum = 0, fySum = 0, rhoSum = 0;
      const h = dt / SPIN_SUBSTEPS;
      for (let k = 0; k < SPIN_SUBSTEPS; k++) {
        tyreForce(muN, wh.omega * wh.radius - vL, vS, vRef, pS, pA, c, b, tmpOut);
        const slope = tmpOut.rho < 1 ? ((muN * c * b) / (pS * vRef)) * wh.radius * wh.radius * (1 - tmpOut.rho * 0.95) : 0;
        const den = inertia + h * slope;
        wh.omega += (h * (T - tmpOut.fx * wh.radius)) / den;
        wh.omega = approach(wh.omega, 0, (h * bt) / den);
        fxSum += tmpOut.fx; fySum += tmpOut.fy; rhoSum += tmpOut.rho;
      }
      let fX = fxSum / SPIN_SUBSTEPS, fY = fySum / SPIN_SUBSTEPS;
      // Never push harder sideways than what stops the slide within this step.
      const maxLat = (Math.abs(vS) * wh.load) / G / dt;
      fY = clamp(fY, -maxLat, maxLat);
      wh.rho = rhoSum / SPIN_SUBSTEPS;
      wh.fx = fX; wh.fy = fY;
      wh.slipRatio = (wh.omega * wh.radius - vL) / vRef;
      wh.slipAngle = Math.atan2(vS, vRef);
      wh.slide = wh.rho > 0.9 ? Math.hypot(wh.omega * wh.radius - vL, vS) * smoothstep(0.9, 1.6, wh.rho) : 0;
      wh.spin += wh.omega * dt;
      axL += fX; axR += fY;

      // Suspension geometry carries part of the side load, so forces act a little above the ground.
      const lift = s.cgHeight * 0.32;
      add(wx * fX + sx * fY, wy * fX + sy * fY, wz * fX + sz * fY, ox + ux * lift, oy + uy * lift, oz + uz * lift);
    }
    this.tcActive = damp(this.tcActive, tcHit, 18, dt);
    this.absActive = damp(this.absActive, absHit * (brake > 0.2 ? 1 : 0), 18, dt);
    this.accLong = damp(this.accLong, axL / m, 12, dt);
    this.accLat = damp(this.accLat, axR / m, 12, dt);

    // Air.
    const q = 0.5 * RHO_AIR * speed;
    const drag = q * s.aero.cda * (1 - 0.32 * this.draft);
    add(-v.x * drag, -v.y * drag, -v.z * drag, 0, 0, 0);
    const q2 = 0.5 * RHO_AIR * vF * vF;
    if (grounded > 0) {
      const dF = q2 * s.aero.dfF, dR = q2 * s.aero.dfR;
      const zf = this.wheels[0]!.z, zr = this.wheels[2]!.z;
      add(-ux * dF, -uy * dF, -uz * dF, bx * zf, by * zf, bz * zf);
      add(-ux * dR, -uy * dR, -uz * dR, bx * zr, by * zr, bz * zr);
    }

    // Drift thrust: sideways tyres scrub off speed faster than is fun, so the assist gives part of it back.
    if (this.driftIntent > 0 && this.assists.steering > 0 && grounded >= 3 && speed > 4) {
      const push = this.driftIntent * this.assists.steering * throttle * smoothstep(8 * DEG, 26 * DEG, Math.abs(this.beta))
        * (s.drive === 'RWD' ? 4.4 : 2.6) * (1 - smoothstep(16, 38, speed)) * (muAvg / (s.tyre.mu * s.tyre.mu)) * m;
      add((v.x / speed) * push, (v.y / speed) * push, (v.z / speed) * push, 0, 0, 0);
    }

    // Drift line: in a held slide the tyres always pull at full grip, which only fits one radius per speed.
    // The assist lets the driver open the line by easing the steering, down to a wide, shallow arc.
    let glide = 0;
    if (this.driftIntent > 0 && this.assists.steering > 0 && grounded >= 3 && speed > 6) {
      const turn = -Math.sign(this.beta), rx = -v.z / speed, rz = v.x / speed, inward = Fx * rx + Fz * rz;
      if (inward * turn > 0) {
        glide = 0.74 * (1 - clamp01((this.steerInput * turn) / 0.95)) * this.driftIntent * this.assists.steering * smoothstep(8 * DEG, 17 * DEG, Math.abs(this.beta));
        add(-rx * inward * glide, 0, -rz * inward * glide, 0, 0, 0);
      }
    }

    // Yaw help from the assists, as a torque about the car's up axis (positive turns right).
    if (grounded >= 2) {
      const yaw = this.assistYaw(vF, speed, (axR / m) * (1 - glide), yawR, delta) - yawR * speed * 0.012;
      const Tq = -yaw * this.inertia.y;
      Tx += ux * Tq; Ty += uy * Tq; Tz += uz * Tq;
      this.airTime = 0;
    } else {
      this.airTime += dt;
      if (grounded === 0) {
        // In the air: calm the rotation and ease the car level so that landings are fair.
        const lv = 2.2, dmp = 1.6, I = this.inertia.x;
        Tx += (-uz * lv - w.x * dmp) * I;
        Tz += (ux * lv - w.z * dmp) * I;
        Ty += -w.y * 0.8 * this.inertia.y;
      }
    }

    // Hillsides are ramps to a car at 400 km/h. Steep ground, which no road has, eats that speed,
    // and nothing climbs through the air faster than is fun to wait for.
    let slope = 0; for (const n of nrm) slope += (1 - n[1]!) / nrm.length;
    const bank = smoothstep(0.08, 0.24, slope) * smoothstep(22, 45, speed) * 7;
    if (bank > 0) { Fx -= m * v.x * bank; Fy -= m * v.y * bank; Fz -= m * v.z * bank; }
    if (v.y > 9 && (grounded === 0 || slope > 0.08)) Fy -= m * (v.y - 9) * 2.6;

    this.chassisContacts(p, v, w, { rx, ry, rz, ux, uy, uz, bx, by, bz }, add);

    body.applyImpulse({ x: Fx * dt, y: Fy * dt, z: Fz * dt }, true);
    body.applyTorqueImpulse({ x: Tx * dt, y: Ty * dt, z: Tz * dt }, true);
    this.expect.x = v.x + (Fx / m) * dt;
    this.expect.y = v.y + (Fy / m - G) * dt;
    this.expect.z = v.z + (Fz / m) * dt;
  }

  /** Call after the Rapier step. Reads the new pose and detects hits from the unexplained change of speed. */
  post() {
    this.readPose(this.pose);
    const v = this.body.linvel();
    const dx = v.x - this.expect.x, dy = v.y - this.expect.y, dz = v.z - this.expect.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 0.35 && d < 200) {
      const nx = dx / d, ny = dy / d, nz = dz / d;
      const reach = Math.min(this.spec.length * 0.45, 2);
      const p = this.pose;
      const vt = Math.hypot(v.x, v.y, v.z);
      this.impact = {
        strength: d, x: p.x - nx * reach, y: p.y, z: p.z - nz * reach, nx, ny, nz,
        scrape: Math.max(0, vt - Math.abs(v.x * nx + v.y * ny + v.z * nz)),
      };
    } else this.impact = null;
    if (!Number.isFinite(this.pose.x + v.x)) throw new Error('vehicle state is not finite');
  }

  private updateIntent(dt: number, vF: number, speed: number) {
    const c = this.controls;
    const hb = c.handbrake > 0.3 && vF > 7;
    const sliding = Math.abs(this.beta) > 13 * DEG && c.throttle > 0.35 && vF > 6 && (this.spec.drive !== 'FWD');
    const target = hb || (sliding && this.driftIntent > 0.05) ? 1 : sliding ? 0.8 : 0;
    const rate = target > this.driftIntent ? (hb ? 14 : 4) : Math.abs(this.beta) < 5 * DEG ? 3 : 1.4;
    this.driftIntent = approach(this.driftIntent, speed < 4 ? 0 : target, rate * dt);
  }

  /** Resolves the brake pedal into brake or reverse. */
  private pedals(dt: number, vF: number) {
    const c = this.controls, d = this.drive;
    let throttle = c.throttle, brake = c.brake;
    if (d.auto) {
      if (d.gear === -1) {
        this.reversing = true;
        // In reverse the pedals swap roles.
        throttle = c.brake;
        brake = c.throttle;
        if (c.throttle > 0.05 && vF > -0.8) { d.shiftTo(1); throttle = c.throttle; brake = 0; }
        if (vF < -11) throttle = 0;
      } else {
        this.reversing = false;
        this.reverseHold = c.brake > 0.1 && c.throttle < 0.05 && vF < 0.6 ? this.reverseHold + dt : 0;
        if (this.reverseHold > 0.12) { d.shiftTo(-1); this.reverseHold = 0; }
      }
    } else this.reversing = d.gear === -1;
    if (c.throttle < 0.02 && c.brake < 0.02 && Math.abs(vF) < 0.5) brake = Math.max(brake, 0.25);
    return { throttle: clamp01(throttle), brake: clamp01(brake) };
  }

  /**
   * Steering. The driver's input is a demand for front slip angle on top of the direction
   * the front axle already travels, so full lock always means "all the grip there is" and
   * centred input means "point the wheels where the car is going".
   */
  private updateSteer(dt: number, vF: number, vR: number, yawR: number): number {
    const s = this.spec, c = this.controls;
    const v = Math.max(Math.abs(vF), 0.1);
    const lock = s.steer.lock * DEG;
    if (this.directSteer) {
      this.steerAngle = approach(this.steerAngle, clamp(c.steer * lock, -lock, lock), 5 * dt);
      return this.steerAngle;
    }
    const target = clamp(c.steer, -1, 1);
    const easing = Math.abs(target) < Math.abs(this.steerInput) || target * this.steerInput < 0;
    const rate = (easing ? 6.5 : lerp(4.4, 2.5, smoothstep(6, 45, v))) * s.steer.rate * this.steerPace;
    this.steerInput = approach(this.steerInput, target, rate * dt);
    // Shape the input so that half input asks for half of the available grip.
    const { c: sc, b: sb } = this.shapeCache[this.wheels[0]!.surface]!;
    const raw = this.steerInput;
    const u = (Math.sign(raw) * Math.tan(Math.asin(Math.min(Math.abs(raw), 0.999)) / sc)) / sb;

    const mu = s.tyre.mu * 0.95;
    const pA = s.tyre.peakAngle * SURFACES[this.wheels[0]!.surface]!.peakScale;
    const grip = Math.min(lock, (s.wheelbase * mu * G) / (v * v) + Math.atan(pA) * 1.05);
    const plain = lerp(raw, u, smoothstep(4, 14, v)) * grip;
    const help = this.assists.steering * smoothstep(3, 9, vF);
    let out = plain;
    if (help > 0) {
      const lf = -this.wheels[0]!.z;
      const align = Math.atan2(vR + yawR * lf, v);
      // Follow the full slide direction in a drift, but only part of it in normal driving.
      const guided = align + u * Math.atan(pA) * lerp(1.12, 1.3, this.driftIntent);
      out = lerp(plain, guided, help * lerp(0.6, 1, smoothstep(0.05, 0.22, Math.abs(this.beta))));
    }
    this.steerAngle = approach(this.steerAngle, clamp(out, -lock, lock), 7 * dt);
    return this.steerAngle;
  }

  /** Yaw acceleration (rad/s², positive right) that helps hold drifts and stops spins. */
  private assistYaw(vF: number, speed: number, aLat: number, yawR: number, delta: number): number {
    if (vF < 5) return 0;
    const s = this.spec;
    const muG = s.tyre.mu * G;
    let out = 0;
    const path = aLat / Math.max(speed, 5);
    if (this.driftIntent > 0 && this.assists.steering > 0) {
      const max = s.driftAngle * DEG;
      const power = clamp01(this.controls.throttle + this.controls.handbrake * 0.8);
      const want = -this.steerInput * max * lerp(0.35, 1, power);
      const err = want - this.beta;
      const goal = path - 2.4 * err;
      const limit = 3.2 * smoothstep(5, 14, vF);
      out += clamp((goal - yawR) * 5, -limit, limit) * this.driftIntent * this.assists.steering;
      // Hard stop before a spin.
      const over = Math.abs(this.beta) - max * 1.12;
      if (over > 0) out += Math.sign(this.beta) * clamp(over * 22, 0, 8) - (yawR - path) * 3;
    }
    if (this.assists.stability) {
      const k = 1 - this.driftIntent;
      if (k > 0) {
        const lim = (muG * 1.05) / Math.max(speed, 5);
        const ref = clamp((vF * Math.tan(delta)) / s.wheelbase, -lim, lim);
        const over = Math.abs(yawR) > Math.abs(ref) || yawR * ref < 0 ? yawR - ref : 0;
        out += clamp(-over * 3.2, -3, 3) * k * smoothstep(0.03, 0.12, Math.abs(this.beta) + Math.abs(over) * 0.2);
      }
    }
    return out;
  }

  /** Corner points of the shell against the ground function. Keeps a rolled or bottomed car out of the terrain. */
  private chassisContacts(
    p: Pose, v: { x: number; y: number; z: number }, w: { x: number; y: number; z: number },
    r: { rx: number; ry: number; rz: number; ux: number; uy: number; uz: number; bx: number; by: number; bz: number },
    add: (ax: number, ay: number, az: number, px: number, py: number, pz: number) => void,
  ) {
    const s = this.spec;
    if (this.grounded === 4 && this.upY > 0.8 && this.wheels.every((q) => q.compression < s.susp.travel)) return;
    const lo = s.clearance - s.cgHeight, hi = s.height - s.cgHeight;
    const hx = s.width / 2 - 0.08, hz = s.length / 2 - 0.1;
    for (let i = 0; i < 12; i++) {
      const top = i >= 8;
      const mid = i >= 4 && i < 8;
      const lx = (i & 1 ? 1 : -1) * (top ? s.width * 0.34 : hx);
      const lz = (i & 2 ? 1 : -1) * (top ? s.length * 0.17 : hz) + (top ? s.length * 0.05 : 0) + this.bodyMid;
      const ly = top ? hi : mid ? (lo + hi) * 0.5 + 0.1 : lo + 0.03;
      const ox = r.rx * lx + r.ux * ly + r.bx * lz, oy = r.ry * lx + r.uy * ly + r.by * lz, oz = r.rz * lx + r.uz * ly + r.bz * lz;
      const px = p.x + ox, py = p.y + oy, pz = p.z + oz;
      this.ground.query(px, pz, Math.max(py, p.y) + 0.6, hit);
      const pen = (hit.y - py) * hit.ny;
      if (pen <= 0) continue;
      const vx = v.x + w.y * oz - w.z * oy, vy = v.y + w.z * ox - w.x * oz, vz = v.z + w.x * oy - w.y * ox;
      const vn = vx * hit.nx + vy * hit.ny + vz * hit.nz;
      const N = clamp(s.mass * (420 * Math.min(pen, 0.3) - 11 * Math.min(vn, 0)), 0, s.mass * 60);
      const tx = vx - hit.nx * vn, ty = vy - hit.ny * vn, tz = vz - hit.nz * vn;
      const vt = Math.hypot(tx, ty, tz);
      const f = Math.min(N * (hit.surface === Surface.Asphalt ? 0.35 : 0.5), (vt * s.mass) / 8 / (1 / 120)) / (vt || 1);
      add(hit.nx * N - tx * f, hit.ny * N - ty * f, hit.nz * N - tz * f, ox, oy, oz);
    }
  }
}
