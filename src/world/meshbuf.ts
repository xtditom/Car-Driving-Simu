/** Growable triangle buffer split into square chunks, so that far parts of a layer can be culled. */
export class MeshBuf {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  /** Free per-vertex data, four numbers. Meaning depends on the layer. */
  aux: number[] = [];
  idx: number[] = [];

  get verts() { return this.pos.length / 3; }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, a = 0, b = 0, c = 0, d = 0): number {
    this.pos.push(x, y, z);
    this.nrm.push(nx, ny, nz);
    this.uv.push(u, v);
    this.aux.push(a, b, c, d);
    return this.verts - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** Corners in order around the quad, counter-clockwise seen from the front. */
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }

  /** Flat quad with its own normal. */
  face(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], uvs?: readonly number[], aux: readonly number[] = [0, 0, 0, 0]) {
    const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!, vx = d[0]! - a[0]!, vy = d[1]! - a[1]!, vz = d[2]! - a[2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz);
    const t = uvs ?? [0, 0, w, 0, w, h, 0, h];
    const p = [a, b, c, d].map((q, i) => this.vert(q[0]!, q[1]!, q[2]!, nx, ny, nz, t[i * 2]!, t[i * 2 + 1]!, aux[0], aux[1], aux[2], aux[3]));
    this.quad(p[0]!, p[1]!, p[2]!, p[3]!);
  }

  /** Axis box with yaw. `skip` can drop the bottom. UVs are in metres. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0, aux: readonly number[] = [0, 0, 0, 0], bottom = false) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (x: number, y: number, z: number) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const f = (a: number[], b: number[], d: number[], e: number[]) => this.face(a, b, d, e, undefined, aux);
    f(P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz));
    f(P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz));
    f(P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz));
    f(P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz));
    f(P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz));
    if (bottom) f(P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz));
  }

  /** Prism between two points with n sides. */
  tube(a: readonly number[], b: readonly number[], ra: number, rb: number, n = 6, aux: readonly number[] = [0, 0, 0, 0]) {
    const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, dz = b[2]! - a[2]!, l = Math.hypot(dx, dy, dz) || 1;
    const t = [dx / l, dy / l, dz / l];
    const ref = Math.abs(t[1]!) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ux = t[1]! * ref[2]! - t[2]! * ref[1]!, uy = t[2]! * ref[0]! - t[0]! * ref[2]!, uz = t[0]! * ref[1]! - t[1]! * ref[0]!;
    const ul = Math.hypot(ux, uy, uz);
    ux /= ul; uy /= ul; uz /= ul;
    const vx = t[1]! * uz - t[2]! * uy, vy = t[2]! * ux - t[0]! * uz, vz = t[0]! * uy - t[1]! * ux;
    const base = this.verts;
    for (let i = 0; i <= n; i++) {
      const g = (i / n) * Math.PI * 2, c = Math.cos(g), s = Math.sin(g);
      const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
      this.vert(a[0]! + nx * ra, a[1]! + ny * ra, a[2]! + nz * ra, nx, ny, nz, i / n, 0, aux[0], aux[1], aux[2], aux[3]);
      this.vert(b[0]! + nx * rb, b[1]! + ny * rb, b[2]! + nz * rb, nx, ny, nz, i / n, l, aux[0], aux[1], aux[2], aux[3]);
    }
    for (let i = 0; i < n; i++) this.quad(base + i * 2 + 1, base + i * 2, base + i * 2 + 2, base + i * 2 + 3);
  }
}

export class ChunkedMesh {
  readonly chunks = new Map<string, MeshBuf>();
  constructor(readonly size = 512) {}
  at(x: number, z: number): MeshBuf {
    const k = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
    let c = this.chunks.get(k);
    if (!c) this.chunks.set(k, (c = new MeshBuf()));
    return c;
  }
}
