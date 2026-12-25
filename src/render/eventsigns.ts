import * as THREE from 'three';
import type { EventMode } from '../data/events';
import { verge, type Site } from '../game/sites';
import { drawPicto, PICTO } from '../ui/pictos';
import type { Network } from '../world/network';

const MODES = Object.keys(PICTO) as EventMode[], CELL = 256;

/** Yellow diamonds beside the road where events start, one post on each side. */
export class EventSigns {
  readonly mesh: THREE.Mesh;
  private mat: THREE.MeshStandardMaterial;
  private tex: THREE.CanvasTexture;

  constructor(net: Network, sites: readonly Site[], anisotropy: number) {
    const cv = document.createElement('canvas'); cv.width = CELL * 6; cv.height = CELL; const g = cv.getContext('2d')!;
    MODES.forEach((m, i) => { g.save(); g.translate((i + 0.5) * CELL, CELL / 2); drawPicto(g, m, 0, 0, CELL * 0.425); g.restore(); });
    g.fillStyle = '#8d9496'; g.fillRect(5 * CELL, 0, CELL, CELL);
    this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = anisotropy;
    this.mat = new THREE.MeshStandardMaterial({ map: this.tex, alphaTest: 0.5, roughness: 0.45, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.16 });
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    const quad = (c: number[][], n: number[], cell: number) => { const o = pos.length / 3; c.forEach((p) => { pos.push(...p); nor.push(...n); }); const a = (cell + 0.02) / 6, b = (cell + 0.98) / 6; uv.push(a, 0.02, b, 0.02, b, 0.98, a, 0.98); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (const s of sites) {
      const kinds = [...new Set(s.events.map((e) => e.mode))], fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = -fz, rz = fx;
      for (const side of [-1, 1] as const) {
        const [x, y, z] = verge(net, s, side, 1.5), R = 1.12, top = 3.1 + kinds.length * 1.9;
        kinds.forEach((m, k) => {
          const cy = y + 3.5 + k * 1.95, cell = MODES.indexOf(m);
          for (const f of [-1, 1]) {
            // f = 1 faces back along the road, toward the cars that arrive.
            const bx = x - fx * 0.07 * f, bz = z - fz * 0.07 * f, P = (u: number, v: number) => [bx + rx * u * f, cy + v, bz + rz * u * f];
            quad([P(-R, -R), P(R, -R), P(R, R), P(-R, R)], [-fx * f, 0, -fz * f], cell);
          }
        });
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.785, b = a + Math.PI / 2, q = 0.06, p = (t: number, h: number) => [x + Math.cos(t) * q, y + h, z + Math.sin(t) * q], m = (a + b) / 2;
          quad([p(b, -1), p(a, -1), p(a, top), p(b, top)], [Math.cos(m), 0, Math.sin(m)], 5);
        }
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); this.tex.dispose(); }
}
