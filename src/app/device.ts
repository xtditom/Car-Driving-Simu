import type { QualityName } from '../data/quality';

export const isTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;

/** First guess at a graphics preset from what the browser tells about the machine. */
export function guessQuality(gl: WebGL2RenderingContext | null): QualityName {
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  const gpu = (ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '').toLowerCase();
  const mobile = isTouch() && Math.min(screen.width, screen.height) < 900;
  if (/swiftshader|llvmpipe|software|basic render/.test(gpu)) return 'low';
  if (mobile) return /adreno \(tm\) [78]\d\d|adreno 7|apple|mali-g7[1-9]|mali-g[67]1\d|xclipse/.test(gpu) ? 'medium' : 'low';
  if (/rtx|radeon rx [67]\d{3}|radeon rx 9|apple m[1-9] (pro|max|ultra)|arc\(tm\) [ab]\d/.test(gpu)) return 'high';
  if (/gtx 1[06][678]0|apple m[1-9]|radeon rx|quadro rtx/.test(gpu)) return 'high';
  if (/intel.*(hd graphics [2-5]\d{2,3}\b|hd graphics\b)|mali|adreno|gma/.test(gpu)) return 'low';
  return 'medium';
}

export function webgl2(): WebGL2RenderingContext | null {
  try { return document.createElement('canvas').getContext('webgl2'); } catch { return null; }
}
