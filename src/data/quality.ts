export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface Quality {
  name: QualityName;
  /** Cap on device pixel ratio. */
  maxDpr: number;
  msaa: number;
  shadowSizes: number[];
  shadowRadii: number[];
  bloom: boolean;
  ao: number;
  speedBlur: boolean;
  /** Multiplier on object draw distances. */
  view: number;
  /** Near trees and grass density. */
  trees: number;
  grass: number;
  particles: number;
  terrainDetail: number;
  texture: number;
  anisotropy: number;
  /** Rivals and traffic use this share of body detail. */
  carDetail: number;
  traffic: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: {
    name: 'low', maxDpr: 1, msaa: 0, shadowSizes: [1024], shadowRadii: [46], bloom: false, ao: 0, speedBlur: false,
    view: 0.55, trees: 0.45, grass: 0, particles: 0.4, terrainDetail: 0, texture: 256, anisotropy: 2, carDetail: 0.4, traffic: 12,
  },
  medium: {
    name: 'medium', maxDpr: 1.25, msaa: 2, shadowSizes: [1536, 1536], shadowRadii: [26, 120], bloom: true, ao: 0, speedBlur: true,
    view: 0.8, trees: 0.75, grass: 0.5, particles: 0.7, terrainDetail: 1, texture: 512, anisotropy: 4, carDetail: 0.6, traffic: 20,
  },
  high: {
    name: 'high', maxDpr: 1.5, msaa: 4, shadowSizes: [2048, 2048, 2048], shadowRadii: [20, 72, 260], bloom: true, ao: 8, speedBlur: true,
    view: 1, trees: 1, grass: 1, particles: 1, terrainDetail: 1, texture: 512, anisotropy: 8, carDetail: 0.8, traffic: 28,
  },
  ultra: {
    name: 'ultra', maxDpr: 2, msaa: 4, shadowSizes: [3072, 2048, 2048], shadowRadii: [20, 80, 340], bloom: true, ao: 14, speedBlur: true,
    view: 1.35, trees: 1.4, grass: 1.6, particles: 1.4, terrainDetail: 1, texture: 1024, anisotropy: 16, carDetail: 1, traffic: 36,
  },
};
