import type RAPIER from '@dimforge/rapier3d-compat';
import type { BoxCollider, CylinderCollider, PhysicsWorld } from './world';
import { GROUP } from './world';

const SIZE = 48;

/** Tens of thousands of trunks and posts, of which only those near a car exist in the physics engine. */
export class Statics {
  private cells = new Map<number, { cyl: CylinderCollider[]; box: BoxCollider[] }>();
  private live = new Map<number, RAPIER.Collider[]>();
  private t = 0;
  constructor(private w: PhysicsWorld, cylinders: readonly CylinderCollider[], thinBoxes: readonly BoxCollider[]) {
    for (const c of cylinders) this.at(c.x, c.z).cyl.push(c);
    for (const b of thinBoxes) this.at(b.x, b.z).box.push(b);
  }
  private key(a: number, b: number) { return (a + 256) * 512 + b + 256; }
  private at(x: number, z: number) { const k = this.key(Math.floor(x / SIZE), Math.floor(z / SIZE)); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { cyl: [], box: [] })); return c; }

  /** Called every physics step; does the work a few times per second. */
  step(dt: number, force = false) {
    this.t -= dt; if (this.t > 0 && !force) return; this.t = 0.12;
    const want = new Set<number>();
    for (const v of this.w.vehicles) {
      const gx = Math.floor(v.pose.x / SIZE), gz = Math.floor(v.pose.z / SIZE);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) want.add(this.key(gx + a, gz + b));
    }
    for (const k of want) {
      if (this.live.has(k)) continue;
      const c = this.cells.get(k), out: RAPIER.Collider[] = [];
      if (c) { for (const q of c.cyl) out.push(this.w.addCylinder(q)); for (const q of c.box) out.push(this.w.addBox(q, GROUP.thin)); }
      this.live.set(k, out);
    }
    for (const [k, list] of this.live) if (!want.has(k)) { for (const c of list) this.w.removeCollider(c); this.live.delete(k); }
  }
}
