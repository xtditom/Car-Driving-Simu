import * as THREE from 'three';
import { QUALITY, type QualityName } from './data/quality';
import { Stage } from './render/stage';
import { TextureLab } from './render/texturelab';
import { WorldView } from './render/worldview';
import { buildWorldNow } from './world';
import { newPos, offsetPoint, roadAt, wrapS } from './world/network';

const qs = new URLSearchParams(location.search);
const q = QUALITY[(qs.get('q') as QualityName) ?? 'high'];
const canvas = document.getElementById('view') as HTMLCanvasElement;
Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%' });
document.body.style.margin = '0';
const stage = new Stage(canvas, q);
const lab = new TextureLab(stage.renderer, q.texture, q.anisotropy);
const t0 = performance.now();
const ground = lab.ground(), walls = lab.walls();
const t1 = performance.now();
const world = buildWorldNow();
const t2 = performance.now();
const view = new WorldView(world, { ground, walls }, q);
stage.scene.add(view.group);
console.log('textures', (t1 - t0) | 0, 'world', (t2 - t1) | 0, 'view', (performance.now() - t2) | 0);
(window as any).__mr = {
  stage, world, view, THREE,
  shot(o: any) {
    const c = stage.camera;
    if (o.road) {
      const r = world.net.roads.find((x) => x.def.id === o.road)!, P = newPos(), len = r.length;
      const off = (s: number, u: number, h: number) => { roadAt(r, wrapS(r, s), P); const q = offsetPoint(P, u); return [q[0], q[1] + h, q[2]]; };
      const s = o.s <= 1 ? o.s * len : o.s;
      o.p = off(s, o.u ?? 1.8, o.h ?? 1.6); o.t = off(s + (o.ahead ?? 25), o.tu ?? 0, o.th ?? 1);
    }
    const y = o.ground ? world.terrain.heightAt(o.p[0], o.p[2]) + o.p[1] : o.p[1];
    c.position.set(o.p[0], y, o.p[2]);
    c.fov = o.fov ?? 60; c.updateProjectionMatrix();
    c.lookAt(o.t[0], o.ground ? world.terrain.heightAt(o.t[0], o.t[2]) + o.t[1] : o.t[1], o.t[2]);
    if (o.time !== undefined) stage.sky.time = o.time;
    if (o.weather) stage.sky.weather = o.weather;
    stage.sky.snap();
    view.update(o.p[0], o.p[2], 1e9);
    stage.render(0.016, c.position, true);
    return { calls: stage.pipeline.calls, tris: stage.pipeline.triangles };
  },
};
(window as any).__ready = true;
