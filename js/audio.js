// All sound is synthesised, so there are no recordings to load or license.
import { clamp, lerp } from './world.js';
const VOICE = { road: [0.5, 1, 0.35, 900], super: [0.35, 1, 0.8, 1700], hyper: [0.25, 1, 1, 2300], offroad: [0.9, 0.8, 0.25, 620], monster: [1.2, 1, 0.5, 780] };
export class Sound {
  constructor(ctx, out) {
    this.c = ctx; const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }, f = (type, hz, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.Q.value = q; n.connect(to); return n; };
    this.master = g(0, out || ctx.destination); const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(this.master); this.bus = g(0.9, comp);
    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.buf = buf; const noise = to => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, Math.random() * 2); return s; };
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); } const conv = ctx.createConvolver(); conv.buffer = ir; conv.connect(comp); this.echo = g(0, conv);
    this.eng = g(0, this.bus); this.eng.connect(this.echo); this.body = f('lowpass', 900, 0.8, this.eng); const shape = ctx.createWaveShaper(), cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 2.4) * 0.8; } shape.curve = cv; shape.connect(this.body); this.pre = g(0.5, shape);
    this.osc = [[0.25, 'triangle'], [0.5, 'sawtooth'], [1, 'sawtooth'], [1.5, 'triangle'], [2, 'sawtooth'], [3, 'triangle']].map(([m, t], i) => { const o = ctx.createOscillator(), v = g(0.2, this.pre); o.type = t; o.detune.value = [0, 4, -5, 7, -8, 3][i]; o.connect(v); o.start(); return { m, o, v }; });
    this.intake = g(0, this.pre); this.inF = f('bandpass', 500, 1.2, this.intake); noise(this.inF); this.wob = ctx.createOscillator(); this.wob.type = 'sine'; this.wg = g(0, this.eng.gain); this.wob.connect(this.wg); this.wob.start();
    this.wind = g(0, this.bus); this.windF = f('bandpass', 420, 0.55, this.wind); noise(this.windF); this.tyre = g(0, this.bus); this.tyre.connect(this.echo); this.tyreF = f('lowpass', 260, 0.7, this.tyre); noise(this.tyreF); this.grit = g(0, this.bus); noise(f('bandpass', 1400, 0.6, this.grit)); this.rain = g(0, this.bus); noise(f('highpass', 1900, 0.4, this.rain)); this.sq = g(0, this.bus); noise(f('bandpass', 950, 9, this.sq)); this.thud = g(0, this.bus); noise(f('lowpass', 150, 1, this.thud));
  }
  /** One roll of thunder; power 0..1, nearer strikes are louder and sharper. */
  thunder(power) {
    const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.buf; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(180 + 900 * power * power, t); f.frequency.exponentialRampToValueAtTime(60, t + 3.5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 * power, t + 0.05 + 0.3 * (1 - power));
    let k = t + 0.4; for (let i = 0; i < 6; i++) { g.gain.linearRampToValueAtTime(power * (0.25 + Math.random() * 0.5) * (1 - i / 7), k); k += 0.3 + Math.random() * 0.45; } g.gain.linearRampToValueAtTime(0.0001, k + 1.4); s.connect(f); f.connect(g); g.connect(this.bus); s.start(t, Math.random() * 2); s.stop(k + 1.5);
  }
  update(car, o) {
    const t = this.c.currentTime, s = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k), S = car.s, [low, mid, hi, cut] = VOICE[car.id], fire = Math.max(12, car.rpm / 60 * S.cyl / 2), load = car.reverse ? car.brake : car.throttle, r = car.rpm / S.red, v = Math.abs(car.vx);
    for (const q of this.osc) { s(q.o.frequency, fire * q.m, 0.03); s(q.v.gain, (q.m < 1 ? low * (1.1 - r * 0.5) : q.m < 2 ? mid : hi * (0.35 + r * 0.65)) * (q.m > 1 ? 0.5 : 1) * 0.2); }
    s(this.body.frequency, (cut * (0.45 + r * 1.3) + load * cut * 0.9) * (o.inside ? 0.62 : 1)); s(this.eng.gain, (0.1 + 0.17 * load + 0.1 * r) * (o.inside ? 0.72 : 1)); s(this.intake.gain, load * 0.22 * (0.3 + r)); s(this.inF.frequency, 300 + 900 * r); s(this.wob.frequency, fire / (S.cyl > 6 ? 4 : 2), 0.03); s(this.wg.gain, 0.035 * (1 - r) * low);
    const vv = clamp(v / 60, 0, 1.4), land = car.kind === 'road' ? 0 : 1; s(this.wind.gain, vv * vv * (o.inside ? 0.2 : 0.34)); s(this.windF.frequency, 260 + 620 * vv); s(this.tyre.gain, clamp(v / 40, 0, 1) * (0.26 + 0.2 * land) * (car.air > 0.05 ? 0 : 1)); s(this.tyreF.frequency, 160 + v * 5); s(this.grit.gain, clamp(v / 25, 0, 1) * (land * 0.13 + o.wet * 0.09)); s(this.rain.gain, o.rain * (o.inside ? 0.075 : 0.11) * (1 - o.tunnel)); s(this.sq.gain, land || o.wet > 0.4 ? 0 : clamp(car.slip * 1.1, 0, 0.2) * clamp(v / 8, 0, 1)); s(this.thud.gain, car.hit * 0.9, 0.02); s(this.echo.gain, o.tunnel * 0.5, 0.2); s(this.master.gain, o.volume, 0.15);
  }
}
