/** Traffic light timing, shared by the picture and the traffic. */
export const CYCLE = 26;
export type Light = 0 | 1 | 2; // green, amber, red
/** group 0 is the through road, 1 the crossing one. */
export function lightAt(t: number, offset: number, group: number): Light {
  const p = (((t + offset + (group ? CYCLE / 2 : 0)) % CYCLE) + CYCLE) % CYCLE;
  return p < 9.5 ? 0 : p < 12 ? 1 : 2;
}
/** Each junction runs a little out of step with its neighbours. */
export const signalOffset = (x: number, z: number) => (((Math.round(x / 20) * 7 + Math.round(z / 20) * 3) % 13) + 13) % 13;
