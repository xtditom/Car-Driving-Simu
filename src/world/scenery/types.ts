import type { BoxCollider, CylinderCollider } from '../../physics/world';
import type { Clearance } from '../clearance';
import type { DriveMesh } from '../drivemesh';
import { ChunkedMesh, MeshBuf } from '../meshbuf';
import type { Network } from '../network';
import type { Terrain } from '../terrain';

/** Values of aux.x in the building layer. */
export const ST = {
  concrete: 0, brickWin: 1, plasterWin: 2, glass: 3, ribbon: 4, sheet: 5, roof: 6, steel: 7, shop: 8, paint: 9, glow: 10, timber: 11, container: 12, pane: 13, brick: 14, plaster: 15, thatch: 16, garage: 17,
} as const;
/** Colour index for ST.paint and ST.glow, kept in step with the shader. */
export const COL = { white: 0, cream: 1, teal: 2, yellow: 3, red: 4, black: 5, navy: 6, orange: 7, grey: 8, green: 9, brown: 10, rust: 11, sky: 12, warm: 13, pink: 14, cyan: 15 } as const;

export type TreeKind = 'pine' | 'spruce' | 'oak' | 'birch' | 'palm' | 'bush' | 'scrub' | 'cactus' | 'rockA' | 'rockB' | 'cypress';
export const TREE_KINDS: TreeKind[] = ['pine', 'spruce', 'oak', 'birch', 'palm', 'bush', 'scrub', 'cactus', 'rockA', 'rockB', 'cypress'];

/** How a prop behaves when a car reaches it. */
export interface PropType { mass: number; r: number; h: number; range: number; solid?: boolean; sound: 'metal' | 'wood' | 'plastic' | 'none'; box?: [number, number, number]; }
export const PROP: Record<string, PropType> = {
  lampCity: { mass: 120, r: 0.16, h: 8, range: 520, sound: 'metal' }, lampRoad: { mass: 160, r: 0.18, h: 10, range: 700, sound: 'metal' }, lampDock: { mass: 160, r: 0.2, h: 14, range: 600, sound: 'metal' },
  signal: { mass: 150, r: 0.18, h: 6, range: 420, sound: 'metal' },
  post: { mass: 3, r: 0.12, h: 1, range: 190, sound: 'plastic' }, cone: { mass: 3, r: 0.2, h: 0.7, range: 170, sound: 'plastic' }, barrel: { mass: 14, r: 0.35, h: 1.05, range: 220, sound: 'plastic' },
  bin: { mass: 16, r: 0.32, h: 1, range: 160, sound: 'metal' }, bench: { mass: 45, r: 0.7, h: 0.9, range: 150, sound: 'wood' }, hydrant: { mass: 60, r: 0.2, h: 0.8, range: 120, sound: 'metal' }, mailbox: { mass: 50, r: 0.35, h: 1.3, range: 140, sound: 'metal' },
  crate: { mass: 25, r: 0.55, h: 1, range: 200, sound: 'wood' }, pallet: { mass: 18, r: 0.6, h: 0.5, range: 150, sound: 'wood' }, fence: { mass: 14, r: 1.15, h: 1.1, range: 260, sound: 'wood', box: [1.4, 0.55, 0.08] }, bale: { mass: 170, r: 0.75, h: 1.3, range: 420, sound: 'none' },
  tyres: { mass: 60, r: 0.95, h: 1.2, range: 320, sound: 'none', box: [1, 0.6, 0.35] }, planter: { mass: 260, r: 0.7, h: 0.8, range: 160, sound: 'none' }, table: { mass: 40, r: 0.9, h: 0.8, range: 160, sound: 'wood' }, parasol: { mass: 12, r: 0.3, h: 2.4, range: 200, sound: 'plastic' },
  pole: { mass: 0, r: 0.2, h: 9, range: 800, solid: true, sound: 'metal' }, shelter: { mass: 0, r: 1.8, h: 2.6, range: 260, solid: true, sound: 'metal', box: [1.9, 1.3, 0.75] },
  flag: { mass: 20, r: 0.1, h: 7, range: 420, sound: 'metal' }, rotor: { mass: 0, r: 0, h: 0, range: 3200, sound: 'none' }, bollard: { mass: 40, r: 0.14, h: 0.9, range: 140, sound: 'metal' },
  limit40: { mass: 14, r: 0.12, h: 2.5, range: 240, sound: 'metal' }, limit60: { mass: 14, r: 0.12, h: 2.5, range: 240, sound: 'metal' }, limit80: { mass: 14, r: 0.12, h: 2.5, range: 240, sound: 'metal' }, limit110: { mass: 14, r: 0.12, h: 2.5, range: 240, sound: 'metal' },
  curveL: { mass: 14, r: 0.12, h: 2.6, range: 240, sound: 'metal' }, curveR: { mass: 14, r: 0.12, h: 2.6, range: 240, sound: 'metal' }, chevL: { mass: 12, r: 0.3, h: 1.5, range: 300, sound: 'metal' }, chevR: { mass: 12, r: 0.3, h: 1.5, range: 300, sound: 'metal' },
  stopsign: { mass: 14, r: 0.12, h: 2.6, range: 220, sound: 'metal' }, brake50: { mass: 8, r: 0.4, h: 1, range: 320, sound: 'plastic' }, brake100: { mass: 8, r: 0.4, h: 1, range: 320, sound: 'plastic' }, brake150: { mass: 8, r: 0.4, h: 1, range: 320, sound: 'plastic' },
};
export type PropKind = keyof typeof PROP;

export interface Prop { kind: string; x: number; y: number; z: number; yaw: number; /** Free number, used as signal phase or colour. */ data: number; scale: number; }
export interface Tree { x: number; y: number; z: number; yaw: number; s: number; tint: number; }
export interface Lamp { x: number; y: number; z: number; /** Ground height below. */ gy: number; r: number; g: number; b: number; reach: number; glow: number; }
/** A panel that shows one cell of the sign atlas. */
export interface Panel { cell: string; x: number; y: number; z: number; yaw: number; w: number; h: number; /** 0 lit by headlights only, 1 lit from inside at night. */ lit: number; }

export interface Scenery {
  build: ChunkedMesh;
  props: Prop[];
  trees: Record<TreeKind, Tree[]>;
  lamps: Lamp[];
  panels: Panel[];
  boxes: BoxCollider[];
  cylinders: CylinderCollider[];
  clear: Clearance;
}

export interface Site { net: Network; terrain: Terrain; drive: DriveMesh; out: Scenery; }

type V3 = [number, number, number];

/** Builds in a local frame: x right, y up, z towards the viewer standing in front. */
export class Frame {
  private c: number;
  private s: number;
  constructor(readonly out: Scenery, readonly x: number, readonly y: number, readonly z: number, readonly yaw = 0) { this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  get buf(): MeshBuf { return this.out.build.at(this.x, this.z); }
  p(x: number, y: number, z: number): V3 { return [this.x + x * this.c + z * this.s, this.y + y, this.z - x * this.s + z * this.c]; }
  face(a: V3, b: V3, c: V3, d: V3, aux: readonly number[], uv?: readonly number[]) { this.buf.face(this.p(...a), this.p(...b), this.p(...c), this.p(...d), uv, aux); }
  /** Box from its bottom centre. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, aux: readonly number[], yaw = 0, under = false) { const q = this.p(x, y + h / 2, z); this.buf.box(q[0], q[1], q[2], w / 2, h / 2, d / 2, this.yaw + yaw, aux, under); }
  tube(a: V3, b: V3, ra: number, rb: number, n: number, aux: readonly number[]) { this.buf.tube(this.p(...a), this.p(...b), ra, rb, n, aux); }
  /** Flat disc facing up. */
  disc(x: number, y: number, z: number, r: number, n: number, aux: readonly number[]) {
    const b = this.buf, c = this.p(x, y, z), m = b.vert(c[0], c[1], c[2], 0, 1, 0, 0, 0, aux[0], aux[1], aux[2], aux[3]), ring: number[] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; ring.push(b.vert(c[0] + Math.cos(a) * r, c[1], c[2] - Math.sin(a) * r, 0, 1, 0, Math.cos(a) * r, Math.sin(a) * r, aux[0], aux[1], aux[2], aux[3])); }
    for (let i = 0; i < n; i++) b.tri(m, ring[i]!, ring[i + 1]!);
  }
  /** Pitched roof over a w by d plan, ridge along x. */
  gable(x: number, y: number, z: number, w: number, d: number, rise: number, over: number, roof: readonly number[], wall: readonly number[]) {
    const X = w / 2, D = d / 2, k = over * (rise / D);
    this.face([x - X - over, y - k, z + D + over], [x + X + over, y - k, z + D + over], [x + X + over, y + rise, z], [x - X - over, y + rise, z], roof);
    this.face([x + X + over, y - k, z - D - over], [x - X - over, y - k, z - D - over], [x - X - over, y + rise, z], [x + X + over, y + rise, z], roof);
    for (const s of [-1, 1]) {
      const a: V3 = [x + s * X, y, z + s * D], b: V3 = [x + s * X, y, z - s * D], c: V3 = [x + s * X, y + rise, z];
      this.face(a, b, c, c, wall);
    }
  }
  solid(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) { const q = this.p(x, y + h / 2, z); this.out.boxes.push({ x: q[0], y: q[1], z: q[2], hx: w / 2, hy: h / 2, hz: d / 2, yaw: this.yaw + yaw }); }
  pillar(x: number, y: number, z: number, r: number, h: number) { const q = this.p(x, y + h / 2, z); this.out.cylinders.push({ x: q[0], y: q[1], z: q[2], r, hy: h / 2 }); }
  prop(kind: string, x: number, y: number, z: number, yaw = 0, data = 0, scale = 1) { const q = this.p(x, y, z); this.out.props.push({ kind, x: q[0], y: q[1], z: q[2], yaw: this.yaw + yaw, data, scale }); }
  panel(cell: string, x: number, y: number, z: number, w: number, h: number, yaw = 0, lit = 0) { const q = this.p(x, y, z); this.out.panels.push({ cell, x: q[0], y: q[1], z: q[2], yaw: this.yaw + yaw, w, h, lit }); }
  lamp(x: number, y: number, z: number, col: readonly [number, number, number], reach = 16, glow = 1) { const q = this.p(x, y, z); this.out.lamps.push({ x: q[0], y: q[1], z: q[2], gy: this.y, r: col[0], g: col[1], b: col[2], reach, glow }); }
}

export const SODIUM = [1, 0.66, 0.34] as const, LED = [0.88, 0.94, 1] as const, WARM = [1, 0.8, 0.55] as const;
