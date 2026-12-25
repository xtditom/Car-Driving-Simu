import { clamp01, lerp, smoothCurve, smoothstep } from '../core/math';
import { FastNoise } from '../core/noise';
import { CITY, HARBOR } from '../data/roads';

export const SEA = 0;
/** Playable half size and terrain half size. */
export const HALF = 1500;

const n1 = new FastNoise(11), n2 = new FastNoise(47), n3 = new FastNoise(83);

const COAST: [number, number][] = [
  [-2100, -960], [-1500, -1010], [-1300, -1030], [-1150, -1120], [-1000, -1215], [-880, -1250], [-750, -1180], [-600, -1090], [-430, -1085], [-280, -1090],
  [-100, -1115], [100, -1125], [420, -1125], [600, -1130], [690, -1185], [1190, -1185], [1270, -960], [1400, -900], [1600, -860], [2100, -760],
];
export const coastX = (z: number) => smoothCurve(COAST, z);

/** 1 inside a rectangle, fading to 0 over `f` metres outside. */
const rect = (x: number, z: number, x0: number, x1: number, z0: number, z1: number, f: number) => {
  const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
  return 1 - smoothstep(0, f, Math.hypot(dx, dz));
};
const blob = (x: number, z: number, cx: number, cz: number, rx: number, rz: number) => {
  const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
  return d >= 1 ? 0 : (1 - d * d) ** 2;
};

export interface Biome { desert: number; forest: number; urban: number; mountain: number; beach: number; }

export function biome(x: number, z: number, out: Biome): Biome {
  const w = n2.at(x * 0.004, z * 0.004) * 90;
  out.desert = smoothstep(500, 860, x + w * 0.9 - smoothstep(200, 1300, z) * 40 + smoothstep(-250, -620, z) * -600) * smoothstep(-640, -380, z + w * 0.6);
  out.mountain = clamp01(blob(x, z, 760, -1010, 760, 620) * 2.2);
  out.urban = Math.max(rect(x, z, CITY.x0 - 50, CITY.x1 + 50, CITY.z0 - 46, CITY.z1 + 46, 60), rect(x, z, HARBOR.x0, HARBOR.x1, HARBOR.z0, HARBOR.z1, 40));
  out.beach = 1 - smoothstep(20, 70, x - coastX(z) + w * 0.12);
  out.forest = clamp01(smoothstep(-260, -560, z + w) * (1 - out.desert) + smoothstep(0.1, 0.55, n1.at(x * 0.0035 + 9, z * 0.0035)) * 0.55 * (1 - out.desert)) * (1 - out.urban);
  return out;
}

const b: Biome = { desert: 0, forest: 0, urban: 0, mountain: 0, beach: 0 };

/** Buttes that mark the desert skyline: x, z, radius, height. */
export const MESAS: readonly [number, number, number, number][] = [
  [1175, 815, 84, 58], [1435, 250, 74, 70], [1450, 860, 95, 52], [640, 330, 60, 34], [1130, -120, 80, 46], [900, 200, 46, 26], [1460, -330, 70, 60],
];

/** Terrain height before any road is cut into it. */
export function naturalHeight(x: number, z: number): number {
  biome(x, z, b);
  const d = x - coastX(z) + n1.fbm(x * 0.012, z * 0.012, 3) * 16;
  // Rolling country.
  const roll = n1.fbm(x * 0.0021 + 3, z * 0.0021, 4);
  let h = 15 + roll * 15 + n2.fbm(x * 0.011, z * 0.011, 3) * 2.4;
  h += smoothstep(-300, -1300, z) * 28;
  // Desert floor: nearly flat, soft dunes.
  const dunes = (1 - Math.abs(n3.at(x * 0.0065 + z * 0.002, z * 0.0035))) * 4.5 + n2.fbm(x * 0.004, z * 0.004, 2) * 3;
  h = lerp(h, 13 + dunes, b.desert);
  // Harrow massif: a broad shoulder that carries the pass and rough peaks above it.
  const m = blob(x, z, 760, -1010, 800, 640);
  if (m > 0) {
    const shoulder = smoothstep(0, 0.75, m) * 150;
    const ridge = n3.ridged(x * 0.0031 + 5, z * 0.0031 + 2, 5);
    const peaks = blob(x, z, 800, -1010, 420, 300) * 175 * (0.5 + ridge * 0.8) + blob(x, z, 700, -1420, 520, 260) * 190 * (0.4 + ridge);
    h += shoulder * (0.8 + 0.25 * ridge) + peaks + ridge * 26 * smoothstep(0.05, 0.5, m);
  }
  // Mesas.
  for (const [mx, mz, r, mh] of MESAS) {
    if (!mh) continue;
    const q = Math.hypot(x - mx, z - mz) + n2.fbm(x * 0.02, z * 0.02, 3) * r * 0.4;
    if (q < r * 1.9) h += mh * (smoothstep(r * 1.05, r * 0.72, q) * 0.72 + smoothstep(r * 1.9, r * 0.9, q) * 0.28);
  }
  // Blackstone headland, bored through by the tunnel.
  const head = blob(x, z, -1085, -895, 235, 210);
  h += head * 74 * (0.85 + 0.3 * n3.ridged(x * 0.008, z * 0.008, 3));
  // Backdrop rim outside the playable square, on the land side.
  const rim = Math.max(x - 1500, 0) + Math.max(-1500 - z, 0) + Math.max(z - 1560, 0) * 0.45;
  if (rim > 0) h += smoothstep(0, 520, rim) * (70 + 130 * n3.ridged(x * 0.0024, z * 0.0024, 4));
  // Shore: beach, then sea floor.
  const cliff = smoothstep(-700, -820, z) * (1 - smoothstep(-1010, -1120, z));
  const shore = lerp(smoothstep(-6, 105, d), smoothstep(-6, 40, d), cliff);
  h = lerp(-1.2, h, shore);
  if (d < 14) h = lerp(h, -16, smoothstep(14, -120, d));
  // Gannet inlet: a drowned valley the bridge crosses.
  const ix = smoothstep(-560, -760, x);
  const wander = n1.at(x * 0.006, 2.5) * 22;
  const half = lerp(26, 96, ix);
  const iz = Math.abs(z - (-430 + wander));
  const inlet = (1 - smoothstep(half * 0.45, half * 1.45, iz)) * smoothstep(-520, -640, x);
  h = lerp(h, -9, inlet);
  // Flat sites.
  h = lerp(h, CITY.y, rect(x, z, CITY.x0 - 62, CITY.x1 + 60, CITY.z0 - 58, CITY.z1 + 58, 90) * smoothstep(0, 40, d));
  h = lerp(h, HARBOR.y, rect(x, z, HARBOR.x0 + 6, HARBOR.x1 + 6, HARBOR.z0, HARBOR.z1, 60) * smoothstep(-2, 4, x - (HARBOR.x0 + 4)));
  // Ring infield: calmer ground so the circuit flows.
  const ring = rect(x, z, 60, 970, 540, 1300, 130);
  h = lerp(h, 17 + n1.fbm(x * 0.0032, z * 0.0032, 2) * 9, ring);
  return h;
}
