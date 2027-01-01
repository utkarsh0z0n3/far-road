// node stats.mjs : drives every car on a flat road and writes what it can really do to drive/js/stats.js
import { writeFileSync } from 'fs'; import { Car, CARS, CAR_IDS } from './drive/js/physics.js';
class Flat { road(x) { return { x, z: 0, s: x, th: 0, k: 0, h: 0, bank: 0, cos: 1, e: 0 }; } ground() { return { h: 0, kind: 'road', d: 0 }; } isTunnel() { return false; } railAt() { return false; } }
const dt = 1 / 120, go = { throttle: 1, brake: 0, steer: 0, hand: 0 }, out = {};
for (const id of CAR_IDS) {
  const s = CARS[id]; let c = new Car(id, new Flat), t = 0, t100 = 0, kw = 0, v0 = 0, win = []; while (t < 120) { c.step(dt, go); t += dt; if (!t100 && c.kmh >= 100) t100 = t; win.push(c.vx); if (win.length > 24) { const a = (c.vx - win.shift()) / (24 * dt), v = c.vx - a * 12 * dt; kw = Math.max(kw, (s.mass * a + 0.6 * s.cda * v * v + s.mass * 9.81 * 0.013) * v / 880); } } const top = c.kmh;
  c = new Car(id, new Flat); while (c.kmh < 100) c.step(dt, go); const x0 = c.x; while (c.vx > 0.3) c.step(dt, { throttle: 0, brake: 1, steer: 0, hand: 0 }); const stop = c.x - x0;
  let g = 0; for (const kv of [60, 90]) { c = new Car(id, new Flat); while (c.kmh < kv) c.step(dt, go); let sum = 0, n = 0; for (let i = 0; i < 360; i++) { c.step(dt, { throttle: 0.45, brake: 0, steer: 1, hand: 0 }); if (i > 120) { sum += Math.abs(c.ay) / 9.81; n++; } } g = Math.max(g, sum / n); }
  const f = s.split || 0; out[id] = { hp: Math.round(kw * 1.341 / 5) * 5, top: Math.round(top), t100: +t100.toFixed(1), stop: Math.round(stop), g: +g.toFixed(2), kg: s.mass, gears: s.ev ? s.gears.length : s.gears.length, drive: f === 0 ? 'Rear-wheel drive' : f >= 0.5 ? 'All-wheel drive' : 'All-wheel drive, mostly rear' };
}
writeFileSync('./drive/js/stats.js', '// Written by stats.mjs: what each car really does in the game.\nexport const STATS = ' + JSON.stringify(out) + ';\n'); for (const [k, v] of Object.entries(out)) console.log(k.padEnd(9), Object.values(v).join('  '));
