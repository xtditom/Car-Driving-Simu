import { lerp } from '../core/math';
import { M, norm, cross, sub, Soup, TAG, type Mat, type V3 } from './soup';

export interface WheelSpec { r: number; width: number; rimR: number; style: number; tread: 'road' | 'sport' | 'chunky'; detail: number; }

/** Bar from hub to rim lying in the wheel face, lofted through a few stations. Face looks to +x. */
function spoke(s: Soup, a: number, st: { r: number; w: number; x: number; t: number; da?: number }[], m: Mat) {
  const rows = st.map(({ r, w, x, t, da = 0 }) => {
    const g = a + da, d: V3 = [0, Math.cos(g), Math.sin(g)], q: V3 = [0, -Math.sin(g), Math.cos(g)];
    const P = (u: number, xx: number): V3 => [xx, d[1] * r + q[1] * u, d[2] * r + q[2] * u];
    const b = Math.min(w * 0.3, 0.008);
    return [P(-w, x - t), P(-w, x - b), P(-w + b, x), P(w - b, x), P(w, x - b), P(w, x - t)];
  });
  s.grid(rows, m, true);
}
const ring = (n: number, f: (a: number, i: number) => void, off = 0) => { for (let i = 0; i < n; i++) f(off + (i / n) * Math.PI * 2, i); };

/** Tyre and rim. The axle runs along x and the outer face looks to +x. */
export function buildWheel(w: WheelSpec): Soup {
  const s = new Soup(), h = w.width / 2, R = w.r, r = w.rimR, hi = w.detail > 0.5, n = hi ? 44 : 18;
  const wall = R - r, tyre: [number, number][] = [];
  // Cross-section from inner bead, over the tread, to the outer bead.
  const half: [number, number][] = [[h * 0.8, r - 0.004], [h * 0.93, r + wall * 0.12], [h, r + wall * 0.42], [h * 0.985, r + wall * 0.72], [h * 0.9, R - wall * 0.07], [h * 0.8, R - 0.004]];
  const grooves = !hi || w.tread === 'chunky' ? [] : w.tread === 'road' ? [0.5, 0.17, -0.17, -0.5] : [0.36, 0, -0.36];
  tyre.push(...half.map(([x, y]): [number, number] => [-x, y]));
  for (const g of [...grooves].reverse()) { const c = h * 0.8 * g; tyre.push([c - 0.006, R], [c - 0.005, R - 0.007], [c + 0.005, R - 0.007], [c + 0.006, R]); }
  tyre.push(...[...half].reverse());
  s.lathe([0, 0, 0], tyre, M.rubber, n);
  if (w.tread === 'chunky' && hi) ring(26, (a) => {
    for (const sx of [-1, 1]) for (const k of [0, 1]) {
      const c = Math.cos(a + k * 0.12), q = Math.sin(a + k * 0.12), x0 = sx * h * (k ? 0.52 : 0.12), x1 = sx * h * (k ? 0.99 : 0.46), g = 0.042, e = 0.012;
      const P = (x: number, u: number, rr: number): V3 => [x, c * rr - q * u, q * rr + c * u];
      const top = [P(x0, -g, R + e), P(x1, -g, R + e - (k ? 0.012 : 0)), P(x1, g, R + e - (k ? 0.012 : 0)), P(x0, g, R + e)], bot = [P(x0, -g, R - 0.02), P(x1, -g, R - 0.04), P(x1, g, R - 0.04), P(x0, g, R - 0.02)];
      const f = sx > 0;
      if (f) s.quad(top[0]!, top[3]!, top[2]!, top[1]!, M.rubber); else s.quad(top[0]!, top[1]!, top[2]!, top[3]!, M.rubber);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (f) s.quad(top[i]!, top[j]!, bot[j]!, bot[i]!, M.rubber); else s.quad(top[j]!, top[i]!, bot[i]!, bot[j]!, M.rubber); }
    }
  });
  if (hi) for (const y of [0.34, 0.62]) s.lathe([h * 0.985 + 0.0015, 0, 0], [[0, r + wall * y - 0.0035], [0.0025, r + wall * y], [0, r + wall * y + 0.0035]], M.rubber, n);

  // Rim barrel: lip, drop, inner wall.
  const RIM = M.rim, face = h * 0.72, dark: Mat = { ...M.gloss, rough: 0.4 };
  const barrel = (lip: number, lm: Mat) => {
    s.lathe([0, 0, 0], [[h * 0.8, r - 0.006], [h * 0.87, r + 0.006], [h * 0.89, r - 0.002], [h * 0.86, r - 0.012], [h * 0.8 - lip, r - 0.018 - lip * 0.15]], lm, n);
    s.lathe([0, 0, 0], [[h * 0.8 - lip, r - 0.018 - lip * 0.15], [-h * 0.2, r * 0.86], [-h * 0.8, r - 0.02]], w.style === 3 || w.style === 6 ? RIM : dark, n);
  };
  const hub = (rad: number, x: number, m: Mat = RIM, cap: Mat = M.gloss) => {
    s.lathe([0, 0, 0], [[x - 0.05, rad], [x - 0.008, rad], [x, rad - 0.008], [x, rad * 0.44], [x + 0.005, rad * 0.4]], m, hi ? 22 : 10);
    s.lathe([0, 0, 0], [[x + 0.005, rad * 0.4], [x + 0.008, rad * 0.34], [x + 0.008, 0]], cap, hi ? 18 : 8);
  };
  const nuts = (cnt: number, rad: number, x: number) => { if (hi) ring(cnt, (a) => s.lathe([0, Math.cos(a) * rad, Math.sin(a) * rad], [[x - 0.004, 0.009], [x + 0.008, 0.009], [x + 0.01, 0.006], [x + 0.01, 0]], M.steel, 6), 0.3); };
  const e = r - 0.022;
  switch (w.style) {
    case 0: // steel wheel with a turbine cover
      barrel(0.008, RIM);
      s.lathe([0, 0, 0], [[face - 0.012, r - 0.024], [face, r * 0.94], [face + 0.004, r * 0.86]], RIM, n);
      ring(hi ? 13 : 7, (a) => spoke(s, a, [{ r: r * 0.24, w: r * 0.06, x: face + 0.014, t: 0.02 }, { r: r * 0.6, w: r * 0.115, x: face + 0.012, t: 0.02, da: 0.08 }, { r: r * 0.9, w: r * 0.14, x: face + 0.002, t: 0.02, da: 0.2 }], RIM));
      s.lathe([0, 0, 0], [[face - 0.02, r * 0.9], [face - 0.02, 0]], M.black, n); hub(r * 0.27, face + 0.016);
      break;
    case 1: // five split spokes
      barrel(0.012, RIM);
      ring(5, (a) => { for (const k of [-1, 1]) spoke(s, a, [{ r: r * 0.2, w: 0.018, x: face - 0.006, t: 0.04, da: k * 0.24 }, { r: r * 0.55, w: 0.0125, x: face + 0.004, t: 0.035, da: k * 0.18 }, { r: e, w: 0.014, x: face - 0.002, t: 0.03, da: k * 0.2 }], RIM); });
      hub(r * 0.27, face); nuts(5, r * 0.17, face); break;
    case 2: // wire style: thin crossing spokes on a polished rim
      barrel(0.02, M.chrome);
      ring(hi ? 36 : 14, (a, i) => { const k = i % 2 ? 1 : -1; spoke(s, a, [{ r: r * 0.17, w: 0.0035, x: face + (i % 4 < 2 ? 0.012 : -0.03), t: 0.006, da: k * 0.35 }, { r: e, w: 0.0035, x: face - 0.025, t: 0.006, da: -k * 0.03 }], M.chrome); });
      s.lathe([0, 0, 0], [[-0.05, r * 0.2], [face, r * 0.19], [face + 0.03, r * 0.1], [face + 0.045, r * 0.08], [face + 0.045, 0]], M.chrome, 18);
      if (hi) ring(2, (a) => s.box([face + 0.036, Math.cos(a) * r * 0.17, Math.sin(a) * r * 0.17], [0.006, 0.02, 0.014], M.chrome, 0.004), 0.4);
      break;
    case 3: // off-road: thick six spoke with beadlock bolts
      barrel(0.01, dark);
      ring(6, (a) => spoke(s, a, [{ r: r * 0.24, w: 0.034, x: face - 0.03, t: 0.05 }, { r: r * 0.6, w: 0.026, x: face - 0.022, t: 0.05 }, { r: e, w: 0.042, x: face, t: 0.04 }], RIM));
      s.lathe([0, 0, 0], [[face - 0.02, e - 0.012], [face + 0.012, e - 0.01], [face + 0.014, r - 0.002], [face, r]], RIM, n);
      if (hi) ring(18, (a) => s.lathe([0, Math.cos(a) * (r - 0.016), Math.sin(a) * (r - 0.016)], [[face + 0.012, 0.006], [face + 0.02, 0.005], [face + 0.02, 0]], M.steel, 6));
      hub(r * 0.3, face - 0.022, RIM, M.black); nuts(6, r * 0.2, face - 0.022); break;
    case 4: // deep dish six spoke
      barrel(0.06, M.chrome);
      ring(6, (a) => spoke(s, a, [{ r: r * 0.22, w: 0.026, x: face - 0.045, t: 0.04 }, { r: r * 0.6, w: 0.02, x: face - 0.03, t: 0.04 }, { r: e - 0.008, w: 0.024, x: face - 0.055, t: 0.03 }], RIM));
      hub(r * 0.28, face - 0.045); nuts(5, r * 0.18, face - 0.045); break;
    case 5: // five fat slotted spokes, classic muscle
      barrel(0.04, M.chrome);
      ring(5, (a) => spoke(s, a, [{ r: r * 0.2, w: 0.03, x: face - 0.018, t: 0.05 }, { r: r * 0.55, w: 0.037, x: face - 0.012, t: 0.05 }, { r: e, w: 0.05, x: face - 0.035, t: 0.03 }], RIM));
      ring(5, (a) => spoke(s, a, [{ r: r * 0.3, w: 0.011, x: face - 0.012, t: 0.012 }, { r: r * 0.68, w: 0.014, x: face - 0.012, t: 0.012 }], M.black));
      hub(r * 0.27, face - 0.014, M.chrome, M.chrome); nuts(5, r * 0.18, face - 0.016); break;
    case 6: // rally: wide flat eight spoke
      barrel(0.006, RIM);
      ring(8, (a) => spoke(s, a, [{ r: r * 0.24, w: 0.026, x: face - 0.004, t: 0.045 }, { r: r * 0.6, w: 0.02, x: face + 0.002, t: 0.04 }, { r: e, w: 0.033, x: face + 0.004, t: 0.03 }], RIM));
      hub(r * 0.32, face - 0.004, RIM, M.steel); nuts(4, r * 0.22, face - 0.004); break;
    case 7: // ten thin spokes
      barrel(0.014, RIM);
      ring(10, (a) => spoke(s, a, [{ r: r * 0.18, w: 0.013, x: face - 0.022, t: 0.03 }, { r: r * 0.6, w: 0.0095, x: face - 0.008, t: 0.03 }, { r: e, w: 0.015, x: face + 0.004, t: 0.02 }], RIM));
      hub(r * 0.22, face - 0.02); nuts(5, r * 0.145, face - 0.02); break;
    case 8: // multi-spoke turbine
      barrel(0.012, RIM);
      ring(hi ? 20 : 12, (a) => spoke(s, a, [{ r: r * 0.2, w: 0.0085, x: face - 0.012, t: 0.03 }, { r: r * 0.6, w: 0.0065, x: face + 0.004, t: 0.028, da: 0.1 }, { r: e, w: 0.0085, x: face + 0.004, t: 0.02, da: 0.24 }], RIM));
      hub(r * 0.24, face - 0.01); break;
    case 9: // five Y spokes, centre lock
      barrel(0.012, RIM);
      ring(5, (a) => { spoke(s, a, [{ r: r * 0.14, w: 0.026, x: face - 0.026, t: 0.04 }, { r: r * 0.5, w: 0.018, x: face - 0.012, t: 0.036 }], RIM); for (const k of [-1, 1]) spoke(s, a, [{ r: r * 0.46, w: 0.0105, x: face - 0.013, t: 0.03, da: k * 0.04 }, { r: e, w: 0.0125, x: face + 0.004, t: 0.022, da: k * 0.27 }], RIM); });
      hub(r * 0.17, face - 0.024); s.lathe([0, 0, 0], [[face - 0.02, r * 0.115], [face + 0.012, r * 0.1], [face + 0.012, r * 0.06], [face, r * 0.05], [face, 0]], { c: [0.5, 0.03, 0.02], metal: 0.6, rough: 0.35 }, 6); break;
    default: // aero disc with five slim openings
      barrel(0.008, RIM);
      s.lathe([0, 0, 0], [[face - 0.004, e], [face + 0.004, r * 0.8], [face + 0.004, r * 0.3], [face, r * 0.16], [face, 0]], { ...M.carbon }, n);
      ring(5, (a) => { spoke(s, a, [{ r: r * 0.22, w: 0.02, x: face + 0.008, t: 0.012 }, { r: r * 0.6, w: 0.034, x: face + 0.012, t: 0.012, da: 0.12 }, { r: e, w: 0.05, x: face + 0.006, t: 0.012, da: 0.3 }], RIM); spoke(s, a + 0.62, [{ r: r * 0.5, w: 0.006, x: face + 0.0055, t: 0.004 }, { r: r * 0.92, w: 0.012, x: face + 0.0045, t: 0.004, da: 0.1 }], { c: [0.35, 0.95, 0.75], metal: 0, rough: 0.4 }); });
      hub(r * 0.15, face + 0.008);
  }
  return s;
}

/** Brake disc and caliper; they steer but do not spin. */
export function buildBrake(rimR: number, width: number, calliper: V3, front: boolean): Soup {
  const s = new Soup(), r = rimR * 0.82, x = width * 0.06;
  s.lathe([0, 0, 0], [[x - 0.012, r * 0.5], [x - 0.012, r], [x + 0.012, r], [x + 0.012, r * 0.52], [x + 0.03, r * 0.5], [x + 0.03, 0]], M.disc, 30);
  const m: Mat = { c: calliper, metal: 0.1, rough: 0.35, rim: TAG.caliper };
  const a0 = front ? Math.PI * 0.32 : -Math.PI * 0.3, rows: V3[][] = [];
  for (let i = 0; i <= 6; i++) {
    const a = a0 + lerp(0, front ? 0.95 : 0.7, i / 6), c = Math.cos(a), q = Math.sin(a), R0 = r * 0.66, R1 = r * 1.06, e = i === 0 || i === 6 ? 0.012 : 0;
    const P = (xx: number, rr: number): V3 => [xx, c * rr, q * rr];
    rows.push([P(x - 0.04 + e, R0 + e), P(x + 0.045 - e, R0 + e), P(x + 0.05 - e, (R0 + R1) / 2), P(x + 0.04 - e, R1 - e), P(x - 0.04 + e, R1 - e)]);
  }
  s.grid(rows, m, true, true);
  for (const q of [rows[0]!, rows.at(-1)!]) { for (let i = 1; i + 1 < q.length; i++) { s.tri(q[0]!, q[i]!, q[i + 1]!, m); s.tri(q[0]!, q[i + 1]!, q[i]!, m); } }
  void norm; void cross; void sub;
  return s;
}

/** Steering wheel in the xy plane, facing the driver. */
export function buildSteeringWheel(style: 'round' | 'flat'): Soup {
  const s = new Soup(), R = 0.175, n = 36, path: V3[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, y = Math.sin(a) * R; path.push([Math.cos(a) * R, style === 'flat' ? Math.max(y, -R * 0.78) : y, 0]); }
  s.tube(path, 0.0145, M.black, 10, false);
  s.box([0, -0.01, -0.012], [0.058, 0.045, 0.016], M.black, 0.012);
  s.box([0.105, -0.004, -0.004], [0.055, 0.015, 0.006], M.steel, 0.004);
  s.box([-0.105, -0.004, -0.004], [0.055, 0.015, 0.006], M.steel, 0.004);
  s.box([0, -0.095, -0.004], [0.014, 0.05, 0.006], M.steel, 0.004);
  if (style === 'flat') s.box([0, R + 0.001, 0], [0.014, 0.0155, 0.0155], { c: [0.7, 0.45, 0.02], metal: 0, rough: 0.6 }, 0.003);
  return s;
}
