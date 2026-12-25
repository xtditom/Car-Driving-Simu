import type { PhysicsSpec } from '../physics/spec';
import calibration from './calibration.json';

export type CarClass = 'D' | 'C' | 'B' | 'A' | 'S' | 'X';

export interface CarSound {
  cylinders: number;
  /** 0 even firing to 1 strongly uneven (lumpy). */
  lump: number;
  /** Lowest exhaust resonance in Hz. */
  body: number;
  rasp: number;
  whine: number;
  electric?: boolean;
}

export interface CarDef {
  id: string;
  make: string;
  model: string;
  type: string;
  year: number;
  cls: CarClass;
  price: number;
  blurb: string;
  target: { topKmh: number; zeroTo100: number };
  physics: PhysicsSpec;
  sound: CarSound;
  /** Factory paint choices, first is default. */
  paints: string[];
  rim: number;
  rimColor: string;
  /** Pattern and colour the factory paints on. */
  stripe?: [number, string];
}

type Curve = readonly (readonly [number, number])[];
const NA: Curve = [[0, 0.45], [0.12, 0.62], [0.3, 0.82], [0.5, 0.95], [0.68, 1], [0.85, 0.95], [1, 0.82], [1.08, 0.3]];
const TURBO: Curve = [[0, 0.4], [0.15, 0.6], [0.28, 0.92], [0.4, 1], [0.7, 0.98], [0.86, 0.87], [1, 0.7], [1.08, 0.2]];
const TORQUEY: Curve = [[0, 0.62], [0.12, 0.8], [0.3, 0.97], [0.45, 1], [0.65, 0.94], [0.85, 0.8], [1, 0.62], [1.08, 0.2]];
const HIGHREV: Curve = [[0, 0.38], [0.15, 0.52], [0.35, 0.74], [0.55, 0.9], [0.75, 1], [0.9, 0.98], [1, 0.9], [1.05, 0.3]];
const EV: Curve = [[0, 1], [0.24, 1], [0.35, 0.72], [0.5, 0.52], [0.7, 0.38], [0.85, 0.31], [1, 0.26], [1.05, 0.1]];

/** Gear speeds spaced so that each step is a little smaller than the one before. */
function gears(n: number, first: number, top: number): number[] {
  const last = top * 1.07;
  return Array.from({ length: n }, (_, i) => Math.round(first * Math.pow(last / first, Math.pow(i / (n - 1), 0.86)) * 10) / 10);
}

interface Raw extends Omit<PhysicsSpec, 'finalDrive' | 'aero' | 'clearance'> { clearance?: number; dfF: number; dfR: number; }
const phys = (r: Raw): PhysicsSpec => {
  const { dfF, dfR, clearance = 0.14, ...rest } = r;
  return { ...rest, clearance, finalDrive: 1, aero: { cda: 0.7, dfF, dfR } };
};

const RAW: CarDef[] = [
  {
    id: 'pip', make: 'Pellin', model: 'Pip', type: 'City hatchback', year: 2016, cls: 'D', price: 0,
    blurb: 'Short, light and cheerful. Everyone in Port Merrow learned to drive in one.',
    target: { topKmh: 180, zeroTo100: 9.0 },
    physics: phys({
      mass: 1020, length: 3.72, width: 1.68, height: 1.5, wheelbase: 2.42, overhang: 0.67, track: 1.46, radiusF: 0.3, radiusR: 0.3, cgHeight: 0.52, weightFront: 0.61,
      drive: 'FWD', awdFront: 1, diffLock: 0.15,
      engine: { kw: 74, idle: 850, redline: 6600, curve: NA, turbo: 0, electric: false },
      gearKmh: gears(5, 48, 180), shiftTime: 0.24,
      tyre: { mu: 1.02, peakSlip: 0.11, peakAngle: 0.15, falloff: 0.35, terrain: 0.05 }, gripBalance: 1.06,
      susp: { freqF: 1.65, freqR: 1.75, dampF: 0.5, dampR: 0.5, travel: 0.2, arbF: 0.35, arbR: 0.5 },
      brakes: { g: 0.92, biasFront: 0.68 }, steer: { lock: 36, rate: 1.05 }, dfF: 0, dfR: 0.02, driftAngle: 22,
    }),
    sound: { cylinders: 4, lump: 0.1, body: 105, rasp: 0.35, whine: 0.1 }, paints: ['#e8b21a', '#d5dde0', '#1f6f8b', '#c33d2b', '#2f3437'], rim: 0, rimColor: '#aeb4b7',
  },
  {
    id: 'vale', make: 'Orrin', model: 'Vale', type: 'Family sedan', year: 2019, cls: 'D', price: 14000,
    blurb: 'Quiet, roomy and quicker than the school run needs.',
    target: { topKmh: 210, zeroTo100: 8.0 },
    physics: phys({
      mass: 1420, length: 4.72, width: 1.83, height: 1.45, wheelbase: 2.8, overhang: 0.9, track: 1.58, radiusF: 0.325, radiusR: 0.325, cgHeight: 0.52, weightFront: 0.59,
      drive: 'FWD', awdFront: 1, diffLock: 0.2,
      engine: { kw: 125, idle: 800, redline: 6400, curve: TURBO, turbo: 0.35, electric: false },
      gearKmh: gears(6, 50, 210), shiftTime: 0.24,
      tyre: { mu: 1.05, peakSlip: 0.11, peakAngle: 0.145, falloff: 0.35, terrain: 0.05 }, gripBalance: 1.07,
      susp: { freqF: 1.5, freqR: 1.6, dampF: 0.5, dampR: 0.5, travel: 0.2, arbF: 0.4, arbR: 0.45 },
      brakes: { g: 0.94, biasFront: 0.67 }, steer: { lock: 36, rate: 1 }, dfF: 0.02, dfR: 0.04, driftAngle: 22,
    }),
    sound: { cylinders: 4, lump: 0.05, body: 90, rasp: 0.2, whine: 0.15 }, paints: ['#2b4a63', '#b9c0c4', '#1c1f22', '#7a2226', '#e9e7df'], rim: 1, rimColor: '#a7abae',
  },
  {
    id: 'sorrel', make: 'Avelane', model: 'Sorrel 1800', type: 'Classic coupe', year: 1968, cls: 'D', price: 19000,
    blurb: 'Thin pillars, skinny tyres and a chassis that talks the whole way.',
    target: { topKmh: 200, zeroTo100: 8.5 },
    physics: phys({
      mass: 1010, length: 4.12, width: 1.62, height: 1.26, wheelbase: 2.42, overhang: 0.72, track: 1.36, radiusF: 0.305, radiusR: 0.305, cgHeight: 0.47, weightFront: 0.52,
      drive: 'RWD', awdFront: 0, diffLock: 0.35,
      engine: { kw: 96, idle: 900, redline: 7000, curve: HIGHREV, turbo: 0, electric: false },
      gearKmh: gears(5, 52, 200), shiftTime: 0.28,
      tyre: { mu: 0.98, peakSlip: 0.13, peakAngle: 0.18, falloff: 0.18, terrain: 0.1 }, gripBalance: 1.03,
      susp: { freqF: 1.45, freqR: 1.45, dampF: 0.42, dampR: 0.42, travel: 0.2, arbF: 0.4, arbR: 0.2 },
      brakes: { g: 0.88, biasFront: 0.64 }, steer: { lock: 38, rate: 0.95 }, dfF: -0.04, dfR: -0.02, driftAngle: 33,
    }),
    sound: { cylinders: 6, lump: 0.12, body: 95, rasp: 0.6, whine: 0.05 }, paints: ['#8c2f1b', '#e6dfc8', '#2e5a4b', '#5b7f95', '#d9a441'], rim: 2, rimColor: '#d7d9da',
  },
  {
    id: 'drover', make: 'Hobb', model: 'Drover', type: 'Pickup', year: 2014, cls: 'D', price: 17000,
    blurb: 'Long bed, long wheelbase, no hurry. Gravel is a road like any other.',
    target: { topKmh: 180, zeroTo100: 8.5 },
    physics: phys({
      mass: 2020, length: 5.35, width: 1.96, height: 1.86, wheelbase: 3.3, overhang: 0.93, track: 1.68, radiusF: 0.4, radiusR: 0.4, clearance: 0.27, cgHeight: 0.7, weightFront: 0.57,
      drive: 'AWD', awdFront: 0.4, diffLock: 0.5,
      engine: { kw: 175, idle: 700, redline: 5200, curve: TORQUEY, turbo: 0.3, electric: false },
      gearKmh: gears(6, 42, 180), shiftTime: 0.3,
      tyre: { mu: 0.95, peakSlip: 0.13, peakAngle: 0.18, falloff: 0.22, terrain: 0.65 }, gripBalance: 1.08,
      susp: { freqF: 1.4, freqR: 1.6, dampF: 0.48, dampR: 0.45, travel: 0.3, arbF: 0.7, arbR: 0.4 },
      brakes: { g: 0.82, biasFront: 0.64 }, steer: { lock: 36, rate: 0.9 }, dfF: 0, dfR: 0, driftAngle: 26,
    }),
    sound: { cylinders: 8, lump: 0.45, body: 62, rasp: 0.25, whine: 0.1 }, paints: ['#5d6b3f', '#a6442b', '#d8d2c0', '#2c3a47', '#1f2123'], rim: 3, rimColor: '#8f9396',
  },
  {
    id: 'tarn', make: 'Hobb', model: 'Tarn', type: 'Off-road SUV', year: 2021, cls: 'C', price: 32000,
    blurb: 'Built for the ground between the roads. Climbs like it has somewhere to be.',
    target: { topKmh: 200, zeroTo100: 7.0 },
    physics: phys({
      mass: 2080, length: 4.62, width: 1.97, height: 1.88, wheelbase: 2.75, overhang: 0.78, track: 1.7, radiusF: 0.41, radiusR: 0.41, clearance: 0.29, cgHeight: 0.7, weightFront: 0.52,
      drive: 'AWD', awdFront: 0.45, diffLock: 0.7,
      engine: { kw: 230, idle: 700, redline: 6000, curve: TURBO, turbo: 0.35, electric: false },
      gearKmh: gears(7, 40, 200), shiftTime: 0.2,
      tyre: { mu: 1.0, peakSlip: 0.13, peakAngle: 0.18, falloff: 0.2, terrain: 0.9 }, gripBalance: 1.07,
      susp: { freqF: 1.45, freqR: 1.5, dampF: 0.5, dampR: 0.5, travel: 0.32, arbF: 0.7, arbR: 0.6 },
      brakes: { g: 0.86, biasFront: 0.62 }, steer: { lock: 38, rate: 0.95 }, dfF: 0, dfR: 0, driftAngle: 26,
    }),
    sound: { cylinders: 6, lump: 0.1, body: 72, rasp: 0.3, whine: 0.2 }, paints: ['#c9c3ae', '#3a4b3f', '#d96a24', '#1d2022', '#6c8796'], rim: 3, rimColor: '#2a2c2e',
  },
  {
    id: 'sway', make: 'Asagi', model: 'Sway', type: 'Drift coupe', year: 1999, cls: 'B', price: 41000,
    blurb: 'Balanced on the throttle and happiest looking out of its side window.',
    target: { topKmh: 250, zeroTo100: 5.0 },
    physics: phys({
      mass: 1240, length: 4.42, width: 1.76, height: 1.26, wheelbase: 2.55, overhang: 0.92, track: 1.54, radiusF: 0.32, radiusR: 0.325, cgHeight: 0.46, weightFront: 0.51,
      drive: 'RWD', awdFront: 0, diffLock: 0.9,
      engine: { kw: 235, idle: 950, redline: 7600, curve: TURBO, turbo: 0.5, electric: false },
      gearKmh: gears(6, 64, 250), shiftTime: 0.13,
      tyre: { mu: 1.24, peakSlip: 0.12, peakAngle: 0.165, falloff: 0.12, terrain: 0.05 }, gripBalance: 1.0,
      susp: { freqF: 2.1, freqR: 2.0, dampF: 0.55, dampR: 0.5, travel: 0.17, arbF: 0.55, arbR: 0.3 },
      brakes: { g: 1.12, biasFront: 0.63 }, steer: { lock: 50, rate: 1.15 }, dfF: 0.06, dfR: 0.12, driftAngle: 42,
    }),
    sound: { cylinders: 6, lump: 0.05, body: 88, rasp: 0.7, whine: 0.45 }, paints: ['#e7ecee', '#5b3fa0', '#d9482b', '#17191b', '#4aa3a2'], rim: 4, rimColor: '#c8a24a',
  },
  {
    id: 'ironside', make: 'Brannock', model: 'Ironside', type: 'Muscle car', year: 1971, cls: 'B', price: 46000,
    blurb: 'Seven litres and a long bonnet to point them with. Mind the back end.',
    target: { topKmh: 270, zeroTo100: 4.5 },
    physics: phys({
      mass: 1660, length: 4.88, width: 1.93, height: 1.33, wheelbase: 2.82, overhang: 0.92, track: 1.62, radiusF: 0.345, radiusR: 0.36, cgHeight: 0.54, weightFront: 0.52,
      drive: 'RWD', awdFront: 0, diffLock: 0.6,
      engine: { kw: 400, idle: 750, redline: 6200, curve: TORQUEY, turbo: 0, electric: false },
      gearKmh: gears(5, 78, 270), shiftTime: 0.22,
      tyre: { mu: 1.36, peakSlip: 0.13, peakAngle: 0.165, falloff: 0.22, terrain: 0.05 }, gripBalance: 1.04,
      susp: { freqF: 1.7, freqR: 1.7, dampF: 0.46, dampR: 0.44, travel: 0.19, arbF: 0.5, arbR: 0.25 },
      brakes: { g: 1.22, biasFront: 0.66 }, steer: { lock: 40, rate: 0.95 }, dfF: 0, dfR: 0.05, driftAngle: 34,
    }),
    sound: { cylinders: 8, lump: 0.75, body: 55, rasp: 0.55, whine: 0.05 }, paints: ['#1f2224', '#c4551c', '#7d1420', '#29557a', '#d8c23a'], rim: 5, rimColor: '#5a5d60', stripe: [1, '#d4d2c8'],
  },
  {
    id: 'grit', make: 'Skell', model: 'Grit R4', type: 'Rally car', year: 2004, cls: 'A', price: 68000,
    blurb: 'Wide arches, four driven wheels, and no opinion about the weather.',
    target: { topKmh: 240, zeroTo100: 3.8 },
    physics: phys({
      mass: 1260, length: 4.02, width: 1.86, height: 1.44, wheelbase: 2.52, overhang: 0.74, track: 1.64, radiusF: 0.33, radiusR: 0.33, clearance: 0.2, cgHeight: 0.48, weightFront: 0.55,
      drive: 'AWD', awdFront: 0.48, diffLock: 0.8,
      engine: { kw: 275, idle: 1100, redline: 7600, curve: TURBO, turbo: 0.45, electric: false },
      gearKmh: gears(6, 62, 240), shiftTime: 0.09,
      tyre: { mu: 1.2, peakSlip: 0.13, peakAngle: 0.17, falloff: 0.15, terrain: 0.75 }, gripBalance: 1.02,
      susp: { freqF: 1.95, freqR: 1.95, dampF: 0.55, dampR: 0.55, travel: 0.28, arbF: 0.3, arbR: 0.5 },
      brakes: { g: 1.1, biasFront: 0.6 }, steer: { lock: 42, rate: 1.2 }, dfF: 0.12, dfR: 0.3, driftAngle: 34,
    }),
    sound: { cylinders: 4, lump: 0.35, body: 82, rasp: 0.9, whine: 0.7 }, paints: ['#f0eee6', '#1d4e89', '#e2412e', '#f2c21a', '#23272a'], rim: 6, rimColor: '#e8e8e4', stripe: [5, '#c42a20'],
  },
  {
    id: 'tern', make: 'Calder', model: 'Tern', type: 'Sports car', year: 2018, cls: 'A', price: 82000,
    blurb: 'Light over the front, planted at the back. Made for Harrow Pass.',
    target: { topKmh: 300, zeroTo100: 3.8 },
    physics: phys({
      mass: 1370, length: 4.38, width: 1.86, height: 1.27, wheelbase: 2.46, overhang: 0.94, track: 1.6, radiusF: 0.335, radiusR: 0.35, clearance: 0.12, cgHeight: 0.43, weightFront: 0.42,
      drive: 'RWD', awdFront: 0, diffLock: 0.55,
      engine: { kw: 330, idle: 900, redline: 8600, curve: HIGHREV, turbo: 0, electric: false },
      gearKmh: gears(7, 74, 300), shiftTime: 0.08,
      tyre: { mu: 1.3, peakSlip: 0.11, peakAngle: 0.14, falloff: 0.3, terrain: 0 }, gripBalance: 1.07,
      susp: { freqF: 2.2, freqR: 2.3, dampF: 0.6, dampR: 0.6, travel: 0.15, arbF: 0.5, arbR: 0.35 },
      brakes: { g: 1.21, biasFront: 0.58 }, steer: { lock: 38, rate: 1.15 }, dfF: 0.15, dfR: 0.35, driftAngle: 32,
    }),
    sound: { cylinders: 6, lump: 0.08, body: 118, rasp: 0.85, whine: 0.15 }, paints: ['#1f7a6b', '#d1d5d6', '#e0a51b', '#22282c', '#b8321f'], rim: 7, rimColor: '#2b2d30',
  },
  {
    id: 'meridian', make: 'Calder', model: 'Meridian', type: 'Grand tourer', year: 2022, cls: 'S', price: 135000,
    blurb: 'Crosses the county in one breath and arrives without a crease.',
    target: { topKmh: 320, zeroTo100: 3.4 },
    physics: phys({
      mass: 1840, length: 4.84, width: 1.98, height: 1.36, wheelbase: 2.86, overhang: 0.92, track: 1.68, radiusF: 0.355, radiusR: 0.36, clearance: 0.13, cgHeight: 0.47, weightFront: 0.52,
      drive: 'AWD', awdFront: 0.32, diffLock: 0.55,
      engine: { kw: 460, idle: 700, redline: 6900, curve: TURBO, turbo: 0.3, electric: false },
      gearKmh: gears(8, 66, 320), shiftTime: 0.09,
      tyre: { mu: 1.3, peakSlip: 0.11, peakAngle: 0.145, falloff: 0.28, terrain: 0 }, gripBalance: 1.06,
      susp: { freqF: 1.85, freqR: 1.9, dampF: 0.58, dampR: 0.58, travel: 0.17, arbF: 0.55, arbR: 0.45 },
      brakes: { g: 1.17, biasFront: 0.62 }, steer: { lock: 37, rate: 1.05 }, dfF: 0.15, dfR: 0.3, driftAngle: 28,
    }),
    sound: { cylinders: 12, lump: 0, body: 78, rasp: 0.45, whine: 0.2 }, paints: ['#44262c', '#0f3b3a', '#9aa3a8', '#15181a', '#c7b48a'], rim: 8, rimColor: '#8d9194',
  },
  {
    id: 'falce', make: 'Ottavia', model: 'Falce', type: 'Supercar', year: 2023, cls: 'S', price: 240000,
    blurb: 'Ten cylinders behind your head and a nose like a blade.',
    target: { topKmh: 350, zeroTo100: 2.9 },
    physics: phys({
      mass: 1440, length: 4.52, width: 2.0, height: 1.15, wheelbase: 2.64, overhang: 0.98, track: 1.7, radiusF: 0.345, radiusR: 0.365, clearance: 0.1, cgHeight: 0.39, weightFront: 0.41,
      drive: 'RWD', awdFront: 0, diffLock: 0.6,
      engine: { kw: 560, idle: 1000, redline: 8800, curve: HIGHREV, turbo: 0, electric: false },
      gearKmh: gears(7, 92, 350), shiftTime: 0.05,
      tyre: { mu: 1.52, peakSlip: 0.105, peakAngle: 0.13, falloff: 0.32, terrain: 0 }, gripBalance: 1.08,
      susp: { freqF: 2.6, freqR: 2.7, dampF: 0.65, dampR: 0.65, travel: 0.12, arbF: 0.5, arbR: 0.35 },
      brakes: { g: 1.44, biasFront: 0.57 }, steer: { lock: 36, rate: 1.2 }, dfF: 0.45, dfR: 0.85, driftAngle: 28,
    }),
    sound: { cylinders: 10, lump: 0.06, body: 135, rasp: 1, whine: 0.1 }, paints: ['#e4572e', '#f4c20d', '#e9ecec', '#101214', '#3a7d2c'], rim: 9, rimColor: '#1b1c1e',
  },
  {
    id: 'sable', make: 'Halcyn', model: 'Sable', type: 'Electric hypercar', year: 2026, cls: 'X', price: 420000,
    blurb: 'Four motors and almost no sound until the wind arrives.',
    target: { topKmh: 420, zeroTo100: 2.2 },
    physics: phys({
      mass: 1890, length: 4.7, width: 2.04, height: 1.17, wheelbase: 2.78, overhang: 0.96, track: 1.74, radiusF: 0.355, radiusR: 0.365, clearance: 0.1, cgHeight: 0.36, weightFront: 0.47,
      drive: 'AWD', awdFront: 0.42, diffLock: 0.6,
      engine: { kw: 1250, idle: 0, redline: 21000, curve: EV, turbo: 0, electric: true },
      gearKmh: [440], shiftTime: 0,
      tyre: { mu: 1.68, peakSlip: 0.105, peakAngle: 0.13, falloff: 0.3, terrain: 0 }, gripBalance: 1.07,
      susp: { freqF: 2.7, freqR: 2.8, dampF: 0.65, dampR: 0.65, travel: 0.12, arbF: 0.5, arbR: 0.4 },
      brakes: { g: 1.47, biasFront: 0.58 }, steer: { lock: 36, rate: 1.2 }, dfF: 0.5, dfR: 0.95, driftAngle: 28,
    }),
    sound: { cylinders: 0, lump: 0, body: 160, rasp: 0.2, whine: 1, electric: true }, paints: ['#2a2f3a', '#b7f0d8', '#c9ccd2', '#7b1e3a', '#f3f1e7'], rim: 10, rimColor: '#303338',
  },
];

type Cal = Record<string, { power: number; cda: number }>;
export const POWER_SCALE: Record<string, number> = {};
export const CARS: readonly CarDef[] = RAW.map((c) => {
  const cal = (calibration as Cal)[c.id];
  POWER_SCALE[c.id] = cal?.power ?? 1;
  if (cal) c.physics.aero.cda = cal.cda;
  return c;
});
export const carById = (id: string): CarDef => CARS.find((c) => c.id === id) ?? CARS[0]!;
