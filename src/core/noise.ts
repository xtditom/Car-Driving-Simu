import { hash2 } from './rng';

/** Value-gradient noise in -1..1, smooth, period optional (for tiling textures). */
export function noise2(x: number, y: number, seed = 0, period = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const w = (n: number) => (period ? ((n % period) + period) % period : n);
  const grad = (ix: number, iy: number, dx: number, dy: number) => {
    const a = hash2(w(ix), w(iy), seed) * 6.283185307;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const a = grad(xi, yi, xf, yf), b = grad(xi + 1, yi, xf - 1, yf);
  const c = grad(xi, yi + 1, xf, yf - 1), d = grad(xi + 1, yi + 1, xf - 1, yf - 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
}

export function fbm(x: number, y: number, octaves: number, seed = 0, gain = 0.5, period = 0): number {
  let amp = 1, sum = 0, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * f, y * f, seed + i * 17, period * f);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}

export function ridged(x: number, y: number, octaves: number, seed = 0): number {
  let amp = 1, sum = 0, norm = 0, f = 1, prev = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise2(x * f, y * f, seed + i * 31));
    n *= n;
    sum += amp * n * prev;
    norm += amp;
    prev = n;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

/** Fast precomputed gradient noise for heavy use (terrain). */
export class FastNoise {
  private p = new Uint8Array(512);
  private gx = new Float32Array(256);
  private gy = new Float32Array(256);
  constructor(seed: number) {
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(hash2(i, seed, 7) * (i + 1));
      [perm[i], perm[j]] = [perm[j]!, perm[i]!];
    }
    for (let i = 0; i < 512; i++) this.p[i] = perm[i & 255]!;
    for (let i = 0; i < 256; i++) {
      const a = (i / 256) * Math.PI * 2;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
  }
  at(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const p = this.p, gx = this.gx, gy = this.gy;
    const A = p[X]!, B = p[X + 1]!;
    const h00 = p[A + Y]!, h10 = p[B + Y]!, h01 = p[A + Y + 1]!, h11 = p[B + Y + 1]!;
    const a = gx[h00]! * xf + gy[h00]! * yf;
    const b = gx[h10]! * (xf - 1) + gy[h10]! * yf;
    const c = gx[h01]! * xf + gy[h01]! * (yf - 1);
    const d = gx[h11]! * (xf - 1) + gy[h11]! * (yf - 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
  }
  fbm(x: number, y: number, oct: number, gain = 0.5): number {
    let amp = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * this.at(x, y);
      norm += amp;
      amp *= gain;
      x = x * 2 + 13.7;
      y = y * 2 + 5.3;
    }
    return sum / norm;
  }
  ridged(x: number, y: number, oct: number): number {
    let amp = 1, sum = 0, norm = 0, prev = 1;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(this.at(x, y));
      n *= n;
      sum += amp * n * prev;
      norm += amp;
      prev = n;
      amp *= 0.5;
      x = x * 2.03 + 7.1;
      y = y * 2.03 + 3.9;
    }
    return sum / norm;
  }
}
