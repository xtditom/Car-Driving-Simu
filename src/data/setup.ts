import { clamp, lerp } from '../core/math';
import type { PhysicsSpec } from '../physics/spec';
import { POWER_SCALE, carById, type CarDef } from './cars';

/* What a player can change on a car. Everything here ends up in the model, the paint shader or the physics spec. */

export type Finish = 'gloss' | 'metallic' | 'pearl' | 'matte';
export type Spoiler = 'stock' | 'none' | 'lip' | 'duck' | 'wing' | 'gt';
export type FrontBumper = 'stock' | 'lip' | 'track';
export type RearBumper = 'stock' | 'diffuser' | 'track';
export type Skirts = 'stock' | 'blade';
export type Hood = 'stock' | 'scoop' | 'vents' | 'carbon';
export type Arches = 'stock' | 'wide';

export interface Styling {
  paint: string;
  finish: Finish;
  stripe: number;
  stripeColor: string;
  decal: number;
  number: number;
  /** -1 keeps the factory rim. */
  rim: number;
  /** Rim diameter as a share of the tyre, 0 factory to 2 large. */
  rimSize: number;
  rimColor: string;
  caliper: string | null;
  spoiler: Spoiler;
  front: FrontBumper;
  rear: RearBumper;
  skirts: Skirts;
  hood: Hood;
  arches: Arches;
  /** 0 clear to 3 limousine. */
  tint: number;
  glow: string | null;
  /** Millimetres from factory height. */
  height: number;
}

export type Part = 'engine' | 'turbo' | 'gearbox' | 'tyres' | 'brakes' | 'suspension' | 'weight';
export type Upgrades = Record<Part, number>;
export type TuneKey = 'finalDrive' | 'aeroF' | 'aeroR' | 'bias' | 'springF' | 'springR' | 'dampF' | 'dampR' | 'arbF' | 'arbR';
export type Tuning = Record<TuneKey, number>;

export interface CarSetup { style: Styling; parts: Upgrades; tune: Tuning; }

export const FINISHES: { id: Finish; name: string }[] = [{ id: 'gloss', name: 'Gloss' }, { id: 'metallic', name: 'Metallic' }, { id: 'pearl', name: 'Pearl' }, { id: 'matte', name: 'Matte' }];
/** Index is the pattern number in the paint shader. */
export const STRIPES = ['None', 'Twin', 'Centre band', 'Offset', 'Sill', 'Waistline', 'Two-tone', 'Contrast roof', 'Slashes', 'Ridge line', 'Tail bands', 'Bonnet hockey'] as const;
export const DECALS = ['None', 'Race number', 'Sponsors', 'Full race'] as const;
export const RIMS = ['Turbine cover', 'Split five', 'Wire', 'Beadlock', 'Deep dish', 'Slotted five', 'Flat eight', 'Thin ten', 'Turbofan', 'Forged Y', 'Aero disc'] as const;
export const RIM_SIZES = ['Factory', 'Plus one', 'Plus two'] as const;
export const TINTS = ['Clear', 'Light', 'Dark', 'Limousine'] as const;
export const SPOILERS: { id: Spoiler; name: string }[] = [{ id: 'stock', name: 'Factory' }, { id: 'none', name: 'Removed' }, { id: 'lip', name: 'Lip' }, { id: 'duck', name: 'Ducktail' }, { id: 'wing', name: 'Street wing' }, { id: 'gt', name: 'Track wing' }];
export const FRONTS: { id: FrontBumper; name: string }[] = [{ id: 'stock', name: 'Factory' }, { id: 'lip', name: 'Street lip' }, { id: 'track', name: 'Splitter and canards' }];
export const REARS: { id: RearBumper; name: string }[] = [{ id: 'stock', name: 'Factory' }, { id: 'diffuser', name: 'Diffuser' }, { id: 'track', name: 'Deep diffuser' }];
export const SKIRTS: { id: Skirts; name: string }[] = [{ id: 'stock', name: 'Factory' }, { id: 'blade', name: 'Side blades' }];
export const HOODS: { id: Hood; name: string }[] = [{ id: 'stock', name: 'Factory' }, { id: 'scoop', name: 'Scoop' }, { id: 'vents', name: 'Vented' }, { id: 'carbon', name: 'Carbon' }];
export const ARCHES: { id: Arches; name: string }[] = [{ id: 'stock', name: 'Factory' }, { id: 'wide', name: 'Wide' }];
export const PAINTS = ['#e2412e', '#8f1d2c', '#e8782a', '#f7b500', '#d8c23a', '#6fae3c', '#1f6b45', '#0f4c4a', '#3aa6a0', '#5b7f95', '#1f5f9e', '#1b2c57', '#5b3fa0', '#c25a8c', '#b08a5a', '#f1efe6', '#aeb5b8', '#5b6266', '#24282b', '#0d0e10'];
export const RIM_COLORS = ['#d9dcde', '#a7abae', '#6a6f73', '#26292c', '#0b0c0d', '#b98a3a', '#8a5a34', '#e8e6df', '#b3271c', '#1f5f9e', '#3a7d2c', '#f7b500'];
export const GLOWS = ['#22d3c5', '#3a7bff', '#8a4dff', '#ff3d8b', '#ff3a22', '#ff9a1a', '#c8ff3a', '#f3f6ff'];

export const PARTS: { id: Part; name: string; levels: [string, string, string]; cost: [number, number, number]; what: string }[] = [
  { id: 'engine', name: 'Engine', levels: ['Intake and exhaust', 'Cams and ports', 'Forged internals'], cost: [0.06, 0.12, 0.22], what: 'More power across the range.' },
  { id: 'turbo', name: 'Turbo', levels: ['Small turbo', 'Twin-scroll', 'Big single'], cost: [0.07, 0.14, 0.24], what: 'A lot more power, with lag that grows with size.' },
  { id: 'gearbox', name: 'Gearbox', levels: ['Short-throw', 'Close clutch pack', 'Sequential'], cost: [0.04, 0.08, 0.15], what: 'Faster shifts and a tighter differential.' },
  { id: 'tyres', name: 'Tyres', levels: ['Sport', 'Semi-slick', 'Soft compound'], cost: [0.05, 0.1, 0.18], what: 'Grip in every direction.' },
  { id: 'brakes', name: 'Brakes', levels: ['Pads and lines', 'Vented discs', 'Six-piston'], cost: [0.03, 0.06, 0.12], what: 'Shorter stops, up to what the tyres can hold.' },
  { id: 'suspension', name: 'Suspension', levels: ['Sport springs', 'Coilovers', 'Race dampers'], cost: [0.04, 0.08, 0.14], what: 'Lower and stiffer. Less roll keeps the tyres flat on the road.' },
  { id: 'weight', name: 'Weight', levels: ['Light seats', 'Thin glass', 'Carbon panels'], cost: [0.05, 0.11, 0.2], what: 'Better at everything, a little.' },
];
/** Names for the car that has no engine to tune in the usual way. */
export const EV_NAMES: Partial<Record<Part, { name: string; levels: [string, string, string]; what: string }>> = {
  engine: { name: 'Motors', levels: ['Better windings', 'Oil cooling', 'Race stators'], what: 'More power across the range.' },
  turbo: { name: 'Battery', levels: ['Wider busbars', 'High-discharge cells', 'Race inverter'], what: 'Higher peak current.' },
};

export const TUNES: { id: TuneKey; name: string; low: string; high: string; range: number }[] = [
  { id: 'finalDrive', name: 'Final drive', low: 'Top speed', high: 'Acceleration', range: 10 },
  { id: 'aeroF', name: 'Front downforce', low: 'Less', high: 'More', range: 5 },
  { id: 'aeroR', name: 'Rear downforce', low: 'Less', high: 'More', range: 5 },
  { id: 'bias', name: 'Brake balance', low: 'Rear', high: 'Front', range: 10 },
  { id: 'springF', name: 'Front springs', low: 'Soft', high: 'Stiff', range: 5 },
  { id: 'springR', name: 'Rear springs', low: 'Soft', high: 'Stiff', range: 5 },
  { id: 'dampF', name: 'Front dampers', low: 'Soft', high: 'Stiff', range: 5 },
  { id: 'dampR', name: 'Rear dampers', low: 'Soft', high: 'Stiff', range: 5 },
  { id: 'arbF', name: 'Front anti-roll bar', low: 'Soft', high: 'Stiff', range: 5 },
  { id: 'arbR', name: 'Rear anti-roll bar', low: 'Soft', high: 'Stiff', range: 5 },
];

const OFFROAD = new Set(['drover', 'tarn']);
export const isOffroad = (id: string) => OFFROAD.has(id);
/** Lowest and highest ride height in millimetres. */
export const heightRange = (id: string): [number, number] => (isOffroad(id) ? [-60, 90] : [-50, 40]);
/** The electric car has one gear, so there is no gearbox to improve. */
export const partsFor = (def: CarDef) => PARTS.filter((p) => p.id !== 'gearbox' || def.physics.gearKmh.length > 1).map((p) => ({ ...p, ...(def.physics.engine.electric ? EV_NAMES[p.id] : undefined) }));
export const partPrice = (def: CarDef, part: Part, level: number) => {
  const p = PARTS.find((q) => q.id === part)!, base = Math.max(def.price, 9000);
  return Math.round((base * p.cost[level - 1]!) / 50) * 50;
};

export const stockStyle = (def: CarDef): Styling => ({
  paint: def.paints[0]!, finish: 'metallic', stripe: def.stripe?.[0] ?? 0, stripeColor: def.stripe?.[1] ?? '#f3f1e7', decal: 0, number: 27, rim: -1, rimSize: 0, rimColor: def.rimColor, caliper: null,
  spoiler: 'stock', front: 'stock', rear: 'stock', skirts: 'stock', hood: 'stock', arches: 'stock', tint: 0, glow: null, height: 0,
});
export const stockParts = (): Upgrades => ({ engine: 0, turbo: 0, gearbox: 0, tyres: 0, brakes: 0, suspension: 0, weight: 0 });
export const stockTune = (): Tuning => ({ finalDrive: 0, aeroF: 0, aeroR: 0, bias: 0, springF: 0, springR: 0, dampF: 0, dampR: 0, arbF: 0, arbR: 0 });
export const stockSetup = (def: CarDef): CarSetup => ({ style: stockStyle(def), parts: stockParts(), tune: stockTune() });

const REAR_AERO: Record<Spoiler, [df: number, drag: number]> = { stock: [0, 0], none: [0, -0.008], lip: [0.05, 0.002], duck: [0.1, 0.008], wing: [0.24, 0.02], gt: [0.46, 0.045] };
const FRONT_AERO: Record<FrontBumper, [number, number]> = { stock: [0, 0], lip: [0.06, 0.002], track: [0.2, 0.014] };
const DIFF_AERO: Record<RearBumper, [number, number]> = { stock: [0, 0], diffuser: [0.06, 0], track: [0.14, 0.004] };
/** Skid plates and steel bumpers protect the off-roaders but only add drag and weight. */
const STEEL_F: Record<FrontBumper, [drag: number, kg: number]> = { stock: [0, 0], lip: [-0.006, 14], track: [0.03, 52] };
const STEEL_R: Record<RearBumper, [drag: number, kg: number]> = { stock: [0, 0], diffuser: [0.004, 22], track: [0.008, 40] };

/** The car as it drives: factory figures plus parts, body kit and tuning. */
export function buildSpec(def: CarDef, s: CarSetup): PhysicsSpec {
  const b = def.physics, p = s.parts, t = s.tune, y = s.style, ev = b.engine.electric;
  const kw = b.engine.kw * [1, 1.08, 1.17, 1.28][p.engine]! * (ev ? [1, 1.06, 1.13, 1.22] : [1, 1.1, 1.21, 1.35])[p.turbo]!;
  const turbo = p.turbo && !ev ? Math.min(0.85, Math.max(b.engine.turbo + 0.08 * p.turbo, [0, 0.25, 0.38, 0.55][p.turbo]!)) : b.engine.turbo;
  const off = isOffroad(def.id), none = [0, 0] as const, sf = off ? STEEL_F[y.front] : none, sr = off ? STEEL_R[y.rear] : none, fa = off ? none : FRONT_AERO[y.front], ra = off ? none : DIFF_AERO[y.rear];
  const mass = b.mass * [1, 0.96, 0.92, 0.87][p.weight]! + sf[1] + sr[1];
  // Removing the factory spoiler gives up the downforce it made.
  const dfR0 = b.aero.dfR * (y.spoiler === 'stock' ? 1 : y.spoiler === 'none' ? 0.35 : 0.6);
  const wide = y.arches === 'wide';
  const dfF = (b.aero.dfF + fa[0]) * (1 + 0.12 * t.aeroF), dfR = (dfR0 + REAR_AERO[y.spoiler][0] + ra[0] + (y.skirts === 'blade' && !off ? 0.03 : 0)) * (1 + 0.12 * t.aeroR);
  const cda = b.aero.cda + REAR_AERO[y.spoiler][1] + fa[1] + ra[1] + sf[0] + sr[0] + (wide ? 0.02 : 0)
    + 0.16 * (dfF - b.aero.dfF - fa[0] + dfR - dfR0 - REAR_AERO[y.spoiler][0] - ra[0]) * 0.5;
  // Taller upper gears let a stronger engine use its power at the top end.
  const stretch = Math.max(1, Math.cbrt((kw / b.engine.kw) / (cda / b.aero.cda))), n = b.gearKmh.length;
  const drop = p.suspension * 0.01, dh = y.height / 1000 - drop, sus = p.suspension;
  const S = b.susp, freq = [1, 1.09, 1.18, 1.28][sus]!, arb = [1, 1.2, 1.4, 1.65][sus]!, damp = [0, 0.04, 0.09, 0.14][sus]!;
  // Better geometry holds the tyres flatter on the road.
  const camber = [1, 1.012, 1.024, 1.038][sus]!;
  // Big rims leave less sidewall: a little sharper, a little less forgiving.
  const side = 1 - 0.035 * y.rimSize;
  return {
    ...b, mass, track: b.track + (wide ? 0.06 : 0), width: b.width + (wide ? 0.06 : 0), clearance: Math.max(0.05, b.clearance + dh), cgHeight: b.cgHeight + dh, height: b.height + dh,
    diffLock: Math.min(0.95, b.diffLock + 0.03 * p.gearbox),
    engine: { ...b.engine, kw, turbo },
    gearKmh: b.gearKmh.map((g, i) => g * lerp(1, stretch, n > 1 ? i / (n - 1) : 1)),
    shiftTime: b.shiftTime * [1, 0.75, 0.52, 0.32][p.gearbox]!,
    finalDrive: b.finalDrive * (1 + 0.015 * t.finalDrive),
    tyre: { ...b.tyre, mu: b.tyre.mu * [1, 1.05, 1.1, 1.16][p.tyres]! * camber, peakAngle: b.tyre.peakAngle * side, falloff: Math.min(0.6, b.tyre.falloff + 0.02 * y.rimSize) },
    susp: {
      freqF: S.freqF * freq * (1 + 0.05 * t.springF), freqR: S.freqR * freq * (1 + 0.05 * t.springR),
      dampF: clamp((S.dampF + damp) * (1 + 0.08 * t.dampF), 0.2, 1.1), dampR: clamp((S.dampR + damp) * (1 + 0.08 * t.dampR), 0.2, 1.1),
      travel: Math.max(0.1, S.travel + dh * 0.7), arbF: S.arbF * arb * (1 + 0.16 * t.arbF), arbR: S.arbR * arb * (1 + 0.16 * t.arbR),
    },
    brakes: { g: b.brakes.g * [1, 1.1, 1.2, 1.32][p.brakes]!, biasFront: clamp(b.brakes.biasFront + 0.012 * t.bias, 0.4, 0.85) },
    aero: { cda, dfF, dfR },
  };
}
export const powerScale = (id: string) => POWER_SCALE[id] ?? 1;

/** True when the slider would do nothing because the car makes no downforce at that end. */
export const aeroIdle = (def: CarDef, s: CarSetup, end: 'aeroF' | 'aeroR') => { const a = buildSpec(def, { ...s, tune: stockTune() }).aero; return (end === 'aeroF' ? a.dfF : a.dfR) < 0.015; };

const HEX = /^#[0-9a-f]{6}$/i;
const oneOf = <T>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const int = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), a, b) : d);
const hex = (v: unknown, d: string) => (typeof v === 'string' && HEX.test(v) ? v : d);

/** Accepts anything read from storage and returns a setup that is safe to build. */
export function cleanSetup(id: string, raw: unknown): CarSetup {
  const def = carById(id), z = stockSetup(def), r = (raw ?? {}) as { style?: Record<string, unknown>; parts?: Record<string, unknown>; tune?: Record<string, unknown> };
  const s = r.style ?? {}, d = z.style, [h0, h1] = heightRange(id);
  const ids = <T extends { id: unknown }>(l: readonly T[]) => l.map((q) => q.id) as T['id'][];
  z.style = {
    paint: hex(s.paint, d.paint), finish: oneOf(s.finish, ids(FINISHES), d.finish) as Finish, stripe: int(s.stripe, 0, STRIPES.length - 1, d.stripe), stripeColor: hex(s.stripeColor, d.stripeColor),
    decal: int(s.decal, 0, DECALS.length - 1, 0), number: int(s.number, 0, 99, d.number), rim: int(s.rim, -1, RIMS.length - 1, -1), rimSize: int(s.rimSize, 0, 2, 0), rimColor: hex(s.rimColor, d.rimColor),
    caliper: s.caliper === null || s.caliper === undefined ? null : hex(s.caliper, '#b3271c'),
    spoiler: oneOf(s.spoiler, ids(SPOILERS), 'stock') as Spoiler, front: oneOf(s.front, ids(FRONTS), 'stock') as FrontBumper, rear: oneOf(s.rear, ids(REARS), 'stock') as RearBumper,
    skirts: oneOf(s.skirts, ids(SKIRTS), 'stock') as Skirts, hood: oneOf(s.hood, ids(HOODS), 'stock') as Hood, arches: oneOf(s.arches, ids(ARCHES), 'stock') as Arches,
    tint: int(s.tint, 0, 3, 0), glow: s.glow === null || s.glow === undefined ? null : hex(s.glow, GLOWS[0]!), height: int(s.height, h0, h1, 0),
  };
  for (const p of PARTS) z.parts[p.id] = int(r.parts?.[p.id], 0, 3, 0);
  for (const t of TUNES) z.tune[t.id] = int(r.tune?.[t.id], -t.range, t.range, 0);
  return z;
}
