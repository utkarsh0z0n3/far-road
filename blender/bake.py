"""blender python bake.py name [size] : models a patch of ground out of real blades, leaves and stones, and photographs it from above.
Every patch repeats without a seam, because anything that crosses one edge is also placed at the opposite edge."""
import bpy, sys, os, math, numpy as np, addon_utils
from PIL import Image
addon_utils.enable('cycles'); OUT = '../drive/tex'; rng = np.random.default_rng(5)
lerp = lambda a, b, t: a + (b - a) * t
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def noise(n, beta, lo=1, hi=None, seed=0, stretch=(1, 1)):
    """Repeating random texture with a chosen roughness, values about -1..1."""
    r = np.random.default_rng(seed); f = np.fft.fft2(r.standard_normal((n, n))); k = np.fft.fftfreq(n) * n; K = np.hypot(k[:, None] * stretch[1], k[None] * stretch[0]); K[0, 0] = 1; a = K ** -beta * (K >= lo) * ((K <= hi) if hi else 1); a[0, 0] = 0; v = np.real(np.fft.ifft2(f * a)); return v / v.std() / 2.2
def worley(n, count, seed=0, k=2):
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed); p = r.random((count, 2)); t = cKDTree(p, boxsize=1.0000001); g = (np.arange(n) + .5) / n; Y, X = np.meshgrid(g, g, indexing='ij'); d, i = t.query(np.stack([X.ravel(), Y.ravel()], 1), k=k, workers=-1); return d.reshape(n, n, k) * math.sqrt(count), i.reshape(n, n, k), p
def at(tex, x, y, T): n = tex.shape[0]; return tex[(y / T * n).astype(int) % n, (x / T * n).astype(int) % n]
class Heap:
    """Collects many small pieces into one mesh: points, triangles and a colour for every point."""
    def __init__(s, T, margin=.15): s.T, s.m = T, margin; s.V, s.F, s.C, s.n = [], [], [], 0
    def put(s, V, F, C):
        """V [count, points, 3], F [tris, 3], C [count, points, 3]; pieces over an edge are repeated on the other side."""
        c = V[:, :, :2].mean(1)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                q = c + np.array([dx, dy]) * s.T; ok = np.all((q > -s.m) & (q < s.T + s.m), 1)
                if not ok.any(): continue
                v = V[ok] + np.array([dx * s.T, dy * s.T, 0]); k, p = v.shape[:2]; s.V.append(v.reshape(-1, 3).astype(np.float32)); s.C.append(C[ok].reshape(-1, 3).astype(np.float32)); s.F.append((F[None] + np.arange(k)[:, None, None] * p).reshape(-1, 3) + s.n); s.n += k * p
    def ground(s, H, C, n):
        """Bare earth from a height picture."""
        N = H.shape[0]; i = np.arange(-int(n * .04), n + int(n * .04) + 1); x = i / n * s.T; g = (i * N // n) % N; X, Y = np.meshgrid(x, x); V = np.stack([X, Y, H[np.ix_(g, g)]], -1).reshape(1, -1, 3); m = len(i); a = (np.arange(m - 1)[:, None] * m + np.arange(m - 1)[None]).ravel(); F = np.concatenate([np.stack([a, a + 1, a + m + 1], 1), np.stack([a, a + m + 1, a + m], 1)]); s.V.append(V[0].astype(np.float32)); s.C.append(C[np.ix_(g, g)].reshape(-1, 3).astype(np.float32)); s.F.append(F + s.n); s.n += m * m
    def mesh(s):
        V, F, C = np.concatenate(s.V), np.concatenate(s.F), np.concatenate(s.C); me = bpy.data.meshes.new('heap'); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel()); me.loops.add(len(F) * 3); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, len(F) * 3, 3, dtype=np.int32)); me.update(calc_edges=True); a = me.attributes.new('col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1), np.float32)], 1).ravel()); print('tris', len(F), flush=True); return me
def shoot(me, W, H, center, scale, z=(0, 1), samples=10, alpha=False, side=False, passes=('col', 'hgt')):
    """Flat photograph without lighting: colour, height, or direction of each surface."""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    sc = bpy.context.scene; ob = bpy.data.objects.new('o', me); sc.collection.objects.link(ob); cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = scale; cam.sensor_fit = 'VERTICAL' if alpha else 'AUTO'; cam.clip_end = 100; co = bpy.data.objects.new('c', cam); co.location = (center[0], center[1], 20) if not side else (center[0], -20, center[1]); co.rotation_euler = (0, 0, 0) if not side else (math.pi / 2, 0, 0); sc.collection.objects.link(co); sc.camera = co
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 0; sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.3; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.resolution_percentage = 100; sc.render.film_transparent = alpha; sc.view_settings.view_transform = 'Raw' if 'Raw' in [v.name for v in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items] else 'Standard'; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '32'; out = []
    wd = bpy.data.worlds.get('k') or bpy.data.worlds.new('k'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[1].default_value = 0
    for p in passes:
        m = bpy.data.materials.new(p); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); t.links.new(e.outputs[0], o.inputs[0])
        if p == 'col': a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'col'; t.links.new(a.outputs['Color'], e.inputs[0])
        elif p == 'hgt': g = t.nodes.new('ShaderNodeNewGeometry'); s = t.nodes.new('ShaderNodeSeparateXYZ'); r = t.nodes.new('ShaderNodeMapRange'); t.links.new(g.outputs['Position'], s.inputs[0]); t.links.new(s.outputs['Y' if side else 'Z'], r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value = z; t.links.new(r.outputs[0], e.inputs[0])
        me.materials.clear(); me.materials.append(m); f = f'/tmp/bake_{os.getpid()}.exr'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color'; px = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); out.append(px.reshape(H, W, 4)[::-1].copy()); print('shot', p, flush=True)
    return out
def blurw(a, s):
    n = a.shape[0]; k = np.fft.fftfreq(n); g = np.exp(-2 * (np.pi * s) ** 2 * (k[:, None] ** 2 + k[None] ** 2)); return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
def hollow(h, size):
    """Darkening in gaps between things, from the height picture."""
    o = np.ones_like(h); n = h.shape[0] / 2048
    for s, k in ((2, .5), (6, .6), (18, .6), (50, .4)): d = np.clip(blurw(h, s * n) - h, 0, None) / size; o *= 1 - k * np.clip(d * 2.2, 0, 1)
    return o
srgb = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
def save(name, col, h, mean=None, sizes=(2048, 1024)):
    """Colour picture and a grey height picture, at two sizes."""
    if mean is not None: col = col * (np.array(mean) / col.mean((0, 1)))
    c = Image.fromarray((np.clip(srgb(col), 0, 1) * 255 + .5).astype(np.uint8)); lo, hi = np.percentile(h, .2), np.percentile(h, 99.8); g = Image.fromarray((np.clip((h - lo) / (hi - lo), 0, 1) * 255 + rng.random(h.shape) - .0).clip(0, 255).astype(np.uint8))
    for s in sizes: tag = '' if s == 2048 else '_s'; c.resize((s, s), Image.LANCZOS).save(f'{OUT}/{name}{tag}.webp', quality=84, method=6); g.resize((s, s), Image.LANCZOS).save(f'{OUT}/{name}_h{tag}.webp', quality=88, method=6)
    print(name, 'mean', col.mean((0, 1)).round(3), 'range', round(float(hi - lo), 4), [os.path.getsize(f'{OUT}/{name}{t}.webp') // 1024 for t in ('', '_h', '_s')], flush=True)
# ------------------------------------------------------------------ pieces
def blades(n, T, L, W, lift, col, H, dens=None, curl=1.1, tip=.6):
    """Grass blades: bent strips. L, W, lift are (min, max)."""
    x, y = rng.random((2, n * 3)) * T
    if dens is not None: k = rng.random(len(x)) < at(dens, x, y, T); x, y = x[k], y[k]
    x, y = x[:n], y[:n]; n = len(x); l = rng.uniform(*L, n); w = rng.uniform(*W, n); a = rng.random(n) * 2 * np.pi; e = np.radians(rng.uniform(*lift, n)); c = rng.uniform(.3, 1, n) * curl; z = at(H, x, y, T) - .002; S = 4; V = np.zeros((n, S * 2 + 1, 3)); px, pz = np.zeros(n), np.zeros(n); tw = rng.uniform(-.8, .8, n)
    for i in range(S + 1):
        t = i / S; wi = w * (1 - t ** 2.2) * .5; cx = x + np.cos(a) * px; cy = y + np.sin(a) * px
        if i < S:
            for k, sg in enumerate((-1, 1)): V[:, i * 2 + k] = np.stack([cx - np.sin(a) * wi * sg, cy + np.cos(a) * wi * sg, z + pz + sg * wi * tw], 1)
        else: V[:, -1] = np.stack([cx, cy, z + pz], 1)
        q = e - c * t * 1.5; px = px + np.cos(q) * l / S; pz = np.maximum(pz + np.sin(q) * l / S, .001)
    F = []; [F.extend([[i * 2, i * 2 + 1, i * 2 + 3], [i * 2, i * 2 + 3, i * 2 + 2]]) for i in range(S - 1)]; F.append([S * 2 - 2, S * 2 - 1, S * 2]); t = np.repeat(np.arange(S + 1) / S, 2)[:S * 2 + 1]; C = col(x, y, n)[:, None] * lerp(.45, 1.15, t ** .7)[None, :, None] * rng.uniform(.8, 1.2, (n, 1, 1)); C[:, 1::2] *= .86; return V, np.array(F), C
OVAL = np.array([[0, 0], [.13, .1], [.25, .24], [.33, .24], [.5, .29], [.62, .2], [.78, .16], [1, 0], [.78, -.16], [.62, -.2], [.5, -.29], [.33, -.24], [.25, -.24], [.13, -.1]])
LOBE = np.array([[0, 0], [.12, .05], [.17, .2], [.28, .22], [.3, .1], [.4, .13], [.48, .34], [.58, .33], [.6, .15], [.7, .14], [.77, .25], [.85, .2], [.87, .08], [1, 0], [.87, -.08], [.85, -.2], [.77, -.25], [.7, -.14], [.6, -.15], [.58, -.33], [.48, -.34], [.4, -.13], [.3, -.1], [.28, -.22], [.17, -.2], [.12, -.05]])
def leaves(n, T, size, col, H, shape=OVAL, lie=.02, curl=.5, dens=None):
    x, y = rng.random((2, n * 3)) * T
    if dens is not None: k = rng.random(len(x)) < at(dens, x, y, T); x, y = x[k], y[k]
    x, y = x[:n], y[:n]; n = len(x); m = len(shape); s = rng.uniform(*size, n); a = rng.random(n) * 6.283; P = np.concatenate([shape, [[.1, 0], [.45, 0], [.8, 0]]]); u = (P[:, 0] - .5)[None] * s[:, None]; v = P[:, 1][None] * s[:, None] * rng.uniform(.85, 1.15, (n, 1)); cu = rng.uniform(-curl, curl, (n, 1)); cv = rng.uniform(.1, 1, (n, 1)) * curl * rng.choice([-1, 1], (n, 1)); z = cu * u ** 2 / s[:, None] * 2 + cv * v ** 2 / s[:, None] * 5; tx, ty = rng.normal(0, .22, (2, n, 1)); z = z + u * tx + v * ty; z = z - z.min(1, keepdims=True) + at(H, x, y, T)[:, None] + rng.random((n, 1)) * lie; ca, sa = np.cos(a)[:, None], np.sin(a)[:, None]; V = np.stack([x[:, None] + ca * u - sa * v, y[:, None] + sa * u + ca * v, z], -1); mid = lambda i: m + (0 if shape[i % m][0] < .3 else 1 if shape[i % m][0] < .65 else 2)
    F = []; 
    for i in range(m):
        j = (i + 1) % m; F.append([i, j, mid(i)]); 
        if mid(i) != mid(j): F.append([j, mid(j), mid(i)])
    C = col(x, y, n)[:, None] * rng.uniform(.75, 1.2, (n, 1, 1)) * np.ones((1, m + 3, 1)); C[:, m:] *= .72; C[:, :m] *= rng.uniform(.85, 1.1, (n, m, 1)); return V, np.array(F), C
def ico(sub):
    import bmesh; b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=sub, radius=1); V = np.array([v.co[:] for v in b.verts]); F = np.array([[v.index for v in f.verts] for f in b.faces]); b.free(); return V, F
def stones(n, T, size, col, H, sub=2, flat=(.5, .8), sink=.35, power=2.2, dens=None, level=None):
    S, F = ico(sub); x, y = rng.random((2, n * 3)) * T
    if dens is not None: k = rng.random(len(x)) < at(dens, x, y, T); x, y = x[k], y[k]
    x, y = x[:n], y[:n]; n = len(x); s = size[0] + (size[1] - size[0]) * rng.random(n) ** power; D = rng.normal(0, 1, (n, 5, 3)); D /= np.linalg.norm(D, axis=-1, keepdims=True); d = np.einsum('pk,njk->npj', S, D); cut = rng.uniform(.55, .85, (n, 1, 5)); V = S[None] * np.ones((n, 1, 1))
    for j in range(5): V -= (np.clip(d[:, :, j] - cut[:, :, j], 0, None) * .9)[..., None] * D[:, None, j]
    V = V * np.stack([rng.uniform(.8, 1.25, n), rng.uniform(.7, 1, n), rng.uniform(*flat, n)], 1)[:, None]; a = rng.random(n) * 6.283; ca, sa = np.cos(a)[:, None], np.sin(a)[:, None]; X = (V[..., 0] * ca - V[..., 1] * sa) * s[:, None] / 2 + x[:, None]; Y = (V[..., 0] * sa + V[..., 1] * ca) * s[:, None] / 2 + y[:, None]; Z = V[..., 2] * s[:, None] / 2; Z = Z + (at(H, x, y, T) + s * (.25 - sink * .5))[:, None] if level is None else Z - Z.max(1, keepdims=True) + (level + rng.normal(0, .0005, n))[:, None]
    C = col(x, y, n)[:, None] * rng.uniform(.9, 1.1, (n, len(S), 1)); return np.stack([X, Y, Z], -1), F, C
def twigs(n, T, L, r, col, H):
    x, y = rng.random((2, n)) * T; l = rng.uniform(*L, n); a = rng.random(n) * 6.283; R = rng.uniform(*r, n); S, K = 6, 5; V = np.zeros((n, S * K, 3)); b = rng.normal(0, .25, n)
    for i in range(S):
        t = i / (S - 1) - .5; cx = x + np.cos(a) * l * t - np.sin(a) * b * l * t * t; cy = y + np.sin(a) * l * t + np.cos(a) * b * l * t * t; rr = R * (1 - .5 * (t + .5))
        for k in range(K): q = k / K * 6.283; V[:, i * K + k] = np.stack([cx - np.sin(a) * np.cos(q) * rr, cy + np.cos(a) * np.cos(q) * rr, at(H, cx, cy, T) + R * .9 + np.sin(q) * rr], 1)
    F = [f for i in range(S - 1) for k in range(K) for f in ([i * K + k, i * K + (k + 1) % K, (i + 1) * K + (k + 1) % K], [i * K + k, (i + 1) * K + (k + 1) % K, (i + 1) * K + k])]; return V, np.array(F), col(x, y, n)[:, None] * rng.uniform(.7, 1.25, (n, S * K, 1))
def pick(cols, wts=None):
    P = np.array(cols, float); return lambda x, y, n: P[rng.choice(len(P), n, p=None if wts is None else np.array(wts) / sum(wts))]
N = 2048
def earth(T, rough, seed, a=(.085, .058, .036), b=(.2, .145, .095)):
    h = noise(N, 1.5, 2, 400, seed) * rough + noise(N, 1.1, 30, 900, seed + 1) * rough * .35; t = ss(-1, 1.2, h / rough + noise(N, 1.2, 3, 200, seed + 2) * .6)[..., None]; c = np.array(a) * (1 - t) + np.array(b) * t; c = c * (1 + .18 * noise(N, .6, 60, None, seed + 3)[..., None]); return h, np.clip(c, .01, 1)
def finish(name, hp, T, z, ao, mean=None, size=N, samples=10):
    (c, h) = shoot(hp.mesh(), size, size, (T / 2, T / 2), T, z, samples); col, hh = c[..., :3], h[..., 0] * (z[1] - z[0]) + z[0]; save(name, col * (lerp(.28, 1, hollow(hh, ao)))[..., None], hh, mean); return col, hh
# ------------------------------------------------------------------ the patches
def grass():
    T = 2.; H, C = earth(T, .006, 1); hp = Heap(T); hp.ground(H, C * .8, 500); d = ss(-1.3, .5, noise(N, 1.4, 2, 60, 11)); dry = ss(.1, 1.1, noise(N, 1.4, 2, 40, 12)); G = np.array([[.05, .1, .018], [.075, .125, .025], [.105, .15, .035], [.06, .11, .03]]); Y = np.array([[.24, .2, .085], [.3, .24, .13], [.2, .165, .07]])
    def col(x, y, n): g = G[rng.integers(0, 4, n)]; q = Y[rng.integers(0, 3, n)]; k = rng.random(n) < .1 + .6 * at(dry, x, y, T); return np.where(k[:, None], q, g)
    hp.put(*blades(26000, T, (.03, .07), (.0016, .0032), (5, 35), pick(Y * .8), H, curl=.6)); hp.put(*blades(74000, T, (.035, .085), (.0018, .0042), (30, 85), col, H, .25 + .75 * d)); cl = ss(.5, 1.1, noise(N, 1.3, 2, 30, 13))
    for k in range(3):
        st = rng.bit_generator.state if k == 0 else st; rng.bit_generator.state = st; V, F, C3 = leaves(2600, T, (.011, .019), pick([[.045, .1, .022], [.06, .13, .03]]), H, OVAL * [1, 1.35], .03, .2, cl); c0 = V.mean(1, keepdims=True); a = k * 2.094; V = V - c0; r = .008; V = np.stack([V[..., 0] * math.cos(a) - V[..., 1] * math.sin(a), V[..., 0] * math.sin(a) + V[..., 1] * math.cos(a), V[..., 2]], -1); V = V + c0 + [math.cos(a) * r, math.sin(a) * r, .03]; hp.put(V, F, C3)
    finish('grass', hp, T, (-.03, .1), .03, (.1, .118, .038))
def needles():
    T = 2.; H, C = earth(T, .008, 21, (.05, .034, .022), (.12, .08, .05)); hp = Heap(T); hp.ground(H, C, 500); hp.put(*blades(70000, T, (.025, .06), (.0011, .0018), (0, 12), pick([[.2, .105, .045], [.15, .075, .035], [.26, .15, .07], [.1, .06, .035]]), H, curl=.15)); hp.put(*leaves(900, T, (.03, .06), pick([[.24, .13, .06], [.17, .1, .055], [.3, .2, .09], [.12, .12, .045]]), H, OVAL, .015)); hp.put(*twigs(160, T, (.05, .25), (.002, .005), pick([[.11, .085, .065], [.17, .14, .11]]), H)); m = ss(.35, .9, noise(N, 1.4, 2, 50, 23)); hp.put(*blades(26000, T, (.008, .018), (.0015, .003), (30, 90), pick([[.07, .11, .02], [.1, .14, .03], [.05, .085, .018]]), H, m, .5)); hp.put(*stones(180, T, (.01, .04), pick([[.22, .21, .19], [.16, .15, .14]]), H)); finish('floor', hp, T, (-.03, .08), .022, (.098, .072, .038))
def litter():
    from leaves import MAP, OAK
    T = 2.; H, C = earth(T, .008, 31, (.05, .035, .022), (.12, .085, .05)); hp = Heap(T); hp.ground(H, C, 400); cs = [[.42, .15, .03], [.5, .24, .05], [.36, .09, .025], [.55, .36, .08], [.24, .11, .05], [.3, .17, .07], [.2, .1, .05]]; w = [3, 3, 2, 2.5, 3, 3, 2]
    for k in range(4): hp.put(*leaves(900, T, (.05, .1), pick(cs, w), H + k * .006, (MAP, OVAL, OAK, MAP)[k], .02, .6))
    hp.put(*twigs(70, T, (.06, .25), (.002, .004), pick([[.11, .085, .065]]), H + .01)); hp.put(*blades(7000, T, (.04, .1), (.002, .004), (35, 80), pick([[.1, .13, .03], [.25, .21, .09]]), H, ss(0, .8, noise(N, 1.4, 2, 30, 33)))); finish('litter', hp, T, (-.03, .1), .03, (.2, .105, .038))
def gravel():
    T = 2.; H, C = earth(T, .007, 41, (.13, .1, .072), (.25, .205, .155)); hp = Heap(T); hp.ground(H, C, 600); st = [[.3, .28, .25], [.22, .21, .2], [.38, .35, .3], [.27, .22, .17], [.17, .165, .16], [.33, .29, .22]]; d = ss(-1.1, .7, noise(N, 1.3, 2, 40, 43)); hp.put(*stones(15000, T, (.003, .009), pick(st), H, 1, dens=d)); hp.put(*stones(5200, T, (.007, .034), pick(st), H, 2, dens=d)); hp.put(*stones(70, T, (.03, .07), pick(st), H, 3)); g = ss(.45, 1.1, noise(N, 1.4, 2, 30, 44)); hp.put(*blades(6500, T, (.03, .09), (.0018, .0035), (30, 85), pick([[.09, .13, .03], [.27, .22, .1], [.2, .17, .07]]), H, g)); hp.put(*twigs(40, T, (.04, .14), (.0015, .003), pick([[.16, .13, .1]]), H)); finish('dirt', hp, T, (-.02, .08), .02, (.2, .165, .122))
def asphalt():
    T = 1.5; H = noise(N, 1.2, 20, 900, 51) * .0006; w = noise(N, 1.3, 2, 30, 52) * .0007; C = np.ones((N, N, 3)) * np.array([.03, .031, .033]) * (1 + .2 * noise(N, .7, 40, None, 53)[..., None]); hp = Heap(T, .05); hp.ground(H + w, C, 700); st = [[.15, .147, .14], [.1, .1, .1], [.2, .19, .175], [.075, .077, .08], [.13, .115, .1], [.27, .26, .245]]; ws = [4, 4, 2, 4, 1.5, .5]
    for s, n, sub in (((.0028, .005), 52000, 1), ((.005, .0115), 20000, 2)):
        V, F, c = stones(n, T, s, pick(st, ws), H, sub, (.7, 1), power=1.2, level=.0012); cx, cy = V[..., 0].mean(1), V[..., 1].mean(1); V[..., 2] += (at(w, cx, cy, T) + rng.normal(0, .0006, len(V)) - .0011 * (rng.random(len(V)) < .25))[:, None]; hp.put(V, F, c)
    finish('asphalt', hp, T, (-.008, .006), .0022, (.092, .091, .088), samples=12)
def flat(name):
    """Surfaces that are all one piece are worked out as a height picture directly."""
    u = np.linspace(0, 1, N, endpoint=False)
    if name == 'rock':       # 6 m of broken, layered stone
        warp = noise(N, 1.8, 2, 30, 61) * .5; h = noise(N, 1.75, 2, None, 62) * .9; idx = np.arange(N); iy = (idx[:, None] + warp * 90).astype(int) % N; ix = (idx[None] + noise(N, 1.8, 2, 30, 63) * 45).astype(int) % N; tot = h * .5
        for cnt, k, sd in ((26, 1., 64), (110, .6, 65), (520, .3, 66), (2600, .13, 67)):
            d, i, p = worley(N, cnt, sd); r = np.random.default_rng(sd); tilt = r.normal(0, 1, (cnt, 2)); lev = r.normal(0, 1, cnt); g = (np.arange(N) + .5) / N; Y, X = np.meshgrid(g, g, indexing='ij'); dx = (X - p[i[..., 0], 0] + .5) % 1 - .5; dy = (Y - p[i[..., 0], 1] + .5) % 1 - .5; f = lev[i[..., 0]] * .5 + (dx * tilt[i[..., 0], 0] + dy * tilt[i[..., 0], 1]) * math.sqrt(cnt) * .5; crack = np.exp(-((d[..., 1] - d[..., 0]) / .05) ** 2); tot = tot + (f[iy, ix] - crack[iy, ix] * .55) * k
        tot += noise(N, .9, 60, None, 68) * .07; h = tot; rough = ss(-2, 2, h); t = ss(-1.4, 1.6, noise(N, 1.4, 2, None, 69))[..., None]; c = lerp(np.array([.2, .19, .175]), np.array([.36, .335, .3]), t) * (1 + .13 * noise(N, .5, 50, None, 70)[..., None]); rust = ss(.5, 1.5, noise(N, 1.5, 2, 200, 71))[..., None]; c = lerp(c, np.array([.3, .215, .14]), rust * .55); li = ss(.75, 1.25, noise(N, 1.1, 6, 400, 72) + .25 * h)[..., None]; c = lerp(c, np.array([.3, .31, .2]), li * .6); dk = ss(.9, 1.5, noise(N, 1.1, 5, 300, 73))[..., None]; c = lerp(c, np.array([.08, .08, .075]), dk * .6); save(name, c * lerp(.25, 1.08, hollow(h, 1.6))[..., None], h, (.262, .245, .215))
    if name == 'sand':       # 4 m of wind ripples
        ph = noise(N, 1.9, 1, 14, 81) * 1.15 + noise(N, 1.5, 4, 40, 82) * .25; p = (u[:, None] * 26 + ph * 1.15) % 1; rp = np.where(p < .68, p / .68, (1 - p) / .32); rp = rp * rp * (3 - 2 * rp); amp = .35 + .65 * ss(-1, .8, noise(N, 1.6, 2, 20, 83)); h = rp * amp + noise(N, 1.6, 2, 30, 84) * .5 + noise(N, .5, 200, None, 85) * .035; c = np.array([.52, .365, .215]) * (1 + .09 * (rp * amp - .4)[..., None] + .07 * noise(N, 1.2, 4, 400, 86)[..., None] + .1 * noise(N, .2, 300, None, 87)[..., None]); g = ss(1.5, 1.9, noise(N, .15, 300, None, 88))[..., None]; c = lerp(c, np.array([.22, .15, .1]), g * .5); save(name, np.clip(c, 0, 1), blurw(h, .8), (.5, .35, .205))
    if name == 'snow':
        h = noise(N, 1.9, 1, 60, 91) * .8 + noise(N, 1.4, 10, 500, 92) * .16 + noise(N, .5, 200, None, 93) * .02; c = np.array([.82, .86, .91]) * (1 + .03 * noise(N, 1.2, 4, None, 94)[..., None]); save(name, np.clip(c, 0, .97), blurw(h, .8), (.82, .86, .91))
    if name == 'bark':       # 1 m of trunk, going round across and up along: long plates with deep cracks between them
        w = noise(N, 2., 1, 30, 101); w2 = noise(N, 1.4, 4, 200, 107, (1, 1.5)); I = np.arange(N); ix = (I[None] * 3 + w * 120 + w2 * 26).astype(int) % N; iy = (I[:, None] + noise(N, 1.8, 2, 30, 108) * 60).astype(int) % N; tot = 0
        for cnt, k, sd in ((75, 1., 103), (420, .4, 109)): d, i, _ = worley(N, cnt, sd); e = (d[..., 1] - d[..., 0])[iy, ix]; lev = np.random.default_rng(sd).normal(0, 1, cnt)[i[..., 0]][iy, ix]; tot = tot + k * (ss(0, .55, e) ** .6 * 1.5 + lev * .22)
        fib = noise(N, 1.0, 8, 700, 102, (.3, 3.2)); h = tot + fib * .28 + noise(N, .8, 40, None, 104) * .1; t = ss(.5, 2.3, h)[..., None]; c = lerp(np.array([.03, .022, .017]), np.array([.2, .158, .122]), t) * (1 + .16 * noise(N, .7, 20, None, 105)[..., None]); g = ss(.5, 1.4, noise(N, 1.3, 2, 100, 106))[..., None]; c = lerp(c, np.array([.14, .15, .07]), g * .3); save(name, np.clip(c, .01, 1) * lerp(.4, 1, hollow(h, 1.))[..., None], h, (.118, .094, .072))
    if name == 'concrete':
        h = noise(N, 1.3, 2, None, 111) * .3; d, i, _ = worley(N, 2600, 112); r = np.random.default_rng(113).random(2600); hole = ss(0, .5, 1 - d[..., 0] / (.03 + .28 * r[i[..., 0]] ** 9)) * (r[i[..., 0]] > .3); h = h - hole * .9; st = noise(N, 1.3, 2, 300, 114, (1, .12)); c = np.array([.37, .36, .335]) * (1 + .1 * noise(N, 1.4, 2, None, 115)[..., None] + .07 * st[..., None] + .05 * noise(N, .4, 200, None, 116)[..., None]); cr = np.exp(-(np.abs(noise(N, 1.7, 2, 200, 117)) / .006) ** 2) * ss(.2, .8, noise(N, 1.5, 2, 10, 118)); c = c * (1 - .6 * cr[..., None]) * (1 - .4 * ss(0, .8, hole)[..., None]); save(name, np.clip(c, .02, 1), h - cr * .7, (.345, .335, .31))
if __name__ == '__main__':
    for nm in sys.argv[1:]: globals()[nm]() if nm in globals() else flat(nm)
