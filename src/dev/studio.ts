/** Development page: looks at one car on a plain floor without building the county. */
import * as THREE from 'three';
import { CarVisual } from '../carmodel/car';
import { CARS, carById } from '../data/cars';
import { QUALITY, type QualityName } from '../data/quality';
import { Stage } from '../render/stage';

const qs = new URLSearchParams(location.search);
const stage = new Stage(document.getElementById('view') as HTMLCanvasElement, QUALITY[(qs.get('q') as QualityName) ?? 'high']);
const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5b5a57, roughness: 0.85 }));
floor.receiveShadow = true;
stage.scene.add(floor);
let car: CarVisual | null = null;
const timing: Record<string, number> = {};
function shot(o: { id: string; a?: number; h?: number; d?: number; fov?: number; detail?: number; paint?: number; time?: number; lamps?: number; ty?: number; finish?: string; steer?: number }) {
  car?.dispose();
  const def = carById(o.id), t = performance.now();
  car = new CarVisual(o.id, o.detail ?? 1, { paint: def.paints[o.paint ?? 0]!, finish: (o.finish as 'gloss') ?? 'metallic', rim: '#b4b7ba' }, true);
  car.mats.setLook({ paint: def.paints[o.paint ?? 0]!, finish: (o.finish as 'gloss') ?? 'metallic', rim: car.geo.style.rim.color });
  timing[o.id] = performance.now() - t;
  car.node.position.y = def.physics.cgHeight;
  for (let i = 0; i < 4; i++) car.setWheel(i, (i < 2 ? def.physics.radiusF : def.physics.radiusR) - def.physics.cgHeight, i < 2 ? (o.steer ?? 0) : 0, 0.3);
  car.mats.lamps.set([0, 6, 3, 1.2, 0, 0, 0, 0, 2].map((v) => v * (o.lamps ?? 0.25)));
  stage.scene.add(car.node);
  const a = ((o.a ?? 35) * Math.PI) / 180, d = o.d ?? 6.2, c = stage.camera;
  c.position.set(Math.sin(a) * d, o.h ?? 1.3, -Math.cos(a) * d);
  c.fov = o.fov ?? 40; c.updateProjectionMatrix();
  c.lookAt(0, o.ty ?? 0.55, 0);
  stage.sky.time = o.time ?? 15.4;
  stage.sky.snap();
  stage.render(0.016, new THREE.Vector3(0, 0, 0), true);
  return { tris: car.geo.triangles, ms: Math.round(timing[o.id]!), calls: stage.pipeline.calls };
}
Object.assign(window, { __mr: { shot, stage, CARS }, __ready: true });
