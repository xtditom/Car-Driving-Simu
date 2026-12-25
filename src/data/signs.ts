/** Cells of the sign atlas in pixels of a 2048 square: x, y, width, height. */
type R = readonly [number, number, number, number];
const cells: Record<string, R> = { white: [2030, 2030, 12, 12] };
const row = (y: number, h: number, w: number, ids: string[], x0 = 0) => ids.forEach((id, i) => { cells[id] = [x0 + i * w, y, w, h]; });
row(0, 256, 512, ['to_port', 'to_dock', 'to_bridge', 'to_harrow']);
row(256, 256, 512, ['to_ember', 'to_ring', 'to_dunmere', 'diner']);
row(512, 204, 512, ['ad_pellin', 'ad_calder', 'ad_kettle', 'ad_radio']);
row(716, 204, 512, ['ad_salt', 'ad_ring', 'ad_ottavia', 'ad_pier']);
row(920, 64, 512, ['shop_bakery', 'shop_books', 'shop_garage', 'shop_diner']);
row(984, 64, 512, ['shop_records', 'shop_hotel', 'shop_market', 'shop_cinema']);
row(1048, 64, 512, ['shop_noodle', 'shop_tailor', 'shop_bank', 'shop_cafe']);
row(1112, 64, 512, ['start', 'finish', 'ring_long', 'pier']);
row(1176, 102, 512, ['wh_tessel', 'wh_kettle', 'wh_northsea']);
row(1176, 64, 256, ['pit1', 'pit2'], 1536); row(1240, 38, 152, ['pit3', 'pit4', 'pit5'], 1536);
row(1280, 192, 192, ['limit40', 'limit60', 'limit80', 'limit110', 'curveL', 'curveR', 'chevL', 'chevR', 'stopsign', 'parking']);
row(1472, 192, 192, ['clock', 'neon_bar', 'neon_open', 'neon_motel', 'neon_arcade', 'ring_logo', 'ember_stop', 'brake50', 'brake100', 'brake150']);
row(1664, 192, 384, ['tower_ring', 'tower_ember']); row(1664, 64, 256, ['pit6', 'checker'], 768); row(1664, 64, 512, ['go'], 1280); row(1728, 128, 256, ['plate_a', 'plate_b'], 768);
export const SIGNS: Readonly<Record<string, R>> = cells;
export const ATLAS = 2048;

/** Texture coordinates of a cell: u0, v0 (bottom), u1, v1 (top), pulled in a little to avoid bleeding. */
export function cellUv(id: string): [number, number, number, number] {
  const c = cells[id] ?? cells.white!, e = 1.5;
  return [(c[0] + e) / ATLAS, 1 - (c[1] + c[3] - e) / ATLAS, (c[0] + c[2] - e) / ATLAS, 1 - (c[1] + e) / ATLAS];
}
