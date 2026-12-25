import * as THREE from 'three';
import type { Quality } from '../data/quality';

/**
 * One sun, several shadow cameras. Each cascade is a square of fixed size whose centre moves in
 * whole texels, so shadows never crawl. Far cascades refresh less often.
 */
export class SunShadows {
  readonly lights: THREE.DirectionalLight[] = [];
  private radii: number[];
  private frame = 0;
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private last: THREE.Vector3[] = [];
  private lastDir = new THREE.Vector3();

  constructor(scene: THREE.Scene, q: Quality) {
    this.radii = q.shadowRadii;
    q.shadowSizes.forEach((size, i) => {
      const l = new THREE.DirectionalLight(0xffffff, 1);
      l.castShadow = size > 0;
      const r = this.radii[i]!, s = l.shadow;
      s.mapSize.set(size || 16, size || 16);
      s.camera = new THREE.OrthographicCamera(-r, r, r, -r, 1, 900);
      const texel = (2 * r) / (size || 16);
      s.normalBias = texel * 1.6;
      s.bias = -0.00006 - texel * 0.00035;
      s.radius = i === 0 ? 2.2 : 1.6;
      s.autoUpdate = false;
      l.name = `sun${i}`;
      scene.add(l, l.target);
      this.lights.push(l);
      this.last.push(new THREE.Vector3(1e9, 0, 0));
    });
  }

  update(focus: THREE.Vector3, viewDir: THREE.Vector3, sunDir: THREE.Vector3, color: THREE.Color, intensity: number, force = false) {
    this.frame++;
    const turned = this.lastDir.distanceToSquared(sunDir) > 1e-9;
    if (turned) this.lastDir.copy(sunDir);
    this.right.set(0, 1, 0).cross(sunDir).normalize();
    this.up.copy(sunDir).cross(this.right).normalize();
    this.lights.forEach((l, i) => {
      l.color.copy(color);
      l.intensity = intensity;
      const every = [1, 2, 7][i] ?? 7;
      const r = this.radii[i]!, texel = (2 * r) / l.shadow.mapSize.x;
      const c = new THREE.Vector3(focus.x + viewDir.x * r * 0.55, focus.y, focus.z + viewDir.z * r * 0.55);
      const moved = c.distanceTo(this.last[i]!) > r * 0.12;
      if (!force && !(this.frame % every === i % every) && !(moved && i > 0)) return;
      this.last[i]!.copy(c);
      const u = Math.round(c.dot(this.right) / texel) * texel, v = Math.round(c.dot(this.up) / texel) * texel, w = c.dot(sunDir);
      c.set(0, 0, 0).addScaledVector(this.right, u).addScaledVector(this.up, v).addScaledVector(sunDir, w);
      l.target.position.copy(c);
      l.position.copy(c).addScaledVector(sunDir, 450);
      l.updateMatrixWorld();
      l.target.updateMatrixWorld();
      l.shadow.needsUpdate = true;
    });
  }

  dispose() {
    for (const l of this.lights) { l.removeFromParent(); l.target.removeFromParent(); l.shadow.dispose(); l.dispose(); }
    this.lights.length = 0;
  }
}
