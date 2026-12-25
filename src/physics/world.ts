import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsSpec } from './spec';
import type { Ground } from './surfaces';
import { Vehicle } from './vehicle';

export const DT = 1 / 120;

/** Collision groups: membership in the high 16 bits, filter in the low 16. */
export const GROUP = { world: 1, car: 2, ghost: 4, /** Trunks and posts: cars hit them, the camera looks past. */ thin: 8 } as const;
const groups = (member: number, filter: number) => (member << 16) | filter;

let ready: Promise<void> | null = null;
export const initPhysics = () => (ready ??= RAPIER.init());

export interface BoxCollider { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number; pitch?: number; friction?: number; }
export interface CylinderCollider { x: number; y: number; z: number; r: number; hy: number; }

/** Rapier world plus the list of simulated vehicles. */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly vehicles = new Set<Vehicle>();
  private fixed: RAPIER.RigidBody;
  time = 0;

  constructor(readonly ground: Ground) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = DT;
    this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  }

  addVehicle(spec: PhysicsSpec, powerScale = 1): Vehicle {
    const v = new Vehicle(spec, this.ground, this.world, RAPIER, powerScale, groups(GROUP.car, GROUP.world | GROUP.car | GROUP.thin));
    this.vehicles.add(v);
    return v;
  }

  removeVehicle(v: Vehicle) {
    if (this.vehicles.delete(v)) v.dispose();
  }

  addBox(b: BoxCollider, group: number = GROUP.world): RAPIER.Collider {
    const cy = Math.cos(b.yaw / 2), sy = Math.sin(b.yaw / 2);
    const cp = Math.cos((b.pitch ?? 0) / 2), sp = Math.sin((b.pitch ?? 0) / 2);
    // Yaw about y, then pitch about the local x axis.
    const q = { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
    return this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setRotation(q)
        .setFriction(b.friction ?? 0.15).setRestitution(0.1).setCollisionGroups(groups(group, 0xffff)),
      this.fixed,
    );
  }

  addCylinder(c: CylinderCollider): RAPIER.Collider {
    return this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(c.hy, c.r).setTranslation(c.x, c.y, c.z)
        .setFriction(0.25).setRestitution(0.1).setCollisionGroups(groups(GROUP.thin, 0xffff)),
      this.fixed,
    );
  }

  removeCollider(c: RAPIER.Collider) { this.world.removeCollider(c, false); }

  /** Box that game code moves along a path, used for traffic. */
  addKinematicBox(hx: number, hy: number, hz: number) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.2).setRestitution(0.15).setCollisionGroups(groups(GROUP.car, GROUP.car)), body);
    return body;
  }

  /** Distance to the first solid thing along a ray, or `max`. Cars are ignored. */
  castRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
    const h = this.world.castRay(new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz }), max, true, undefined, groups(0xffff, GROUP.world));
    return h ? h.timeOfImpact : max;
  }

  step() {
    for (const v of this.vehicles) v.step(DT);
    this.world.step();
    for (const v of this.vehicles) v.post();
    this.time += DT;
  }

  dispose() {
    this.vehicles.clear();
    this.world.free();
  }
}
