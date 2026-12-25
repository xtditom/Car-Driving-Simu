// Serves dist/ from a sub-path, as GitHub Pages does, boots the game and drives for a moment.
// Fails on any console error, page error or failed request.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = '/Car-Driving-Simu/', root = new URL('../dist/', import.meta.url).pathname;
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.json': 'application/json' };
let bytes = 0;
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (!path.startsWith(BASE)) { r.writeHead(404).end(); return; }
  const file = join(root, normalize(path.slice(BASE.length) || 'index.html'));
  try { const b = await readFile(file); bytes += b.length; r.writeHead(200, { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => server.once('listening', ok));
const url = `http://localhost:${server.address().port}${BASE}?manual&q=${process.argv[2] ?? 'low'}`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } }), bad = [];
p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|swiftshader|software/i.test(m.text()))) bad.push(`${m.type()}: ${m.text()}`); });
p.on('pageerror', (e) => bad.push(`page error: ${e.message}`));
p.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
p.on('requestfailed', (r) => bad.push(`failed ${r.url()}`));
const t0 = Date.now();
await p.goto(url);
await p.waitForSelector('html[data-ready]', { timeout: 60000 });
const load = Date.now() - t0;
const out = await p.evaluate(() => {
  const a = window.__mr;
  a.play();
  a.input.controls = (o) => Object.assign(o, { steer: 0.05, throttle: 1, brake: 0, handbrake: 0 });
  for (let i = 0; i < 180; i++) { a.stage.skipDraw = i % 30 !== 0; a.tick(1 / 60); }
  return { kmh: Math.round(a.drive.player.vehicle.speed * 3.6), sound: a.audio.ready, calls: a.stage.pipeline.calls };
});
console.log(JSON.stringify({ loadMs: load, served: `${(bytes / 1e6).toFixed(2)} MB uncompressed`, ...out }));
await b.close(); server.close();
if (bad.length || out.kmh < 40) { console.error(bad.join('\n') || 'car did not move'); process.exit(1); }
console.log('smoke test passed');
