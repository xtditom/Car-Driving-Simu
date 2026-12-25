import type { Weather } from './weather';
import type { Leg } from '../game/route';

export type EventMode = 'circuit' | 'sprint' | 'trial' | 'drift' | 'trap';
export const MODE_NAME: Record<EventMode, string> = { circuit: 'Circuit race', sprint: 'Sprint', trial: 'Time trial', drift: 'Drift challenge', trap: 'Speed trap' };

export interface EventDef {
  id: string;
  name: string;
  mode: EventMode;
  /** One line for the start panel. */
  about: string;
  legs: Leg[];
  loop?: boolean;
  /** Metres to move the start line of a circuit along the lap. */
  shift?: number;
  laps: number;
  rivals: number;
  /** Hour of day and weather. */
  time: number;
  weather: Weather;
  /** Credits for gold. */
  reward: number;
  /** Rating the event suits. */
  suits: number;
  /** Bronze, silver and gold: seconds, points or km/h. Races use the finishing place. */
  goals?: [number, number, number];
  /** Metres along the route of the camera in a speed trap. */
  trapAt?: number;
  /** Cars rivals are drawn from; any car otherwise. */
  field?: string[];
}

const c = (x: number, z: number) => `c${x}_${z}`;

export const EVENTS: EventDef[] = [
  {
    id: 'exchange', name: 'Exchange Circuit', mode: 'circuit', about: 'Tight blocks in the middle of Port Merrow. Brake early, square it off, go.', loop: true, laps: 3, rivals: 5, time: 17.2, weather: 'clear', reward: 5200, suits: 320,
    shift: -30, legs: [{ road: 'av1', from: c(-680, 120), to: c(-680, 0) }, { road: 'perimeter', from: c(-680, 0), to: c(-400, 120), dir: 1 }, { road: 'perimeter', from: c(-400, 120), to: c(-400, 360), dir: 1 }, { road: 'st2', from: c(-400, 360), to: c(-820, 360) }, { road: 'av0', from: c(-820, 360), to: c(-820, 240) }, { road: 'st1', from: c(-820, 240), to: c(-680, 240) }, { road: 'av1', from: c(-680, 240), to: c(-680, 120) }],
  },
  { id: 'kettle', name: 'Kettle Dock Dash', mode: 'circuit', about: 'Round the containers with the cranes for company.', loop: true, laps: 3, rivals: 6, time: 7.4, weather: 'overcast', reward: 5800, suits: 340, shift: 40, legs: [{ road: 'dockloop', from: 'dk_w', to: 'dk_w', dir: 1 }] },
  { id: 'ringclub', name: 'Ring Club Race', mode: 'circuit', about: 'Two laps of Merrow Ring, all eighteen corners.', loop: true, laps: 2, rivals: 7, time: 15.5, weather: 'clear', reward: 8800, suits: 480, shift: -130, legs: [{ road: 'ring', from: 'pit', to: 'pit', dir: 1 }] },
  { id: 'ringgp', name: 'Merrow Grand Prix', mode: 'circuit', about: 'Four laps under the lights. The big one.', loop: true, laps: 4, rivals: 7, time: 21, weather: 'clear', reward: 26000, suits: 720, shift: -130, legs: [{ road: 'ring', from: 'pit', to: 'pit', dir: 1 }] },
  { id: 'shore', name: 'Shoreline Run', mode: 'sprint', about: 'City limits to Harrow, over Gannet Bridge and through Blackstone Tunnel.', laps: 1, rivals: 6, time: 18.4, weather: 'clear', reward: 7000, suits: 420, legs: [{ road: 'shoreline', from: 'r1_ex', to: 'j_pass' }] },
  { id: 'harrow', name: 'Harrow Pass', mode: 'sprint', about: 'Over the top and down to the desert. Four hairpins, long drops.', laps: 1, rivals: 5, time: 10, weather: 'clear', reward: 9500, suits: 520, legs: [{ road: 'harrow', from: 'j_pass', to: 'j_salt' }] },
  { id: 'logger', name: "Logger's Rally", mode: 'sprint', about: 'Gravel through Dunmere Woods. Power early, turn earlier.', laps: 1, rivals: 5, time: 16.2, weather: 'overcast', reward: 7600, suits: 420, field: ['tarn', 'grit', 'drover', 'pip', 'vale'], legs: [{ road: 'logger', from: 'nw', to: 'log_s' }, { road: 'ember', from: 'log_s', to: 'mid' }] },
  { id: 'cross', name: 'Cross County', mode: 'sprint', about: 'Port Merrow to the Salt Mile on the old county road, in the rain.', laps: 1, rivals: 7, time: 13, weather: 'rain', reward: 8200, suits: 460, legs: [{ road: 'county', from: c(-400, 240), to: 'sm_c' }] },
  { id: 'southern', name: 'Southern Cross', mode: 'sprint', about: 'Out of the desert and along the south coast to the harbour, flat out.', laps: 1, rivals: 7, time: 6.4, weather: 'fog', reward: 13000, suits: 640, legs: [{ road: 'saltmile', from: 'sm_c', to: 's1' }, { road: 'shoreline', from: 's1', to: 'hb_e' }] },
  { id: 'hotlap', name: 'Ring Hot Lap', mode: 'trial', about: 'One lap from a standing start. Your best run comes back as a ghost.', loop: true, laps: 1, rivals: 0, time: 12.5, weather: 'clear', reward: 5200, suits: 500, shift: -130, goals: [134, 115, 106], legs: [{ road: 'ring', from: 'pit', to: 'pit', dir: 1 }] },
  { id: 'descent', name: 'Harrow in Reverse', mode: 'trial', about: 'The pass from the desert side, against the clock.', laps: 1, rivals: 0, time: 17.8, weather: 'clear', reward: 6400, suits: 540, goals: [136, 116, 106], legs: [{ road: 'harrow', from: 'j_salt', to: 'j_pass' }] },
  { id: 'drywash', name: 'Dry Wash', mode: 'trial', about: 'A river bed without a river. Loose, fast and full of surprises.', laps: 1, rivals: 0, time: 16.8, weather: 'clear', reward: 4600, suits: 380, goals: [53, 45, 39.5], legs: [{ road: 'drywash', from: 'sm_w', to: 'wash_n' }] },
  { id: 'dunmere', name: 'Dunmere Lane', mode: 'trial', about: 'Trees both sides, from the hills to the south coast.', laps: 1, rivals: 0, time: 8.2, weather: 'fog', reward: 5600, suits: 440, goals: [81, 65, 58], legs: [{ road: 'dunmere', from: 'dun_n', to: 'lane_s' }] },
  { id: 'hairpins', name: 'Hairpin Drift', mode: 'drift', about: 'The lower hairpins of Harrow Pass, sideways. Hold the slide to build the multiplier.', laps: 1, rivals: 0, time: 18.2, weather: 'clear', reward: 5400, suits: 460, goals: [4000, 9000, 16000], legs: [{ road: 'harrow', from: 'j_pass', to: 1150 }] },
  { id: 'dockslide', name: 'Dock Slide', mode: 'drift', about: 'Two laps of wet concrete at Kettle Dock.', loop: true, laps: 2, rivals: 0, time: 20.6, weather: 'rain', reward: 4800, suits: 400, goals: [5000, 12000, 21000], shift: 40, legs: [{ road: 'dockloop', from: 'dk_e', to: 'dk_e', dir: 1 }] },
  { id: 'saltflyer', name: 'Salt Mile Flyer', mode: 'trap', about: 'A mile of straight road and one camera. Nothing else matters.', laps: 1, rivals: 0, time: 11.5, weather: 'clear', reward: 5000, suits: 500, trapAt: 1130, goals: [155, 220, 275], legs: [{ road: 'saltmile', from: 'j_salt', to: 'sm_w' }] },
  { id: 'gannet', name: 'Gannet Bridge Camera', mode: 'trap', about: 'Carry the speed out of the bend and onto the bridge.', laps: 1, rivals: 0, time: 9.3, weather: 'clear', reward: 4200, suits: 420, trapAt: 640, goals: [130, 185, 230], legs: [{ road: 'shoreline', from: 'r1_ex', to: 2700 }] },
  { id: 'foundry', name: 'Exchange Street Flash', mode: 'trap', about: 'Five blocks of avenue after dark.', laps: 1, rivals: 0, time: 22.3, weather: 'rain', reward: 3600, suits: 340, trapAt: 520, goals: [130, 185, 225], legs: [{ road: 'st1', from: 'r1_ex', to: c(-400, 240) }, { road: 'county', from: c(-400, 240), to: 220 }] },
];
export const eventById = (id: string) => EVENTS.find((e) => e.id === id);
