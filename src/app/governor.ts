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
      // Slower than 52 pictures a second: step down. Well above for a while: carefully step up again.
      if (this.avg > 1 / 52 && this.auto > 0.55) { this.auto = Math.max(0.55, this.auto - (this.avg > 1 / 36 ? 0.12 : 0.06)); this.hold = 0.9; this.good = 0; } else if (this.avg < 1 / 57) { this.good += dt; if (this.good > 5 && this.auto < 1) { this.auto = Math.min(1, this.auto + 0.05); this.good = 2; this.hold = 1.5; } } else this.good = 0;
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
