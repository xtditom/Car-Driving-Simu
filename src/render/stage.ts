import * as THREE from 'three';
import type { Quality } from '../data/quality';
import { G, installShaderPatches } from './globals';
import { Pipeline } from './pipeline';
import { SunShadows } from './shadows';
import { Sky } from './sky';

/** Renderer, scene, sky, sun and post, tied together. Knows nothing about the game. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.15, 6500);
  readonly pipeline: Pipeline;
  readonly sky: Sky;
  shadows: SunShadows;
  /** Player's own brightness setting. */
  brightness = 1;
  now = 0;
  /** Tests step the game without drawing. */
  skipDraw = false;
  private dir = new THREE.Vector3();

  constructor(readonly canvas: HTMLCanvasElement, public quality: Quality) {
    installShaderPatches();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.0001);
    const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    black.needsUpdate = true;
    G.uLampMap.value = black;
    this.sky = new Sky(this.renderer);
    this.scene.add(this.sky.mesh);
    this.shadows = new SunShadows(this.scene, quality);
    this.resize();
    this.pipeline = new Pipeline(this.renderer, quality);
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth || innerWidth), h = Math.max(1, this.canvas.clientHeight || innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality.maxDpr));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.shadows.dispose();
    this.shadows = new SunShadows(this.scene, q);
    this.resize();
    this.pipeline.setQuality(q);
    // Light count changed, so programs must be rebuilt.
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true)); else if (m) m.needsUpdate = true; });
  }

  /** Draws an indoor scene: no sky, no weather, its own light. */
  present(dt: number, scene: THREE.Scene, camera: THREE.PerspectiveCamera, exposure: number) {
    this.now += dt;
    if (this.skipDraw) return;
    const keep = { fog: G.uFogParams.value.x, wet: G.uWet.value, lamps: G.uLampOn.value, head: G.uHeadColor.value.getHex(), sky: G.uSkyLight.value, night: G.uNight.value }, g = this.pipeline.grade, was = { ...g, tint: g.tint.clone(), shadow: g.shadow.clone() }, p = this.pipeline, blur = p.blur, rain = p.lensRain;
    G.uFogParams.value.x = 0; G.uWet.value = 0; G.uLampOn.value = 0; G.uHeadColor.value.setHex(0); G.uSkyLight.value = 1; G.uNight.value = 0;
    p.blur = 0; p.lensRain = 0;
    g.exposure = exposure * this.brightness; g.tint.setRGB(1.01, 1, 0.985); g.shadow.setRGB(0.95, 1, 1.03); g.sat = 1.05; g.contrast = 0.22; g.bloom = 0.1;
    camera.updateMatrixWorld();
    p.render(scene, camera);
    G.uFogParams.value.x = keep.fog; G.uWet.value = keep.wet; G.uLampOn.value = keep.lamps; G.uHeadColor.value.setHex(keep.head); G.uSkyLight.value = keep.sky; G.uNight.value = keep.night;
    Object.assign(g, was); g.tint = was.tint; g.shadow = was.shadow; p.blur = blur; p.lensRain = rain;
  }

  /** Advances the sky and draws one frame. `focus` is where shadows are sharpest. */
  render(dt: number, focus: THREE.Vector3, force = false) {
    this.now += dt;
    if (this.skipDraw) return;
    const s = this.sky, g = this.pipeline.grade;
    s.update(dt, this.now, force);
    s.mesh.position.copy(this.camera.position);
    s.mesh.scale.setScalar(this.camera.far * 0.09);
    this.scene.environment = s.env;
    this.scene.environmentIntensity = s.envIntensity;
    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.dir);
    this.shadows.update(focus, this.dir, s.lightDir, s.sunColor, s.sunIntensity, force);
    g.exposure = s.exposure * this.brightness;
    this.pipeline.render(this.scene, this.camera);
  }
}
