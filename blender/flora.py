"""python flora.py : grows trees, bushes, cacti and stones as branch skeletons, hangs leaf cards on the twigs, works out how much
sky reaches every leaf, and writes everything to ../drive/tex/flora.<hash>.bin. Nothing here is scanned or downloaded."""
import numpy as np, math, json, gzip, hashlib, glob, os, sys
from PIL import Image
OUT = '../drive/tex'; rng = np.random.default_rng(1); uni = lambda a, b, n=None: rng.uniform(a, b, n); UP = np.array([0, 1., 0])
norm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9); lerp = lambda a, b, t: a + (b - a) * t; ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
GRID = {'palm': (4, 1)}
def boxes(tex):
    """Where the leaves really are in each cell, in cell units (x from the stem, y up)."""
    a = np.asarray(Image.open(f'{OUT}/l_{tex}.webp'))[..., 3] > 60; nx, ny = GRID.get(tex, (2, 2)); S = a.shape[0]; W, H = S // nx, S // ny; out = []
    for v in range(nx * ny): c = a[(v // nx) * H:(v // nx + 1) * H, (v % nx) * W:(v % nx + 1) * W]; ys, xs = np.where(c.any(1))[0], np.where(c.any(0))[0]; x0, x1 = max(xs[0] - 3, 0), min(xs[-1] + 4, W); y0, y1 = max(ys[0] - 3, 0), min(ys[-1] + 4, H); out.append([(x0 - W / 2) / H, (x1 - W / 2) / H, 1 - y1 / H, 1 - y0 / H, (v % nx * W + x0) / S, (v % nx * W + x1) / S, 1 - (v // nx * H + y1) / S, 1 - (v // nx * H + y0) / S])
    return np.array(out)
class Plant:
    def __init__(s, tex): s.tex, s.box = tex, boxes(tex) if tex else None; s.L = {k: [] for k in 'PNUAF'}; s.W = {k: [] for k in 'PNUAF'}; s.ln = s.wn = 0; s.area = []
    def tube(s, P, r, K=6, flex=(0, 0), flare=0, cap=False):
        """Branch through the points P with radii r."""
        P = np.asarray(P, float); n = len(P); r = np.broadcast_to(np.asarray(r, float), n); T = norm(np.gradient(P, axis=0)); a = np.cross(T[0], [.31, .2, .93]); S = [norm(a)]
        for i in range(1, n): q = S[-1] - T[i] * (S[-1] @ T[i]); S.append(norm(q))
        S = np.array(S); U = np.cross(T, S); th = np.arange(K + 1) / K * 2 * math.pi; rr = r[:, None] * np.ones(K + 1); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        if flare: rr = rr * (1 + flare * np.exp(-d / (r[0] * 2.2))[:, None] * (1 + .45 * np.sin(th * 5 + 1)[None]))
        N = np.cos(th)[None, :, None] * S[:, None] + np.sin(th)[None, :, None] * U[:, None]; V = P[:, None] + N * rr[..., None]; rep = max(1, round(2 * math.pi * r[0] / .9)); uv = np.stack(np.broadcast_arrays(th[None] / 6.2832 * rep, (d / .9)[:, None]), -1); fl = np.linspace(*flex, n)[:, None] * np.ones(K + 1); i, k = np.meshgrid(np.arange(n - 1), np.arange(K), indexing='ij'); q = (i * (K + 1) + k).ravel(); F = np.concatenate([np.stack([q, q + K + 2, q + 1], 1), np.stack([q, q + K + 1, q + K + 2], 1)]); s.wood(V.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2), fl.ravel(), F)
    def wood(s, V, N, uv, fl, F): s.W['P'].append(V); s.W['N'].append(N); s.W['U'].append(uv); s.W['A'].append(np.stack([np.ones(len(V)), np.zeros(len(V)), fl, np.zeros(len(V))], 1)); s.W['F'].append(np.asarray(F) + s.wn); s.wn += len(V)
    def cards(s, P, D, Nn, size, flex, center=None, cols=3, rows=3, droop=.25, cup=.25, tint=0, soft=.7, cells=None, wide=1.):
        """Leaf cards: stem at P, growing along D, facing Nn. center is where the crown's rounded shading points away from."""
        n = len(P); D = norm(D); X = norm(np.cross(D, Nn)); Z = norm(np.cross(X, D)); size = np.broadcast_to(size, n); c = rng.integers(0, len(s.box), n) if cells is None else np.broadcast_to(cells, n); b = s.box[c]; u = np.linspace(0, 1, cols)[None, None, :]; v = np.linspace(0, 1, rows)[None, :, None]; flip = rng.choice([-1., 1.], n)[:, None, None]; x = (b[:, 0, None, None] + (b[:, 1] - b[:, 0])[:, None, None] * u) * np.ones_like(v); y = (b[:, 2, None, None] + (b[:, 3] - b[:, 2])[:, None, None] * v) * np.ones_like(u); dr = np.broadcast_to(droop, n)[:, None, None]; z = -cup * np.abs(x); sz = size[:, None, None, None]
        V = P[:, None, None] + sz * (x[..., None] * flip[..., None] * wide * X[:, None, None] + y[..., None] * D[:, None, None] * (1 - .25 * dr[..., None] * y[..., None]) + z[..., None] * Z[:, None, None] - (dr * y * y)[..., None] * UP); uv = np.stack([b[:, 4, None, None] + (b[:, 5] - b[:, 4])[:, None, None] * u * np.ones_like(v), b[:, 6, None, None] + (b[:, 7] - b[:, 6])[:, None, None] * v * np.ones_like(u)], -1)
        cn = Z[:, None, None] - (np.sign(x) * cup * .8)[..., None] * 0 + np.sign(x)[..., None] * flip[..., None] * X[:, None, None] * cup + 0; cn = norm(cn); cn = np.where((cn @ UP)[..., None] < 0, -cn, cn) if soft < 1 else cn
        if center is not None: o = norm(V - np.asarray(center).reshape(-1, 1, 1, 3)); cn = norm(cn * (1 - soft) + o * soft)
        fl = np.broadcast_to(flex, n)[:, None, None] * np.ones_like(x) * (.6 + .4 * y); A = np.stack([np.ones_like(x), np.broadcast_to(tint, n)[:, None, None] * np.ones_like(x), fl, uni(0, 1, n)[:, None, None] * np.ones_like(x)], -1); k = cols * rows; i, j = np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing='ij'); q = (i * cols + j).ravel(); F = np.concatenate([np.stack([q, q + 1, q + cols + 1], 1), np.stack([q, q + cols + 1, q + cols], 1)]); F = (F[None] + np.arange(n)[:, None, None] * k).reshape(-1, 3)
        for a, w in zip('PNUAF', (V.reshape(-1, 3), cn.reshape(-1, 3), uv.reshape(-1, 2), A.reshape(-1, 4), F + s.ln)): s.L[a].append(w)
        s.ln += n * k; s.area.append((V.reshape(n, -1, 3).mean(1), size ** 2 * (b[:, 1] - b[:, 0]) * (b[:, 3] - b[:, 2]) * .55))
    def shade(s, cell=.4, k=.5, grid=None):
        """How much sky every point sees through the leaves around it."""
        if grid is None: p = np.concatenate([a for a, _ in s.area]); m = np.concatenate([b for _, b in s.area]); lo = p.min(0) - cell * 2; dim = np.ceil((p.max(0) - lo) / cell).astype(int) + 3; G = np.zeros(dim)
        if grid is None:
            for d in ([0, 0, 0], [.6, 0, 0], [-.6, 0, 0], [0, 0, .6], [0, 0, -.6], [0, .5, 0], [0, -.5, 0]): q = ((p + np.array(d) * np.sqrt(m)[:, None] * .5 - lo) / cell).astype(int).clip(0, dim - 1); np.add.at(G, tuple(q.T), m / 7)
            G /= cell ** 3; grid = (G, lo, cell)
        G, lo, cell = grid; dim = np.array(G.shape); n = 46; i = np.arange(n) + .5; y = 1 - 2 * i / n; a = i * 2.39996; D = np.stack([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)], 1); wt = .16 + np.clip(D[:, 1] + .25, 0, 1) ** .8
        for part in (s.L, s.W):
            for bi, P in enumerate(part['P']):
                N = part['N'][bi]; ao = np.zeros(len(P)); tw = np.zeros(len(P))
                for d, w in zip(D, wt):
                    f = w * np.clip(N @ d + .55, .05, 1); tau = np.zeros(len(P))
                    for t in np.arange(.7, 15) * cell * 1.25: q = ((P + d * t - lo) / cell).astype(int); ok = np.all((q >= 0) & (q < dim), 1); q = q.clip(0, dim - 1); tau += np.where(ok, G[tuple(q.T)], 0) * cell * 1.25
                    ao += f * np.exp(-k * tau); tw += f
                part['A'][bi][:, 0] = np.clip(ao / tw, 0, 1)
        return grid
def line(p, d, L, n=6, up=0., wob=.06, sag=0.):
    """A branch that starts along d and slowly turns upwards (or sags)."""
    P = [np.asarray(p, float)]; d = norm(np.asarray(d, float)); s = L / (n - 1)
    for i in range(n - 1): d = norm(d + UP * (up - sag) / (n - 1) + rng.normal(0, wob, 3)); P.append(P[-1] + d * s)
    return np.array(P)
at = lambda C, t: np.array([np.interp(t, np.linspace(0, 1, len(C)), C[:, i]) for i in range(3)]).T
tang = lambda C, t: norm(at(C, np.minimum(np.asarray(t) + .05, 1)) - at(C, np.maximum(np.asarray(t) - .05, 0)))
ROUND = lambda t: np.sin(np.pi * np.clip(.13 + .8 * t, 0, 1)) ** .62; TALL = lambda t: .75 * np.sin(np.pi * np.clip(.16 + .78 * t, 0, 1)) ** .7 + .2; EGG = lambda t: np.sin(np.pi * np.clip(.2 + .78 * t ** .8, 0, 1)) ** .8; PAD = lambda t: .55 + .5 * np.sin(np.pi * np.clip(t * .95, 0, 1))
def broad(tex, seed, H, W, base=.28, limbs=10, subs=8, per=5, size=1.45, form=ROUND, rise=(12, 62), up=.5, droop=.28, thick=1., far=False, sag=0., soft=.72, wob=.07, leafy=1., leadr=1.):
    """A spreading tree: trunk, limbs, side branches, twigs with leaf cards. far=True is the light version of the same tree."""
    global rng; rng = np.random.default_rng(seed); s = Plant(tex); r0 = H * .0195 * thick; T = line([0, -.3, 0], [uni(-.04, .04), 1, uni(-.04, .04)], H * .9 + .3, 10, .15, .035); R = lambda t: r0 * (1 - .9 * t ** .85) + .012; s.tube(T, R(np.linspace(0, 1, 10)), 6 if far else 11, (0, .1), .5); mid = np.array([0, H * (base + 1) / 2, 0]); P, D, Nn, S, C, Fl = [], [], [], [], [], []
    def twig(c, t, L, ctr, fl, sz):
        n = len(t); d = tang(c, t) + rng.normal(0, .55, (n, 3)) + UP * (.18 - sag * .5); P.append(at(c, t)); D.append(d); o = norm(at(c, t) - ctr); Nn.append(norm(o + UP * .5 + rng.normal(0, .45, (n, 3)))); S.append(sz * uni(.78, 1.2, n)); C.append(np.tile(ctr, (n, 1))); Fl.append(np.full(n, fl))
    az = uni(0, 6.28)
    for i in range(limbs):
        t = lerp(base, .9, (i + uni(.1, .9)) / limbs) / .93; az += 2.4 + uni(-.35, .35); q = np.clip((t * .93 - base) / (1 - base), 0, 1); el = math.radians(lerp(*rise, q) + uni(-8, 8)); L = W * form(q) * uni(.82, 1.12); d = np.array([math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)]); c = line(at(T, t), d, L, 7, up * (1 - q), wob, sag); rl = min(R(t) * .62, .014 * L * thick + .02); s.tube(c, np.linspace(rl, .014, 7), 4 if far else 7, (.1, .5)); ctr = mid * .62 + .38 * at(c, .6)
        for j in range(subs):
            q2 = .24 + .74 * (j + uni(.1, .9)) / subs; sd = 1 if j & 1 else -1; tg = tang(c, q2); side = norm(np.cross(tg, UP)) * sd; L2 = max(.5, L * .5 * (1.12 - q2 * .62) * uni(.75, 1.2)); d2 = tg * uni(.35, .9) + side * uni(.5, 1.05) + UP * uni(-.15, .6); c2 = line(at(c, q2), d2, L2, 5, up * .5, wob * 1.3, sag * 1.4)
            if not far: s.tube(c2, np.linspace(max(.012, rl * .42), .006, 5), 4, (.35, .8))
            n = max(1, round(per * leafy)); twig(c2, (np.arange(n) + uni(.15, 1, n)) / n * .8 + .2, L2, ctr, .8, size)
        twig(c, np.array([.82, 1.]), L, ctr, .7, size)
    n = max(3, limbs // 2); twig(T, np.linspace(.8, 1, n), 1, mid, .5, size * .95); P, D, Nn, S, C, Fl = map(np.concatenate, (P, D, Nn, S, C, Fl))
    if far: k = rng.permutation(len(P))[:int(len(P) * .3)]; P, D, Nn, S, C, Fl = P[k], D[k], Nn[k], S[k] * 1.62, C[k], Fl[k]
    s.cards(P, D, Nn, S, Fl, C, *((2, 2) if far else (3, 3)), droop=droop, cup=.0 if far else .22, soft=soft); return s
def spruce(seed, H, W, far=False, gap=.43, bottom=.06):
    """A cone of branches that come off the trunk in rings, each carrying flat sprays."""
    global rng; rng = np.random.default_rng(seed); s = Plant('spruce'); T = line([0, -.3, 0], [0, 1, 0], H + .3, 9, .1, .008); s.tube(T, np.linspace(H * .0155 + .03, .012, 9), 6 if far else 10, (0, .12), .55); P, D, Nn, S, Fl, Dr = [], [], [], [], [], []; y = H * bottom; az = 0
    while y < H * .985:
        t = y / H; L = (W * (1 - t) ** .82 * (.72 + .28 * ss(0, .16, t)) + .16); n = int(lerp(7, 4, t ** 1.4)) if not far else int(lerp(6, 4, t)); az += uni(.3, .9)
        for k in range(n):
            a = az + k / n * 6.283 + uni(-.22, .22); l = L * uni(.76, 1.14); el = lerp(-.32, .62, t ** 1.5) + uni(-.08, .08); d = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)]); p = at(T, (y + .3 + uni(-.12, .12)) / (H + .3)); c = line(p, d, l, 6, .26 * (1 - t), .03); side = np.cross(d, UP)
            if not far and l > .7: s.tube(c[:5], np.linspace(.008 + l * .0075, .007, 5), 4, (.1, .5))
            if far: P.append(p + d * l * .05); D.append(d + UP * .06); Nn.append(UP + rng.normal(0, .12, 3)); S.append(l * 1.28); Fl.append(.6); Dr.append(.12); continue
            sz = min(1.45, .42 + l * .42); P.append(at(c, max(0, 1 - sz * .86 / l))); D.append(tang(c, .9)); Nn.append(UP + rng.normal(0, .25, 3)); S.append(sz); Fl.append(.9); Dr.append(.14)
            m = int(l / .34); 
            for j in range(m):
                q = .16 + .7 * (j + uni(.2, .8)) / m; sd = 1 if j & 1 else -1; z = min(1.25, (.34 + (l * (1 - q)) * .62)) * uni(.85, 1.15); P.append(at(c, q)); D.append(tang(c, q) * uni(.55, .9) + side * sd * uni(.55, .9) + UP * uni(-.28, -.02)); Nn.append(UP + side * sd * uni(-.5, .9) + rng.normal(0, .25, 3)); S.append(z); Fl.append(.3 + .6 * q); Dr.append(uni(.12, .32))
        y += (gap if not far else gap * 1.9) * lerp(1.1, .7, t) * uni(.85, 1.15)
    for k in range(3 if far else 6): a = k * 2.1; P.append(np.array([0, H * (.955 - .012 * k), 0])); D.append([math.cos(a) * .45, 1, math.sin(a) * .45]); Nn.append([math.cos(a), .3, math.sin(a)]); S.append(.06 * H * (.7 + .1 * k)); Fl.append(.3); Dr.append(0)
    P = np.array(P); C = np.stack([P[:, 0] * 0, P[:, 1] - .55 * np.hypot(P[:, 0], P[:, 2]) - .3, P[:, 2] * 0], 1); s.cards(P, np.array(D, float), np.array(Nn, float), np.array(S), np.array(Fl), C, 3, 2 if far else 3, droop=np.array(Dr), cup=.62 if far else .34, soft=.5); return s
def palm(seed, H, n=26, far=False):
    global rng; rng = np.random.default_rng(seed); s = Plant('palm'); b = uni(.1, .3); T = line([0, -.3, 0], [b, 1, uni(-.1, .1)], H, 11, .35, .015); k = 6 if far else 12; r = np.linspace(H * .021 + .06, H * .0135 + .04, 11); s.tube(T, r, k, (0, .25), .5)
    if not far:
        for i in range(26): t = .12 + .87 * i / 26; p = at(T, t); d = tang(T, t); q = np.interp(t, np.linspace(0, 1, 11), r); s.tube(np.array([p, p + d * .05, p + d * .11]), [q * 1.02, q * 1.13, q * 1.0], 10, (t * .2, t * .2))
    top = T[-1]; m = n if not far else n * 2 // 3; a = np.arange(m) * 2.39996; e = np.linspace(1.25, -.55, m); D = np.stack([np.cos(a) * np.cos(e), np.sin(e), np.sin(a) * np.cos(e)], 1); N = np.stack([-np.cos(a) * np.sin(e), np.cos(e), -np.sin(a) * np.sin(e)], 1); s.cards(np.tile(top, (m, 1)) + D * .12, D, N + rng.normal(0, .12, (m, 3)), H * .24 + 1.75 * uni(.9, 1.1, m), .9, top - [0, 1.2, 0], 3, 4 if far else 8, droop=uni(.35, .62, m) * (1.1 - .3 * np.abs(e)), cup=.42, soft=.35, tint=np.where(e < -.3, .75, 0), wide=1.25 if far else 1.); return s
def bush(tex, seed, R, H, n=46, size=.75, far=False, stems=7, droop=.15, soft=.75):
    global rng; rng = np.random.default_rng(seed); s = Plant(tex); m = n if not far else n // 3; a = np.arange(m) * 2.39996; y = (np.arange(m) + .5) / m; rr = np.sqrt(1 - (y * .96) ** 2) * uni(.55, 1, m); P = np.stack([np.cos(a) * R * rr, H * y * .72 * uni(.7, 1.05, m), np.sin(a) * R * rr], 1) * .62; D = P / [R, H, R] + rng.normal(0, .3, (m, 3)) + UP * .42; s.cards(P, D, norm(P * [1, .6, 1] + rng.normal(0, .3, (m, 3)) + UP * .3), size * uni(.8, 1.2, m) * (1.5 if far else 1), .8, [0, -H * .15, 0], 2 if far else 3, 2, droop=droop, cup=0 if far else .2, soft=soft)
    if not far:
        for i in range(stems): k = i * m // stems; s.tube(np.array([[0, -.1, 0], P[k] * [.5, .4, .5], P[k]]), [.022, .016, .008], 4, (0, .6))
    return s
def clump(tex, seed, cells, size, n=5, lean=.35, spread=.12, far=False, droop=.05, soft=.0, up=.9):
    """Standing cards crossed over each other, for tall grass, flowers, ferns."""
    global rng; rng = np.random.default_rng(seed); s = Plant(tex); m = 2 if far else n; a = np.arange(m) / m * 3.1416 + uni(-.2, .2, m); N = np.stack([np.cos(a), np.zeros(m), np.sin(a)], 1); t = uni(0, 6.28, m); P = np.stack([np.cos(t), np.zeros(m), np.sin(t)], 1) * spread * size; D = UP + N * uni(-lean, lean, m)[:, None]; s.cards(P - UP * .03, D, N, size * uni(.85, 1.15, m), .9, None, 2 if far else 3, 2 if far else 3, droop=droop, cup=0 if far else .15, cells=np.asarray(cells)[np.arange(m) % len(cells)], soft=1)
    for q in range(len(s.L['N'])): s.L['N'][q] = norm(s.L['N'][q] * .25 + UP * up)
    return s
def ferns(seed, size, far=False):
    global rng; rng = np.random.default_rng(seed); s = Plant('fern'); m = 3 if far else 6; a = np.arange(m) / m * 6.283 + uni(-.3, .3, m); D = np.stack([np.cos(a) * .8, np.full(m, .75), np.sin(a) * .8], 1); N = np.stack([-np.cos(a) * .7, np.full(m, .8), -np.sin(a) * .7], 1); s.cards(D * .02, D, N, size * uni(.8, 1.15, m), .9, None, 3, 2 if far else 4, droop=.35, cup=.25, soft=1)
    for q in range(len(s.L['N'])): s.L['N'][q] = norm(s.L['N'][q] * .5 + UP * .7)
    return s
def cactus(seed, H, far=False):
    """Ribbed columns with arms. Everything is solid wood-type mesh."""
    global rng; rng = np.random.default_rng(seed); s = Plant(None); ribs = 9 if far else 15; sub = 2 if far else 4; K = ribs * sub
    def col(P, r, cap=True):
        P = np.asarray(P, float); n = len(P); T = norm(np.gradient(P, axis=0)); S = [norm(np.cross(T[0], [.3, .1, .95]))]
        for i in range(1, n): S.append(norm(S[-1] - T[i] * (S[-1] @ T[i])))
        S = np.array(S); U = np.cross(T, S); th = np.arange(K + 1) / K * 6.28319; rb = np.cos(th * ribs); pr = 1 + .13 * (np.abs(np.cos(th * ribs / 2)) ** .7 * 2 - 1); r = np.asarray(r)[:, None]; V = P[:, None] + (np.cos(th)[None, :, None] * S[:, None] + np.sin(th)[None, :, None] * U[:, None]) * (r * pr)[..., None]; dpr = np.gradient(pr, th); N = (np.cos(th)[:, None] * 1 + np.sin(th)[:, None] * dpr[:, None])[None] * S[:, None] + (np.sin(th)[:, None] - np.cos(th)[:, None] * dpr[:, None])[None] * U[:, None]; dr = np.gradient(r[:, 0]) / np.maximum(np.linalg.norm(np.gradient(P, axis=0), axis=1), 1e-3); N = norm(N - (dr[:, None, None] * T[:, None]).clip(-3, 3)); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); uv = np.stack(np.broadcast_arrays(th[None] / 6.28319 * ribs, d[:, None] * 4), -1); i, k = np.meshgrid(np.arange(n - 1), np.arange(K), indexing='ij'); q = (i * (K + 1) + k).ravel(); s.wood(V.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2), np.zeros(V.shape[0] * V.shape[1]), np.concatenate([np.stack([q, q + K + 2, q + 1], 1), np.stack([q, q + K + 1, q + K + 2], 1)])); g = (pr - pr.min()) / np.ptp(pr); s.W['A'][-1][:, 0] = np.tile(.38 + .62 * g, n); s.W['A'][-1][:, 1] = np.tile(g ** 6, n)
    dome = np.array([0, .25, .5, .7, .86, .96, 1.]); rd = np.sqrt(1 - dome ** 2).clip(.02); m = 4 if far else 8
    def up(p, h, r): y = np.concatenate([np.linspace(0, h, m), h + dome[1:] * r * 1.3]); rr = np.concatenate([np.linspace(r * .9, r, m), rd[1:] * r]); return np.stack([np.full(len(y), p[0]), p[1] + y, np.full(len(y), p[2])], 1), rr
    R = H * .036 + .06; col(*up([0, -.3, 0], H, R))
    for i in range(rng.integers(1, 4)):
        a = i * 2.3 + uni(0, 1); y = H * uni(.32, .55); o = R + .34 * uni(.8, 1.3); h = H * uni(.18, .42); q = np.linspace(0, 1, 6); d = np.array([math.cos(a), 0, math.sin(a)]); el = np.stack([d[0] * (R * .6 + (o - R * .6) * np.sin(q * 1.5708)), y + o * .6 * (1 - np.cos(q * 1.5708)), d[2] * (R * .6 + (o - R * .6) * np.sin(q * 1.5708))], 1); pu, ru = up(el[-1], h, R * .66); col(np.concatenate([el, pu[1:]]), np.concatenate([np.linspace(R * .5, R * .62, 6), ru[1:]]))
    return s
def agave(seed, R, n=34, far=False):
    global rng; rng = np.random.default_rng(seed); s = Plant(None); m = n if not far else n // 2; k = 5 if not far else 3
    for i in range(m):
        a = i * 2.39996; e = lerp(.12, 1.35, (i / m) ** 1.1); L = R * uni(.85, 1.1) * (1 - .25 * i / m); d = np.array([math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)]); x = np.array([-math.sin(a), 0, math.cos(a)]); z = np.cross(x, d); z = z if z[1] > 0 else -z; t = np.linspace(0, 1, k + 1); w = L * .13 * np.array([np.interp(q, [0, .3, .6, 1], [.6, .9, .85, .0]) for q in t]); c = d * (t * L)[:, None] + z * (.16 * L * t ** 2)[:, None] + d * .03; V = np.concatenate([c - x * w[:, None] + z * (w * .55)[:, None], c, c + x * w[:, None] + z * (w * .55)[:, None]]); N = norm(np.concatenate([z + x * .6, z, z - x * .6]).reshape(3, 3).repeat(k + 1, 0)); uv = np.stack([np.repeat([0, .5, 1], k + 1) * .3, np.tile(t, 3) * .5], 1); F = [f for j in range(k) for b in (0, k + 1) for f in ([b + j, b + k + 1 + j, b + k + 2 + j], [b + j, b + k + 2 + j, b + j + 1])]; s.wood(V, N, uv, np.zeros(len(V)), F); s.W['A'][-1][:, 0] = np.tile(.35 + .65 * t, 3) * lerp(1, .8, i / m); s.W['A'][-1][:, 1] = np.tile(t ** 8, 3)
    return s
def ico(sub):
    t = (1 + 5 ** .5) / 2; V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]; F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]; V = [norm(np.array(v, float)) for v in V]
    for _ in range(sub):
        c, G = {}, []
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in c: c[k] = len(V); V.append(norm(V[a] + V[b]))
            return c[k]
        for a, b, d in F: x, y, z = mid(a, b), mid(b, d), mid(d, a); G += [[a, x, z], [b, y, x], [d, z, y], [x, y, z]]
        F = G
    return np.array(V), np.array(F)
def smooth3(P, seed, f):
    """Smooth random value at points P, feature size 1/f."""
    r = np.random.default_rng(seed); T = r.random((16, 16, 16)); q = P * f + 50; i = np.floor(q).astype(int); t = q - i; t = t * t * (3 - 2 * t); g = lambda a, b, c: T[(i[:, 0] + a) % 16, (i[:, 1] + b) % 16, (i[:, 2] + c) % 16]; x = lambda b, c: lerp(g(0, b, c), g(1, b, c), t[:, 0]); y = lambda c: lerp(x(0, c), x(1, c), t[:, 1]); return lerp(y(0), y(1), t[:, 2]) * 2 - 1
def stone(seed, flat, layers=0, sub=4, far=False):
    """A boulder: a lump cut by random planes, then cracked, layered and roughened."""
    r = np.random.default_rng(seed); V, F = ico(2 if far else sub); S = V.copy(); V = V * (1 + .16 * smooth3(S, seed, 1.1)[:, None])
    for i in range(16): d = norm(r.normal(0, 1, 3)); c = r.uniform(.6, .92); e = np.clip(V @ d - c, 0, None); V = V - e[:, None] * d * .94
    if layers: ly = V[:, 1] * layers + smooth3(S, seed + 1, 1.5) * .5; f = ly - np.floor(ly); st = ss(0, .25, f) * ss(1, .8, f); V[:, [0, 2]] *= (1 - .09 * (1 - st) + .07 * (np.sin(np.floor(ly) * 12.9) * .5))[:, None]
    cr = np.abs(smooth3(S, seed + 2, 1.9)); V = V * (1 - .07 * np.exp(-(cr / .05) ** 2)[:, None] + .035 * smooth3(S, seed + 3, 4.)[:, None] + .016 * smooth3(S, seed + 4, 9.)[:, None]); V[:, 1] *= flat; n = np.zeros_like(V); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], fn)
    n = norm(n); adj = np.zeros(len(V)); cnt = np.zeros(len(V)); E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); dv = V[E[:, 1]] - V[E[:, 0]]; cv = np.einsum('ij,ij->i', n[E[:, 0]], dv) / np.maximum(np.linalg.norm(dv, axis=1), 1e-5); np.add.at(adj, E[:, 0], cv); np.add.at(cnt, E[:, 0], 1); cv = adj / cnt; ao = np.clip(1 - cv * 2.6, .35, 1.12) * lerp(.5, 1, ss(-.5 * flat, .25 * flat, V[:, 1])) * lerp(.72, 1, ss(-1, .4, n[:, 1])); s = Plant(None); s.wood(V, n, V[:, [0, 1]], np.zeros(len(V)), F); s.W['A'][0][:, 0] = np.clip(ao, 0, 1); return s
# ------------------------------------------------------------------ the collection: name, near version, far version
def both(f, *a, **k): return f(*a, **k), f(*a, far=True, **k)
def grove():
    yield 'spruceA', both(spruce, 11, 17.5, 3.5); yield 'spruceB', both(spruce, 12, 23, 3.9, gap=.5, bottom=.1); yield 'spruceC', both(spruce, 13, 11, 2.9, gap=.38, bottom=.03)
    yield 'pineA', both(broad, 'pine', 21, 17, 4.4, .52, 10, 7, 5, 1.35, PAD, (2, 50), .55, .0, 1.05, soft=.6, wob=.11); yield 'pineB', both(broad, 'pine', 22, 13, 4., .4, 10, 7, 5, 1.3, PAD, (4, 52), .6, 0., 1.1, soft=.6, wob=.12)
    yield 'oakA', both(broad, 'oak', 31, 14.5, 5.6, .24, 13, 9, 5, 1.55); yield 'oakB', both(broad, 'oak', 32, 11, 4.5, .26, 12, 8, 5, 1.35, EGG)
    yield 'mapleA', both(broad, 'maple', 41, 13, 4.9, .24, 13, 9, 5, 1.45, EGG); yield 'mapleB', both(broad, 'maple', 42, 9.5, 3.9, .26, 12, 8, 5, 1.25, ROUND)
    yield 'birch', both(broad, 'birch', 51, 14.5, 3.1, .26, 15, 7, 5, 1.2, TALL, (34, 66), .15, .5, .62, sag=.7); yield 'poplar', both(broad, 'birch', 52, 19, 2.5, .09, 26, 7, 4, 1.25, TALL, (62, 78), .3, .1, .8)
    yield 'dead', both(broad, 'bare', 61, 7.5, 3.1, .2, 9, 5, 2, 1.1, ROUND, (15, 60), .4, .0, 1.3, wob=.16, soft=.3)
    yield 'palmA', both(palm, 71, 9.5); yield 'palmB', both(palm, 72, 6.5, 24)
    yield 'bushA', both(bush, 'oak', 81, 1.15, 1.3, 52, .72); yield 'bushB', both(bush, 'olive', 82, .95, .95, 46, .66); yield 'bushR', both(bush, 'maple', 83, .9, 1.1, 42, .66); yield 'scrub', both(bush, 'bare', 84, .8, .8, 22, .8, soft=.3)
    yield 'fern', both(ferns, 91, .85); yield 'tall', both(clump, 'grassy', 92, [1, 0, 3], .95); yield 'gold', both(clump, 'grassy', 93, [2, 2, 2], .9); yield 'green', both(clump, 'grassy', 94, [0, 3, 0], .62); yield 'daisy', both(clump, 'flowers', 95, [0], .6, 4); yield 'poppy', both(clump, 'flowers', 96, [1], .66, 4); yield 'yellow', both(clump, 'flowers', 97, [2], .62, 4); yield 'violet', both(clump, 'flowers', 98, [3], .6, 4)
    yield 'cactusA', both(cactus, 101, 5.2); yield 'cactusB', both(cactus, 105, 3.4); yield 'agave', both(agave, 103, .85)
    for n, sd, fl, la in (('rockA', 111, .78, 0), ('rockB', 117, .56, 0), ('rockC', 113, .9, 4), ('rockD', 115, .5, 5), ('rockE', 119, 1.15, 0)): yield n, both(stone, sd, fl, la)
def pack():
    blob, head = bytearray(), {}
    def put(a): o = len(blob); blob.extend(a.tobytes()); blob.extend(b'\0' * (-len(blob) % 4)); return o
    def part(p):
        if not p['P']: return None
        P, N, U, A, F = (np.concatenate(p[k]) for k in 'PNUAF'); e = float(np.abs(P).max()); ue = float(max(np.abs(U).max(), 1e-3)); return dict(n=len(P), f=len(F) * 3, e=round(e, 4), ue=round(ue, 4), p=put(np.round(P / e * 32767).astype(np.int16)), nn=put(np.round(np.concatenate([norm(N), np.zeros((len(N), 1))], 1) * 127).astype(np.int8)), u=put(np.round(U / ue * 32767).astype(np.int16)), a=put(np.round(np.clip(A, 0, 1) * 255).astype(np.uint8)), i=put(F.astype(np.uint16 if len(P) < 65536 else np.uint32)), w=int(len(P) >= 65536))
    for name, (a, b) in grove():
        g = None
        if a.area: big = name[0] not in 'bfstgdpyv' or name[:3] in ('spr', 'pin', 'bir', 'pop', 'dea', 'pal'); c = .42 if big else .12; g = a.shade(c, {'spr': .62, 'pin': .8, 'pal': .5}.get(name[:3], .8) if big else .3); b.shade(c, grid=g, k={'spr': .62, 'pin': .8, 'pal': .5}.get(name[:3], .8) if big else .3)
        q = np.concatenate([np.concatenate(z) for z in (a.L['P'], a.W['P']) if z]); head[name] = dict(tex=a.tex, h=round(float(q[:, 1].max()), 3), r=round(float(np.hypot(q[:, 0], q[:, 2]).max()), 3), lod=[dict(leaf=part(x.L), wood=part(x.W)) for x in (a, b)]); ao = np.concatenate([np.concatenate(z) for z in (a.L['A'], a.W['A']) if z])[:, 0]; print(f'{name:9s}', [(l['leaf'] or {'f': 0})['f'] // 3 + (l['wood'] or {'f': 0})['f'] // 3 for l in head[name]['lod']], 'h', head[name]['h'], 'r', head[name]['r'], 'light', np.percentile(ao, [5, 50, 95]).round(2), flush=True)
    j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); raw = len(j).to_bytes(4, 'little') + j + bytes(blob); z = gzip.compress(raw, 9); h = hashlib.sha1(z).hexdigest()[:8]; [os.remove(f) for f in glob.glob(f'{OUT}/flora.*.bin')]; open(f'{OUT}/flora.{h}.bin', 'wb').write(z); print('file', h, len(z) // 1024, 'KB'); return h
if __name__ == '__main__': pack()
