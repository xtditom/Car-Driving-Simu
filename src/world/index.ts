import { DriveMesh } from './drivemesh';
import { buildNetwork, type Network } from './network';
import { buildRoadGeometry, type RoadGeometry } from './roadmesh';
import { buildQuay } from './structures';
import { Terrain } from './terrain';

/** Everything about the county that does not depend on a renderer. */
export interface WorldData {
  net: Network;
  terrain: Terrain;
  drive: DriveMesh;
  roads: RoadGeometry;
}

/** Yields progress 0..1 so that a loading screen can breathe between steps. */
export function* buildWorld(): Generator<number, WorldData> {
  const net = buildNetwork();
  yield 0.03;
  const terrain = new Terrain();
  for (const p of terrain.build(net)) yield 0.03 + p * 0.62;
  const drive = new DriveMesh(terrain);
  const roads = buildRoadGeometry(net, terrain, drive);
  buildQuay(roads, drive);
  yield 0.9;
  drive.finish();
  yield 1;
  return { net, terrain, drive, roads };
}

export function buildWorldNow(): WorldData {
  const it = buildWorld();
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
