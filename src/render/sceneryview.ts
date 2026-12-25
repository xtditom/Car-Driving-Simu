import * as THREE from 'three';
import type { Quality } from '../data/quality';
import { cellUv } from '../data/signs';
import type { WorldData } from '../world';
import { lightAt } from '../world/scenery/signals';
import { PROP, TREE_KINDS, type Lamp, type Panel, type Prop } from '../world/scenery/types';
import { Field, fieldTime, type Item } from './field';
import { buildFoliage, type Foliage } from './foliage';
import { G, hook, inject } from './globals';
import { Grass } from './grass';
import { bakeLamps } from './lampmap';
import { buildProps, type PropKit } from './propmodels';
import type { GroundTextures } from './groundmat';
import { buildingMaterial } from './buildmat';
import { toGeometry } from './worldview';

export interface PropItem extends Item { kind: string; }

/** Buildings, plants, street furniture, signs and lamps. */
export class SceneryView {
  readonly group = new THREE.Group();
  readonly field = new Field();
  readonly kit: PropKit;
  readonly items: PropItem[] = [];
  private foliage: Foliage;
  private grass: Grass | null = null;
  private lampTex: THREE.DataTexture;
  private lampCells = new Map<number, Lamp[]>();
  private signals: { x: number; y: number; z: number; yaw: number; off: number; group: number }[] = [];
  private mats: THREE.Material[] = [];

  constructor(data: WorldData, tex: GroundTextures, private atlas: THREE.Texture, renderer: THREE.WebGLRenderer, private q: Quality) {
    const s = data.scenery;
    this.group.add(this.field.group);
    const bm = buildingMaterial(tex.walls); this.mats.push(bm); bm.shadowSide = THREE.DoubleSide;
    for (const b of s.build.chunks.values()) { const m = new THREE.Mesh(toGeometry(b), bm); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); }
    this.group.add(this.panels(s.panels));
    this.foliage = buildFoliage(renderer, tex.ground, q);
    for (const k of TREE_KINDS) this.field.add(s.trees[k].map((t) => ({ x: t.x, y: t.y, z: t.z, s: t.s, yaw: t.yaw, tint: t.tint, data: 0 })), this.foliage.layers[k].map((l) => ({ ...l, to: l.to > 1000 ? 850 + 650 * q.view : l.to, cast: l.cast && q.trees > 0.5 })), k === 'bush' || k === 'scrub' ? Math.min(1, q.trees) : 1);
    this.kit = buildProps(atlas);
    const by = new Map<string, PropItem[]>();
    for (const p of s.props) {
      const it = this.item(p); this.items.push(it);
      const k = p.kind === 'rotor' ? `rotor${p.data}` : p.kind, a = by.get(k); if (a) a.push(it); else by.set(k, [it]);
      if (p.kind === 'signal') this.signals.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, off: p.data % 100, group: p.data >= 100 ? 1 : 0 });
    }
    for (const [k, list] of by) { const g = this.kit.geo[k]; if (!g) throw new Error(`no model for ${k}`); const range = PROP[k.startsWith('rotor') ? 'rotor' : k]!.range; this.field.add(list, [{ geo: g, mat: this.kit.mat, depth: this.kit.depth, from: 0, to: range, cast: k !== 'post' && (q.trees > 0.5 || range > 400) }]); }
    if (q.grass > 0) { this.grass = new Grass(this.foliage.grass, this.foliage.leaves, tex.cover, tex.height, s.clear, q.grass, q.msaa > 0); this.group.add(this.grass.mesh); }
    this.lampTex = bakeLamps(data);
    for (const l of s.lamps) { const k = this.cell(l.x, l.z), a = this.lampCells.get(k); if (a) a.push(l); else this.lampCells.set(k, [l]); }
  }
  private cell(x: number, z: number) { return (Math.floor(x / 160) + 64) * 128 + Math.floor(z / 160) + 64; }
  private item(p: Prop): PropItem { return { kind: p.kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw, s: p.scale, tint: p.kind === 'barrel' || p.kind === 'flag' ? (p.data * 0.618) % 1 : 0.5, data: p.data }; }

  private panels(list: readonly Panel[]) {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], lit: number[] = [], idx: number[] = [];
    for (const p of list) {
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw), [u0, v0, u1, v1] = cellUv(p.cell), b = pos.length / 3;
      for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const) { pos.push(p.x + x * p.w * c, p.y + y * p.h, p.z - x * p.w * s); nor.push(s, 0, c); uv.push(x < 0 ? u0 : u1, y < 0 ? v0 : v1); lit.push(p.lit); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('lit', new THREE.Float32BufferAttribute(lit, 1)); g.setIndex(idx);
    const m = hook(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 'panels', (s) => {
      s.uniforms.uAtlas = { value: this.atlas };
      inject(s, 'vertexShader', '#include <common>', 'attribute float lit; varying float vLit; varying vec2 vUvS;'); inject(s, 'vertexShader', '#include <begin_vertex>', 'vLit = lit; vUvS = uv;');
      inject(s, 'fragmentShader', '#include <common>', 'uniform sampler2D uAtlas; varying float vLit; varying vec2 vUvS;');
      inject(s, 'fragmentShader', '#include <map_fragment>', 'vec3 sg = texture2D( uAtlas, vUvS ).rgb; diffuseColor.rgb = sg * 0.85;', 'replace');
      inject(s, 'fragmentShader', '#include <emissivemap_fragment>', 'totalEmissiveRadiance += sg * ( vLit > 1.5 ? mix( 0.35, 3.2, uNight ) : vLit > 0.5 ? 0.75 * uNight : 0.0 );', 'replace');
    });
    this.mats.push(m);
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /** `time` is game time, which stops with the game. */
  update(cam: THREE.Camera, time: number, force = false) { fieldTime.value = time; G.uLampOn.value = Math.min(1, Math.max(0, (G.uNight.value - 0.12) * 3)); this.field.update(cam, this.q.view, force); this.grass?.update(cam.position); }

  /** Halos around lamps and signals near the camera. */
  glows(g: { put(x: number, y: number, z: number, size: number, r: number, gr: number, b: number, a: number): void }, cam: THREE.Vector3, time: number) {
    const on = G.uLampOn.value;
    if (on > 0.02) {
      const cx = Math.floor(cam.x / 160), cz = Math.floor(cam.z / 160), R = 5;
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (const l of this.lampCells.get((cx + a + 64) * 128 + cz + b + 64) ?? []) { if (l.glow <= 0) continue; const d = Math.hypot(l.x - cam.x, l.y - cam.y, l.z - cam.z); if (d < 820) g.put(l.x, l.y, l.z, 0.9 + l.glow * 0.95, l.r, l.g, l.b, on * Math.min(1.2, 0.2 + l.glow * 0.4) * Math.min(1, 1.25 - d / 820)); }
    }
    for (const s of this.signals) {
      const dx = cam.x - s.x, dz = cam.z - s.z, d = Math.hypot(dx, dz); if (d > 260) continue;
      const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), face = (dx * fx + dz * fz) / (d || 1); if (face < 0.15) continue;
      const k = lightAt(time, s.off, s.group), c = k === 0 ? [0.1, 1, 0.5] : k === 1 ? [1, 0.5, 0.05] : [1, 0.08, 0.04], a = face * (0.25 + 0.55 * G.uNight.value);
      for (const [lx, ly, lz] of [[-4.1, 5.55, 0.2], [0, 3.1, 0.42]] as const) g.put(s.x + lx * fz + lz * fx, s.y + ly + (1 - k) * -0.32, s.z - lx * fx + lz * fz, 0.9, c[0]!, c[1]!, c[2]!, a);
    }
  }

  dispose() { this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.field.dispose(); this.kit.dispose(); this.foliage.dispose(); this.grass?.dispose(); this.lampTex.dispose(); this.mats.forEach((m) => m.dispose()); this.atlas.dispose(); }
}
