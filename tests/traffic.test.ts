import { expect, it } from 'vitest';
import { overlap, Traffic } from '../src/game/traffic';
import { RoadIndex } from '../src/game/roadindex';
import { buildNetwork, newPos, roadAt } from '../src/world/network';
import { lightAt, signalOffset } from '../src/world/scenery/signals';

const net = buildNetwork(), idx = new RoadIndex(net);

it.each([['Port Merrow', -680, 240, 36], ['the coast', -760, 760, 30], ['the desert', 1200, 200, 26]] as const)('traffic in %s keeps its lanes, stops at red and never collides', (_, cx, cz, want) => {
  const t = new Traffic(net, 11); t.want = want; t.fill(cx, cz);
  expect(t.cars.length).toBeGreaterThan(want * 0.45);
  const crash = new Set<string>(), red: string[] = [], wrong: string[] = [], o = newPos(), dt = 1 / 30, stuck = new Map<number, number>(); let dist = 0, worst = 0;
  for (let k = 0; k < 240 / dt; k++) {
    const before = new Map(t.cars.map((c) => [c.id, c.gates.map((g) => ({ g, d: g.stop - c.at }))]));
    t.step(dt, cx, cz, []);
    for (const c of t.cars) {
      dist += c.speed * dt;
      const w = c.speed < 0.3 ? (stuck.get(c.id) ?? 0) + dt : 0; stuck.set(c.id, w); worst = Math.max(worst, w);
      // The nose crossing a stop line on red.
      for (const q of before.get(c.id) ?? []) if (q.g.node.signals && q.d * 2 > c.length / 2 && (q.g.stop - c.at) * 2 <= c.length / 2 && lightAt(t.time, signalOffset(q.g.node.x, q.g.node.z), q.g.group) === 2) red.push(`${c.model} at ${q.g.node.id} ${t.time.toFixed(1)}`);
    }
    if (k % 6 === 0) {
      for (let i = 0; i < t.cars.length; i++) for (let j = i + 1; j < t.cars.length; j++) { const a = t.cars[i]!, b = t.cars[j]!; if (Math.abs(a.x - b.x) < 9 && Math.abs(a.z - b.z) < 9 && Math.abs(a.y - b.y) < 3 && overlap(a.x, a.z, a.heading, a.length, a.width, b.x, b.z, b.heading, b.length, b.width, -0.12)) crash.add(`${a.id}+${b.id} ${a.model}/${b.model} at ${a.x.toFixed(0)},${a.z.toFixed(0)} v ${a.speed.toFixed(1)}/${b.speed.toFixed(1)}`.replace(/ v.*/, '')); }
      if (k % 60 === 0) for (const c of t.cars) { const n = idx.nearest(c.x, c.z, 60)!; roadAt(n.road, n.s, o); if (c.turn === 0 && c.speed > 4 && !n.road.nodes.some((q) => Math.abs(q.s - n.s) < 30)) { const right = -(c.x - o.x) * o.tz + (c.z - o.z) * o.tx, along = -Math.sin(c.heading) * o.tx - Math.cos(c.heading) * o.tz; if (right * Math.sign(along) < 0.6) wrong.push(`${n.road.def.id} ${n.s.toFixed(0)}`); } }
    }
  }
  const mean = (dist / 240 / want) * 3.6;
  console.log(`${_}: ${t.cars.length} cars, mean ${mean.toFixed(0)} km/h, longest stop ${worst.toFixed(0)} s, ${crash.size} contacts, ${red.length} red, ${wrong.length} wrong side`);
  expect([...crash]).toEqual([]);
  expect(red).toEqual([]);
  expect(wrong).toEqual([]);
  expect(mean).toBeGreaterThan(12);
  expect(worst).toBeLessThan(100);
});
