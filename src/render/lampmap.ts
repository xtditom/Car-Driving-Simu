import * as THREE from 'three';
import type { WorldData } from '../world';
import { G } from './globals';

const N = 1024, SIZE = 3200;

/** Light of every street lamp baked to a map seen from above. Alpha holds the ground height. */
export function bakeLamps(w: WorldData): THREE.DataTexture {
  const acc = new Float32Array(N * N * 3), out = new Uint8Array(N * N * 4), px = SIZE / N;
  for (const l of w.scenery.lamps) {
    if (l.reach <= 0) continue;
    const h = Math.max(2.5, l.y - l.gy), R = Math.ceil(l.reach / px), cx = (l.x / SIZE + 0.5) * N - 0.5, cz = (l.z / SIZE + 0.5) * N - 0.5;
    for (let j = Math.floor(cz - R); j <= cz + R + 1; j++) for (let i = Math.floor(cx - R); i <= cx + R + 1; i++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const d = Math.hypot(i - cx, j - cz) * px; if (d > l.reach) continue;
      const f = 1 - d / l.reach, e = (1 / Math.pow(1 + (d * d) / (h * h * 1.7), 1.5)) * f * Math.min(1.5, 0.35 + l.glow * 0.65), k = (j * N + i) * 3;
      acc[k]! += l.r * e; acc[k + 1]! += l.g * e; acc[k + 2]! += l.b * e;
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = ((i + 0.5) / N - 0.5) * SIZE, z = ((j + 0.5) / N - 0.5) * SIZE;
    for (let c = 0; c < 3; c++) out[k * 4 + c] = Math.min(255, Math.sqrt(acc[k * 3 + c]!) * 210);
    out[k * 4 + 3] = Math.min(255, Math.max(0, w.terrain.heightAt(x, z)));
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  G.uLampMap.value = t;
  return t;
}
