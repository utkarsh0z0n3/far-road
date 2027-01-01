// The sound of each engine, worked out cylinder by cylinder instead of being played back from a recording.
// Every time a cylinder fires, a burst of hot gas is pushed into its own exhaust pipe. The bursts travel down the pipes, bounce off the
// ends, meet in the collector and leave through the silencer. Firing order, pipe lengths and revs then give each engine its own voice.
/** All of this runs on the sound thread, so the function must not use anything from outside itself. */
export function engineCore() {
  const LAYOUT = {
    twin: [[0, 360], [0, 0]], i4: [[0, 180, 360, 540], [0, 0, 0, 0]], i5: [[0, 144, 288, 432, 576], [0, 0, 0, 0, 0]], six: [[0, 120, 240, 360, 480, 600], [0, 1, 0, 1, 0, 1]],
    v8x: [[0, 90, 180, 270, 360, 450, 540, 630], [0, 1, 1, 0, 1, 0, 0, 1]], v8f: [[0, 90, 180, 270, 360, 450, 540, 630], [0, 1, 0, 1, 0, 1, 0, 1]],
    v10: [[0, 72, 144, 216, 288, 360, 432, 504, 576, 648], [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]], v12: [[0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660], [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]],
  };
  let seed = 1234567; const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return seed / 2147483648; };      // -1..1, fast
  const ring = n => { let k = 4; while (k < n + 4) k <<= 1; return new Float32Array(k); };
  class Engine {
    constructor(sr, v) {
      this.sr = sr; this.v = v; this.ev = v.lay === 'ev'; this.t = 0; this.rpm = v.idle || 800; this.load = 0; this.w = 0; this.wander = 0; this.peak = 0; this.boost = 0; this.hot = 0; this.pop = 0; this.popT = 0; this.bov = 0; this.bovP = 0; this.ph = [0, 0, 0, 0, 0, 0, 0, 0]; this.cut = 0; this.lastCut = 0; this.sh = 0;
      if (this.ev) { this.f1 = 0; this.f2 = 0; this.amp = 0; return; }
      const [deg, bank] = LAYOUT[v.lay], n = this.n = deg.length, c = 560; this.bank = bank; this.p = new Float64Array(n); for (let i = 0; i < n; i++) this.p[i] = (1 - deg[i] / 720) % 1;
      this.trim = []; this.fd = []; this.fb = []; this.fl = []; this.len = []; for (let i = 0; i < n; i++) { const u = Math.sin(i * 12.9898 + 4.1) * 43758.5453 % 1, l = v.head * (1 + v.uneven * u); this.len.push(Math.max(4, Math.round(l / c * sr))); this.fd.push(ring(this.len[i])); this.fb.push(ring(this.len[i])); this.trim.push(Math.sin(i * 7.7 + 1)); }
      // Small differences between the cylinders make the growl. The slowest beat is taken out: it only shakes the speaker and hides the note.
      for (const [b, keep] of [[0, 0], [1, 0], [2, 0.5]]) { let c0 = 0, s0 = 0; const ph = i => 6.2831853 * b * i / n; for (let i = 0; i < n; i++) { c0 += this.trim[i] * Math.cos(ph(i)); s0 += this.trim[i] * Math.sin(ph(i)); } const m = (b && b * 2 !== n ? 2 : 1) / n * (1 - keep); for (let i = 0; i < n; i++) this.trim[i] -= m * (c0 * Math.cos(ph(i)) + s0 * Math.sin(ph(i))); }
      for (let i = 0; i < n; i++) this.trim[i] = 1 + (v.growl + v.rough * 0.4) * (n > 2 ? this.trim[i] * 1.3 : 0.5 - i);
      this.a1 = new Float32Array(n); this.a2 = new Float32Array(n); this.am = new Float32Array(n); this.lf = new Float32Array(n); this.lb = new Float32Array(n); this.iv = new Float32Array(n); this.w = 0;
      this.lc = [v.pipe, v.pipe * 1.07].map(l => Math.max(8, Math.round(l / (c * 0.9) * sr))); this.sf = this.lc.map(ring); this.sb = this.lc.map(ring); this.cb = [0, 0]; this.ls = [0, 0]; this.lr = [0, 0]; this.count = [0, 1].map(b => bank.filter(x => x === b).length || 1); this.two = bank.includes(1);
      // The silencer smears each pulse in time; three short all-pass loops per side.
      this.ap = [0, 1].map(b => [1.13, 2.37, 4.19].map((ms, i) => ({ d: ring(Math.round(ms * (1 + b * 0.061) / 1000 * sr)), n: Math.round(ms * (1 + b * 0.061) / 1000 * sr), g: [0.5, 0.45, 0.4][i] * v.muffle }))); this.mf = [0, 0]; this.mg = [0, 0]; this.dc = [0, 0]; this.dx = [0, 0]; this.hp = [0, 0]; this.n1 = this.n2 = this.n3 = 0; this.pe = 0; this.o1 = [0, 0]; this.o2 = [0, 0]; this.top = 1 - Math.exp(-2 * Math.PI * v.top / sr);
      const bp = (f, q) => { const w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; return { b: al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 }; }; this.ir = v.intakeF.map((f, i) => bp(f, [2.2, 3, 3.5][i])); this.tn = bp(5200, 1.5); this.bo = bp(1900, 0.9); this.ra = bp(v.rasp || 2600, 0.8); this.ra2 = bp((v.rasp || 2600) * 1.07, 0.8);
    }
    res(r, x) { const y = r.b * (x - r.x2) - r.a1 * r.y1 - r.a2 * r.y2; r.x2 = r.x1; r.x1 = x; r.y2 = r.y1; r.y1 = y; return y; }
    /** Fill L and R. rpm and load are where the engine should be at the end of this block; cut is 1 while the gearbox interrupts the power. */
    run(L, R, rpm, load, cut) { return this.ev ? this.electric(L, R, rpm, load) : this.burn(L, R, rpm, load, cut); }
    burn(L, R, rpm, load, cut) {
      const { sr, v, n, bank, p, a1, a2, am, lf, lb, len, fd, fb } = this, N = L.length, r0 = this.rpm, l0 = this.load, W0 = this.w; let w = W0;
      if (cut && !this.lastCut && load + l0 > 0.9 && rpm / v.red > 0.5) { this.pe = v.pops * 1.5; this.pk = Math.exp(-1 / (sr * 0.006)); } this.lastCut = cut; if (l0 > 0.55) this.hot = Math.min(1, this.hot + N / sr * 2); else if (load < 0.1) this.hot = Math.max(0, this.hot - N / sr / 1.5);
      if (v.turbo) { const want = load * Math.min(1, Math.max(0, rpm / v.red - 0.22) * 1.9); if (this.boost > 0.4 && load < 0.15 && this.bov < 0.02) { this.bov = 1; this.bovT = 0; } this.boost += (want - this.boost) * Math.min(1, N / sr / (want > this.boost ? 0.45 : 0.16)); }
      for (let k = 0; k < N; k++) {
        const u = (k + 1) / N, rn = r0 + (rpm - r0) * u, rr = rn / v.red, ld = cut ? 0.05 : Math.max(l0 + (load - l0) * u, 0.3 - rr * 1.15); this.wander += (rnd() - this.wander * 0.6) * 0.0011; const step = rn * (1 + this.wander * (0.02 + 0.05 * v.rough * (1 - rr))) / 120 / sr, secs = 1 / (step * sr), td = Math.exp(-1 / (sr * Math.min(v.burst, secs * 0.17))), tr = Math.exp(-1 / (sr * 0.00016)), D = 0.34; let s0 = 0, s1 = 0, suck = 0;
        for (let i = 0; i < n; i++) {
          let q = p[i] + step; if (q >= 1) { q -= 1; const fuel = 0.3 + 0.7 * Math.pow(ld, 0.75), va = v.rough * (0.35 + 0.65 * (1 - ld)) * (1 - 0.55 * rr); am[i] = fuel * (0.72 + 0.28 * rr) * this.trim[i] * Math.max(0.15, 1 + va * (rnd() + rnd())); a1[i] = am[i]; a2[i] = am[i]; } p[i] = q;
          let flow = a1[i] - a2[i]; a1[i] *= td; a2[i] *= tr; const open = q < D; if (open) { const y = q / D; flow += am[i] * v.hump * 4 * y * (1 - y) * (0.3 + 0.7 * rr); } else flow *= 0.15;
          const q2 = q > 0.5 && q < 0.82 ? (q - 0.5) / 0.32 : 0; if (q2) suck += 4 * q2 * (1 - q2) * (1 + 0.2 * this.trim[i]);
          const d = len[i], m = fd[i].length - 1, back = fb[i][(w - d) & m]; lb[i] += 0.62 * (back - lb[i]); fd[i][w & m] = flow + lb[i] * (open ? 0.3 : 0.82); const out = fd[i][(w - d) & m]; lf[i] += v.air * (out - lf[i]); if (bank[i]) s1 += lf[i]; else s0 += lf[i];
        }
        let oL = 0, oR = 0; const white = rnd(); this.n1 += 0.3 * (white - this.n1); this.n2 += 0.3 * (this.n1 - this.n2); this.n3 += 0.06 * (white - this.n3); const puff = this.n2 * 2.6;
        if (this.hot > 0.05 && ld < 0.12 && rr > 0.34 && v.pops) { this.popT -= 1 / sr; if (this.popT <= 0) { this.popT = (0.035 + 0.16 * Math.abs(rnd())) / (0.4 + this.hot); if (Math.abs(rnd()) < 0.75 * v.pops) { this.pe = v.pops * (0.5 + 0.9 * Math.abs(rnd())) * (0.4 + 0.6 * this.hot); this.pk = Math.exp(-1 / (sr * (0.0022 + 0.004 * Math.abs(rnd())))); } } } let bang = 0; if (this.pe > 1e-3) { bang = this.pe * (0.4 + 2.9 * this.n1) * Math.min(1, 1.6 / v.gain); this.pe *= this.pk; }
        for (let b = 0; b < (this.two ? 2 : 1); b++) {
          const K = this.count[b], sum = b ? s1 : s0, ac = v.area * Math.sqrt(K), cbk = this.sb[b][(w - this.lc[b]) & (this.sb[b].length - 1)], pj = 2 * (sum + ac * cbk) / (K + ac); for (let i = 0; i < n; i++) if (bank[i] === b) fb[i][w & (fb[i].length - 1)] = (pj - lf[i]) * 0.94; let cf = pj - cbk; const mag = Math.abs(cf); cf += puff * mag * v.hiss * (0.3 + 0.7 * ld) + bang; this.sf[b][w & (this.sf[b].length - 1)] = cf;
        }
        const x0 = this.sf[0][(w - this.lc[0]) & (this.sf[0].length - 1)], x1 = this.two ? this.sf[1][(w - this.lc[1]) & (this.sf[1].length - 1)] : x0, mid = (x0 + x1) * 0.5;
        for (let b = 0; b < 2; b++) {
          if (b && !this.two) { oR = oL; break; } let x = b ? x1 : x0; x += (mid - x) * v.cross; this.ls[b] += v.pass * (x - this.ls[b]); let y = this.ls[b]; this.lr[b] += 0.5 * (y - this.lr[b]); this.sb[b][w & (this.sb[b].length - 1)] = -v.echo * this.lr[b];
          for (const a of this.ap[b]) { const m = a.d.length - 1, z = a.d[(w - a.n) & m], o = z - a.g * y; a.d[w & m] = y + a.g * o; y = o; }
          // Sound leaves the tail pipe as the change in flow, so the edges of each pulse matter more than its bulk.
          const dy = y - this.mg[b]; this.mg[b] = y; let z = y * v.deep + dy * v.edge; const g = v.drive * (0.55 + 0.75 * ld); z = z * g; z = (z + 0.22 * z * Math.abs(z)) / (1 + 0.55 * Math.abs(z) + 0.18 * z * z); z += this.res(b ? this.ra2 : this.ra, Math.max(0, z) * z) * v.snarl * (0.25 + 0.75 * ld); if (b) oR = z; else oL = z;
        }
        // Air rushing in, heard mostly with the throttle open
        const is = -suck * (0.1 + 0.9 * ld) * (0.35 + 0.65 * rr) * (1 + 0.02 * puff); let iy = 0; for (let i = 0; i < this.ir.length; i++) iy += this.res(this.ir[i], is) * [1, 0.8, 0.6][i]; iy *= v.intake;
        let ex = 0; if (v.turbo) { const f = 2400 + 6800 * this.boost; this.ph[0] = (this.ph[0] + f / sr) % 1; ex += Math.sin(6.2831853 * this.ph[0]) * 0.02 * this.boost * this.boost * v.turbo + this.res(this.tn, white) * 0.05 * this.boost * v.turbo; if (this.bov > 0.01) { this.bovT += 1 / sr; this.bov *= 1 - 1 / (sr * 0.17); ex += this.res(this.bo, white) * this.bov * 0.34 * v.turbo * (0.62 + 0.38 * Math.sin(6.2831853 * 27 * this.bovT)) * Math.min(1, this.bovT * 90); } }
        if (v.blower) { const f = rn / 60 * 11.3; this.ph[1] = (this.ph[1] + f / sr) % 1; const s = this.ph[1] * 6.2831853; ex += (Math.sin(s) * 0.5 + Math.sin(2 * s + 0.4) * 0.3 + Math.sin(3 * s) * 0.12) * 0.07 * v.blower * (0.25 + 0.75 * ld) * (0.2 + 0.8 * rr); }
        if (v.gears) { const f = rn / 60 * 17.4; this.ph[2] = (this.ph[2] + f / sr) % 1; const s = this.ph[2] * 6.2831853; ex += (Math.sin(s) + 0.4 * Math.sin(2 * s)) * 0.018 * v.gears * (0.3 + 0.7 * ld) * rr; }
        const tick = Math.pow(0.5 + 0.5 * Math.cos(6.2831853 * p[0] * n), 24) * this.n1 * v.tick * (1 - 0.6 * ld) * 0.05; for (let b = 0; b < 2; b++) { const o = (b ? oR * 0.72 + oL * 0.28 : oL * 0.72 + oR * 0.28) + iy + ex + tick, h = o - this.dx[b] + (1 - 110 / sr) * this.dc[b]; this.dx[b] = o; this.dc[b] = h; this.o1[b] += this.top * (h - this.o1[b]); this.o2[b] += this.top * (this.o1[b] - this.o2[b]); const f = this.o2[b] * v.gain; if (b) R[k] = f; else L[k] = f; } w = (w + 1) & 0x3fffffff;
      }
      this.w = w; this.rpm = rpm; this.load = load;
    }
    /** Electric cars: a rising chord from the motors, opened up by torque, over a low pulse. */
    electric(L, R, rpm, load) {
      const { sr, v, ph } = this, N = L.length, r0 = this.rpm, l0 = this.load; for (let k = 0; k < N; k++) {
        const u = (k + 1) / N, rr = (r0 + (rpm - r0) * u) / v.red, ld = l0 + (load - l0) * u; this.amp += ((0.16 + 0.84 * ld) * (0.25 + 0.75 * Math.min(1, rr * 2.2)) - this.amp) / (sr * 0.05); const f = v.base * Math.pow(2, rr * v.span), t = this.t += 1 / sr, M = [0.5, 1, 1.498, 2.003, 2.997, 4.01, 11.2], A = [0.5, 0.55, 0.34 * ld + 0.1, 0.3, 0.22 * ld + 0.04, 0.12 * ld, 0.022 + 0.03 * ld]; let l = 0, r = 0;
        for (let i = 0; i < 7; i++) { ph[i] = (ph[i] + f * M[i] / sr) % 1; const s = ph[i] * 6.2831853, sw = 0.5 + 0.28 * Math.sin(t * (0.31 + i * 0.17) + i * 2), q = (Math.sin(s + 0.55 * ld * Math.sin(s)) + 0.25 * Math.sin(2 * s + i)) * A[i]; l += q * sw; r += q * (1 - sw); }
        const n = rnd(); this.f1 += 0.12 * (n - this.f1); this.f2 += 0.02 * (this.f1 - this.f2); const air = (this.f1 - this.f2) * 0.16 * ld * rr, a = this.amp * v.gain; L[k] = Math.tanh(l * 1.5 + air) * a; R[k] = Math.tanh(r * 1.5 + air) * a;
      } this.rpm = rpm; this.load = load;
    }
  }
  return Engine;
}

// What each engine is built like. head, pipe: metres of exhaust. burst: how long each pulse lasts, in seconds. pass, air: how much treble the
// pipes let through. cross: how far the two sides are joined. rough: how much one firing differs from the next. rasp: where the snarl sits, in hertz.
const BASE = { lay: 'i4', head: 0.7, uneven: 0.05, pipe: 1.6, burst: 0.0016, hump: 0.3, rough: 0.16, hiss: 0.14, growl: 0.1, area: 1.5, cross: 0.5, pass: 0.34, air: 0.6, echo: 0.55, muffle: 1, deep: 1, edge: 2.4, drive: 0.9, snarl: 0.5, rasp: 2400, intake: 0.25, intakeF: [210, 470, 980], pops: 0.25, tick: 0.5, top: 5200, gain: 1 };
const V = (lay, o) => ({ ...BASE, lay, ...o });
const TYPE = {
  road: V('i4', { turbo: 0.8, pass: 0.26, edge: 2 }), hatch: V('i4', { turbo: 1, pops: 0.8, drive: 1.15, snarl: 0.8, uneven: 0.12 }), suv: V('v8x', { uneven: 0.16, head: 0.6, pass: 0.25, pipe: 2.1, rough: 0.2, turbo: 0.5 }),
  muscle: V('v8x', { top: 4600, uneven: 0.24, head: 0.85, pipe: 2, burst: 0.0024, rough: 0.28, cross: 0.15, hump: 0.45, pass: 0.33, edge: 2.2, deep: 1.25, drive: 1.3, snarl: 0.6, rasp: 1700, pops: 0.55, intakeF: [150, 340, 720] }),
  classic: V('six', { head: 0.8, pipe: 1.9, rough: 0.24, pass: 0.3, intake: 0.42, intakeF: [190, 420, 860], snarl: 0.55, rasp: 1900, pops: 0.4, cross: 0.7 }),
  super: V('v8f', { top: 6500, head: 0.56, pipe: 1.25, uneven: 0.03, rough: 0.1, burst: 0.0012, pass: 0.5, air: 0.75, cross: 0.55, edge: 3.2, drive: 1.35, snarl: 0.95, rasp: 2900, intake: 0.4, pops: 0.75 }),
  hyper: V('v12', { top: 7000, head: 0.5, pipe: 1.15, uneven: 0.03, rough: 0.08, burst: 0.0011, pass: 0.52, air: 0.78, cross: 0.35, edge: 3.3, drive: 1.35, snarl: 1, rasp: 3200, intake: 0.45, intakeF: [260, 620, 1300], pops: 0.7 }),
  track: V('v8f', { top: 7500, head: 0.5, pipe: 0.8, uneven: 0.02, rough: 0.1, burst: 0.0011, pass: 0.66, air: 0.85, cross: 0.3, echo: 0.62, muffle: 0.7, edge: 3.6, drive: 1.6, snarl: 1.15, rasp: 3000, intake: 0.5, pops: 1, gears: 1, tick: 0.9 }),
  offroad: V('six', { top: 3800, head: 0.9, pipe: 2.3, rough: 0.3, burst: 0.0024, pass: 0.24, edge: 1.8, deep: 1.3, snarl: 0.35, rasp: 1500, intakeF: [140, 300, 640], pops: 0.15, tick: 1 }),
  monster: V('v8x', { head: 0.75, pipe: 0.6, uneven: 0.25, rough: 0.34, burst: 0.0026, hump: 0.5, cross: 0, pass: 0.5, air: 0.7, muffle: 0.6, deep: 1.3, edge: 2.6, drive: 1.7, snarl: 0.9, rasp: 1600, blower: 1, pops: 0.8, intakeF: [130, 300, 620] }),
};
const EVS = { road4: [70, 1.9], hatch3: [110, 1.7], suv3: [55, 1.9], super5: [82, 2.2], hyper5: [62, 2.5] };
const SIX = { lay: 'six' }, F6 = { lay: 'six', head: 0.62, uneven: 0.09, pipe: 1.1, cross: 0.25, rough: 0.14, pass: 0.48, air: 0.72, edge: 3, drive: 1.4, snarl: 1, rasp: 2500, intake: 0.55, intakeF: [240, 540, 1100], pops: 0.7, turbo: 0 }, V12 = { ...TYPE.hyper };
const OWN = {
  road2: { ...SIX, pass: 0.3, cross: 0.6, intake: 0.35, turbo: 0.3 }, road3: { ...TYPE.muscle, pass: 0.28, uneven: 0.12, drive: 1.1, rough: 0.16, cross: 0.4, turbo: 0.4, rasp: 2000 }, road5: F6,
  hatch2: { lay: 'i5', uneven: 0.16, head: 0.8, pipe: 1.5, turbo: 1.2, pops: 1, pass: 0.42, drive: 1.45, snarl: 1, rasp: 2100, rough: 0.2, edge: 2.8 }, hatch4: { turbo: 1.1, pops: 0.9 }, hatch5: { turbo: 0, pass: 0.42, intake: 0.6, edge: 2.9, snarl: 0.9, rasp: 2700, drive: 1.3, pops: 0.4 },
  suv2: { pass: 0.34, drive: 1.3, pops: 0.6, snarl: 0.7 }, suv4: { ...TYPE.road, rough: 0.24 }, suv5: { ...V12, pass: 0.24, edge: 1.8, drive: 0.95, pops: 0.1, snarl: 0.35, pipe: 2.2 },
  muscle2: { pass: 0.4, pops: 0.8, snarl: 0.8, drive: 1.45 }, muscle3: { rough: 0.36, pass: 0.27, rasp: 1400 }, muscle4: { pass: 0.3 }, muscle5: { blower: 1.1, drive: 1.5, pass: 0.4, pops: 0.8 },
  classic2: { intake: 0.5, drive: 1.1 }, classic3: { lay: 'twin', head: 0.5, pipe: 0.9, rough: 0.36, pass: 0.3, burst: 0.0019, intakeF: [260, 560, 1100], tick: 1.4, drive: 1 }, classic4: { ...TYPE.muscle, pipe: 1.1, pass: 0.46, rough: 0.22, edge: 2.8 }, classic5: { ...TYPE.muscle, pass: 0.2, drive: 0.9, rough: 0.2, pops: 0.1, pipe: 2.4, snarl: 0.3 },
  super2: V12, super3: { ...V12, pass: 0.44, cross: 0.5, intake: 0.55, rasp: 2800 }, super4: { ...F6, pass: 0.58, pipe: 0.85, pops: 0.9, gears: 0.5 },
  hyper2: { pass: 0.6, pipe: 0.95, pops: 0.8 }, hyper3: { ...TYPE.super, turbo: 1.1, pass: 0.46, drive: 1.5, pops: 1 }, hyper4: { pass: 0.68, pipe: 0.75, intake: 0.65, gears: 0.8, echo: 0.6, drive: 1.55 }, hyper: { turbo: 0.7, pass: 0.48 },
  track2: { lay: 'v10', rasp: 3300, head: 0.46 }, track3: { ...F6, pass: 0.6, pipe: 0.8, gears: 0.8, pops: 0.9 }, track4: { ...TYPE.muscle, pipe: 0.7, pass: 0.56, drive: 1.6, gears: 0.8, pops: 1, rough: 0.2 }, track5: { lay: 'six', turbo: 1, head: 0.5, rasp: 2800 },
  offroad3: { turbo: 1, pass: 0.4, drive: 1.3, pops: 0.7, snarl: 0.7, rasp: 2000 }, offroad4: { lay: 'i4', pass: 0.26, rough: 0.3 }, offroad5: { ...TYPE.muscle, pass: 0.24, pops: 0.2, drive: 1 }, monster3: { drive: 1.6, pass: 0.56 }, monster5: { blower: 1.4 },
};
/** Everything the sound thread needs to know about one car. */
export function voiceOf(id, s) { const e = EVS[id]; return e || s.ev ? { lay: 'ev', red: s.red, base: (e || [70])[0], span: (e || [0, 2])[1], gain: LEVEL[id] || 0.5, idle: 0 } : { ...TYPE[s.type], ...OWN[id], red: s.red, idle: s.idle, gain: LEVEL[id] || 1 }; }
// Set by sound.mjs so that every car is equally loud.
const LEVEL = { road: 1.862, road2: 1.957, road3: 1.666, road4: 0.153, road5: 1.272, hatch: 1.461, hatch2: 1.251, hatch3: 0.135, hatch4: 1.459, hatch5: 1.182, suv: 3.04, suv2: 2.175, suv3: 0.174, suv4: 1.885, suv5: 3.72, muscle: 1.31, muscle2: 1.179, muscle3: 1.294, muscle4: 1.318, muscle5: 1.128, classic: 1.864, classic2: 1.555, classic3: 1.149, classic4: 1.352, classic5: 2.071, super: 2.19, super2: 2.545, super3: 2.537, super4: 1.403, super5: 0.138, hyper: 2.519, hyper2: 2.723, hyper3: 1.971, hyper4: 2.213, hyper5: 0.145, track: 1.855, track2: 2.112, track3: 1.478, track4: 1.227, track5: 1.697, offroad: 2.289, offroad2: 2.281, offroad3: 1.52, offroad4: 1.363, offroad5: 1.895, monster: 1.111, monster2: 1.111, monster3: 1.156, monster4: 1.11, monster5: 1.086 };
