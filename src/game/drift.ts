import { clamp01, smoothstep } from '../core/math';
import type { Vehicle } from '../physics/vehicle';

const DEG = Math.PI / 180;

/** Scores slides: angle times speed, multiplied while the chain holds. */
export class DriftScore {
  total = 0;
  /** Points of the chain in progress, not yet banked. */
  chain = 0;
  multiplier = 1;
  best = 0;
  active = false;
  angle = 0;
  private hold = 0;
  private gap = 0;
  /** Why the last chain was lost, for the HUD. Cleared on read. */
  private message: { text: string; good: boolean } | null = null;

  step(v: Vehicle, dt: number, onRoad: boolean) {
    const a = Math.abs(v.beta) / DEG, moving = v.speed > 7 && v.grounded >= 3 && v.forwardSpeed > 0;
    this.angle = moving ? a : 0;
    if (v.impact && v.impact.strength > 3) { this.drop('Hit something'); return; }
    if (this.chain > 0 && a > 100 && v.speed > 4) { this.drop('Spun out'); return; }
    if (this.chain > 0 && !onRoad) { this.drop('Off the road'); return; }
    this.active = moving && onRoad && a > 11 && a < 85;
    if (this.active) {
      this.gap = 0; this.hold += dt;
      this.multiplier = Math.min(5, 1 + Math.floor(this.hold / 2.2));
      this.chain += dt * v.speed * smoothstep(9, 38, a) * 13 * (0.7 + 0.3 * clamp01(v.speed / 30));
    } else if (this.chain > 0) {
      // A short straight between two corners keeps the chain alive.
      this.gap += dt; if (this.gap > 1.15) this.bank();
    } else this.hold = 0;
  }
  bank() {
    if (this.chain < 40) { this.chain = 0; this.multiplier = 1; this.hold = 0; return; }
    const n = Math.round(this.chain * this.multiplier);
    this.total += n; this.best = Math.max(this.best, n); this.message = { text: `+${n.toLocaleString('en')}`, good: true };
    this.chain = 0; this.multiplier = 1; this.hold = 0; this.gap = 0;
  }
  private drop(text: string) { if (this.chain > 40) this.message = { text, good: false }; this.chain = 0; this.multiplier = 1; this.hold = 0; this.gap = 0; this.active = false; }
  takeMessage() { const m = this.message; this.message = null; return m; }
}
