import * as THREE from 'three';
import type { Quality } from '../data/quality';
import type { WorldData } from '../world';
import type { ChunkedMesh, MeshBuf } from '../world/meshbuf';
import { CELL, GRID, ORIGIN, type Terrain } from '../world/terrain';
import { G } from './globals';
import {
  concreteMaterial, decalMaterial, kerbMaterial, looseMaterial, pavingMaterial, railMaterial, roadMaterial, shoulderMaterial, terrainMaterial, waterMaterial,
  type GroundTextures,
} from './groundmat';

export function toGeometry(b: MeshBuf): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('aux', new THREE.Float32BufferAttribute(b.aux, 4));
  g.setIndex(b.verts > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
  g.computeBoundingSphere();
  return g;
}

const CH = 64;
const CHUNKS = (GRID - 1) / CH;

/** Terrain in square chunks with four levels of detail. Skirts hide the cracks between levels. */
class TerrainView {
  readonly group = new THREE.Group();
  private chunks: { mesh: THREE.Mesh; x: number; z: number; geo: (THREE.BufferGeometry | null)[]; lod: number; r: number }[] = [];
  private index: THREE.BufferAttribute[] = [];

  constructor(private t: Terrain, mat: THREE.Material, private q: Quality) {
    for (let l = 0; l < 4; l++) this.index.push(this.makeIndex(CH >> l));
    for (let j = 0; j < CHUNKS; j++) for (let i = 0; i < CHUNKS; i++) {
      let hi = -1e9;
      for (let b = 0; b <= CH; b += 4) for (let a = 0; a <= CH; a += 4) hi = Math.max(hi, t.h[(j * CH + b) * GRID + i * CH + a]!);
      if (hi < -13) continue;
      const x = ORIGIN + (i + 0.5) * CH * CELL, z = ORIGIN + (j + 0.5) * CH * CELL;
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.chunks.push({ mesh, x, z, geo: [null, null, null, null], lod: -1, r: 0 });
      this.group.add(mesh);
    }
  }

  private makeIndex(n: number): THREE.BufferAttribute {
    const out: number[] = [], w = n + 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i; out.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    // Skirt ring: vertices follow the grid in the order top, right, bottom, left.
    const ring: number[] = [];
    for (let i = 0; i < n; i++) ring.push(i);
    for (let j = 0; j < n; j++) ring.push(j * w + n);
    for (let i = n; i > 0; i--) ring.push(n * w + i);
    for (let j = n; j > 0; j--) ring.push(j * w);
    const base = w * w;
    for (let k = 0; k < ring.length; k++) { const m = (k + 1) % ring.length; out.push(ring[k]!, ring[m]!, base + k, ring[m]!, base + m, base + k); }
    return new THREE.Uint16BufferAttribute(out, 1);
  }

  private build(c: { x: number; z: number }, l: number): THREE.BufferGeometry {
    const n = CH >> l, st = 1 << l, w = n + 1, H = this.t.h;
    const i0 = Math.round((c.x - ORIGIN) / CELL) - CH / 2, j0 = Math.round((c.z - ORIGIN) / CELL) - CH / 2;
    const count = w * w + n * 4, pos = new Float32Array(count * 3), nor = new Int8Array(count * 4);
    const put = (k: number, i: number, j: number, drop: number) => {
      const gi = i0 + i * st, gj = j0 + j * st, q = gj * GRID + gi, h = H[q]!;
      pos[k * 3] = ORIGIN + gi * CELL; pos[k * 3 + 1] = h - drop; pos[k * 3 + 2] = ORIGIN + gj * CELL;
      const l = H[gi > 0 ? q - 1 : q]!, r = H[gi < GRID - 1 ? q + 1 : q]!, u = H[gj > 0 ? q - GRID : q]!, d = H[gj < GRID - 1 ? q + GRID : q]!;
      const nx = l - r, nz = u - d, ny = 2 * CELL, s = 127 / Math.hypot(nx, ny, nz);
      nor[k * 4] = nx * s; nor[k * 4 + 1] = ny * s; nor[k * 4 + 2] = nz * s;
    };
    let k = 0;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(k++, i, j, 0);
    const drop = 2 + st * 2.5;
    for (let i = 0; i < n; i++) put(k++, i, 0, drop);
    for (let j = 0; j < n; j++) put(k++, n, j, drop);
    for (let i = n; i > 0; i--) put(k++, i, n, drop);
    for (let j = n; j > 0; j--) put(k++, 0, j, drop);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setIndex(this.index[l]!);
    g.computeBoundingSphere();
    return g;
  }

  /** At most `budget` new geometries per call, so that driving never stalls. */
  update(x: number, z: number, budget = 2) {
    const k = this.q.view, base = this.q.terrainDetail ? 0 : 1;
    for (const c of this.chunks) {
      const d = Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) - (CH * CELL) / 2;
      let l = d < 210 * k ? 0 : d < 560 * k ? 1 : d < 1200 * k ? 2 : 3;
      l = Math.min(3, l + base);
      if (l === c.lod) continue;
      if (!c.geo[l]) { if (budget <= 0 && c.lod >= 0) continue; c.geo[l] = this.build(c, l); budget--; }
      c.mesh.geometry = c.geo[l]!;
      c.lod = l;
      c.mesh.castShadow = l <= 1;
    }
  }

  dispose() { for (const c of this.chunks) c.geo.forEach((g) => g?.dispose()); }
}

/** Everything static in the county that is made of ground and roads. */
export class WorldView {
  readonly group = new THREE.Group();
  readonly terrain: TerrainView;
  readonly textures: GroundTextures;
  private water: THREE.Mesh;
  private mats: THREE.Material[] = [];

  constructor(data: WorldData, tex: { ground: GroundTextures['ground']; walls: GroundTextures['walls'] }, q: Quality) {
    const cover = new THREE.DataTexture(data.terrain.cover, GRID, GRID, THREE.RGBAFormat);
    cover.minFilter = cover.magFilter = THREE.LinearFilter;
    cover.needsUpdate = true;
    const hf = new Uint16Array(GRID * GRID);
    for (let i = 0; i < hf.length; i++) hf[i] = THREE.DataUtils.toHalfFloat(data.terrain.h[i]!);
    const height = new THREE.DataTexture(hf, GRID, GRID, THREE.RedFormat, THREE.HalfFloatType);
    height.minFilter = height.magFilter = THREE.LinearFilter;
    height.needsUpdate = true;
    this.textures = { ...tex, cover, height };
    const t = this.textures;

    data.roads.portals.forEach((p, i) => {
      if (i > 1) return;
      G.uPortalPos.value[i]!.set(p.x, p.y, p.z);
      G.uPortalDir.value[i]!.set(p.tx, 0, p.tz);
      G.uPortalSize.value[i]!.set(p.half, p.length, p.height);
    });

    const mat = <M extends THREE.Material>(m: M) => { this.mats.push(m); return m; };
    this.terrain = new TerrainView(data.terrain, mat(terrainMaterial(t)), q);
    this.group.add(this.terrain.group);
    const r = data.roads;
    const layer = (c: ChunkedMesh, m: THREE.Material, cast: boolean, order = 0) => {
      for (const b of c.chunks.values()) {
        const mesh = new THREE.Mesh(toGeometry(b), m);
        mesh.receiveShadow = true;
        mesh.castShadow = cast;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = order;
        this.group.add(mesh);
      }
    };
    layer(r.shoulder, mat(shoulderMaterial(t)), false, 1);
    layer(r.pave, mat(roadMaterial(t)), false);
    layer(r.loose, mat(looseMaterial(t)), false);
    layer(r.kerb, mat(kerbMaterial(t)), false);
    layer(r.paving, mat(pavingMaterial(t)), false);
    layer(r.decal, mat(decalMaterial(t)), false, 3);
    layer(r.concrete, mat(concreteMaterial(t)), true);
    layer(r.rail, mat(railMaterial(t)), true);

    const wg = new THREE.PlaneGeometry(14000, 14000, 1, 1).rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, mat(waterMaterial(t)));
    this.water.receiveShadow = false;
    this.water.renderOrder = 2;
    this.group.add(this.water);
  }

  update(x: number, z: number, budget = 2) { this.terrain.update(x, z, budget); }

  dispose() {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.terrain.dispose();
    this.mats.forEach((m) => m.dispose());
    this.textures.cover.dispose();
    this.textures.height.dispose();
  }
}
