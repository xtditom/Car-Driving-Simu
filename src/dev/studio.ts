/** Development page: looks at one car on a plain floor without building the county. */
import * as THREE from 'three';
import { CarVisual } from '../carmodel/car';
import { CARS, carById } from '../data/cars';
import { stockStyle, type Styling } from '../data/setup';
import { QUALITY, type QualityName } from '../data/quality';
import { Showroom, wallSign, type Focus } from '../render/showroom';
import { Stage } from '../render/stage';

const qs = new URLSearchParams(location.search);
const stage = new Stage(document.getElementById('view') as HTMLCanvasElement, QUALITY[(qs.get('q') as QualityName) ?? 'high']);
const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5b5a57, roughness: 0.85 }));
floor.receiveShadow = true;
stage.scene.add(floor);
let car: CarVisual | null = null;
const timing: Record<string, number> = {};
function shot(o: { id: string; a?: number; h?: number; d?: number; fov?: number; detail?: number; paint?: number; time?: number; lamps?: number; ty?: number; style?: Partial<Styling>; steer?: number }) {
  car?.dispose();
  const def = carById(o.id), t = performance.now();
  const st: Styling = { ...stockStyle(def), paint: def.paints[o.paint ?? 0]!, ...o.style };
  car = new CarVisual(o.id, o.detail ?? 1, st, true);
  timing[o.id] = performance.now() - t;
  car.pose(st, o.steer ?? 0);
  car.setDials(0.45, 0.3); car.setGlow(0.5);
  car.mats.lamps.set([0, 6, 3, 1.2, 0, 0, 0, 0, 2].map((v) => v * (o.lamps ?? 0.25)));
  stage.scene.add(car.node);
  const a = ((o.a ?? 35) * Math.PI) / 180, d = o.d ?? 6.2, c = stage.camera;
  c.position.set(Math.sin(a) * d, o.h ?? 1.3, -Math.cos(a) * d);
  c.fov = o.fov ?? 40; c.updateProjectionMatrix();
  c.lookAt(0, o.ty ?? 0.55, 0);
  stage.sky.time = o.time ?? 15.4;
  stage.sky.snap();
  stage.render(0.016, new THREE.Vector3(0, 0, 0), true);
  return { tris: car.triangles, ms: Math.round(timing[o.id]!), calls: stage.pipeline.calls };
}
let room: Showroom | null = null;
function depot(o: { id: string; focus?: Focus; style?: Partial<Styling>; yaw?: number }) {
  room ??= new Showroom(stage, stage.quality, wallSign());
  const t = performance.now();
  room.show(o.id, { ...stockStyle(carById(o.id)), ...o.style }); room.focus(o.focus ?? 'all');
  const ms = performance.now() - t, drag = { x: 0, y: 0, wheel: 0 };
  if (o.yaw) drag.x = -o.yaw / 0.006;
  stage.skipDraw = true; for (let i = 0; i < 80; i++) room.update(0.05, drag, { x: 0, y: 0 }); stage.skipDraw = false;
  room.update(0.02, drag, { x: 0, y: 0 });
  return { ms, calls: stage.pipeline.calls, tris: stage.pipeline.triangles };
}
Object.assign(window, { __mr: { shot: (o: Parameters<typeof shot>[0] & Parameters<typeof depot>[0]) => (o.focus ? depot(o) : shot(o)), stage, CARS }, __ready: true });
