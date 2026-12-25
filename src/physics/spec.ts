import type { TyreParams } from './tyre';

export type DriveType = 'FWD' | 'RWD' | 'AWD';

/** Everything the simulation needs to know about one car. Upgrades and tuning edit a copy of this. */
export interface PhysicsSpec {
  mass: number;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  /** Front axle to nose. */
  overhang: number;
  track: number;
  /** Wheel radius front and rear. */
  radiusF: number;
  radiusR: number;
  /** Ground clearance of the body floor. */
  clearance: number;
  cgHeight: number;
  /** Share of static weight on the front axle. */
  weightFront: number;
  drive: DriveType;
  /** Share of drive torque sent to the front axle (AWD only). */
  awdFront: number;
  /** Left-right locking of the driven axle, 0 open to 1 nearly locked. */
  diffLock: number;
  engine: {
    kw: number;
    idle: number;
    redline: number;
    /** [rpm / redline, share of peak torque] */
    curve: readonly (readonly [number, number])[];
    /** 0 none to 1 large turbo. Adds boost lag. */
    turbo: number;
    electric: boolean;
  };
  /** Speeds in km/h at redline in each gear. */
  gearKmh: readonly number[];
  shiftTime: number;
  /** Multiplies all gear ratios, from tuning. */
  finalDrive: number;
  tyre: TyreParams;
  /** Rear grip relative to front. */
  gripBalance: number;
  susp: {
    freqF: number;
    freqR: number;
    dampF: number;
    dampR: number;
    travel: number;
    /** Anti-roll stiffness as a share of spring stiffness. */
    arbF: number;
    arbR: number;
  };
  brakes: { g: number; biasFront: number };
  steer: { lock: number; rate: number };
  aero: {
    /** Drag area, m². */
    cda: number;
    /** Downforce area front and rear, m². */
    dfF: number;
    dfR: number;
  };
  /** Largest slip angle the drift assist will hold, degrees. */
  driftAngle: number;
}

export interface Assists {
  abs: boolean;
  tc: boolean;
  stability: boolean;
  /** 0 raw, 1 full countersteer help. */
  steering: number;
}

export const DEFAULT_ASSISTS: Assists = { abs: true, tc: true, stability: true, steering: 0.75 };

export interface Controls {
  /** -1 left to 1 right. */
  steer: number;
  throttle: number;
  brake: number;
  handbrake: number;
}

export interface WheelState {
  /** Local mount position. */
  x: number;
  z: number;
  radius: number;
  front: boolean;
  driven: boolean;
  contact: boolean;
  surface: number;
  road: number;
  compression: number;
  /** Hub height in car space. */
  hubY: number;
  load: number;
  omega: number;
  spin: number;
  steer: number;
  /** Normalised combined slip, above 1 the tyre slides. */
  rho: number;
  slipRatio: number;
  slipAngle: number;
  /** Speed of the contact patch over the ground, m/s. */
  slide: number;
  fx: number;
  fy: number;
  /** World contact point. */
  cx: number;
  cy: number;
  cz: number;
}
