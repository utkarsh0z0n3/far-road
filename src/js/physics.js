// Vehicle physics: four sprung wheels, tyre grip with load transfer, engine and automatic gearbox.
// World axes: x forward along the journey, z right, h up. Yaw 0 looks along +x, positive yaw turns right.
import { clamp, lerp, smooth } from './world.js';
import { FLEET } from './fleet.js';

const G = 9.81;

// What each kind of car drives like. Sizes come from the Blender model.
const KIND = {
  road: { label: 'Road', mass: 1480, cg: 0.5, half: 0.93, torque: 330, idle: 800, red: 6600, gears: [3.6, 2.12, 1.45, 1.1, 0.87, 0.7], final: 3.55, up: 0.62, cda: 0.66, down: 0.15, mu: 1.02, brake: 0.98, steer: 0.6, freq: 1.45, damp: 0.42, travel: 0.17, land: 0.5, drag: 1, split: 0, cyl: 4 },
  hatch: { label: 'Hot hatch', mass: 1240, cg: 0.5, half: 0.92, torque: 300, idle: 850, red: 7000, gears: [3.5, 2.1, 1.5, 1.14, 0.92, 0.76], final: 3.6, up: 0.64, cda: 0.7, down: 0.2, mu: 1.08, brake: 1.02, steer: 0.62, freq: 1.65, damp: 0.44, travel: 0.15, land: 0.52, drag: 1.1, split: 0.5, cyl: 4 },
  suv: { label: 'SUV', mass: 2150, cg: 0.62, half: 0.97, torque: 560, idle: 700, red: 6000, gears: [3.9, 2.4, 1.6, 1.18, 0.9, 0.72], final: 3.5, up: 0.6, cda: 0.95, down: 0.1, mu: 0.98, brake: 0.95, steer: 0.58, freq: 1.5, damp: 0.44, travel: 0.22, land: 0.66, drag: 0.8, split: 0.5, cyl: 8 },
  muscle: { label: 'Muscle', mass: 1720, cg: 0.5, half: 0.97, torque: 620, idle: 750, red: 6400, gears: [3.0, 1.95, 1.4, 1.06, 0.84, 0.68], final: 3.4, up: 0.64, cda: 0.78, down: 0.2, mu: 1.02, brake: 0.98, steer: 0.6, freq: 1.4, damp: 0.4, travel: 0.16, land: 0.46, drag: 1.2, split: 0, cyl: 8 },
  classic: { label: 'Classic', mass: 1080, cg: 0.5, half: 0.82, torque: 230, idle: 800, red: 6600, gears: [3.3, 2.05, 1.42, 1.06, 0.85], final: 3.7, up: 0.64, cda: 0.62, down: 0, mu: 0.92, brake: 0.86, steer: 0.6, freq: 1.25, damp: 0.36, travel: 0.17, land: 0.52, drag: 1, split: 0, cyl: 6 },
  super: { label: 'Supercar', mass: 1390, cg: 0.42, half: 0.98, torque: 640, idle: 950, red: 8400, gears: [3.1, 2.2, 1.65, 1.3, 1.05, 0.86, 0.72], final: 3.5, up: 0.68, cda: 0.68, down: 0.9, mu: 1.25, brake: 1.2, steer: 0.55, freq: 1.95, damp: 0.5, travel: 0.11, land: 0.36, drag: 1.3, split: 0.3, cyl: 8 },
  hyper: { label: 'Hypercar', mass: 1520, cg: 0.39, half: 1.0, torque: 1180, idle: 950, red: 8800, gears: [2.9, 2.05, 1.55, 1.22, 0.98, 0.8, 0.66], final: 3.1, up: 0.7, cda: 0.66, down: 1.9, mu: 1.36, brake: 1.3, steer: 0.52, freq: 2.15, damp: 0.52, travel: 0.1, land: 0.34, drag: 1.4, split: 0.4, cyl: 12 },
  track: { label: 'Track', mass: 1080, cg: 0.36, half: 1.0, torque: 720, idle: 1200, red: 9000, gears: [2.9, 2.1, 1.62, 1.3, 1.06, 0.9], final: 3.5, up: 0.74, cda: 0.9, down: 3.2, mu: 1.5, brake: 1.5, steer: 0.5, freq: 2.4, damp: 0.55, travel: 0.09, land: 0.3, drag: 1.6, split: 0, cyl: 8 },
  offroad: { label: 'Off-road', mass: 2050, cg: 0.78, half: 1.0, torque: 520, idle: 700, red: 5000, gears: [4.2, 2.5, 1.65, 1.2, 0.92, 0.74], final: 3.7, up: 0.6, cda: 1.1, down: 0, mu: 0.92, brake: 0.9, steer: 0.62, freq: 1.3, damp: 0.38, travel: 0.32, land: 0.82, drag: 0.35, split: 0.5, cyl: 6 },
  monster: { label: 'Monster truck', mass: 4300, cg: 1.35, half: 1.55, torque: 1350, idle: 650, red: 5200, gears: [3.4, 2.1, 1.4, 1.0], final: 7.6, up: 0.62, cda: 5.5, down: 0, mu: 0.88, brake: 0.8, steer: 0.55, freq: 1.0, damp: 0.34, travel: 0.6, land: 0.9, drag: 0.2, split: 0.5, cyl: 8 },
};
const EV = { ev: true, cyl: 2, idle: 0, red: 15000, gears: [4.2, 2.3], final: 2.6, up: 0.8 };
// How each car differs from its family.
const OWN = {
  road2: { mass: 1690, torque: 430, cyl: 6, split: 0.4 }, road3: { mass: 1740, torque: 520, cyl: 8, split: 0.5 }, road4: { ...EV, mass: 1980, torque: 520, split: 0.5, cda: 0.52 }, road5: { mass: 1420, torque: 480, red: 7600, cyl: 6, mu: 1.14, brake: 1.12, freq: 1.75, travel: 0.13 },
  hatch2: { cyl: 5, mass: 1190, torque: 460, travel: 0.22, land: 0.72, drag: 0.7, mu: 1.12 }, hatch3: { ...EV, mass: 980, torque: 170, red: 12000, cda: 0.6, mu: 0.98 }, hatch4: { mass: 1390, torque: 390 }, hatch5: { mass: 940, torque: 210, red: 7400, mu: 1.0, freq: 1.4 },
  suv2: { mass: 2080, torque: 640, mu: 1.04 }, suv3: { ...EV, mass: 2380, torque: 700, cda: 1.05, final: 3.4 }, suv4: { mass: 1520, torque: 320, cyl: 4 }, suv5: { mass: 2720, torque: 900, cyl: 12, freq: 1.15, mu: 0.95 },
  muscle2: { mass: 1640, torque: 660, mu: 1.14, down: 0.6, freq: 1.8, brake: 1.12 }, muscle3: { mass: 1480, torque: 480, mu: 0.9, freq: 1.15, brake: 0.84 }, muscle4: { mass: 1780, torque: 560, land: 0.56 }, muscle5: { mass: 1700, torque: 880, mu: 1.1, down: 0.5 },
  classic2: { mass: 1220, torque: 340, cyl: 6 }, classic3: { mass: 720, torque: 95, cyl: 2, red: 5600 }, classic4: { mass: 860, torque: 330, cyl: 8, red: 7800, mu: 1.02, freq: 1.7, cg: 0.42 }, classic5: { mass: 1750, torque: 380, cyl: 8, red: 4800, freq: 1.05, mu: 0.84 },
  super2: { mass: 1560, torque: 720, cyl: 12, red: 8700, split: 0.35 }, super3: { mass: 1560, torque: 710, cyl: 12, red: 8900, mu: 1.18, freq: 1.75, split: 0 }, super4: { mass: 1390, torque: 560, cyl: 6, red: 9000, mu: 1.32, down: 1.8, brake: 1.3, split: 0 }, super5: { ...EV, mass: 1780, torque: 900, cda: 0.56, split: 0.5 },
  hyper2: { mass: 1290, torque: 1050, cyl: 12, red: 9000, split: 0 }, hyper3: { mass: 1390, torque: 1260, cda: 0.5, down: 1.6, cyl: 8, split: 0.2, final: 2.9 }, hyper4: { mass: 1250, torque: 780, cyl: 12, red: 9200, down: 3, mu: 1.44, cda: 0.85, split: 0 }, hyper5: { ...EV, mass: 2050, torque: 1700, cda: 0.52, split: 0.5 },
  track2: { cyl: 10, mass: 1240, torque: 820, down: 2.6 }, track3: { mass: 1280, torque: 480, cyl: 6, down: 1.4, mu: 1.36, red: 8000 }, track4: { mass: 1260, torque: 660, down: 2.2, mu: 1.42 }, track5: { mass: 900, torque: 560, cda: 0.6, down: 2.8, cyl: 6 },
  offroad2: { mass: 2180, torque: 560 }, offroad3: { mass: 1720, torque: 640, red: 6600, cyl: 6, freq: 1.45, travel: 0.36, cg: 0.66, mu: 1.0 }, offroad4: { mass: 1120, torque: 200, cyl: 4 }, offroad5: { mass: 2620, torque: 640 },
  monster2: { torque: 1600 }, monster3: { mass: 3300, torque: 1200 }, monster4: { mass: 4700, torque: 1500 }, monster5: { mass: 4500, torque: 1450 },
};
export const CARS = {}; for (const [id, f] of Object.entries(FLEET)) CARS[id] = { ...KIND[f.type], ...OWN[id], ...f };
export const CAR_IDS = Object.keys(CARS);

// Front-left, front-right, rear-left, rear-right
const SX = [1, 1, -1, -1], SZ = [-1, 1, -1, 1];

export class Car {
  constructor(id, world) { this.world = world; this.set(id); this.placeOnRoad(0); }

  set(id) {
    this.id = id; const s = this.s = CARS[id];
    this.a = s.wb * (1 - s.front); this.b = s.wb * s.front;           // axle distances from the centre of mass
    this.Iz = s.mass * this.a * this.b * 1.05;
    this.Ip = s.mass * this.a * this.b * 1.0; this.Ir = s.mass * s.track * s.track * 0.21;
    const w = Math.PI * 2 * s.freq;
    this.kF = s.mass * (this.b / s.wb) / 2 * w * w; this.kR = s.mass * (this.a / s.wb) / 2 * w * w;
    this.cF = 2 * s.damp * this.kF / w; this.cR = 2 * s.damp * this.kR / w;
    this.sag = G / (w * w);
    this.arb = this.kF * 0.55;
  }

  /** lane: metres from the middle of an ordinary road; on a wide one the lane moves out with it, unless exact. */
  placeOnRoad(x, lane = 1.9, exact = false) {
    const r = this.world.road(x); if (!exact) lane += Math.sign(lane) * (r.e || 0);
    this.x = x - Math.sin(r.th) * lane; this.z = r.z + Math.cos(r.th) * lane;
    const g = this.world.ground(this.x, this.z);
    Object.assign(this, { yaw: r.th, h: g.h + this.s.cg, vx: 0, vy: 0, vh: 0, w: 0, pitch: 0, roll: 0, wp: 0, wr: 0,
      gear: 1, rpm: this.s.idle, shift: 0, throttle: 0, brake: 0, steer: 0, steerIn: 0, ax: 0, ay: 0, ah: 0, hit: 0, slip: 0,
      kind: 'road', air: 0, wet: this.wet || 0, reverse: false, comp: [0, 0, 0, 0], load: [0, 0, 0, 0], spin: [0, 0, 0, 0], d: lane, lock: 0, tank: 1, boosting: 0, hand: 0 });
    // Match the slope so the car does not drop or bounce when it appears.
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw), gf = this.groundAt(2 * c, 2 * n), gb = this.groundAt(-2 * c, -2 * n);
    this.pitch = Math.atan((gf - gb) / 4);
    this.cmp = null;
  }
  groundAt(dx, dz) { return this.world.ground(this.x + dx, this.z + dz).h; }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get kmh() { return this.vx * 3.6; }

  /** input: throttle 0..1, brake 0..1, steer -1..1, hand 0/1 */
  step(dt, input) {
    const s = this.s, v = Math.abs(this.vx), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);

    // ---- driver inputs, smoothed so keyboard taps feel like pedals and hands
    this.throttle += clamp(input.throttle - this.throttle, -dt * 4, dt * 1.7);
    this.brake += clamp(input.brake - this.brake, -dt * 6, dt * 2.8);
    const back = input.steer * this.steerIn <= 0 || Math.abs(input.steer) < Math.abs(this.steerIn);
    const rate = back ? 3.2 : lerp(2.2, 1.15, clamp(v / 45, 0, 1));
    this.steerIn += clamp(input.steer - this.steerIn, -dt * rate, dt * rate);
    const grip = s.mu * lerp(1, 0.74, this.wet);
    // Full lock asks for about as much cornering as the tyres can give at this speed.
    const maxA = Math.min(s.steer, Math.atan(s.wb * grip * G * 0.92 / Math.max(v * v, 1)) + 0.035);
    this.steer = this.steerIn * maxA;

    // ---- suspension
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cr = Math.cos(this.roll), sr = Math.sin(this.roll);
    const comp = [0, 0, 0, 0], F = [0, 0, 0, 0], gh = [0, 0, 0, 0]; let touching = 0, onLand = 0, water = 0;
    for (let i = 0; i < 4; i++) {
      const lx = SX[i] > 0 ? this.a : -this.b, lz = SZ[i] * s.track / 2;
      const wx = this.x + cy * lx * cp - sy * lz, wz = this.z + sy * lx * cp + cy * lz;
      const g = this.world.ground(wx, wz); gh[i] = g.h;
      const mount = this.h + lx * sp - lz * sr * cp - s.cg + s.r;       // wheel centre height with springs at rest
      comp[i] = clamp(g.h + s.r - mount, -s.travel, s.travel * 1.6);
      if (g.kind === 'land') onLand++; if (g.kind === 'water') water++;

    }
    const mid = this.world.ground(this.x, this.z); this.d = mid.d; this.kind = mid.kind;
    const prev = this.cmp || comp; let Fz = 0, Tp = 0, Tr = 0;
    for (let i = 0; i < 4; i++) {
      const f = i < 2, k = f ? this.kF : this.kR, c = f ? this.cF : this.cR;
      const rate2 = clamp((comp[i] - prev[i]) / dt, -4, 4);
      const j = i ^ 1, off = comp[i] <= -this.sag || comp[i] <= -s.travel;
      let n = off ? 0 : k * (comp[i] + this.sag) + c * rate2 + this.arb * (comp[i] - comp[j]);
      if (comp[i] > s.travel) n += k * 6 * (comp[i] - s.travel);          // bump stop
      n = clamp(n, 0, s.mass * G * 2.2); F[i] = n; if (n > 0) touching++;
      const lx = f ? this.a : -this.b, lz = SZ[i] * s.track / 2;
      Fz += n; Tp += n * lx; Tr += -n * lz;
    }
    this.cmp = comp; this.comp = comp; this.load = F;
    this.air = touching ? 0 : this.air + dt;
    const landShare = onLand / 4, waterShare = water / 4;

    // ---- slope of the ground under the car
    const slopeF = touching ? clamp(((gh[0] + gh[1]) - (gh[2] + gh[3])) / 2 / s.wb, -1.2, 1.2) : 0;
    const slopeR = touching ? clamp(((gh[1] + gh[3]) - (gh[0] + gh[2])) / 2 / s.track, -1.2, 1.2) : 0;

    // ---- engine and gearbox
    const ratio = s.gears[this.gear - 1] * s.final;
    const wantBack = this.vx < 0.6 && this.brake > 0.15 && this.throttle < 0.05;
    if (wantBack) this.reverse = true; else if (this.throttle > 0.05 || this.brake < 0.02) { if (this.vx > -0.6) this.reverse = false; }
    const pedal = this.reverse ? this.brake * 0.45 : this.throttle;
    let brake = this.reverse ? (this.throttle > 0.05 ? this.throttle : 0) : this.brake;
    const wheelRpm = v / s.r * 9.549 * (this.reverse ? s.gears[0] * s.final : ratio);
    const target = Math.max(s.idle + pedal * 900 * (1 - clamp(v / 6, 0, 1)), wheelRpm);
    this.rpm += (target - this.rpm) * Math.min(1, dt * (this.shift > 0 ? 9 : 16));
    this.shift = Math.max(0, this.shift - dt);
    if (!this.reverse && this.shift === 0) {
      const upAt = s.red * lerp(s.up * 0.72, 0.97, this.throttle * this.throttle), dnAt = s.red * lerp(0.24, 0.5, this.throttle * this.throttle);
      if (wheelRpm > upAt && this.gear < s.gears.length) { this.gear++; this.shift = 0.24; }
      else if (this.gear > 1 && wheelRpm < dnAt && wheelRpm * s.gears[this.gear - 2] / s.gears[this.gear - 1] < upAt * 0.9) { this.gear--; this.shift = 0.18; }
    }
    if (v < 1.5) this.gear = 1;
    const n = clamp(this.rpm / s.red, 0, 1.05), curve = n > 1.02 ? 0 : s.ev ? Math.min(1, 0.4 / Math.max(n, 0.01)) : 0.62 + 1.25 * n - 0.98 * n * n;      // electric motors give full torque at once, then steady power
    let drive = this.shift > 0 ? 0 : s.torque * curve * pedal * (this.reverse ? s.gears[0] * s.final : ratio) * 0.88 / s.r;
    if (this.reverse) drive = this.vx < -9 ? 0 : -drive;
    const engineBrake = pedal < 0.05 && v > 2 ? s.mass * 0.35 * Math.sign(this.vx) : 0;

    // ---- tyres
    const surf = grip * lerp(1, s.land, landShare) * lerp(1, 0.5, waterShare);
    const NF = F[0] + F[1], NR = F[2] + F[3];
    const vyF = this.vy + this.w * this.a, vyR = this.vy - this.w * this.b, vl = Math.max(v, 2.5), dir = this.vx < -0.3 ? -1 : 1;
    const alF = Math.atan2(vyF, vl) - this.steer * dir, alR = Math.atan2(vyR, vl);
    const curveY = al => Math.sin(1.45 * Math.atan(9.5 * al));
    let FxF = drive * s.split, FxR = drive * (1 - s.split);
    const stop = brake * s.brake * grip * s.mass * G * (v < 0.4 ? v / 0.4 : 1) * Math.sign(this.vx || 1);
    FxF -= stop * 0.62 + engineBrake * 0.3; FxR -= stop * 0.38 + engineBrake * 0.7;
    if (input.hand) FxR -= surf * NR * 0.8 * clamp(this.vx, -1, 1);
    const capF = surf * NF, capR = surf * 1.06 * NR;
    this.slip = Math.max(Math.abs(FxR) / Math.max(capR, 1), Math.abs(alR) * 6, Math.abs(alF) * 4) - 0.95;
    FxF = clamp(FxF, -capF * 0.94, capF * 0.94); FxR = clamp(FxR, -capR * 0.9, capR * 0.9);     // ABS and traction control
    const FyF = -curveY(alF) * Math.sqrt(Math.max(0, capF * capF - FxF * FxF * 0.8));
    const FyR = -curveY(alR) * Math.sqrt(Math.max(0, capR * capR - FxR * FxR * (input.hand ? 1.4 : 0.8)));

    // ---- body motion on the ground plane
    // Boost: an extra push for a few seconds, which then refills by itself
    const push = input.boost && this.tank > 0.02 && !this.reverse && this.brake < 0.1 && touching > 1 && landShare < 0.9; this.boosting += clamp((push ? 1 : 0) - this.boosting, -dt * 4, dt * 5); this.tank = clamp(this.tank + (push ? -dt / 4.5 : input.boost ? 0 : dt / 9), 0, 1); this.hand += clamp((input.hand ? 1 : 0) - this.hand, -dt * 8, dt * 8);
    const cs = Math.cos(this.steer), sn = Math.sin(this.steer);
    const air = 0.6 * s.cda * this.vx * v, roll = (0.012 + landShare * 0.045 * s.drag + waterShare * 0.5) * (NF + NR) * clamp(this.vx * 2, -1, 1);
    const fx = FxF * cs - FyF * sn + FxR - air - roll - s.mass * G * Math.sin(Math.atan(slopeF)) * (touching / 4) + this.boosting * s.mass * 4.6 * (touching / 4);
    const fy = FxF * sn + FyF * cs + FyR - s.mass * G * Math.sin(Math.atan(slopeR)) * (touching / 4);
    const ax = fx / s.mass, ay = fy / s.mass;
    let aw = (this.a * (FyF * cs + FxF * sn) - this.b * FyR) / this.Iz;
    // Mild stability control: only fights rotation beyond what the steering asks for.
    const ask = clamp(this.vx * Math.tan(this.steer) / s.wb, -surf * G / Math.max(v, 3), surf * G / Math.max(v, 3));
    if (touching) aw += (ask - this.w) * (input.hand ? 0.4 : 2.6);
    this.vx += (ax + this.w * this.vy) * dt; this.vy += (ay - this.w * this.vx) * dt; this.w += aw * dt;
    // At walking pace tyres roll rather than slide, so follow the steering geometry directly.
    const slow = touching ? 1 - smooth(1.5, 5, v) : 0;
    if (slow > 0) {
      const wk = this.vx * Math.tan(this.steer) / s.wb;
      this.w = lerp(this.w, wk, slow * Math.min(1, dt * 14)); this.vy = lerp(this.vy, wk * this.b, slow * Math.min(1, dt * 14));
      if (pedal < 0.02 && v < 0.35 && touching) { this.vx *= Math.max(0, 1 - dt * 12); if (v < 0.05) this.vx = 0; }
    }
    this.yaw += this.w * dt;
    const c2 = Math.cos(this.yaw), s2 = Math.sin(this.yaw);
    this.x += (this.vx * c2 - this.vy * s2) * dt; this.z += (this.vx * s2 + this.vy * c2) * dt;

    // ---- heave, pitch and roll
    const lift = s.down * 0.6 * v * v;
    const ah = (Fz - lift) / s.mass - G; this.vh += ah * dt; this.h += this.vh * dt;
    const grd = touching / 4;
    this.wp += ((Tp + (FxF + FxR) * s.cg * 0.72 * grd) / this.Ip - this.wp * 0.6) * dt;
    this.wr += ((Tr - (FyF + FyR) * s.cg * 0.72 * grd) / this.Ir - this.wr * 0.6) * dt;
    this.pitch = clamp(this.pitch + this.wp * dt, -1.1, 1.1); this.roll = clamp(this.roll + this.wr * dt, -1.0, 1.0);
    const floor = Math.max((gh[0] + gh[1] + gh[2] + gh[3]) / 4 + s.cg - s.travel * 1.25);
    if (this.h < floor) { this.h = floor; this.vh = Math.max(this.vh, 0); }

    const q = Math.min(1, dt * 9);
    this.ax = lerp(this.ax, ax, q); this.ay = lerp(this.ay, ay, q); this.ah = lerp(this.ah, ah, q);
    for (let i = 0; i < 4; i++) this.spin[i] = (this.spin[i] + (i > 1 && input.hand ? 0.1 : 1) * this.vx / s.r * dt) % (Math.PI * 2);
    this.hit = Math.max(0, this.hit - dt * 3);
    this.barriers(dt); if (this.obstacles) this.bump(this.obstacles);
  }

  /** Guardrails and tunnel walls: slide along them instead of stopping dead. */
  barriers(dt) {
    const w = this.world, s = this.s, r = w.road(this.x), d = (this.z - r.z) * r.cos, sg = d < 0 ? -1 : 1, ad = Math.abs(d);
    const e = r.e || 0; if (ad > 9 + e) return;
    const rel = this.yaw - r.th, reach = s.half * Math.abs(Math.cos(rel)) + s.wb * 0.72 * Math.abs(Math.sin(rel));
    let edge = 0;
    if (w.isTunnel(this.x)) edge = 5.45 + e; else if (w.railAt(this.x, sg) && this.h - s.cg < r.h + 1.1) edge = 5.0 + e;
    // The concrete divider between the two directions on wide roads
    if (e > 4.1 && ad - reach < 0.32 && this.h - s.cg < r.h + 0.7) { const push = Math.min(0.32 - ad + reach, 6 * dt + 0.02); this.x -= Math.sin(r.th) * sg * push; this.z += Math.cos(r.th) * sg * push; this.collide(-Math.sin(r.th) * sg, Math.cos(r.th) * sg, 0.12); this.w += clamp(-rel, -0.4, 0.4) * dt * 14; return; }
    if (!edge) return;
    const over = ad + reach - edge; if (over <= 0 || ad > edge + 0.4) return;
    const push = Math.min(over, 6 * dt + 0.02);
    this.x += Math.sin(r.th) * sg * push; this.z -= Math.cos(r.th) * sg * push;
    this.collide(Math.sin(r.th) * sg, -Math.cos(r.th) * sg, 0.12);
    this.w += clamp(-rel, -0.4, 0.4) * dt * 14;
  }
  /** Lose the speed going into a surface with normal (nx, nz), plus a little scrub along it. */
  collide(nx, nz, bounce) {
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw);
    let gx = this.vx * c - this.vy * n, gz = this.vx * n + this.vy * c; const into = gx * nx + gz * nz;
    if (into >= 0) return;
    gx -= into * (1 + bounce) * nx; gz -= into * (1 + bounce) * nz;
    const keep = 1 - Math.min(0.06, -into * 0.012); gx *= keep; gz *= keep;
    this.vx = gx * c + gz * n; this.vy = -gx * n + gz * c;
    this.hit = Math.max(this.hit, clamp(-into / 6, 0, 1));
  }
  bump(find) {
    const c = Math.cos(this.yaw), n = Math.sin(this.yaw), R = this.s.half * 0.95;
    for (const e of [1, 0, -1]) {
      const px = this.x + c * e * this.s.wb * 0.55, pz = this.z + n * e * this.s.wb * 0.55, o = find(px, pz, R + 1.2);
      if (!o) continue;
      const dx = px - o[0], dz = pz - o[1], q = Math.hypot(dx, dz) || 1, over = R + o[2] - q; if (over <= 0) continue;
      this.x += dx / q * over; this.z += dz / q * over; this.collide(dx / q, dz / q, 0.15); this.w += (c * dz - n * dx) / q * e * 0.05;
    }
  }
}

/** Simple driver used for autopilot and testing: aims at a point ahead and slows for corners. */
export function autopilot(car, lane = 1.9, cruise = 25) {
  const w = car.world, v = Math.max(car.vx, 0), look = 7 + v * 0.62, r = w.road(car.x + look * Math.cos(car.yaw));
  lane += Math.sign(lane) * (r.e || 0); const tx = r.x - Math.sin(r.th) * lane, tz = r.z + Math.cos(r.th) * lane;
  let e = Math.atan2(tz - car.z, tx - car.x) - car.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
  const s = car.s, want = Math.atan(2 * s.wb * Math.sin(e) / look);
  const grip = s.mu * lerp(1, 0.74, car.wet), maxA = Math.min(s.steer, Math.atan(s.wb * grip * G * 0.92 / Math.max(v * v, 1)) + 0.035);
  let lim = cruise;
  for (let q = 5; q < 20 + v * 3.4; q += 12) {
    const k = Math.abs(w.road(car.x + q * Math.cos(car.yaw)).k); lim = Math.min(lim, Math.sqrt(grip * 3.4 / Math.max(k, 1e-4) + 2 * 2.2 * Math.max(0, q - 6)));
  }
  const dv = lim - v;
  return { throttle: clamp(dv * 0.35 + 0.12, 0, 0.8), brake: dv < -1 ? clamp(-dv * 0.13, 0, 0.7) : 0, steer: clamp(want / maxA, -1, 1), hand: 0 };
}
