// Endless world, computed purely from a seed. No rendering here, so it can be tested on its own.
// Units: metres. x runs along the journey, z is sideways (+z = right), h is height. Water sits at h = 0.
// The road never turns back on itself, so the whole land can be described relative to it as (x, lateral).

export const CHUNK = 128;
export const ROAD_HALF = 4.0;

// Shape of the land, then how it looks: sand, snow, dry (golden grass) and red (canyon rock) run from 0 to 1.
export const BIOMES = {
  mountain: { hill: 105, peak: 430, far: 1250, rough: 9, lake: 0.22, cut: 9, curve: 1, trees: 0.75, tunnels: 0.4, bridges: 0.32, sand: 0, snow: 0, dry: 0.12, red: 0, grass: 1 },
  forest:   { hill: 42, peak: 90, far: 300, rough: 6, lake: 0.0, cut: 3.5, curve: 0.85, trees: 1.1, tunnels: 0.1, bridges: 0.35, sand: 0, snow: 0, dry: 0, red: 0, grass: 1 },
  meadow:   { hill: 24, peak: 45, far: 620, rough: 3.5, lake: 0.12, cut: 1.2, curve: 0.42, trees: 0.2, tunnels: 0, bridges: 0.25, sand: 0, snow: 0, dry: 0.4, red: 0, grass: 1.3 },
  desert:   { hill: 48, peak: 190, far: 520, rough: 5, lake: -3, cut: 6, curve: 0.5, trees: 0.12, tunnels: 0.12, bridges: 0.2, sand: 1, snow: 0, dry: 1, red: 0.25, grass: 0.16 },
  canyon:   { hill: 125, peak: 240, far: 430, rough: 7, lake: -3, cut: 15, curve: 1, trees: 0.05, tunnels: 0.32, bridges: 0.45, sand: 0.75, snow: 0, dry: 1, red: 1, grass: 0.14 },
  autumn:   { hill: 55, peak: 130, far: 420, rough: 7, lake: 0.1, cut: 4, curve: 0.95, trees: 1.0, tunnels: 0.15, bridges: 0.35, sand: 0, snow: 0, dry: 0.75, red: 0, grass: 0.9 },
  coast:    { hill: 60, peak: 70, far: 120, rough: 6, lake: 0.95, cut: 10, curve: 1, trees: 0.3, tunnels: 0.25, bridges: 0.4, sand: 0.1, snow: 0, dry: 0.3, red: 0, grass: 1 },
  snow:     { hill: 95, peak: 460, far: 1400, rough: 8, lake: 0.1, cut: 8, curve: 0.9, trees: 0.65, tunnels: 0.36, bridges: 0.3, sand: 0, snow: 1, dry: 0.3, red: 0, grass: 0.25 },
};
// Settled lands. base and level set how high and how hilly the road runs; wide opens it to four lanes; sea floods both sides; urban and house bring buildings.
Object.assign(BIOMES, {
  city:    { hill: 3, peak: 0, far: 420, rough: 0.7, lake: -3, cut: 0, curve: 0.34, trees: 0.03, tunnels: 0.4, bridges: 0.25, sand: 0, snow: 0, dry: 0.1, red: 0, grass: 0.25, level: 0.18, base: 40, wide: 1, urban: 1 },
  village: { hill: 13, peak: 60, far: 900, rough: 2, lake: 0.05, cut: 0.6, curve: 0.62, trees: 0.28, tunnels: 0, bridges: 0.3, sand: 0, snow: 0, dry: 0.2, red: 0, grass: 1.2, level: 0.35, base: 42, house: 1 },
  plains:  { hill: 3, peak: 6, far: 260, rough: 1.2, lake: -3, cut: 0, curve: 0.13, trees: 0.05, tunnels: 0, bridges: 0.15, sand: 0, snow: 0, dry: 0.7, red: 0, grass: 1.3, level: 0.16, base: 38 },
  ocean:   { hill: 6, peak: 0, far: 0, rough: 1.5, lake: 1, cut: 0, curve: 0.75, trees: 0.7, tunnels: 0, bridges: 0.75, sand: 0.9, snow: 0, dry: 0.2, red: 0, grass: 0.4, level: 0.07, base: 8.5, sea: 1 },
  highway: { hill: 30, peak: 110, far: 560, rough: 4.5, lake: 0.05, cut: 5, curve: 0.36, trees: 0.6, tunnels: 0.4, bridges: 0.4, sand: 0, snow: 0, dry: 0.35, red: 0, grass: 1, level: 0.6, base: 46, wide: 1 },
});
for (const b of Object.values(BIOMES)) for (const [k, v] of Object.entries({ level: 1, base: 48, wide: 0, urban: 0, house: 0, sea: 0 })) if (b[k] === undefined) b[k] = v;
export const EXTRA = 4.2;            // metres added to each side of the road where it is wide
export const BIOME_IDS = Object.keys(BIOMES);
const FIELDS = Object.keys(BIOMES.mountain);
export const BIOME_LEN = 10000;      // metres of each land in a journey
const BLEND = 700;                   // half the length of the change-over

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const FEATURE_CELL = 1400;

export class World {
  constructor(seed = 1, biome = 'mountain') {
    this.seed = seed >>> 0;
    this.biomeName = BIOMES[biome] ? biome : 'journey';
    // A journey visits every land once, in an order set by the seed, before any repeats. It opens in the mountains.
    this.order = BIOME_IDS.slice(1); for (let i = this.order.length - 1; i > 0; i--) { const j = Math.floor(this.hash(i, 3, 500) * (i + 1)); [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; } this.order.unshift('mountain');
    this.featureCache = new Map();
    this.railCache = new Map();
    // One sample per metre, grown on demand in both directions.
    this.fwd = [[0, 0, this.heading(0)]];
    this.back = [[0, 0, this.heading(0)]];
  }

  biomeOf(cell) { const n = this.order.length; return this.order[((cell % n) + n) % n]; }
  /** The land at x: [main biome, neighbour, share of the neighbour]. */
  biomeAt(x) {
    if (this.biomeName !== 'journey') return [this.biomeName, this.biomeName, 0];
    const u = x + BIOME_LEN / 2, c = Math.floor(u / BIOME_LEN), f = u - c * BIOME_LEN;      // the start sits mid-way through the first land
    if (f < BLEND) return [this.biomeOf(c), this.biomeOf(c - 1), 1 - smooth(-BLEND, BLEND, f)];
    if (f > BIOME_LEN - BLEND) return [this.biomeOf(c), this.biomeOf(c + 1), smooth(-BLEND, BLEND, f - BIOME_LEN)];
    return [this.biomeOf(c), this.biomeOf(c), 0];
  }
  /** Blended settings at x. */
  land(x) {
    const [a, b, k] = this.biomeAt(x); if (k <= 0) return BIOMES[a]; const A = BIOMES[a], B = BIOMES[b], o = {}; for (const f of FIELDS) o[f] = lerp(A[f], B[f], k); return o;
  }

  // ---- noise -------------------------------------------------------------
  hash(a, b, salt) {
    let h = (this.seed ^ Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1)) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  n1(v, salt) {
    const i = Math.floor(v), f = v - i, u = f * f * f * (f * (f * 6 - 15) + 10);
    return lerp(this.hash(i, 0, salt), this.hash(i + 1, 0, salt), u) * 2 - 1;
  }
  n2(x, y, salt) {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
    const u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
    return lerp(lerp(this.hash(i, j, salt), this.hash(i + 1, j, salt), u),
      lerp(this.hash(i, j + 1, salt), this.hash(i + 1, j + 1, salt), u), v) * 2 - 1;
  }
  fbm(x, y, salt, oct) {
    let a = 0.5, s = 0;
    for (let o = 0; o < oct; o++) {
      s += a * this.n2(x, y, salt + o);
      const t = x * 1.62 + y * 1.18; y = y * 1.62 - x * 1.18; x = t; a *= 0.5;
    }
    return s;
  }
  ridged(x, y, salt, oct) {
    let a = 0.55, s = 0, w = 1;
    for (let o = 0; o < oct; o++) {
      let v = 1 - Math.abs(this.n2(x, y, salt + o)); v *= v;
      s += a * v * w; w = v;
      const t = x * 1.7 + y * 1.1; y = y * 1.7 - x * 1.1; x = t; a *= 0.5;
    }
    return s;
  }

  // ---- tunnels and bridges ----------------------------------------------
  featureIn(cell) {
    let f = this.featureCache.get(cell);
    if (f !== undefined) return f;
    f = null;
    const r = this.hash(cell, 7, 90), b = this.land((cell + 0.5) * FEATURE_CELL);
    const kind = r < b.tunnels ? 'tunnel' : r < b.tunnels + b.bridges ? 'bridge' : null;
    if (kind && cell !== 0 && cell !== -1) {
      const span = kind === 'tunnel' ? 160 + this.hash(cell, 8, 90) * 224 : 96 + this.hash(cell, 8, 90) * 112;
      const len = Math.round(span / 16) * 16;
      const at = cell * FEATURE_CELL + 300 + this.hash(cell, 9, 90) * (FEATURE_CELL - 600 - len);
      const x0 = Math.round(at / 16) * 16;
      f = { kind, x0, x1: x0 + len };
    }
    this.featureCache.set(cell, f);
    return f;
  }
  featureNear(x, margin) {
    const c = Math.floor(x / FEATURE_CELL);
    for (let i = c - 1; i <= c + 1; i++) {
      const f = this.featureIn(i);
      if (f && x > f.x0 - margin && x < f.x1 + margin) return f;
    }
    return null;
  }

  // ---- road centre line --------------------------------------------------
  heading(x) {
    const f = this.featureNear(x, 220);
    let calm = 0;
    if (f) calm = 1 - smooth(20, 220, Math.max(f.x0 - x, x - f.x1, 0));
    const env = 0.55 + 0.45 * this.n1(x / 1700, 3);
    return this.land(x).curve * (0.66 * this.n1(x / 430, 1) + 0.27 * this.n1(x / 185, 2) * env) * (1 - 0.86 * calm);
  }
  grow(list, n, dir) {
    while (list.length <= n) {
      const i = list.length, p = list[i - 1], t = this.heading(i * dir);
      const m = (p[2] + t) / 2;
      list.push([p[0] + dir * Math.tan(m), p[1] + dir / Math.cos(m), t]);
    }
  }
  sample(i) {
    if (i >= 0) { this.grow(this.fwd, i, 1); return this.fwd[i]; }
    this.grow(this.back, -i, -1); return this.back[-i];
  }
  roadHeight(x) {
    const b = this.land(x); return b.base + b.level * (37 * this.n1(x / 1900, 11) + 3.2 * this.n1(x / 270, 12));
  }
  /** Road at x: z sideways position, s distance along it, th heading, k curvature (+ = right), h height, bank. */
  road(x) {
    const i = Math.floor(x), f = x - i, a = this.sample(i), b = this.sample(i + 1);
    const f2 = f * f, f3 = f2 * f;
    const z = (2 * f3 - 3 * f2 + 1) * a[0] + (f3 - 2 * f2 + f) * Math.tan(a[2]) + (3 * f2 - 2 * f3) * b[0] + (f3 - f2) * Math.tan(b[2]);
    const th = lerp(a[2], b[2], f);
    const k = (this.heading(x + 3) - this.heading(x - 3)) / 6 * Math.cos(th);
    return { x, z, s: lerp(a[1], b[1], f), th, k, h: this.roadHeight(x), bank: clamp(k * 9, -0.07, 0.07), cos: Math.cos(th), e: this.land(x).wide * EXTRA };
  }
  /** Height of the asphalt at signed distance d from the centre. */
  roadSurface(r, d) { return r.h - r.bank * d - 0.012 * Math.abs(d); }

  // ---- land --------------------------------------------------------------
  /** Land height. lat is the sideways offset from the road centre at the same x. */
  height(x, lat, r = this.road(x)) {
    const d = lat * r.cos, ad = Math.abs(d), sg = d < 0 ? -1 : 1, z = r.z + lat;
    const a = Math.max(0, ad - 7.6 - r.e);
    const flat = r.h - r.bank * clamp(d, -8 - r.e, 8 + r.e) - 0.16 - 0.03 * smooth(0, 5, ad);
    if (r.f === undefined) this.rowInfo(r); const B = r.B;
    if (a === 0 && !r.f) return flat;

    const w = smooth(0, 1, 0.5 + 0.5 * sg * r.side);
    const bump = this.n2(x / 210, z / 210, 40);
    const up = r.cut * smooth(0, 13, a) * (0.75 + 0.5 * bump) + B.hill * (1 - Math.exp(-a / 170)) * (0.65 + 0.6 * bump);
    const floor = lerp(r.h - 16 + 6 * bump, -11, r.lake);
    const dn = (floor - r.h) * (1 - Math.exp(-a / 75));
    let h = flat + lerp(dn, up, w);
    h += this.fbm(x / 85, z / 85, 50, 4) * B.rough * smooth(0, 45, a) * lerp(0.6, 1.5, w);
    if (a > 90) {
      const near = smooth(90, 1300, a) * lerp(smooth(650, 2300, a), 1, w);
      if (near > 0) h += this.ridged(x / 880, z / 880, 60, 5) * B.peak * near;
      if (a > 1500) h += Math.pow(this.ridged(x / 4100, z / 4100, 70, 4), 1.35) * B.far * smooth(1500, 5200, a);
    }
    if (B.sea > 0) {                    // open water on both sides, with a strip of beach and a few low islands
      const isle = smooth(0.12, 0.5, this.fbm(x / 330, z / 330, 90, 3)) * smooth(70, 170, a) * 26; h = lerp(h, flat - (flat + 6.5) * smooth(3, 44 + 16 * bump, a) + isle + 0.5 * this.fbm(x / 40, z / 40, 95, 2) * smooth(0, 12, a), smooth(0, 1, B.sea));
    }
    if (B.red > 0.3 && a > 6) {         // canyon walls step up in layers
      const v = (h - r.h) / 15, i = Math.floor(v); h = lerp(h, r.h + (i + smooth(0.45, 0.95, v - i)) * 15, smooth(0.3, 1, B.red) * smooth(6, 40, a) * 0.9);
    }
    if (r.f) {
      const f = r.f;
      if (f.kind === 'bridge') {
        const g = smooth(f.x0, f.x0 + 22, x) * (1 - smooth(f.x1 - 22, f.x1, x));
        if (g > 0) h = lerp(h, Math.min(h, r.h - 30 + 5 * bump), g * (1 - smooth(220, 700, a)));
      } else {
        const inside = x >= f.x0 && x <= f.x1;
        const open = inside ? 1 : smooth(75, 0, Math.max(f.x0 - x, x - f.x1)) * smooth(8 + r.e, 27 + r.e, ad);
        const top = r.h + 15 + 5 * this.fbm(x / 30, z / 30, 80, 3) + 9 * smooth(10, 60, ad);
        const cover = Math.max(h, lerp(h, top, 1 - smooth(60, 240, ad)));
        h = lerp(h, cover, open);
      }
    }
    return h;
  }
  rowInfo(r) {
    const x = r.x; r.B = this.land(x);
    r.side = clamp(1.9 * this.n1(x / 1250, 20) + 0.25, -1, 1);
    r.cut = r.B.cut * smooth(-0.3, 0.6, this.n1(x / 240, 21));
    r.lake = smooth(-0.15, 0.35, this.n1(x / 2300, 22) + r.B.lake);
    r.f = this.featureNear(x, 80);
  }
  isTunnel(x) { const f = this.featureNear(x, 0.01); return !!f && f.kind === 'tunnel'; }
  isBridge(x) { const f = this.featureNear(x, 0.01); return !!f && f.kind === 'bridge'; }

  /** What a wheel stands on at a world point. */
  ground(x, z) {
    const r = this.road(x), lat = z - r.z, d = lat * r.cos, ad = Math.abs(d);
    const onDeck = (this.isBridge(x) ? 5.4 : this.isTunnel(x) ? 5.6 : 5.0) + r.e;
    if (ad > onDeck - 0.35 && ad < 10.6 + r.e && this.land(x).urban > 0.6 && !this.featureNear(x, 0.01)) return { h: this.roadSurface(r, d) + 0.12, kind: 'verge', d, r };      // pavement
    if (ad <= onDeck) return { h: this.roadSurface(r, d), kind: ad < ROAD_HALF + 0.35 + r.e ? 'road' : 'verge', d, r };
    let h = this.height(x, lat, r);
    if (ad < 6.6 + r.e) h = lerp(this.roadSurface(r, d), h, (ad - onDeck) / (6.6 + r.e - onDeck));
    return { h, kind: h < -0.2 ? 'water' : 'land', d, r };
  }

  // ---- roadside ----------------------------------------------------------
  /** Is a guardrail needed on this side (sg = -1 left, 1 right)? */
  needsRail(x, sg) {
    if (this.isTunnel(x)) return false;
    if (this.isBridge(x)) return true;
    const r = this.road(x);
    const b = this.land(x); if (b.wide > 0.9 && b.urban < 0.5) return true;
    return this.height(x, sg * (19 + r.e) / r.cos, r) < r.h - 3.2;
  }
  /** Rails are decided per 16 m block, and short gaps are closed, so runs look built rather than random. */
  railAt(x, sg) {
    const i = Math.floor(x / 16), key = i * 2 + (sg > 0 ? 1 : 0);
    let v = this.railCache.get(key);
    if (v === undefined) {
      const raw = j => this.needsRail(j * 16 + 8, sg);
      v = !this.isTunnel(i * 16 + 8) && (raw(i) || (raw(i - 1) && raw(i + 1)) || this.isBridge(i * 16 - 8) || this.isBridge(i * 16 + 24));
      if (this.railCache.size > 6000) this.railCache.clear();
      this.railCache.set(key, v);
    }
    return v;
  }
}
