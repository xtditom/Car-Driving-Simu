import type { Mat, Soup, V3 } from './soup';

/** Strokes on a grid four wide and six high; "/" lifts the pen. */
const GLYPH: Record<string, string> = {
  0: '10 30 41 45 36 16 05 01 10', 1: '14 26 20', 2: '05 16 36 45 43 00 40', 3: '05 16 36 45 44 33 42 41 30 10 01/13 33', 4: '30 36 02 42', 5: '46 06 03 33 42 41 30 10 01',
  6: '45 36 16 05 01 10 30 41 42 33 03', 7: '06 46 20', 8: '13 04 05 16 36 45 44 33 13 02 01 10 30 41 42 33', 9: '01 10 30 41 45 36 16 05 04 13 43',
  A: '00 26 40/12 32', B: '00 06 36 45 44 33 42 41 30 00/03 33', D: '00 06 26 44 42 20 00', E: '46 06 00 40/03 33', F: '46 06 00/03 33', G: '45 36 16 05 01 10 30 41 43 23', H: '00 06/40 46/03 43', I: '20 26',
  L: '06 00 40', M: '00 06 23 46 40', N: '00 06 40 46', O: '10 30 41 45 36 16 05 01 10', P: '00 06 36 45 44 33 03', R: '00 06 36 45 44 33 03/23 40', S: '45 36 16 05 04 13 33 42 41 30 10 01', T: '06 46/26 20',
  U: '06 01 10 30 41 46', V: '06 20 46', Y: '06 23 46/23 20',
};

/** County plates: three letters, three figures. */
export const PLATE: Record<string, string> = {
  pip: 'PEP 164', vale: 'ORV 208', sorrel: 'SRL 180', drover: 'HAY 551', tarn: 'MUD 414', sway: 'SLD 090', ironside: 'IRN 427', grit: 'RLY 004', tern: 'TRN 318', meridian: 'GTM 600', falce: 'FAL 912', sable: 'VLT 021',
};

/** Flat lettering in a plane across the car. `dir` 1 reads from behind, -1 from the front. */
export function letters(s: Soup, text: string, at: V3, height: number, dir: 1 | -1, mat: (i: number) => Mat) {
  const u = height / 6, adv = u * 5.7, gap = u * 3.2, t = u * 0.46;
  let w = 0; for (const c of text) w += c === ' ' ? gap : adv;
  let x = -(w - u * 1.7) / 2;
  [...text].forEach((c, i) => {
    if (c === ' ') { x += gap; return; }
    for (const run of (GLYPH[c] ?? '').split('/')) {
      const p = run.split(' ').map((q) => [x + Number(q[0]) * u, (Number(q[1]) - 3) * u] as const);
      for (let k = 1; k < p.length; k++) {
        const [ax, ay] = p[k - 1]!, [bx, by] = p[k]!, l = Math.hypot(bx - ax, by - ay) || 1, dx = ((bx - ax) / l) * t, dy = ((by - ay) / l) * t;
        // Each stroke runs a little past its ends so that corners close.
        const P = (px: number, py: number, e: number, q: number): V3 => [at[0] + dir * (px + dx * e * 0.8 - dy * q), at[1] + py + dy * e * 0.8 + dx * q, at[2]];
        const a = P(ax, ay, -1, -1), b = P(bx, by, 1, -1), d = P(bx, by, 1, 1), e = P(ax, ay, -1, 1);
        s.quad(a, b, d, e, mat(i));
      }
    }
    x += adv;
  });
}
