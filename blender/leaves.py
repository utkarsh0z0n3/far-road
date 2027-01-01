"""blender python leaves.py name... : models twigs with every leaf or needle on them and photographs them for the tree cards.
Each picture holds four different twigs (2 x 2). Stem starts at the bottom middle of its cell. Colour + cut-out, and a surface-direction picture."""
import __main__ as _m, sys as _s
B = _m if hasattr(_m, "earth") else __import__("bake")
import numpy as np, math, sys, os, bpy
from PIL import Image
rng = np.random.default_rng(3); uni = rng.uniform
norm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
class Spray(B.Heap):
    def __init__(s): super().__init__(1); 
    def add(s, V, F, C): k, p = V.shape[:2]; s.V.append(V.reshape(-1, 3).astype(np.float32)); s.C.append(np.broadcast_to(C, V.shape).reshape(-1, 3).astype(np.float32)); s.F.append((np.asarray(F)[None] + np.arange(k)[:, None, None] * p).reshape(-1, 3) + s.n); s.n += k * p
def leaf(hp, P, D, U, size, shape, col, curl=.35, fold=.25, vary=.22):
    """Leaves at P, growing along D, facing U."""
    n = len(P); D = norm(D); S = norm(np.cross(D, U)); U = norm(np.cross(S, D)); m = len(shape); Q = np.concatenate([shape, [[.12, 0], [.45, 0], [.8, 0]]]); u, v = Q[:, 0][None], Q[:, 1][None] * uni(.85, 1.15, (n, 1)); cu = rng.normal(0, curl, (n, 1)); z = -np.abs(cu) * u ** 2 * .6 + fold * uni(.3, 1.2, (n, 1)) * np.abs(v); L = np.asarray(size).reshape(-1, 1, 1); V = P[:, None] + L * (u[..., None] * D[:, None] + v[..., None] * S[:, None] + z[..., None] * U[:, None]); mid = lambda i: m + (0 if shape[i % m][0] < .3 else 1 if shape[i % m][0] < .65 else 2); F = []
    for i in range(m):
        j = (i + 1) % m; F.append([i, j, mid(i)])
        if mid(i) != mid(j): F.append([j, mid(j), mid(i)])
    C = np.asarray(col)[:, None] * uni(1 - vary, 1 + vary, (n, 1, 1)) * np.ones((1, m + 3, 1)); C[:, m:] *= 1.22; hp.add(V, F, C * uni(.94, 1.06, (n, m + 3, 1)))
def needle(hp, P, D, L, w, col):
    """Flat thin needles that face upwards."""
    n = len(P); D = norm(D); S = norm(np.cross(D, rng.normal(0, .4, (n, 3)) + [0, 0, 1])); L = np.asarray(L).reshape(-1, 1); w = np.asarray(w).reshape(-1, 1); V = np.stack([P - S * w * .5, P + S * w * .5, P + D * L * .7 + S * w * .45, P + D * L, P + D * L * .7 - S * w * .45], 1); C = np.asarray(col)[:, None] * uni(.8, 1.2, (n, 1, 1)) * np.array([.75, .75, 1.05, 1.15, 1.05])[None, :, None]; hp.add(V, [[0, 1, 2], [0, 2, 4], [4, 2, 3]], C)
def stem(hp, P, r0, r1, col):
    """A tube through the points P."""
    P = np.asarray(P, float); n = len(P); T = norm(np.gradient(P, axis=0)); S = norm(np.cross(T, [0, 0, 1.])); U = np.cross(S, T); K = 6; a = np.arange(K) / K * 6.283; r = np.linspace(r0, r1, n)[:, None, None]; V = P[:, None] + r * (np.cos(a)[None, :, None] * S[:, None] + np.sin(a)[None, :, None] * U[:, None]); F = [f for i in range(n - 1) for k in range(K) for f in ([i * K + k, i * K + (k + 1) % K, (i + 1) * K + (k + 1) % K], [i * K + k, (i + 1) * K + (k + 1) % K, (i + 1) * K + k])]; hp.add(V.reshape(1, -1, 3), F, np.array(col) * uni(.8, 1.2, (1, n * K, 1)))
def curve(p, a, L, bend=0, n=10, z=0, sag=0):
    """A bent line in the picture plane, heading at angle a."""
    t = np.linspace(0, 1, n); h = a + bend * t; st = L / (n - 1); x = p[0] + np.concatenate([[0], np.cumsum(np.cos(h[:-1]) * st)]); y = p[1] + np.concatenate([[0], np.cumsum(np.sin(h[:-1]) * st)]); return np.stack([x, y, (p[2] if len(p) > 2 else 0) + z * t * L - sag * t * t * L], 1)
along = lambda C, t: np.stack([np.interp(t, np.linspace(0, 1, len(C)), C[:, i]) for i in range(3)], -1)
flow = lambda C, t: norm(along(C, np.clip(t + .02, 0, 1)) - along(C, np.clip(t - .02, 0, 1)))
UP = math.pi / 2; BR = [.11, .08, .055]
def pal(cols, n, w=None): P = np.array(cols, float); return P[rng.choice(len(P), n, p=None if w is None else np.array(w) / sum(w))]
def dress(hp, C, n, L, w, cols, spread=.9, t0=0., tipl=.7):
    """Needles all round a shoot."""
    t = uni(t0, 1, n) ** .92; a = uni(0, 6.283, n); T = flow(C, t); S = norm(np.cross(T, [0, 0, 1.])); U = np.cross(S, T); o = np.cos(a)[:, None] * S + np.sin(a)[:, None] * U * .8; needle(hp, along(C, t), T * uni(.55, 1.1, (n, 1)) + o * spread, L * uni(.7, 1.15, n) * (1 - (1 - tipl) * t), w, pal(cols, n))
def spruce(hp, v):      # a flat spray, one metre long
    G = [[.032, .07, .03], [.04, .085, .034], [.055, .1, .045], [.028, .058, .028]]; tip = [[.075, .135, .05], [.09, .15, .06]]; M = curve((0, 0), UP, .97, uni(-.1, .1), 24); stem(hp, M, .0085, .002, BR); dress(hp, M, 1500, .021, .0017, G); k = 21
    for i in range(k):
        t = .05 + .9 * i / k; side = 1 if i & 1 else -1; l = (.44 * (1 - t) ** .8 + .05) * uni(.8, 1.15) * (.55 + .45 * min(1, t * 5)); c = curve(along(M, t), UP + side * uni(.75, 1.0), l, -side * uni(.1, .45), 14, uni(-.05, .1)); stem(hp, c, .004, .0012, BR); dress(hp, c, int(2400 * l), .019, .0016, G); dress(hp, c, int(260 * l), .016, .0016, tip, .7, .85)
        for j in range(int(l / .036)):
            q = .14 + .8 * j / (l / .036); s2 = 1 if j & 1 else -1; l2 = l * .42 * (1 - q) ** .7 + .022; c2 = curve(along(c, q), UP + side * .85 + s2 * uni(.6, .9), l2 * uni(.8, 1.2), -s2 * .3, 8, uni(-.12, .15)); stem(hp, c2, .0016, .0008, BR); dress(hp, c2, int(2300 * l2), .016, .0015, G); dress(hp, c2, int(30 + 300 * l2), .014, .0015, tip, .7, .75)
def pine(hp, v):        # open twig with brushes of long needles
    G = [[.05, .09, .035], [.065, .11, .045], [.08, .125, .05], [.04, .075, .032]]; M = curve((0, 0), UP, .74, uni(-.15, .15), 20); stem(hp, M, .011, .004, [.16, .1, .06]); ends = [(M, 1.)]
    for i in range(11): t = .2 + .07 * i; side = 1 if i & 1 else -1; l = (.36 - .22 * t) * uni(.8, 1.2); c = curve(along(M, t), UP + side * uni(.65, 1.0), l, -side * uni(.3, .8), 10, uni(-.1, .2)); stem(hp, c, .0055, .003, [.16, .1, .06]); ends.append((c, .8))
    for c, k in ends: dress(hp, c, int(1500 * k), .095, .0019, G, .75, .45, .9); dress(hp, c, int(420 * k), .05, .0018, [[.1, .15, .06]], .5, .9)
def twigged(hp, v, cols, w, size, shape, n1=9, n2=5, per=5, droop=0., dens=1., ln=.8, fold=.25):
    """Broad leaves along a branching twig."""
    M = curve((0, 0), UP, ln, uni(-.25, .25), 16); stem(hp, M, .009, .002, BR); cs = [M]
    for i in range(n1):
        t = .14 + .8 * i / n1; side = 1 if i & 1 else -1; l = ln * (.58 * (1 - t) ** .6 + .12) * uni(.8, 1.15); c = curve(along(M, t), UP + side * uni(.6, 1.15), l, -side * uni(.1, .7), 10, uni(-.2, .25)); stem(hp, c, .0045, .0015, BR); cs.append(c)
        for j in range(n2): q = .25 + .7 * j / n2; s2 = 1 if j & 1 else -1; c2 = curve(along(c, q), UP + side * .8 + s2 * uni(.5, 1.2), l * .38 * (1.15 - q), -s2 * .4, 6, uni(-.3, .4)); stem(hp, c2, .002, .001, BR); cs.append(c2)
    for c in cs:
        L = np.linalg.norm(np.diff(c, axis=0), axis=1).sum(); n = max(2, int(L / size * per * dens)); t = uni(.18, 1, n); s = np.where(np.arange(n) & 1, 1., -1.)[:, None]; T = flow(c, t); S = np.cross(T, [0, 0, 1.]); D = T * uni(.3, 1.1, (n, 1)) + S * s * uni(.4, 1.2, (n, 1)) + np.stack([np.zeros(n), np.full(n, -droop), rng.normal(.1, .35, n)], 1); U = rng.normal(0, .42, (n, 3)) + [0, 0, 1]; P = along(c, t) + norm(D) * size * .12 + np.array([0, 0, 1]) * uni(-.02, .05, (n, 1)); leaf(hp, P, D, U, size * uni(.65, 1.2, n), shape, pal(cols, n, w), fold=fold)
OAK = np.array([[0, 0], [.14, .03], [.22, .1], [.31, .17], [.37, .12], [.45, .2], [.54, .26], [.6, .18], [.69, .23], [.78, .2], [.83, .13], [.92, .1], [1, 0], [.92, -.1], [.83, -.13], [.78, -.2], [.69, -.23], [.6, -.18], [.54, -.26], [.45, -.2], [.37, -.12], [.31, -.17], [.22, -.1], [.14, -.03]])
TRI = np.array([[0, 0], [.1, .02], [.16, .22], [.28, .31], [.45, .27], [.68, .15], [1, 0], [.68, -.15], [.45, -.27], [.28, -.31], [.16, -.22], [.1, -.02]])
MAP = np.array([[0, 0], [.16, .03], [.1, .2], [.02, .34], [.2, .32], [.26, .44], [.36, .36], [.52, .48], [.5, .3], [.58, .16], [.68, .22], [.74, .14], [.84, .13], [1, 0], [.84, -.13], [.74, -.14], [.68, -.22], [.58, -.16], [.5, -.3], [.52, -.48], [.36, -.36], [.26, -.44], [.2, -.32], [.02, -.34], [.1, -.2], [.16, -.03]])
LONG = np.array([[0, 0], [.1, .03], [.3, .07], [.55, .075], [.8, .045], [1, 0], [.8, -.045], [.55, -.075], [.3, -.07], [.1, -.03]])
def oak(hp, v): twigged(hp, v, [[.07, .12, .025], [.09, .145, .03], [.055, .1, .022], [.12, .165, .04]], [3, 3, 2, 1.5], .072, OAK, 11, 6, 5, dens=1.3)
def birch(hp, v): twigged(hp, v, [[.1, .155, .03], [.13, .185, .04], [.08, .13, .028], [.2, .2, .05]], [3, 3, 2, .6], .05, TRI, 11, 6, 4.6, .5)
def maple(hp, v): twigged(hp, v, [[.5, .13, .025], [.58, .22, .035], [.42, .075, .02], [.6, .36, .06], [.36, .2, .05]], [3, 3, 2, 2, 1], .08, MAP, 11, 6, 5, dens=1.05)
def olive(hp, v): twigged(hp, v, [[.15, .17, .09], [.19, .205, .12], [.115, .135, .065], [.26, .27, .19]], None, .075, LONG * [1, 1.25], 9, 5, 5)
def bare(hp, v):        # dry twigs with almost no leaves
    def grow(p, a, L, r, d):
        c = curve(p, a, L, uni(-.5, .5), 8, uni(-.2, .2)); stem(hp, c, r, r * .5, [.21, .175, .135])
        if d: [grow(along(c, uni(.25, 1)), a + uni(-.95, .95), L * uni(.45, .8), r * .55, d - 1) for _ in range(5 if d > 1 else 4)]
    for k in range(4): grow((uni(-.03, .03), 0, 0), UP + uni(-.55, .55), uni(.35, .5), .0075, 3)
def palm(hp, v):        # one frond, cell is half as wide
    M = curve((0, 0), UP, .97, uni(-.05, .05), 24); stem(hp, M, .011, .002, [.2, .19, .07]); n = 190; t = np.repeat(np.linspace(.1, .995, n // 2), 2); s = np.where(np.arange(n) & 1, 1., -1.)[:, None]; T = flow(M, t); S = np.cross(T, [0, 0, 1.]); l = .235 * np.sin(np.pi * np.clip(t * .82 + .14, 0, 1)) ** .75 * uni(.85, 1.1, n); leaf(hp, along(M, t), T * (.55 + .7 * t[:, None]) + S * s + [0, 0, -.12], np.array([[0, 0, 1.]]) + S * s * .5, l, LONG * [1, .5], pal([[.09, .145, .035], [.12, .175, .045], [.075, .12, .03], [.2, .18, .06]], n, [3, 3, 3, .5]), .3, .5)
def fern(hp, v):
    for k in range(7):
        a = UP + (k - 3) * .33 + uni(-.1, .1); L = (.92 - abs(k - 3) * .1) * uni(.85, 1.0); M = curve((0, 0, .02 * (k % 3)), a, L, (k - 3) * .14, 18); stem(hp, M, .005, .001, [.14, .13, .05])
        for i in range(44): t = .16 + .83 * i / 44; s = 1 if i & 1 else -1; l = .17 * L * math.sin(math.pi * min(1, (t - .1) * .95 + .1)) ** .8 + .01; c = curve(along(M, t), a + (k - 3) * .14 * t + s * 1.15, l, -s * .25, 6); n = max(4, int(l / .0085)); q = np.linspace(.05, 1, n); T = flow(c, q); S = np.cross(T, [0, 0, 1.]) * np.where(np.arange(n) & 1, 1., -1.)[:, None]; leaf(hp, along(c, q), T * .5 + S, np.tile([0, 0, 1.], (n, 1)) + rng.normal(0, .2, (n, 3)), .026 * (1.15 - q) + .004, B.OVAL * [1, 1.1], pal([[.085, .15, .03], [.11, .175, .04], [.065, .12, .025]], n), .2, .1)
def tuft(hp, v, cols, w, n=150, hmax=.95, wid=.009, head=None, lean=.5):
    """A standing clump of grass seen from the side."""
    for i in range(n):
        x = rng.normal(0, .13); a = UP - x * 1.3 + rng.normal(0, .16); L = hmax * uni(.35, 1) ** .8; b = rng.choice([-1, 1]) * uni(.1, 1.1) * lean * 1.6; c = curve((x, 0, uni(-.1, .1)), a, L, b, 12); W = wid * uni(.6, 1.2); t = np.linspace(0, 1, 12); S = norm(np.stack([-flow(c, t)[:, 1], flow(c, t)[:, 0], np.full(12, uni(-.6, .6))], 1)); k = (W * .5 * (1 - t ** 2.4) * (.55 + .45 * np.minimum(1, t * 4)))[:, None]; V = np.stack([c - S * k, c + S * k], 1).reshape(1, -1, 3); F = [f for j in range(11) for f in ([j * 2, j * 2 + 1, j * 2 + 3], [j * 2, j * 2 + 3, j * 2 + 2])]; col = pal(cols, 1, w)[0]; g = (.42 + .75 * t ** .7)[None, :, None]; hp.add(V, F, np.repeat(col[None, None] * g, 2, 1) * uni(.8, 1.2))
        if head and rng.random() < head[0]: head[1](hp, c, v)
def seed(hp, c, v): n = 60; t = uni(.8, 1, n); T = flow(c, t); a = uni(0, 6.28, n); leaf(hp, along(c, t), T + np.stack([np.cos(a), np.zeros(n), np.sin(a)], 1) * .5, rng.normal(0, 1, (n, 3)), .026, B.OVAL, pal([[.36, .27, .13], [.3, .22, .1]], n))
def bloom(cols, size, petals, heart=(.55, .38, .04), cup=.25):
    def f(hp, c, v):
        p = c[-1] + [0, 0, .12]; a = np.arange(petals) / petals * 6.283 + uni(0, 1); ti = uni(-.5, .5); D = np.stack([np.cos(a), np.sin(a) * .75, np.sin(a + ti) * .5 + cup], 1); col = np.array(cols[v % len(cols)]); leaf(hp, np.tile(p, (petals, 1)), D, np.tile([0, .3, 1.], (petals, 1)), size, B.OVAL * [1, 1.15], np.tile(col, (petals, 1)), .2, .1, .12); n = 26; q = uni(0, 6.28, n); r = size * .2 * np.sqrt(uni(0, 1, n)); leaf(hp, p + np.stack([np.cos(q) * r, np.sin(q) * r * .75, np.full(n, .01)], 1), rng.normal(0, 1, (n, 3)), np.tile([0, 0, 1.], (n, 1)), size * .13, B.OVAL * [1, 1.6], np.tile(heart, (n, 1)))
    return f
GR = [[.075, .125, .025], [.1, .15, .035], [.06, .1, .022], [.14, .16, .05]]; DR = [[.33, .255, .12], [.27, .2, .09], [.38, .31, .16], [.2, .17, .07]]
def grassy(hp, v): (lambda: tuft(hp, v, GR, [3, 3, 2, 1], 190, .9, .012), lambda: tuft(hp, v, GR, [3, 3, 2, 1], 150, .96, .01, (.3, seed), .35), lambda: tuft(hp, v, DR, None, 170, .92, .009, (.3, seed), .4), lambda: tuft(hp, v, GR + DR, [3, 2, 2, 1, 1.5, 1, 1, 1], 170, .8, .011, None, .7))[v]()
def flowers(hp, v): hd = [bloom([[.75, .76, .72]], .07, 13), bloom([[.62, .035, .02]], .085, 5, (.02, .02, .02), .5), bloom([[.68, .46, .03]], .06, 9, (.4, .24, .02)), bloom([[.24, .13, .5]], .055, 7, (.5, .42, .1), .6)][v]; tuft(hp, v, GR, [3, 3, 2, 1], 90, .62, .01); tuft(hp, v, GR, [3, 3, 2, 1], 24, .93, .006, (.85, hd), .25)
# ------------------------------------------------------------------ photographs
WIDE = {'palm': (4, 1, .5)}     # cells across, cells up, cell width in units
def photo(name, S=1024):
    nx, ny, cw = WIDE.get(name, (2, 2, 1.)); W = S // nx; H = S // ny; col = np.zeros((S, S, 4)); nor = np.zeros((S, S, 3))
    for v in range(nx * ny):
        B.rng = np.random.default_rng(v + 7); hp = Spray(); globals()[name](hp, v); me = hp.mesh(); K = 2; z = (-.4, .6); 
        sc = bpy.context.scene; c, h, n = shoot3(me, W * K, H * K, (0, .5), 1.0, z); a = c[..., 3]; A = a.reshape(H, K, W, K).mean((1, 3)); d = h[..., 0] * (z[1] - z[0]) + z[0]; d = np.where(a > .5, d, np.nan); from scipy.ndimage import uniform_filter; f = np.nan_to_num(d, nan=0); m = (~np.isnan(d)).astype(float); ao = np.ones_like(f)
        for s, k in ((9, .35), (31, .45), (91, .4)): me_ = uniform_filter(f, s) / np.maximum(uniform_filter(m, s), 1e-3); ao *= 1 - k * np.clip((me_ - f) / (.0011 * s), 0, 1)
        rgb = c[..., :3] * np.clip(ao, .3, 1)[..., None]; dn = lambda q: (q * a[..., None]).reshape(H, K, W, K, 3).sum((1, 3)) / np.maximum(a.reshape(H, K, W, K).sum((1, 3)), 1e-4)[..., None]; y, x = (v // nx) * H, (v % nx) * W; col[y:y + H, x:x + W, :3] = dn(rgb); col[y:y + H, x:x + W, 3] = A; nn = n[..., :3] * 2 - 1; nn = np.where(nn[..., 2:] < 0, -nn, nn); nor[y:y + H, x:x + W] = dn(nn)
    # Colour is spread outwards into the empty parts, so edges do not go dark when the picture is shrunk.
    from scipy.ndimage import gaussian_filter; A = col[..., 3]; out, on = col[..., :3].copy(), nor.copy(); done = A > .35; mean = col[..., :3][done].mean(0); fill = np.tile(mean, (S, S, 1)); fn = np.tile([0, 0, 1.], (S, S, 1))
    for s in (40, 16, 6, 2): w = gaussian_filter(np.where(done, 1., 0), s, mode='wrap'); k = np.clip(w * 30, 0, 1)[..., None]; fill = np.where(k > 0, fill * (1 - k) + k * np.stack([gaussian_filter(np.where(done, col[..., i], 0), s, mode='wrap') for i in range(3)], -1) / np.maximum(w, 1e-6)[..., None], fill); fn = fn * (1 - k) + k * np.stack([gaussian_filter(np.where(done, nor[..., i], 0), s, mode='wrap') for i in range(3)], -1) / np.maximum(w, 1e-6)[..., None]
    out = np.where(done[..., None], col[..., :3], fill); on = np.where(done[..., None], nor, fn); on = norm(on + [0, 0, .15]); rgba = np.concatenate([np.clip(B.srgb(out), 0, 1), A[..., None]], -1); Image.fromarray((rgba * 255 + .5).astype(np.uint8), 'RGBA').save(f'{B.OUT}/l_{name}.webp', quality=86, method=6, exact=True, alpha_quality=92); Image.fromarray(((on * .5 + .5) * 255 + .5).astype(np.uint8)).save(f'{B.OUT}/l_{name}_n.webp', quality=84, method=6); print(name, 'cover', round(float((A > .5).mean()), 3), 'mean', mean.round(3), [os.path.getsize(f'{B.OUT}/l_{name}{t}.webp') // 1024 for t in ('', '_n')], flush=True)
def shoot3(me, W, H, center, scale, z):
    """Colour, height and direction of every surface, seen straight on."""
    hold = B.shoot(me, W, H, center, scale, z, 8, True, passes=('col', 'hgt')); m = bpy.data.materials.new('n'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); g = t.nodes.new('ShaderNodeNewGeometry'); a = t.nodes.new('ShaderNodeVectorMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = (.5,) * 3; a.inputs[2].default_value = (.5,) * 3; t.links.new(g.outputs['Normal'], a.inputs[0]); t.links.new(a.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); me.materials.clear(); me.materials.append(m); f = f'/tmp/n_{os.getpid()}.exr'; bpy.context.scene.render.filepath = f; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color'; px = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); return hold[0], hold[1], px.reshape(H, W, 4)[::-1].copy()
if __name__ == '__main__':
    for n in sys.argv[1:]: photo(n)
