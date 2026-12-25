import * as THREE from 'three';
import type { Audio } from '../audio/audio';
import type { Ground } from '../physics/surfaces';
import { makeHit } from '../physics/surfaces';
import type { Vehicle } from '../physics/vehicle';
import type { PropItem, SceneryView } from '../render/sceneryview';
import { PROP, type PropType } from '../world/scenery/types';

interface Loose { it: PropItem; t: PropType; mesh: THREE.Mesh; p: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; w: THREE.Vector3; c: THREE.Vector3; pts: THREE.Vector3[]; age: number; calm: number; }

const SIZE = 32, hit = makeHit(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), qd = new THREE.Quaternion();
const MAX = 36;

/** Street furniture that gives way when a car reaches it, tumbles, and is put back later. */
export class Breakables {
  readonly group = new THREE.Group();
  private cells = new Map<number, PropItem[]>();
  private loose: Loose[] = [];
  /** Called with the strength 0..1 and place of every knock. */
  onKnock: ((it: PropItem, k: number, by: Vehicle) => void) | null = null;

  constructor(private view: SceneryView, private ground: Ground, private audio: Audio | null) {
    for (const it of view.items) { const t = PROP[it.kind]; if (!t || t.mass <= 0) continue; it.off = false; const k = this.key(Math.floor(it.x / SIZE), Math.floor(it.z / SIZE)), c = this.cells.get(k); if (c) c.push(it); else this.cells.set(k, [it]); }
    view.field.dirty = true;
  }
  private key(x: number, z: number) { return (x + 256) * 512 + z + 256; }

  /** Tests one car against the props around it. */
  collide(v: Vehicle, ear: { x: number; y: number; z: number }) {
    const p = v.pose, cx = Math.floor(p.x / SIZE), cz = Math.floor(p.z / SIZE), h = v.heading, sn = Math.sin(h), cs = Math.cos(h), hw = v.spec.width / 2, hl = v.spec.length / 2;
    if (v.speed < 0.6) return;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = this.cells.get(this.key(cx + i, cz + j)); if (!list) continue;
      for (const it of list) {
        if (it.off) continue;
        const t = PROP[it.kind]!, dx = it.x - p.x, dz = it.z - p.z; if (dx * dx + dz * dz > 25 || p.y - it.y > t.h * it.s + 0.4 || p.y - it.y < -1) continue;
        // Fences and tyre walls are long, so their middle is what counts.
        const off = it.kind === 'fence' ? 1.4 : 0, ox = dx + Math.cos(it.yaw) * off, oz = dz - Math.sin(it.yaw) * off;
        const lx = ox * cs - oz * sn, lz = ox * sn + oz * cs - v.bodyMid, ex = Math.max(0, Math.abs(lx) - hw), ez = Math.max(0, Math.abs(lz) - hl);
        if (ex * ex + ez * ez > t.r * t.r) continue;
        this.knock(it, t, v, lx, lz, ear);
      }
    }
  }

  private knock(it: PropItem, t: PropType, v: Vehicle, lx: number, lz: number, ear: { x: number; y: number; z: number }) {
    const vel = v.body.linvel(), m = v.spec.mass, s = v.speed, share = t.mass / (t.mass + m);
    it.off = true; this.view.field.dirty = true;
    // The car gives up the momentum the object gains, and a little more for snapping the fixing.
    const k = share * 0.75 + Math.min(0.12, (t.mass * 1.4) / (m * Math.max(4, s)));
    v.body.applyImpulseAtPoint({ x: -vel.x * m * k, y: 0, z: -vel.z * m * k }, { x: v.pose.x + (it.x - v.pose.x) * 0.35, y: v.pose.y, z: v.pose.z + (it.z - v.pose.z) * 0.35 }, true);
    this.onKnock?.(it, Math.min(1, s / 30), v);
    if (this.audio?.ready) { const d = Math.hypot(ear.x - it.x, ear.y - it.y, ear.z - it.z), g = Math.min(1, s / 18) / (1 + d * 0.05); if (g > 0.05) this.sound(t, g); }
    if (this.loose.length >= MAX) this.retire(this.loose.shift()!);
    const kit = this.view.kit, geo = kit.geo[it.kind]!, g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const [key, at] of Object.entries(geo.attributes)) g.setAttribute(key, at);
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, it.s]), 4)); g.setAttribute('iRot', new THREE.InstancedBufferAttribute(new Float32Array([1, 0, it.tint, it.data]), 4)); g.instanceCount = 1;
    const mesh = new THREE.Mesh(g, kit.mat); mesh.customDepthMaterial = kit.depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh);
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox!, lo = Math.max(0, bb.min.y), c = new THREE.Vector3((bb.min.x + bb.max.x) / 2, lo + (bb.max.y - lo) * (t.h > 5 ? 0.45 : 0.5), (bb.min.z + bb.max.z) / 2), pts: THREE.Vector3[] = [];
    for (const x of [bb.min.x, bb.max.x]) for (const y of [lo, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) pts.push(new THREE.Vector3(x, y, z).sub(c));
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.yaw), sp = Math.min(1.12, 1.3 - share * 0.9), h = v.heading, side = Math.sign(lx || 1) * Math.min(1, Math.abs(lx) / (v.spec.width * 0.5));
    const vv = new THREE.Vector3(vel.x * sp + Math.cos(h) * side * s * 0.16, Math.min(5.5, 0.6 + s * (t.h > 2 ? 0.05 : 0.13)), vel.z * sp - Math.sin(h) * side * s * 0.16);
    // Tall things are struck at the foot and fall over the bonnet; low ones roll forward.
    const up = t.h > 1.6 ? -1 : 1, spin = Math.min(9, (s / Math.max(0.7, t.h)) * 1.1) * up, w = new THREE.Vector3((vel.z / (s || 1)) * spin, (Math.random() - 0.5) * 5 * side, (-vel.x / (s || 1)) * spin);
    this.loose.push({ it, t, mesh, p: c.clone().applyQuaternion(q).add(a.set(it.x, it.y + 0.05, it.z)), q, v: vv, w, c, pts, age: 0, calm: 0 });
    void lz;
  }

  private sound(t: PropType, g: number) {
    const u = this.audio!;
    if (t.sound === 'metal') { u.impact(4 + g * 7); u.tone({ f0: 340 + Math.random() * 300, f1: 300, t: 0.5, gain: 0.08 * g, type: 'triangle' }); }
    else if (t.sound === 'wood') { u.burst({ f0: 900, f1: 260, q: 1.2, t: 0.11, gain: 0.5 * g }); u.burst({ f0: 1700, f1: 500, q: 2, t: 0.08, gain: 0.3 * g, delay: 0.03 }); u.tone({ f0: 160, f1: 60, t: 0.1, gain: 0.35 * g }); }
    else if (t.sound === 'plastic') { u.burst({ f0: 700, f1: 380, q: 2.4, t: 0.1, gain: 0.5 * g }); u.tone({ f0: 210, f1: 110, t: 0.09, gain: 0.3 * g }); }
    else { u.burst({ type: 'lowpass', f0: 500, f1: 90, t: 0.24, gain: 0.7 * g }); u.tone({ f0: 80, f1: 38, t: 0.2, gain: 0.5 * g }); }
  }

  private retire(l: Loose) { this.group.remove(l.mesh); l.mesh.geometry.dispose(); }

  /** Simple rigid bodies: eight corner points against the ground. */
  step(dt: number) {
    for (const l of this.loose) {
      l.age += dt;
      if (l.calm > 0.5) continue;
      l.v.y -= 9.81 * dt; l.p.addScaledVector(l.v, dt);
      const wl = l.w.length(); if (wl > 1e-4) l.q.premultiply(qd.setFromAxisAngle(a.copy(l.w).divideScalar(wl), wl * dt)).normalize();
      const I = Math.max(0.05, (l.t.h * l.t.h + 0.3) / 10); let push = 0;
      this.ground.query(l.p.x, l.p.z, l.p.y + 0.5, hit); const gy = hit.y; n.set(hit.nx, hit.ny, hit.nz); const gx = l.p.x, gz = l.p.z;
      for (const pt of l.pts) {
        a.copy(pt).applyQuaternion(l.q); const deep = gy - ((a.x + l.p.x - gx) * n.x + (a.z + l.p.z - gz) * n.z) / Math.max(0.3, n.y) - (l.p.y + a.y); if (deep < 0) continue;
        push = Math.max(push, deep);
        b.copy(l.w).cross(a).add(l.v); const vn = b.dot(n); if (vn > 0) continue;
        const rn = a.clone().cross(n), jn = (-(1 + 0.28) * vn) / (1 + rn.lengthSq() / I) * 0.5; l.v.addScaledVector(n, jn); l.w.addScaledVector(rn, jn / I);
        b.addScaledVector(n, -vn); const vt = b.length(); if (vt > 0.01) { b.divideScalar(vt); const jt = Math.min(0.6 * jn, vt * 0.3), rt = a.clone().cross(b); l.v.addScaledVector(b, -jt); l.w.addScaledVector(rt, -jt / I); }
      }
      if (push > 0) { l.p.y += push * 0.6; l.w.multiplyScalar(1 - 1.6 * dt); l.v.multiplyScalar(1 - 0.8 * dt); }
      if (wl > 16) l.w.multiplyScalar(16 / wl);
      l.calm = push > 0 && l.v.lengthSq() < 0.06 && wl < 0.5 ? l.calm + dt : 0;
    }
  }

  frame(cam: THREE.Vector3) {
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i]!, far = l.p.distanceTo(cam);
      if ((l.age > 25 && far > 90) || l.age > 120 && far > 40 || l.p.y < -20) { l.it.off = false; this.view.field.dirty = true; this.retire(l); this.loose.splice(i, 1); continue; }
      l.mesh.quaternion.copy(l.q); l.mesh.position.copy(a.copy(l.c).applyQuaternion(l.q).negate().add(l.p));
    }
  }

  /** Everything upright again. */
  restore() { for (const l of this.loose) this.retire(l); this.loose.length = 0; for (const it of this.view.items) it.off = false; this.view.field.dirty = true; }
  dispose() { this.restore(); }
}
