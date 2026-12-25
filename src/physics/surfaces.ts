/** Ground surface types and how each one changes grip, drag and roughness. */
export const enum Surface {
  Asphalt = 0,
  Concrete = 1,
  Kerb = 2,
  Dirt = 3,
  Gravel = 4,
  Sand = 5,
  Grass = 6,
  Rock = 7,
}

export interface SurfaceProps {
  name: string;
  /** Grip multiplier for a road tyre and for a knobbly tyre. */
  road: number;
  knobby: number;
  /** Extra multiplier when fully wet. */
  wet: number;
  /** Rolling resistance coefficient. */
  roll: number;
  /** Height of small bumps felt by the wheels, metres. */
  bump: number;
  bumpFreq: number;
  /** Loose ground needs more slip to reach peak grip and falls off less. */
  peakScale: number;
  loose: number;
}

export const SURFACES: readonly SurfaceProps[] = [
  { name: 'asphalt', road: 1.0, knobby: 0.96, wet: 0.74, roll: 0.011, bump: 0, bumpFreq: 1, peakScale: 1, loose: 0 },
  { name: 'concrete', road: 0.96, knobby: 0.94, wet: 0.74, roll: 0.012, bump: 0.002, bumpFreq: 0.6, peakScale: 1, loose: 0 },
  { name: 'kerb', road: 0.92, knobby: 0.92, wet: 0.62, roll: 0.014, bump: 0.018, bumpFreq: 1.4, peakScale: 1, loose: 0 },
  { name: 'dirt', road: 0.72, knobby: 0.88, wet: 0.82, roll: 0.022, bump: 0.02, bumpFreq: 0.35, peakScale: 1.7, loose: 0.75 },
  { name: 'gravel', road: 0.64, knobby: 0.82, wet: 0.9, roll: 0.03, bump: 0.018, bumpFreq: 0.5, peakScale: 2.0, loose: 1 },
  { name: 'sand', road: 0.55, knobby: 0.72, wet: 1.08, roll: 0.055, bump: 0.025, bumpFreq: 0.22, peakScale: 2.4, loose: 1 },
  { name: 'grass', road: 0.55, knobby: 0.76, wet: 0.74, roll: 0.04, bump: 0.032, bumpFreq: 0.3, peakScale: 1.9, loose: 0.8 },
  { name: 'rock', road: 0.7, knobby: 0.85, wet: 0.75, roll: 0.03, bump: 0.05, bumpFreq: 0.3, peakScale: 1.4, loose: 0.3 },
];

export interface GroundHit {
  y: number;
  nx: number;
  ny: number;
  nz: number;
  surface: Surface;
  /** Road index or -1. */
  road: number;
}

/** Anything that can answer "what is under this point". Heights above yRef + step are ignored. */
export interface Ground {
  query(x: number, z: number, yRef: number, out: GroundHit): void;
  /** 0 dry to 1 soaked. */
  wetness: number;
}

export const makeHit = (): GroundHit => ({ y: 0, nx: 0, ny: 1, nz: 0, surface: Surface.Asphalt, road: -1 });

/** Infinite plane for calibration, tests and the showroom. */
export class FlatGround implements Ground {
  wetness = 0;
  constructor(private surface: Surface = Surface.Asphalt, private height = 0) {}
  query(_x: number, _z: number, _y: number, out: GroundHit): void {
    out.y = this.height;
    out.nx = 0; out.ny = 1; out.nz = 0;
    out.surface = this.surface;
    out.road = -1;
  }
}
