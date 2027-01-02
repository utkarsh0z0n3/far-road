// Race and Time run: the track, the other drivers and the clock. Nothing is drawn here, so it can be tested on its own.
// A track is a stretch of the endless road, described every 4 metres. x is the world's own measure along the journey, d the distance from the middle of the road.
import { CARS, CAR_IDS } from './physics.js';
import { BIOME_IDS, BIOME_LEN, clamp, lerp, smooth } from './world.js';
const G = 9.81, STEP = 4;

/** corner: sideways pull a driver dares to use, in m/s2 per unit of grip. power: share of the engine used. catch and wait: how far the others close up on, or wait for, the player. slack: spare time on a time run. */
export const LEVELS = {
  easy: { name: 'Easy', corner: 4, brake: 0.5, power: 0.84, slack: 1.3, catch: 0.02, wait: 0.14 },
  normal: { name: 'Normal', corner: 5.3, brake: 0.6, power: 0.92, slack: 1.15, catch: 0.045, wait: 0.09 },
  hard: { name: 'Hard', corner: 7.3, brake: 0.76, power: 1, slack: 1.02, catch: 0.05, wait: 0.015 },
};
const NAMES = ['Arjun', 'Meera', 'Kabir', 'Zoya', 'Rohan', 'Ananya', 'Mateo', 'Yuki', 'Lena', 'Omar', 'Sofia', 'Dev', 'Tara', 'Felix', 'Nia', 'Ravi', 'Ishaan', 'Clara'];
const PLACE = ['Amber', 'Silver', 'Old', 'High', 'Quiet', 'Stone', 'Willow', 'Falcon', 'North', 'Winter', 'Copper', 'Lantern', 'Saffron', 'Cedar', 'Morning', 'Raven'];
const KIND = { mountain: ['Pass', 'Ridge', 'Lake'], forest: ['Wood', 'Hollow', 'Lodge'], meadow: ['Fields', 'Farm', 'Bridge'], desert: ['Wells', 'Dunes', 'Oasis'], canyon: ['Mesa', 'Gorge', 'Point'], autumn: ['Grove', 'Mill', 'Hill'], coast: ['Bay', 'Harbour', 'Cliffs'], snow: ['Summit', 'Lodge', 'Peak'], city: ['City', 'Square', 'Central'], village: ['Village', 'Green', 'Market'], plains: ['Junction', 'Station', 'Silo'], ocean: ['Pier', 'Lighthouse', 'Island'], highway: ['Crossing', 'Gate', 'Exit'] };
const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r() * list.length))];

/** Everything left to chance: where, when and in what weather. */
export function deal(kind, r = Math.random) {
  const sky = r(), biome = r() < 0.22 ? 'journey' : pick(BIOME_IDS, r);
  return { kind, biome, seed: 1 + Math.floor(r() * 9999998), hour: Math.round(r() * 240) / 10 % 24, weather: sky < 0.3 ? 'clear' : sky < 0.5 ? 'cloudy' : sky < 0.6 ? 'fog' : sky < 0.72 ? 'drizzle' : sky < 0.88 ? 'rain' : 'storm', len: 4000, at: r(), name: pick(PLACE, r), end: r(), mix: r() };
}

export class Track {
  /** p: what deal() gave. The start is a calm stretch and the end stands on open ground, never in a tunnel or on a bridge. */
  constructor(world, p, left = false) {
    this.world = world; this.side = left ? -1 : 1; let x = p.biome === 'journey' ? (Math.floor(p.at * 3) + 0.5) * BIOME_LEN - p.len * 0.42 : 320 + p.at * 2600;
    const calm = a => !world.featureNear(a + 90, 190) && [0, 30, 60, 90, 120, 160].every(q => Math.abs(world.road(a + q).k) < 0.0045); for (let i = 0; i < 160 && !calm(x); i++) x += 25;
    x = Math.round(x / STEP) * STEP; this.x0 = x; const r0 = world.road(x), X = [], S = [], K = [], E = [], H = [], T = []; let end = 0, more = 0;
    for (let i = 0; more < 1000 / STEP; i++) { const q = x + i * STEP, r = world.road(q), s = r.s - r0.s; X.push(q); S.push(s); K.push(r.k); E.push(r.e); H.push(r.h); T.push(r.cos); if (!end && s >= p.len && !world.featureNear(q, 60)) end = i; if (end) more++; }
    this.S = S; this.E = E; this.cos = T; this.n = X.length; this.end = end; this.len = S[end]; this.x1 = X[end];
    this.K = K.map((_, i) => { let a = 0, w = 0; for (let j = -3; j <= 3; j++) if (K[i + j] !== undefined) { const u = 4 - Math.abs(j); a += K[i + j] * u; w += u; } return a / w; });
    this.up = H.map((h, i) => (H[Math.min(i + 2, H.length - 1)] - H[Math.max(i - 2, 0)]) / (STEP * 4)); const [a, b, k] = world.biomeAt(this.x1); this.place = p.name + ' ' + KIND[k > 0.5 ? b : a][Math.floor(p.end * 3) % 3];
  }
  i(x) { return clamp((x - this.x0) / STEP, 0, this.n - 1.001); }
  get(list, x) { const f = this.i(x), i = Math.floor(f); return lerp(list[i], list[i + 1], f - i); }
  /** Metres covered since the start line. */
  gone(x) { return x < this.x0 ? (x - this.x0) * this.cos[0] ** -1 : this.get(this.S, x); }
  /** The part of the road a car may use: all of a country road, one side of a divided one. */
  room(x) { const e = this.get(this.E, x), a = lerp(-2.75, 1.65, smooth(1.2, 3.6, e)), b = 2.75 + e; return this.side > 0 ? [a, b] : [-b, -a]; }
}

/** How hard each car can pull at every speed, worked out from its own engine, gears and tyres. */
const pulls = {};
function pull(id, wet) {
  const key = id + (wet > 0.5 ? 'w' : ''); if (pulls[key]) return pulls[key]; const s = CARS[id], mu = s.mu * (wet > 0.5 ? 0.74 : 1), w = s.mass * G, A = new Float32Array(141);
  for (let v = 0; v <= 140; v++) { let F = 0; for (const g of s.gears) { const q = g * s.final, n = Math.max(v / s.r * 9.549 * q, s.idle + 900 * (1 - Math.min(1, v / 6))) / s.red; if (n > 1) continue; F = Math.max(F, s.torque * (s.ev ? Math.min(1, 0.4 / Math.max(n, 0.01)) : 0.62 + 1.25 * n - 0.98 * n * n) * q * 0.88 / s.r); } const f = Math.min(F * s.split, mu * s.front * w * 0.9) + Math.min(F * (1 - s.split), mu * 1.06 * (1.06 - s.front) * w * 0.9); A[v] = (f * 0.94 - 0.6 * s.cda * v * v - 0.012 * w) / s.mass; }
  return pulls[key] = A;
}

export class Driver {
  constructor(track, id, level, wet = 0, o = {}) {
    Object.assign(this, { track, id, s: CARS[id], level, name: '', x: track.x0, d: 0, v: 0, vd: 0, tank: 1, boosting: 0, done: 0, ease: 1, phase: 0, skill: 1, bias: 0, a: 0, top: 0 }, o); this.A = pull(id, wet); const s = this.s, grip = s.mu * lerp(1, 0.74, wet), n = track.n, V = this.V = new Float32Array(n);
    for (let i = 0; i < n; i++) V[i] = Math.min(120, Math.sqrt(level.corner * this.skill * grip / Math.max(Math.abs(track.K[i]), 1e-4))); this.stop = level.brake * Math.min(1, s.brake) * grip * G; for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + 2 * this.stop * (track.S[i + 1] - track.S[i])));
  }
  get gone() { return this.track.gone(this.x); }
  /** others: everyone to keep clear of, each with x, d and v. */
  step(dt, others, t) {
    const T = this.track, L = this.level, pace = this.ease * (1 + 0.018 * Math.sin(t * 0.21 + this.phase) + 0.012 * Math.sin(t * 0.67 + this.phase * 2)); let go = T.get(this.V, this.x + this.v * 0.12) * pace; const [lo, hi] = T.room(this.x + this.v * 0.5), mid = (lo + hi) / 2, half = (hi - lo) / 2;
    if (this.done) go = Math.min(go, Math.max(14, 30 - (t - this.done) * 2)); let want = mid + clamp(T.get(T.K, this.x + this.v * 0.9) * 230, -0.85, 0.85) * half + this.bias * half * 0.3, near = 1e9;
    for (const o of others) {
      if (o === this) continue; const gap = o.x - this.x, long = (this.s.wb + (o.s ? o.s.wb : 2.6)) / 2 + 1.9; if (gap < -long - 1 || gap > 14 + Math.max(0, this.v - o.v) * 2.1) continue;
      const wide = this.s.half + (o.s ? o.s.half : 0.95) + 0.4; if (Math.abs(gap) < long) { const sg = Math.sign(this.d - o.d) || 1; if ((want - o.d) * sg < wide) want = o.d + sg * wide; if (Math.abs(this.d - o.d) < wide - 0.35 && gap > 0) go = Math.min(go, o.v - 2.5); continue; }
      if (gap <= 0 || gap > near) continue; near = gap; const a = o.d - wide - lo, b = hi - o.d - wide;      // the room to pass on either side
      if (o.v < go + 1 || gap < long + 3) { if (Math.abs(want - o.d) < wide) { const left = a > -0.25, right = b > -0.25; want = left && (!right || Math.abs(this.d - o.d + wide) < Math.abs(this.d - o.d - wide)) ? o.d - wide : right ? o.d + wide : want; } if (Math.abs(this.d - o.d) < wide - 0.25) go = Math.min(go, o.v + (gap - long - 1.6) * 0.75); }
    }
    want = clamp(want, lo, hi); const swift = Math.min(2.7, 0.16 * this.v), aim = clamp((want - this.d) * 1.25, -swift, swift); this.vd += clamp(aim - this.vd, -6 * dt, 6 * dt); this.d += this.vd * dt; { const [a, b] = T.room(this.x); if (this.d < a - 0.3) { this.d = a - 0.3; this.vd = Math.max(0, this.vd); } if (this.d > b + 0.3) { this.d = b + 0.3; this.vd = Math.min(0, this.vd); } }
    const push = !this.done && this.tank > (this.boosting > 0.3 ? 0.03 : 0.85) && go - this.v > 7 && this.v > 12 && L.power > 0.9; this.boosting += clamp((push ? 1 : 0) - this.boosting, -dt * 4, dt * 5); this.tank = clamp(this.tank + (push ? -dt / 4.5 : dt / 9), 0, 1);
    const i = Math.min(139, this.v), j = Math.floor(i), can = lerp(this.A[j], this.A[j + 1], i - j) * L.power * Math.min(1.04, pace) - G * T.get(T.up, this.x) + this.boosting * 4.6, was = this.v; this.v = Math.max(0, this.v + clamp((go - this.v) * 3, -this.stop * 1.15, can) * dt); this.a = lerp(this.a, (this.v - was) / dt, Math.min(1, dt * 8)); this.top = Math.max(this.top, this.v);
    this.x += this.v * T.get(T.cos, this.x) / (1 - clamp(T.get(T.K, this.x) * this.d, -0.3, 0.3)) * dt; this.x = Math.min(this.x, T.x0 + (T.n - 3) * STEP);
  }
  /** Time this driver would need alone, from a standing start. */
  solo(log) { const x = this.x, v = this.v; this.x = this.track.x0; this.v = 0; this.tank = 1; let t = 0; const dt = 0.05, goal = this.track.len; for (; t < 900; t += dt) { this.step(dt, [], t); const g = this.gone; if (log) log.push(g); if (g >= goal) break; } Object.assign(this, { x, v, vd: 0, a: 0, d: 0, tank: 1, boosting: 0, top: 0 }); return t; }
  /** Time still needed from here, roughly. */
  left() { let v = Math.max(this.v, 3), t = 0; const T = this.track; for (let i = Math.floor(T.i(this.x)); i < T.end; i++) { const ds = T.S[i + 1] - T.S[i], a = this.A[Math.min(139, Math.floor(v))] * this.level.power; v = Math.min(this.V[i], Math.sqrt(v * v + 2 * Math.max(a, 0) * ds)); t += ds / Math.max(v, 3); } return t; }
}

/** A track long enough to last a good while in this car: about two minutes for a race, three for a time run. */
export function layOut(world, p, id, wet, left) { if (p.set) return new Track(world, p, left); p.set = true; const first = new Track(world, { ...p, len: 3600 }, left), pace = first.len / new Driver(first, id, LEVELS.normal, wet).solo(); p.len = Math.round(clamp(pace * (p.kind === 'race' ? lerp(95, 145, p.mix) : lerp(130, 200, p.mix)), 2400, 11000) / 100) * 100; return new Track(world, p, left); }

/** Cars that would finish close to the player's own on this very track, so every car makes for a good race. */
export function match(track, id, wet, kinds, count, r = Math.random) {
  const ref = LEVELS.normal, big = CARS[id].type === 'monster', time = k => new Driver(track, k, ref, wet).solo(), mine = time(id), list = CAR_IDS.filter(k => k !== id && (CARS[k].type === 'monster') === big).map(k => [k, Math.abs(time(k) - mine)]).sort((a, b) => a[1] - b[1]).slice(0, 7).map(v => v[0]);
  const few = []; while (few.length < kinds && list.length) few.push(list.splice(Math.floor(r() * list.length), 1)[0]); return Array.from({ length: count }, (_, i) => few[i % few.length]);
}

/** One race or time run from the grid to the result. */
export class Contest {
  /** o: kind, level, id, wet, ids (the cars of the others) */
  constructor(track, o, r = Math.random) {
    this.track = track; this.kind = o.kind; this.level = LEVELS[o.level] || LEVELS.normal; this.t = -3.99; this.over = false; this.won = false; this.top = 0; this.me = { x: track.x0, d: 0, v: 0, s: CARS[o.id], me: true, name: 'You', done: 0 }; this.rivals = [];
    const names = [...NAMES].sort(() => r() - 0.5), n = (o.ids || []).length; this.grid = i => { const [lo, hi] = track.room(track.x0), row = Math.floor(i / 2), m = (lo + hi) / 2; return { x: track.x0 - 5 - i * 5.5, d: m + (i % 2 ? 1 : -1) * Math.min(1.6, (hi - lo) * 0.27) * track.side, row }; };
    if (o.kind === 'race') { // the quickest stand at the front, the player near the back
      const mine = Math.max(0, n - 1); for (let i = 0, slot = 0; i < n; i++, slot++) { if (slot === mine) slot++; const k = n > 1 ? i / (n - 1) : 0.5, g = this.grid(slot); this.rivals.push(new Driver(track, o.ids[i], this.level, o.wet, { name: names[i], skill: 1.05 - 0.13 * k + (r() - 0.5) * 0.03, phase: r() * 6, bias: r() * 2 - 1, x: g.x, d: g.d, k })); } this.slot = this.grid(mine);
    } else { const log = [], [lo, hi] = track.room(track.x0), t = new Driver(track, o.id, LEVELS.normal, o.wet).solo(log); this.limit = Math.ceil(t * this.level.slack + 3); this.log = log; this.share = t / this.limit; this.slot = { x: track.x0 - 5, d: clamp(1.9 * track.side, lo, hi) }; }
    this.all = [this.me, ...this.rivals];
  }
  get hold() { return this.t < 0; }
  /** Where a driver who will just arrive in time would be now: a marker to chase. */
  get pace() { const i = Math.max(0, this.t) * this.share / 0.05, L = this.log; return i >= L.length - 1 ? this.track.len : lerp(L[Math.floor(i)], L[Math.floor(i) + 1], i % 1); }
  get left() { return this.limit - Math.max(0, this.t); }
  /** x, d, v: the player's car. Gives back what just happened: 'count', 'go', 'end' or nothing. */
  step(dt, x, d, v, cars = []) {
    const was = this.t, me = this.me, T = this.track, L = this.level; this.t += dt; me.x = x; me.d = d; me.v = v; me.gone = T.gone(x); let news = ''; if (was < 0) { if (this.t >= 0) news = 'go'; else return Math.floor(-was) !== Math.floor(-this.t) ? 'count' : ''; }
    if (!this.over) this.top = Math.max(this.top, v); const around = cars.length ? [...this.all, ...cars] : this.all;
    for (const c of this.rivals) { const ahead = c.gone - me.gone; c.ease = this.over ? 1 : 1 - L.wait * smooth(30, 260, ahead) + L.catch * smooth(40, 260, -ahead); const h = dt / Math.ceil(dt / 0.02); for (let q = 0; q < dt - 1e-9; q += h) c.step(h, around, this.t); if (!c.done && c.gone >= T.len) c.done = this.t - Math.max(0, c.gone - T.len) / Math.max(c.v, 5); }
    if (!this.over) { if (me.gone >= T.len) { me.done = this.t - Math.max(0, me.gone - T.len) / Math.max(v, 5); this.over = true; this.place = 1 + this.rivals.filter(c => c.done && c.done < me.done).length; this.won = this.kind === 'race' ? this.place === 1 : me.done <= this.limit; news = 'end'; } else if (this.kind === 'run' && this.t >= this.limit) { this.over = true; this.won = false; this.short = T.len - me.gone; news = 'end'; } } return news;
  }
  /** Everyone, first to last. */
  order() { const g = c => (c.done ? 1e7 - c.done : c.me ? c.gone || 0 : c.gone); return [...this.all].sort((a, b) => g(b) - g(a)); }
  /** The result list. Those still on the road are given the time they are heading for. */
  table() { const last = this.me.done || this.t; return this.all.map(c => ({ name: c.name, me: !!c.me, car: c.s, id: c.id, time: c.done || (c.me ? Infinity : Math.max(last + 0.1, this.t + c.left())) })).sort((a, b) => a.time - b.time); }
}
/** Engine speed for the sound of a car that is only moved along, not simulated. */
export function revs(s, v) { let g = s.gears.length - 1; for (let i = 0; i < s.gears.length; i++) if (v / s.r * 9.549 * s.gears[i] * s.final < s.red * 0.95) { g = i; break; } return Math.max(s.idle, Math.min(s.red, v / s.r * 9.549 * s.gears[g] * s.final)); }
