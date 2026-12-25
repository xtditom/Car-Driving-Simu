import { lerp } from '../core/math';
import type { Cabin } from './cabin';
import { M, Soup, type Mat, type V3 } from './soup';
import type { CarStyle } from './styles';

const soft: Mat = { c: [0.02, 0.0205, 0.022], metal: 0, rough: 0.86 };
const face: Mat = { c: [0.012, 0.013, 0.015], metal: 0, rough: 0.5 };
const lit: Mat = { ...M.drl, c: [0.75, 0.86, 0.84] };
const red: Mat = { ...M.drl, c: [0.9, 0.12, 0.05] };

export interface InteriorPoints { wheel: V3; eye: V3; dash: V3; dials: { at: V3; r: number }[]; }

/** Sweep of both instruments, from seven o'clock round to five. */
export const DIAL = { from: Math.PI * 1.25, span: -Math.PI * 1.5 };

/** Seats, dashboard, instruments, console and door cards. Drawn in the body's space. */
export function buildInterior(c: Cabin, trim: Soup, floor: number, st: CarStyle, detail: number): InteriorPoints {
  const d = c.d, l0 = d.cowl - d.bow[0] * 0.6, l1 = d.rwBase + 0.12, seat = st.seat, fine = detail > 0.9;
  trim.mirror = true;
  const rows: V3[][] = [];
  for (let i = 0; i <= 8; i++) { const l = lerp(l0, l1, i / 8), x = c.xb(l) - 0.05, y = c.yb(l) - 0.002; rows.push([[x + 0.03, y, -l], [x - 0.02, y, -l], [x - 0.05, floor, -l], [0, floor, -l]]); }
  // Lining of doors, sills and floor; it faces the seats.
  trim.grid(rows, M.cloth, false);
  for (const [q, f] of [[rows[0]!, true], [rows.at(-1)!, false]] as const) { const top: V3 = [0, q[0]![1] + 0.02, q[0]![2]]; trim.grid([[q[1]!, q[2]!], [top, q[3]!]], M.cloth, f); }
  trim.mirror = false;

  // Dashboard: a top pad that rolls down to the knees, right across the car.
  const yd = c.yb(l0) + 0.005, w = c.xb(l0) - 0.07, ld = d.cowl - 0.2;
  const prof: [number, number][] = [[0.18, 0.012], [0.05, 0.034], [-0.05, 0.036], [-0.1, 0.022], [-0.125, -0.012], [-0.13, -0.07], [-0.09, -0.12], [-0.06, floor + 0.2 - yd]];
  const across = [-1, -0.6, -0.3, 0, 0.3, 0.6, 1], reach = (l: number, t: number) => t * (Math.abs(t) > 0.9 ? Math.max(w, c.xb(l) - 0.024) : w);
  const pad = prof.map(([l, y]): V3[] => across.map((t) => [reach(ld + l, t), yd + y - (Math.abs(t) > 0.9 ? 0.006 : 0), -(ld + l)]));
  trim.grid(pad, soft, true);
  // The shelf under the windscreen reaches the glass, whatever its bow.
  trim.grid([across.map((t): V3 => { const q = c.top(d.cowl - 0.012, Math.abs(t)); return [Math.sign(t) * q[0], q[1] - 0.012, q[2]]; }), pad[0]!], soft, true);
  const zd = -(ld - 0.13);
  if (fine) {
    // Seat-coloured band with a thin bright line, air vents, centre screen and switches.
    trim.box([0.08, yd - 0.035, zd - 0.001], [w - 0.1, 0.014, 0.004], seat, 0.002);
    trim.box([0.08, yd - 0.0175, zd - 0.003], [w - 0.1, 0.0016, 0.003], M.steel);
    for (const x of [-w + 0.09, -0.125, 0.125, w - 0.09]) {
      trim.box([x, yd - 0.055, zd - 0.004], [0.052, 0.024, 0.006], M.gloss, 0.004);
      for (const k of [-1, 0, 1]) trim.box([x, yd - 0.055 + k * 0.0125, zd + 0.0035], [0.047, 0.0024, 0.003], M.black);
    }
    trim.box([0, yd + 0.025, zd + 0.02], [0.12, 0.06, 0.008], M.gloss, 0.004);
    const s = zd + 0.0285;
    trim.box([0, yd + 0.025, s], [0.113, 0.053, 0.0006], face);
    // A small map: roads and the arrow in the middle.
    const line = (p: [number, number][], t: number, m: Mat) => { for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1]!, [bx, by] = p[i]!, l = Math.hypot(bx - ax, by - ay) || 1, nx = (-(by - ay) / l) * t, ny = ((bx - ax) / l) * t, z = s + 0.0012; trim.quad([ax - nx, yd + 0.025 + ay - ny, z], [bx - nx, yd + 0.025 + by - ny, z], [bx + nx, yd + 0.025 + by + ny, z], [ax + nx, yd + 0.025 + ay + ny, z], m); } };
    line([[-0.11, -0.03], [-0.05, -0.012], [0.0, -0.014], [0.05, 0.012], [0.11, 0.02]], 0.0032, { ...lit, c: [0.1, 0.24, 0.23] });
    line([[-0.03, 0.052], [-0.012, 0.01], [0, -0.014], [0.002, -0.052]], 0.0022, { ...lit, c: [0.07, 0.16, 0.16] });
    line([[0, -0.014], [0.05, 0.012], [0.075, 0.016]], 0.0014, { ...lit, c: [0.9, 0.62, 0.02] });
    for (let i = 0; i < 5; i++) trim.box([-0.08 + i * 0.04, yd - 0.09, zd - 0.006], [0.014, 0.008, 0.006], M.gloss, 0.003);
  }
  // Instruments under a hood.
  const wx = -0.36, dials: InteriorPoints['dials'] = [], r = 0.052;
  if (fine) {
    const z = zd + 0.012, y = yd + 0.018, hood: V3[][] = [];
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 - i / 10), cx = Math.cos(a) * 0.152, cy = Math.pow(Math.max(0, Math.sin(a)), 0.6) * 0.074; hood.push([[wx + cx, y - 0.012 + cy, z + 0.05], [wx + cx * 1.05, y - 0.004 + cy * 1.08, z + 0.04], [wx + cx * 1.06, y - 0.01 + cy * 1.05, z - 0.1]], ); }
    trim.grid(hood, soft, true); trim.grid(hood.map((q): V3[] => [q[0]!, [wx + (q[0]![0] - wx) * 0.97, q[0]![1] - 0.002, z - 0.002]]), M.black, false);
    trim.quad([wx - 0.148, y - 0.06, z], [wx + 0.148, y - 0.06, z], [wx + 0.148, y + 0.07, z], [wx - 0.148, y + 0.07, z], face);
    for (const [k, n] of [[-1, 10], [1, 9]] as const) {
      const o: V3 = [wx + k * 0.068, y - 0.004, z + 0.002];
      dials.push({ at: [o[0], o[1], o[2] + 0.004], r });
      const P = (a: number, q: number): V3 => [o[0] + Math.cos(a) * q, o[1] + Math.sin(a) * q, o[2]];
      const strip = (a: number, r0: number, r1: number, t: number, m: Mat) => { const s = [-Math.sin(a) * t, Math.cos(a) * t]; const A = P(a, r0), B = P(a, r1); trim.quad([A[0] + s[0]!, A[1] + s[1]!, A[2]], [A[0] - s[0]!, A[1] - s[1]!, A[2]], [B[0] - s[0]!, B[1] - s[1]!, B[2]], [B[0] + s[0]!, B[1] + s[1]!, B[2]], m); };
      for (let i = 0; i < 40; i++) { const a = DIAL.from + (DIAL.span * i) / 40, b = DIAL.from + (DIAL.span * (i + 1)) / 40, m = k < 0 && i >= 34 ? red : lit; trim.quad(P(b, r), P(a, r), P(a, r + 0.0012), P(b, r + 0.0012), m); }
      for (let i = 0; i <= n * 2; i++) strip(DIAL.from + (DIAL.span * i) / (n * 2), r * (i % 2 ? 0.9 : 0.8), r * 0.985, i % 2 ? 0.0004 : 0.0008, k < 0 && i >= n * 1.7 ? red : lit);
    }
    trim.box([wx, y + 0.012, z + 0.001], [0.01, 0.014, 0.001], { ...lit, c: [0.05, 0.12, 0.12] });
    // Stalks behind the wheel.
    trim.mirror = false;
    for (const k of [-1, 1]) trim.tube([[wx + k * 0.05, yd - 0.03, zd + 0.09], [wx + k * 0.15, yd - 0.018, zd + 0.1]], 0.007, M.black, 6);
  } else trim.box([wx, yd + 0.035, -(ld - 0.1)], [0.17, 0.035, 0.09], M.black, 0.02);

  // Console with lever, handbrake and cup rim.
  trim.box([0, floor + 0.14, -(ld - 0.55)], [0.11, 0.14, 0.45], soft, 0.03);
  if (fine) {
    const y = floor + 0.28, z = -(ld - 0.36);
    trim.box([0, y + 0.002, z], [0.05, 0.004, 0.08], M.gloss, 0.003);
    trim.tube([[0, y, z], [0, y + 0.07, z + 0.012]], (t) => lerp(0.022, 0.008, t), soft, 10); trim.tube([[0, y + 0.07, z + 0.012], [0, y + 0.115, z + 0.018]], (t) => lerp(0.012, 0.019, Math.sin(t * Math.PI * 0.8)), M.steel, 12);
    trim.tube([[0.055, y, z + 0.36], [0.055, y + 0.035, z + 0.24], [0.055, y + 0.055, z + 0.16]], 0.013, M.black, 8);
    // Door cards: armrest, pull and speaker.
    trim.mirror = true;
    const la = Math.min(ld - 0.35, d.side.front - 0.2), xa = c.xb(la) - 0.085, ya = c.yb(la) - 0.2;
    trim.box([xa - 0.02, ya, -(la - 0.25)], [0.045, 0.02, 0.27], seat, 0.012);
    trim.box([xa - 0.002, ya + 0.085, -(la - 0.1)], [0.012, 0.012, 0.07], M.steel, 0.005);
    trim.box([xa - 0.004, c.yb(la) - 0.06, -(la - 0.25)], [0.014, 0.02, 0.42], soft, 0.008);
    trim.mirror = false;
    // Rear-view mirror on the windscreen.
    const m = c.top(lerp(d.cowl, d.wsTop, 0.86), 0);
    trim.box([0, m[1] - 0.075, m[2] + 0.06], [0.115, 0.032, 0.012], M.black, 0.008); trim.box([0, m[1] - 0.075, m[2] + 0.073], [0.107, 0.026, 0.001], { ...M.chrome, rough: 0.05 });
    trim.tube([[0, m[1] - 0.05, m[2] + 0.055], [0, m[1] - 0.012, m[2] + 0.01]], 0.006, M.black, 6);
  } else trim.box([0, yd - 0.06, -(ld - 0.19)], [0.13, 0.06, 0.012], M.gloss, 0.004);

  const ls = Math.min(ld - 0.78, d.wsTop - 0.32), seatY = Math.min(floor + 0.27, c.H - 0.93);
  for (const x of [-0.36, 0.36]) {
    trim.box([x, seatY - 0.06, -ls], [0.24, 0.1, 0.26], seat, 0.05);
    const top = Math.min(c.H - 0.14, seatY + 0.76), b0 = seatY + 0.02;
    const back: V3[][] = [0, 0.25, 0.55, 0.75, 0.8, 1].map((t) => { const y = lerp(b0, top, t), z = -(ls - 0.24 - t * 0.2), hw = t < 0.6 ? 0.25 - t * 0.04 : t < 0.78 ? 0.2 : 0.12, k = t > 0.76 ? 0.05 : 0.06; return [[x - hw, y, z - k], [x + hw, y, z - k], [x + hw, y, z + k], [x - hw, y, z + k]]; });
    trim.grid(back, seat, true, true);
    const t = back.at(-1)!; trim.quad(t[3]!, t[2]!, t[1]!, t[0]!, seat);
    if (fine) for (const k of [-1, 1]) trim.box([x + k * 0.215, seatY + 0.0, -ls], [0.04, 0.075, 0.22], seat, 0.03);
  }
  if (st.rearSeats) { const lr = Math.max(d.rwBase + 0.5, ls - 1.0); trim.box([0, seatY - 0.06, -lr], [c.xb(lr) - 0.16, 0.1, 0.24], seat, 0.05); const hi = Math.max(0.12, Math.min(0.28, (c.topY(lr - 0.38) - 0.1 - seatY + 0.02) / 2)); trim.box([0, seatY - 0.02 + hi, -(lr - 0.3)], [c.xb(lr) - 0.16, hi, 0.08], seat, 0.05); }
  return { wheel: [wx, yd - 0.015, -(ld - 0.34)], eye: [wx, Math.min(c.H - 0.2, seatY + 0.66), -(ls - 0.06)], dash: [wx, yd + 0.01, -(ld - 0.19)], dials };
}

/** Pointer that lies along +x and turns about z. */
export function buildNeedle(r: number): Soup {
  const s = new Soup(), m: Mat = { ...M.drl, c: [1, 0.22, 0.05] };
  s.quad([-r * 0.16, -0.0016, 0], [r * 0.9, -0.0005, 0], [r * 0.9, 0.0005, 0], [-r * 0.16, 0.0016, 0], m);
  s.lathe([0, 0, 0], [[0, 0]], M.black, 3);
  const n = 14;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; s.tri([0, 0, 0.0015], [Math.cos(a) * r * 0.14, Math.sin(a) * r * 0.14, 0.0015], [Math.cos(b) * r * 0.14, Math.sin(b) * r * 0.14, 0.0015], M.black); }
  return s;
}
