import { beforeAll, describe, expect, it } from 'vitest';
import { carById, POWER_SCALE } from '../src/data/cars';
import { initPhysics, PhysicsWorld } from '../src/physics/world';
import { buildWorldNow, type WorldData } from '../src/world';
import { newPos, roadAt } from '../src/world/network';

let w: WorldData;
beforeAll(async () => { await initPhysics(); w = buildWorldNow(); });

function start(id: string, road: string, s: number, off: number, kmh: number) {
  const r = w.net.roads.find((q) => q.def.id === road)!, p = roadAt(r, s, newPos()), phys = new PhysicsWorld(w.drive);
  for (const b of [...w.roads.boxes, ...w.scenery.boxes]) phys.addBox(b);
  const heading = Math.atan2(-p.tx, -p.tz), v = phys.addVehicle(carById(id).physics, POWER_SCALE[id]!);
  v.place(p.x, p.z, heading + off, p.y + 1, kmh / 3.6);
  return { r, p, phys, heading, v };
}

describe('crashes at top speed', () => {
  it('never passes a half metre wall', () => {
    for (const id of ['sable', 'pip']) for (const kmh of [300, 420]) for (const off of [0, 0.3, 0.7]) {
      const { r, p, phys, heading, v } = start(id, 'saltmile', 900, off, kmh), q = roadAt(r, 970, newPos());
      phys.addBox({ x: q.x, y: q.y + 1, z: q.z, hx: 60, hy: 3, hz: 0.25, yaw: heading });
      let past = false;
      for (let i = 0; i < 360; i++) {
        phys.step();
        const along = (v.pose.x - p.x) * p.tx + (v.pose.z - p.z) * p.tz, side = Math.abs((v.pose.x - p.x) * p.tz - (v.pose.z - p.z) * p.tx);
        past ||= along > 71 && side < 55 && v.pose.y < p.y + 6;
      }
      phys.dispose();
      expect(past, `${id} ${kmh} km/h at ${off} rad`).toBe(false);
    }
  });

  it('stays on the bridge whatever hits the rail', () => {
    for (const id of ['sable', 'pip']) for (const kmh of [200, 400]) for (const off of [-0.6, -0.1, 0.25]) {
      const { p, phys, v } = start(id, 'shoreline', 1720, off, kmh);
      for (let i = 0; i < 480; i++) phys.step();
      const y = v.pose.y; phys.dispose();
      expect(y, `${id} ${kmh} km/h at ${off} rad`).toBeGreaterThan(p.y - 5);
    }
  });

  it('is not thrown over the hills by a steep bank', () => {
    for (const id of ['sable', 'pip', 'tarn']) {
      const { p, phys, v } = start(id, 'saltmile', 900, 1.1, 420); let high = 0;
      for (let i = 0; i < 480; i++) { phys.step(); high = Math.max(high, v.pose.y - p.y); }
      phys.dispose();
      expect(high, id).toBeLessThan(40);
    }
  });
});
