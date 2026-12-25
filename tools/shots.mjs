// Screenshots of zones, times and weather from a running dev server.
//   npm run dev -- --port 5179      then      npm run shots -- [filter] [quality]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [filter = '', q = 'medium'] = process.argv.slice(2), port = process.env.PORT ?? 5179;
const SHOTS = {
  coast_noon: ['shoreline', 1300, 12, 'clear'], coast_sunset: ['shoreline', 1500, 18.1, 'clear'], bridge_rain: ['shoreline', 1750, 14, 'rain'], tunnel_dusk: ['shoreline', 2560, 18.6, 'clear'],
  city_noon: ['av0', 240, 12, 'clear'], city_night: ['st1', 120, 21.5, 'clear'], city_rain_night: ['perimeter', 160, 22, 'rain'], harbor_fog: ['dockloop', 200, 7.2, 'fog'], harbor_day: ['dockloop', 700, 15, 'clear'],
  mountain_sunrise: ['harrow', 1100, 6.7, 'clear'], mountain_overcast: ['harrow', 1900, 13, 'overcast'], forest_day: ['dunmere', 600, 11, 'clear'], forest_fog: ['logger', 400, 8, 'fog'],
  desert_noon: ['saltmile', 900, 12.5, 'clear'], desert_night: ['ember', 500, 23, 'clear'], circuit_day: ['ring', 60, 16, 'clear'], circuit_rain: ['ring', 900, 16, 'rain'], country_evening: ['county', 700, 17.6, 'clear'],
};
mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
p.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text().slice(0, 1500)); });
p.on('pageerror', (e) => console.log('page error:', e.message));
await p.goto(`http://localhost:${port}/?manual&q=${q}`);
await p.waitForSelector('html[data-ready]', { timeout: 90000 });
await p.evaluate(() => { const a = window.__mr; a.play(); a.input.controls = (o) => Object.assign(o, { steer: 0, throttle: 0.4, brake: 0, handbrake: 0 }); });
for (const [name, [road, s, time, weather]] of Object.entries(SHOTS)) {
  if (!name.includes(filter)) continue;
  const r = await p.evaluate(([road, s, time, weather]) => {
    const a = window.__mr, k = a.stage.sky;
    k.time = time; k.weather = weather; k.snap();
    a.drive.placeOnRoad(a.world.net.roads.find((x) => x.def.id === road), s, 1, 14);
    a.view.update(a.drive.player.pos.x, a.drive.player.pos.z, 1e9);
    for (let i = 0; i < 24; i++) { a.stage.skipDraw = i < 22; a.tick(1 / 60); }
    a.stage.skipDraw = false;
    return { calls: a.stage.pipeline.calls, tris: a.stage.pipeline.triangles };
  }, [road, s, time, weather]);
  await p.screenshot({ path: `shots/${name}.jpg`, type: 'jpeg', quality: 88 });
  console.log(name, JSON.stringify(r));
}
await b.close();
