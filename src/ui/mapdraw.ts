import type { WorldData } from '../world';
import { GRID, CELL, ORIGIN } from '../world/terrain';
import type { Road } from '../world/network';

const COLOR: Record<string, [string, number]> = {
  highway: ['#f3f1e7', 17], circuit: ['#e2412e', 14], avenue: ['#dfe3dc', 13], street: ['#c9d0ca', 10], country: ['#dcdcd0', 10], mountain: ['#dcdcd0', 10], dock: ['#b9c2bc', 9], access: ['#b9c2bc', 8], gravel: ['#c8a877', 8], dirt: ['#c8a877', 8],
};

/** Draws one road into a context whose units are world metres. */
export function roadPath(r: Road, step = 6): Path2D {
  const p = new Path2D();
  for (let i = 0; i < r.n; i += step) { if (i) p.lineTo(r.x[i]!, r.z[i]!); else p.moveTo(r.x[i]!, r.z[i]!); }
  if (r.loop) p.closePath(); else p.lineTo(r.x[r.n - 1]!, r.z[r.n - 1]!);
  return p;
}

/** Shaded relief of the county with its roads, drawn once. size is pixels for the 3200 m square. */
export function drawCounty(data: WorldData, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!, t = data.terrain, small = 400, im = g.createImageData(small, small), d = im.data;
  for (let y = 0; y < small; y++) for (let x = 0; x < small; x++) {
    const wx = (x / small) * 3200 - 1600, wz = (y / small) * 3200 - 1600, gx = Math.round((wx - ORIGIN) / CELL), gz = Math.round((wz - ORIGIN) / CELL), i = gz * GRID + gx;
    const h = t.h[i]!, sh = Math.max(0.55, Math.min(1.35, 1 + ((t.h[i + 1]! - t.h[i - 1]!) * 0.05 - (t.h[i + GRID]! - t.h[i - GRID]!) * 0.05)));
    const sand = t.cover[i * 4]! / 255, forest = t.cover[i * 4 + 1]! / 255, urban = t.cover[i * 4 + 2]! / 255;
    let col = [52, 84, 66];
    const mix = (a: number[], k: number) => { col = col.map((v, j) => v + (a[j]! - v) * k); };
    mix([34, 66, 54], forest); mix([150, 122, 84], sand * 0.8); mix([96, 104, 102], urban * 0.9); mix([120, 122, 118], Math.min(1, Math.max(0, (h - 90) / 90))); mix([222, 226, 226], Math.min(1, Math.max(0, (h - 210) / 60)));
    if (h < 0) col = [22, 58, 70].map((v, j) => v + ([12, 40, 54][j]! - v) * Math.min(1, -h / 9));
    const o = (y * small + x) * 4;
    d[o] = col[0]! * (h < 0 ? 1 : sh); d[o + 1] = col[1]! * (h < 0 ? 1 : sh); d[o + 2] = col[2]! * (h < 0 ? 1 : sh); d[o + 3] = 255;
  }
  const s = document.createElement('canvas'); s.width = s.height = small; s.getContext('2d')!.putImageData(im, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(s, 0, 0, size, size);
  g.scale(size / 3200, size / 3200); g.translate(1600, 1600);
  roadPainter(data)(g);
  return c;
}

/** Strokes all roads into a context whose units are metres. */
export function roadPainter(data: WorldData): (g: CanvasRenderingContext2D) => void {
  const order = [...data.net.roads].sort((a, b) => a.cls.priority - b.cls.priority), paths = order.map((r) => roadPath(r));
  return (g) => {
    g.lineJoin = g.lineCap = 'round';
    order.forEach((r, i) => { g.strokeStyle = 'rgba(12,20,20,.75)'; g.lineWidth = (COLOR[r.def.cls]?.[1] ?? 9) + 9; g.stroke(paths[i]!); });
    order.forEach((r, i) => { const [col, w] = COLOR[r.def.cls] ?? ['#fff', 9]; g.strokeStyle = col; g.lineWidth = w; g.stroke(paths[i]!); });
  };
}

export interface Blip { x: number; z: number; color: string; r?: number; shape?: 'dot' | 'sign' | 'ring'; }

/** Heading-up map in the corner of the screen. */
export class MiniMap {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  route: Path2D | null = null;
  constructor(private base: HTMLCanvasElement) {}
  draw(x: number, z: number, heading: number, speed: number, blips: readonly Blip[]) {
    const c = this.canvas, dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = this.g, k = (h / 330) * (1 - Math.min(0.35, speed / 240)), b = this.base.width / 3200;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0d2c38'; g.fillRect(0, 0, w, h);
    g.translate(w / 2, h * 0.64); g.scale(k, k); g.rotate(heading); g.translate(-x, -z);
    g.imageSmoothingEnabled = true;
    g.save(); g.scale(1 / b, 1 / b); g.drawImage(this.base, -1600 * b, -1600 * b); g.restore();
    if (this.route) { g.lineJoin = g.lineCap = 'round'; g.strokeStyle = 'rgba(15,40,40,.8)'; g.lineWidth = 9 / k; g.stroke(this.route); g.strokeStyle = '#f7b500'; g.lineWidth = 5.5 / k; g.stroke(this.route); }
    for (const p of blips) {
      const r = ((p.r ?? 4) * dpr) / k; g.beginPath(); g.arc(p.x, p.z, r, 0, 7); g.fillStyle = p.color; g.strokeStyle = '#15191c'; g.lineWidth = (1.6 * dpr) / k;
      if (p.shape === 'sign') { g.save(); g.translate(p.x, p.z); g.rotate(-heading + Math.PI / 4); g.beginPath(); g.rect(-r, -r, r * 2, r * 2); g.fill(); g.stroke(); g.restore(); continue; }
      if (p.shape === 'ring') { g.strokeStyle = p.color; g.lineWidth = (3 * dpr) / k; g.stroke(); } else { g.fill(); g.stroke(); }
    }
    g.setTransform(1, 0, 0, 1, w / 2, h * 0.64); const s = dpr * 7;
    g.beginPath(); g.moveTo(0, -s * 1.25); g.lineTo(s * 0.85, s); g.lineTo(0, s * 0.5); g.lineTo(-s * 0.85, s); g.closePath(); g.fillStyle = '#f3f1e7'; g.strokeStyle = '#15191c'; g.lineWidth = 2 * dpr; g.stroke(); g.fill();
  }
}
