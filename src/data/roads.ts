/**
 * The road network of Merrow County. x grows east, z grows south, heights in metres above the sea.
 * A road is one long spline. Junctions are named points: the road listed as `main` runs through
 * unbroken and the others attach to its edge.
 */
export type RoadClass = 'highway' | 'country' | 'mountain' | 'avenue' | 'street' | 'dock' | 'gravel' | 'dirt' | 'circuit' | 'access';

export interface RoadPoint { x: number; z: number; y?: number; node?: string; }

export interface RoadDef {
  id: string;
  name: string;
  cls: RoadClass;
  pts: RoadPoint[];
  loop?: boolean;
  /** Overrides the class priority at junctions. */
  priority?: number;
  /** Control point index ranges. */
  bridge?: [number, number];
  tunnel?: [number, number];
  /** Point just beyond an end, to steer the tangent where two roads join end to end. */
  before?: [number, number];
  after?: [number, number];
  /** Half width to blend to at the start or end. */
  startHw?: number;
  endHw?: number;
}

export interface ClassInfo {
  hw: number;
  lanes: number;
  shoulder: number;
  /** Speed limit used by traffic, km/h. */
  limit: number;
  maxGrade: number;
  /** Banking gain and limit in radians. */
  bank: number;
  bankMax: number;
  /** Higher wins at junctions. */
  priority: number;
  /** Smoothing length of the height profile, metres. */
  smooth: number;
  fillet: number;
}

export const ROAD_CLASS: Record<RoadClass, ClassInfo> = {
  highway: { hw: 8, lanes: 2, shoulder: 2, limit: 110, maxGrade: 0.07, bank: 0.55, bankMax: 0.085, priority: 8, smooth: 60, fillet: 13 },
  circuit: { hw: 6.5, lanes: 0, shoulder: 2.2, limit: 200, maxGrade: 0.07, bank: 0.6, bankMax: 0.075, priority: 9, smooth: 45, fillet: 9 },
  mountain: { hw: 4.6, lanes: 1, shoulder: 1.4, limit: 60, maxGrade: 0.11, bank: 0.5, bankMax: 0.09, priority: 6, smooth: 24, fillet: 9 },
  country: { hw: 4.2, lanes: 1, shoulder: 1.6, limit: 80, maxGrade: 0.09, bank: 0.5, bankMax: 0.075, priority: 5, smooth: 36, fillet: 9 },
  avenue: { hw: 7.6, lanes: 2, shoulder: 0, limit: 55, maxGrade: 0.05, bank: 0, bankMax: 0, priority: 7, smooth: 40, fillet: 6 },
  street: { hw: 5, lanes: 1, shoulder: 0, limit: 45, maxGrade: 0.05, bank: 0, bankMax: 0, priority: 4, smooth: 40, fillet: 6 },
  dock: { hw: 4.8, lanes: 1, shoulder: 1.2, limit: 40, maxGrade: 0.05, bank: 0, bankMax: 0, priority: 3, smooth: 40, fillet: 8 },
  access: { hw: 4.2, lanes: 1, shoulder: 1.2, limit: 40, maxGrade: 0.08, bank: 0, bankMax: 0, priority: 2, smooth: 30, fillet: 8 },
  gravel: { hw: 3.7, lanes: 0, shoulder: 1.6, limit: 50, maxGrade: 0.12, bank: 0.3, bankMax: 0.06, priority: 1, smooth: 18, fillet: 7 },
  dirt: { hw: 3.7, lanes: 0, shoulder: 1.8, limit: 50, maxGrade: 0.12, bank: 0.3, bankMax: 0.06, priority: 0, smooth: 18, fillet: 7 },
};

const p = (x: number, z: number, y?: number, node?: string): RoadPoint => ({ x, z, y, node });
const n = (x: number, z: number, node: string, y?: number): RoadPoint => ({ x, z, y, node });
/** Points along an arc, angles in degrees with 0 = east and 90 = south, heights interpolated. */
function arc(cx: number, cz: number, r: number, a0: number, a1: number, y0: number, y1: number, steps = 4): RoadPoint[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, a = ((a0 + (a1 - a0) * t) * Math.PI) / 180;
    return p(cx + Math.cos(a) * r, cz + Math.sin(a) * r, y0 + (y1 - y0) * t);
  });
}

export const CITY = { x0: -960, x1: -400, z0: 0, z1: 480, y: 7, xs: [-960, -820, -680, -540, -400], zs: [0, 120, 240, 360, 480] };
export const HARBOR = { x0: -1190, x1: -790, z0: 700, z1: 1190, y: 3.2 };

const cn = (x: number, z: number) => n(x, z, `c${x}_${z}`, CITY.y);
/** Rounded corner of the perimeter street, radius 26 m. */
const corner = (cx: number, cz: number, a0: number) => arc(cx, cz, 26, a0, a0 + 90, CITY.y, CITY.y, 5);
const cityRoads: RoadDef[] = [
  {
    id: 'perimeter', name: 'Harbourwall Street', cls: 'street', loop: true, priority: 7.5,
    pts: [
      p(-890, 0, 7), cn(-820, 0), cn(-680, 0), cn(-540, 0), p(-450, 0, 7), ...corner(-426, 26, 270),
      p(-400, 60, 7), cn(-400, 120), cn(-400, 240), cn(-400, 360), p(-400, 430, 7), ...corner(-426, 454, 0),
      p(-450, 480, 7), cn(-540, 480), cn(-680, 480), cn(-820, 480), p(-910, 480, 7), ...corner(-934, 454, 90),
      p(-960, 430, 7), cn(-960, 360), cn(-960, 240), cn(-960, 120), p(-960, 50, 7), ...corner(-934, 26, 180), p(-920, 0, 7),
    ],
  },
  ...[-820, -680, -540].map((x, i): RoadDef => ({
    id: `av${i}`, name: ['Chandler Avenue', 'Meridian Avenue', 'Foundry Avenue'][i]!, cls: x === -680 ? 'avenue' : 'street', pts: CITY.zs.map((z) => cn(x, z)),
  })),
  ...[120, 240, 360].map((z, i): RoadDef => ({
    id: `st${i}`, name: ['Lantern Street', 'Exchange Street', 'Cooper Street'][i]!, cls: z === 240 ? 'avenue' : 'street',
    pts: [...(z === 240 ? [n(-1064, 240, 'r1_ex', 7)] : []), ...CITY.xs.map((x) => cn(x, z))],
  })),
];

export const ROADS: RoadDef[] = [
  {
    id: 'shoreline', name: 'Shoreline Road', cls: 'highway',
    pts: [
      n(-752, 1258, 's1', 9), p(-734, 1170, 8), p(-726, 1040, 7), n(-738, 900, 'hb_e', 6), p(-790, 740, 6), p(-900, 620, 7), p(-1020, 500, 7),
      p(-1062, 370, 7), n(-1064, 240, 'r1_ex', 7), p(-1060, 60, 8), p(-1035, -130, 13), p(-1015, -290, 19), p(-1010, -430, 21), p(-1012, -570, 21),
      p(-1040, -690, 21), p(-1082, -790, 22), p(-1092, -900, 24), p(-1055, -1010, 27), p(-965, -1130, 30), p(-810, -1250, 34),
      n(-600, -1310, 'nw', 40), p(-400, -1290, 46), n(-190, -1215, 'dun_n', 48), p(-10, -1225, 50), n(150, -1190, 'j_pass', 52),
    ],
    bridge: [11, 13], tunnel: [15, 17], before: [-728, 1318], after: [290, -1180], endHw: 4.6,
  },
  {
    id: 'harrow', name: 'Harrow Pass', cls: 'mountain', before: [-10, -1225], after: [1300, -560], startHw: 4.6, endHw: 8,
    pts: [
      n(150, -1190, 'j_pass', 52), p(262, -1178, 56), p(338, -1128, 62), p(368, -1020, 70), p(360, -900, 80), ...arc(396, -806, 33, 180, 0, 88, 92),
      p(436, -920, 101), p(424, -1010, 108), ...arc(464, -1086, 32, 180, 360, 115, 119), p(502, -1000, 126), p(492, -900, 134),
      ...arc(530, -838, 34, 180, 0, 140, 144), p(560, -930, 151), p(590, -1030, 158), p(655, -1110, 165), p(745, -1150, 170), p(850, -1165, 171),
      p(960, -1180, 166), p(1050, -1135, 156), p(1070, -1040, 146), p(1005, -965, 136), p(950, -870, 125), p(985, -775, 114), p(1080, -742, 104),
      p(1152, -790, 95), p(1150, -885, 86), p(1185, -980, 76), p(1270, -1020, 66), p(1345, -970, 55), p(1366, -870, 44), p(1336, -770, 33), n(1300, -660, 'j_salt', 24),
    ],
  },
  {
    id: 'saltmile', name: 'Salt Mile', cls: 'highway', before: [1336, -770],
    pts: [
      n(1300, -660, 'j_salt', 24), p(1300, -480, 21), n(1300, -300, 'sm_n', 19), p(1300, -100, 18), n(1300, 70, 'sm_c', 17), p(1300, 320, 16), n(1300, 640, 'sm_w', 16), p(1300, 940, 16),
      p(1300, 1180, 16), p(1276, 1300, 16), p(1180, 1378, 16), p(1020, 1398, 16), p(780, 1392, 17), n(430, 1404, 'cir_s', 18), p(160, 1398, 18),
      n(-110, 1372, 'lane_s', 17), p(-340, 1336, 15), p(-540, 1346, 12), p(-650, 1350, 10), p(-722, 1322, 9), n(-752, 1258, 's1', 9),
    ],
    after: [-734, 1170],
  },
  ...cityRoads,
  {
    id: 'county', name: 'County Road', cls: 'country',
    pts: [
      n(-400, 240, 'c-400_240', 7), p(-290, 232), p(-140, 180), n(20, 120, 'cross'), p(240, 84), p(470, 150), n(720, 110, 'wash_n'), p(960, 30), p(1150, 60), n(1300, 70, 'sm_c', 17),
    ],
  },
  {
    id: 'dunmere', name: 'Dunmere Lane', cls: 'country',
    pts: [
      n(-190, -1215, 'dun_n', 48), p(-205, -1060), n(-120, -905, 'fb_e'), p(-215, -740), p(-130, -580), n(-60, -430, 'mid'), p(-20, -255), p(48, -75), n(20, 120, 'cross'),
      p(-45, 320), p(-150, 520), p(-195, 760), p(-165, 1000), p(-125, 1200), n(-110, 1372, 'lane_s', 17),
    ],
  },
  {
    id: 'ember', name: 'Ember Road', cls: 'country',
    pts: [
      n(1300, -300, 'sm_n', 19), p(1130, -310), p(950, -400), p(760, -465), p(560, -425), p(380, -480), p(170, -420), n(-60, -430, 'mid'), n(-250, -425, 'log_s'),
      p(-410, -345), p(-470, -200), p(-532, -90, 9), n(-540, 0, 'c-540_0', 7),
    ],
  },
  {
    id: 'logger', name: "Logger's Trail", cls: 'gravel',
    pts: [n(-600, -1310, 'nw', 40), p(-622, -1180), p(-545, -1045), p(-640, -905), n(-555, -765, 'fb_w'), p(-425, -690), p(-330, -565), n(-250, -425, 'log_s')],
  },
  {
    id: 'firebreak', name: 'Firebreak', cls: 'gravel',
    pts: [n(-120, -905, 'fb_e'), p(-265, -935), p(-395, -850), n(-555, -765, 'fb_w')],
  },
  {
    id: 'drywash', name: 'Dry Wash', cls: 'dirt',
    pts: [n(1300, 640, 'sm_w', 16), p(1185, 660), p(1085, 580), p(1125, 440), p(1010, 330), p(880, 375), p(765, 265), n(720, 110, 'wash_n')],
  },
  {
    id: 'dockloop', name: 'Kettle Dock Loop', cls: 'dock', loop: true,
    pts: [p(-880, 775, 3.4), p(-1040, 775, 3.4), p(-1108, 835, 3.4), n(-1120, 940, 'dk_w', 3.4), p(-1108, 1050, 3.4), p(-1040, 1112, 3.4), p(-880, 1112, 3.4), p(-820, 1050, 3.4), n(-812, 940, 'dk_e', 3.4), p(-820, 835, 3.4)],
  },
  { id: 'docklink', name: 'Dock Link', cls: 'dock', pts: [n(-738, 900, 'hb_e', 6), p(-775, 922, 4.2), n(-812, 940, 'dk_e', 3.4), p(-960, 944, 3.4), n(-1120, 940, 'dk_w', 3.4)] },
  {
    id: 'ring', name: 'Merrow Ring', cls: 'circuit', loop: true,
    pts: [
      p(780, 1238), n(430, 1238, 'pit'), p(300, 1236), p(170, 1212), p(84, 1130), p(98, 1012), p(190, 952), p(298, 985), p(392, 1060), p(500, 1062), p(562, 975), p(505, 872),
      p(370, 832), p(220, 800), p(122, 702), p(168, 602), p(300, 568), p(430, 618), p(560, 690), p(690, 642), p(800, 570), p(912, 602), p(950, 712), p(890, 812), p(780, 855),
      p(742, 935), p(800, 1012), p(905, 1062), p(938, 1150), p(890, 1220),
    ],
  },
  { id: 'paddock', name: 'Paddock Way', cls: 'access', pts: [n(430, 1404, 'cir_s', 18), p(431, 1330), n(430, 1238, 'pit')] },
];
