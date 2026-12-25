/**
 * Solves power scale and drag area so that each stock car meets its target. Writes src/data/calibration.json.
 * Splits the cars over child processes; `--only a,b` runs a subset and prints JSON on the last line.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { CARS } from '../src/data/cars';
import { initPhysics } from '../src/physics/world';
import { topSpeed, zeroTo100 } from './measure';

type Out = Record<string, { power: number; cda: number }>;
const file = new URL('../src/data/calibration.json', import.meta.url);
const onlyArg = process.argv.indexOf('--only');
if (onlyArg < 0) {
  const n = Math.min(4, cpus().length);
  const parts = Array.from({ length: n }, (_, i) => CARS.filter((_, k) => k % n === i).map((c) => c.id).join(','));
  const results = await Promise.all(parts.map((ids) => new Promise<Out>((ok, fail) => {
    const p = spawn('npx', ['vite-node', 'tools/calibrate.ts', '--', '--only', ids], { stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    p.stdout.on('data', (d) => { text += d; });
    p.on('close', (code) => {
      if (code) return fail(new Error(`calibration of ${ids} failed`));
      const lines = text.trim().split('\n');
      console.log(lines.slice(0, -1).join('\n'));
      ok(JSON.parse(lines.at(-1)!) as Out);
    });
  })));
  const all = Object.assign({}, JSON.parse(readFileSync(file, 'utf8')), ...results) as Out;
  writeFileSync(file, JSON.stringify(Object.fromEntries(CARS.map((c) => [c.id, all[c.id]])), null, 1) + '\n');
  process.exit(0);
}

const only = process.argv[onlyArg + 1]!.split(',');
await initPhysics();
const out: Out = {};
for (const car of CARS.filter((c) => only.includes(c.id))) {
  const spec = structuredClone(car.physics);
  let power = 1, cda = 0.7;
  for (let round = 0; round < 3; round++) {
    let lo = 0.3, hi = 4;
    for (let i = 0; i < 14; i++) {
      power = (lo + hi) / 2;
      spec.aero.cda = cda;
      if (zeroTo100(spec, power) > car.target.zeroTo100) lo = power; else hi = power;
    }
    let a = 0.15, b = 3;
    for (let i = 0; i < 13; i++) {
      cda = (a + b) / 2;
      spec.aero.cda = cda;
      if (topSpeed(spec, power, car.target.topKmh) > car.target.topKmh) a = cda; else b = cda;
    }
  }
  spec.aero.cda = cda;
  const t = zeroTo100(spec, power), v = topSpeed(spec, power, car.target.topKmh);
  out[car.id] = { power: +power.toFixed(4), cda: +cda.toFixed(4) };
  console.log(car.id.padEnd(10), 'power', (car.physics.engine.kw * power).toFixed(0).padStart(5), 'kW  cda', cda.toFixed(2),
    ' 0-100', t.toFixed(2), '/', car.target.zeroTo100, ' top', v.toFixed(0), '/', car.target.topKmh);
}
console.log(JSON.stringify(out));
