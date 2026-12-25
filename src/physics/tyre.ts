import { clamp, clamp01, smoothstep } from '../core/math';

export interface TyreParams {
  /** Peak friction coefficient on dry asphalt. */
  mu: number;
  /** Slip ratio at peak longitudinal force. */
  peakSlip: number;
  /** Tangent of slip angle at peak lateral force. */
  peakAngle: number;
  /** 0 keeps all grip when sliding, 1 loses a lot. */
  falloff: number;
  /** 0 slick/road tyre, 1 knobbly. */
  terrain: number;
}

export interface TyreOut { fx: number; fy: number; rho: number; }

/** Below this speed slip is computed as if the wheel moved this fast, which keeps the model damped at rest. */
export const V_MIN = 3.5;

/**
 * Combined-slip tyre. Both slips are normalised by their peak, joined into one
 * magnitude, and pushed through a curve that peaks at 1 and then falls away.
 */
export function tyreForce(
  muN: number, slipVx: number, vLat: number, vRef: number,
  peakSlip: number, peakAngle: number, shapeC: number, shapeB: number, out: TyreOut,
): void {
  const sx = slipVx / vRef;
  const sy = -vLat / vRef;
  const nx = sx / peakSlip;
  const ny = sy / peakAngle;
  const rho = Math.hypot(nx, ny);
  out.rho = rho;
  if (rho < 1e-6) { out.fx = 0; out.fy = 0; return; }
  const f = muN * Math.sin(shapeC * Math.atan(shapeB * rho));
  let dx = nx / rho, dy = ny / rho;
  if (rho > 1.2) {
    // A fully sliding tyre pushes straight against its sliding direction.
    const s = Math.hypot(sx, sy) || 1;
    const t = smoothstep(1.2, 4, rho);
    dx += (sx / s - dx) * t;
    dy += (sy / s - dy) * t;
  }
  out.fx = f * dx;
  out.fy = f * dy;
}

export function shape(falloff: number, loose: number): { c: number; b: number } {
  const c = clamp(1.08 + 0.42 * falloff * (1 - 0.75 * clamp01(loose)), 1.05, 1.7);
  return { c, b: Math.tan(Math.PI / (2 * c)) };
}
