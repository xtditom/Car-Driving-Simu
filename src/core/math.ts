export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const KMH = 1 / 3.6;
export const G = 9.81;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp01((v - a) / (b - a));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Move a towards b by at most d. */
export const approach = (a: number, b: number, d: number) => (a < b ? Math.min(a + d, b) : Math.max(a - d, b));
/** Frame-rate independent exponential smoothing. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

/** Piecewise linear curve lookup over sorted [x, y] pairs. */
export function curve(points: readonly (readonly [number, number])[], x: number): number {
  const n = points.length;
  if (x <= points[0]![0]) return points[0]![1];
  for (let i = 1; i < n; i++) {
    const b = points[i]!;
    if (x <= b[0]) {
      const a = points[i - 1]!;
      return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
    }
  }
  return points[n - 1]![1];
}

/** Smooth (Catmull-Rom, monotone-clamped) version of `curve`, used for body profiles. */
export function smoothCurve(points: readonly (readonly [number, number])[], x: number): number {
  const n = points.length;
  if (x <= points[0]![0]) return points[0]![1];
  if (x >= points[n - 1]![0]) return points[n - 1]![1];
  let i = 1;
  while (points[i]![0] < x) i++;
  const [x1, y1] = points[i - 1]!;
  const [x2, y2] = points[i]!;
  const h = x2 - x1;
  const d = (y2 - y1) / h;
  const slope = (k: number) => {
    if (k <= 0 || k >= n - 1) {
      const a = points[Math.max(0, k - 1)]!, b = points[Math.min(n - 1, k + 1)]!;
      return (b[1] - a[1]) / (b[0] - a[0] || 1);
    }
    const p = points[k - 1]!, q = points[k]!, r = points[k + 1]!;
    const s0 = (q[1] - p[1]) / (q[0] - p[0]), s1 = (r[1] - q[1]) / (r[0] - q[0]);
    if (s0 * s1 <= 0) return 0;
    const w1 = 2 * (r[0] - q[0]) + (q[0] - p[0]), w2 = (r[0] - q[0]) + 2 * (q[0] - p[0]);
    return (w1 + w2) / (w1 / s0 + w2 / s1);
  };
  const m1 = i - 1 === 0 ? d : slope(i - 1), m2 = i === n - 1 ? d : slope(i);
  const t = (x - x1) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * h * m2;
}

/** Distance in metres from a point to a car-sized box that stands at x, z with this heading. 0 inside. */
export function carDistance(px: number, py: number, pz: number, x: number, y: number, z: number, heading: number, length: number, width: number): number {
  const dx = px - x, dz = pz - z, s = Math.sin(heading), c = Math.cos(heading);
  return Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - length / 2), Math.max(0, Math.abs(dx * c - dz * s) - width / 2), Math.max(0, Math.abs(py - y) - 0.9));
}
