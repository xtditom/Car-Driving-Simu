import type * as THREE from 'three';
import type { Stage } from '../render/stage';

/** Draws the scene once at up to 4K and downloads it as a PNG. */
export async function savePicture(stage: Stage, focus: THREE.Vector3): Promise<boolean> {
  const c = stage.canvas, w = c.clientWidth, h = c.clientHeight, max = stage.quality.name === 'low' ? 1920 : stage.quality.name === 'medium' ? 2560 : 3840, scale = stage.pipeline.scale;
  stage.renderer.setPixelRatio(Math.max(1, max / Math.max(w, h))); stage.renderer.setSize(w, h, false); stage.pipeline.scale = 1;
  stage.render(0, focus, true);
  // The browser copies the picture during this call, before the canvas is cleared.
  const done = new Promise<Blob | null>((r) => { try { c.toBlob(r, 'image/png'); } catch { r(null); } });
  stage.pipeline.scale = scale; stage.resize(); stage.render(0, focus, true);
  const b = await done; if (!b) return false;
  const a = document.createElement('a'), d = new Date(), n = (v: number) => String(v).padStart(2, '0');
  a.href = URL.createObjectURL(b); a.download = `merrow-run-${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}.png`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  return true;
}
