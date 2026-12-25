import type { Stage } from '../render/stage';
import type { Hud } from '../ui/hud';

/** Watches frame times: lowers the resolution when the machine cannot keep up, and fills the F3 read-out. */
export class Governor {
  /** Player's own share of the preset resolution. */
  base = 1;
  dynamic = true;
  overlay = false;
  private auto = 1;
  private avg = 1 / 60;
  private hold = 0;
  private good = 0;
  /** Shortest frame time this display, or whatever else holds it back, seems to allow. */
  private cap = 1 / 60;
  /** State before the resolution was lowered, to see whether that helped. */
  private tried: { avg: number; auto: number } | null = null;
  private times: number[] = [];
  private paint = 0;

  constructor(private stage: Stage) {}

  /** dt is the time since the last frame; cpu the time this one took in script, both in seconds. */
  frame(dt: number, cpu: number, hud: Hud) {
    // Long gaps are hidden tabs and loading, not slow frames.
    if (dt <= 0 || dt > 1.5) return;
    this.avg += (dt - this.avg) * 0.06; this.times.push(dt); if (this.times.length > 240) this.times.shift();
    this.hold -= dt;
    if (this.dynamic && this.hold <= 0) {
      if (this.avg < this.cap * 0.92) this.cap = Math.max(1 / 60, this.avg);
      const slow = this.avg > this.cap * 1.15;
      // A third of the pixels and no faster: a 50 Hz screen, a power saver or a busy processor. Take the sharp picture back.
      if (slow && this.tried && this.auto <= 0.55 && this.tried.auto > 0.7 && this.avg > this.tried.avg * 0.93) { this.auto = this.tried.auto; this.cap = this.avg; this.tried = null; this.hold = 2; this.good = 0; }
      // Too slow: step down. In time for a while: carefully step up again.
      else if (slow && this.auto > 0.55) { this.tried ??= { avg: this.avg, auto: this.auto }; this.auto = Math.max(0.55, this.auto - (this.avg > 1 / 36 ? 0.12 : 0.06)); this.hold = 0.9; this.good = 0; } else if (this.avg < this.cap * 1.055) { this.tried = null; this.good += dt; if (this.good > 5 && this.auto < 1) { this.auto = Math.min(1, this.auto + 0.05); this.good = 2; this.hold = 1.5; } } else this.good = 0;
    }
    if (!this.dynamic) this.auto = 1;
    this.stage.pipeline.scale = Math.max(0.4, this.base * this.auto);
    if (!this.overlay || (this.paint -= dt) > 0) return;
    this.paint = 0.25;
    const t = [...this.times].sort((a, b) => a - b), p = this.stage.pipeline, n = t.length, c = this.stage.renderer.domElement, mean = t.reduce((a, b) => a + b, 0) / n;
    hud.perf.textContent = [`${(1 / mean).toFixed(0)} fps`, `frame ${(mean * 1000).toFixed(1)} ms, slowest 1% ${(t[Math.floor(n * 0.99)]! * 1000).toFixed(1)} ms`, `script ${(cpu * 1000).toFixed(1)} ms`, `draw calls ${p.calls}`, `triangles ${(p.triangles / 1000).toFixed(0)}k`, `picture ${Math.round(c.width * p.scale)}×${Math.round(c.height * p.scale)} (${Math.round(p.scale * 100)}%)`, `preset ${this.stage.quality.name}`].join('\n');
  }
  toggle(hud: Hud) { this.overlay = !this.overlay; this.paint = 0; hud.perf.classList.toggle('hidden', !this.overlay); }
}
