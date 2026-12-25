import { ChunkedMesh } from '../meshbuf';
import { Clearance } from '../clearance';
import type { DriveMesh } from '../drivemesh';
import type { Network } from '../network';
import type { RoadGeometry } from '../roadmesh';
import type { Terrain } from '../terrain';
import { buildCircuit } from './circuit';
import { buildCity } from './city';
import { buildHarbor } from './harbor';
import { buildOutskirts } from './outskirts';
import { buildRoadside } from './roadside';
import { buildScatter } from './scatter';
import { RoadIndex } from '../../game/roadindex';
import { newPos, roadAt } from '../network';
import { TREE_KINDS, type Scenery, type Site, type Tree, type TreeKind } from './types';

export function buildScenery(net: Network, terrain: Terrain, drive: DriveMesh, roads: RoadGeometry): Scenery {
  const out: Scenery = {
    build: new ChunkedMesh(400), props: [], trees: Object.fromEntries(TREE_KINDS.map((k) => [k, [] as Tree[]])) as Record<TreeKind, Tree[]>,
    lamps: [], panels: [], boxes: [], cylinders: [], clear: new Clearance(net),
  };
  const s: Site = { net, terrain, drive, out };
  buildCity(s); buildHarbor(s); buildCircuit(s); buildOutskirts(s); buildRoadside(s, roads.railRuns); buildScatter(s);
  // Nothing may stand on a carriageway, whichever generator put it there.
  const idx = new RoadIndex(net), o = newPos();
  out.props = out.props.filter((p) => { if (p.kind === 'rotor') return true; const n = idx.nearest(p.x, p.z, 40); if (!n) return true; roadAt(n.road, n.s, o); return Math.abs(o.y - p.y) > 7 || Math.hypot(p.x - o.x, p.z - o.z) - o.hw > 0.3; });
  return out;
}
export * from './types';
