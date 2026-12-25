import { describe, expect, it } from 'vitest';
import { Governor } from '../src/app/governor';

/** Runs the governor against a pretend machine. `ms` gives the time of a frame for a share of the pixels. */
function run(ms: (pixels: number) => number, seconds: number, g?: Governor, pipeline = { scale: 1 }) {
  const gov = g ?? new Governor({ pipeline } as never); let low = 1;
  for (let t = 0; t < seconds;) { const dt = ms(pipeline.scale ** 2) / 1000 * (0.97 + 0.06 * ((t * 7919) % 1)); gov.frame(dt, 0.004, {} as never); low = Math.min(low, pipeline.scale); t += dt; }
  return { gov, pipeline, low };
}
const vsync = (hz: number, work: (p: number) => number) => (p: number) => Math.max(1, Math.ceil(work(p) / (1000 / hz) - 0.02)) * (1000 / hz);

describe('dynamic resolution', () => {
  it('stays sharp on a fast machine', () => { expect(run(vsync(60, () => 6), 30).low).toBe(1); });
  it('lowers the resolution when the graphics chip is too slow, and brings it back', () => {
    const a = run((p) => Math.max(16.7, 30 * p), 20); expect(a.pipeline.scale).toBeLessThan(0.85);
    const s = a.pipeline.scale; expect(30 * s * s).toBeLessThan(20);
    expect(run(() => 16.7, 120, a.gov, a.pipeline).pipeline.scale).toBe(1);
  });
  it('reaches 60 even when every missed picture costs a whole refresh', () => { const a = run(vsync(60, (p) => 30 * p), 20); expect(30 * a.pipeline.scale ** 2).toBeLessThan(17.5); });
  it('gives the sharp picture back on a 50 Hz screen, at 30 with a power saver and with a slow processor', () => {
    for (const f of [vsync(50, () => 8), () => 33.3, () => 27]) expect(run(f, 40).pipeline.scale).toBe(1);
  });
});
