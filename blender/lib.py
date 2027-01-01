"""Car modelling helpers for Blender: smooth subdivision bodies, clean cut lines, inset panels."""
import bpy, numpy as np, math
rng = np.random.default_rng(1)
def lerp(a, b, t): return a + (b - a) * t
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def norm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def S(pts, sig=.07):
    """Very smooth curve near the given points (no kinks, no overshoot)."""
    p = np.array(pts, float); g = np.linspace(p[0, 0] - .6, p[-1, 0] + .6, 1400); y = np.interp(g, p[:, 0], p[:, 1]); h = g[1] - g[0]; k = int(4 * sig / h) + 1; w = np.exp(-.5 * (np.arange(-k, k + 1) * h / sig) ** 2); w /= w.sum(); y = np.convolve(np.pad(y, k, mode='edge'), w, 'valid')
    return lambda x: np.interp(x, g, y)
def bspline(K, n):
    """Uniform clamped cubic B-spline through control rows K [..., k, 2] sampled at n points."""
    k = K.shape[-2]; P = np.concatenate([K[..., :1, :], K[..., :1, :], K, K[..., -1:, :], K[..., -1:, :]], -2); u = np.linspace(1, k + 1.999999, n) - .0; u = np.linspace(1., k + 2 - 1e-6 - .0, n); i = np.clip(np.floor(u).astype(int) - 1, 0, k); t = u - 1 - i; t = t[:, None]
    a, b, c, d = [P[..., i + j, :] for j in range(4)]
    return ((1 - t) ** 3 * a + (3 * t ** 3 - 6 * t ** 2 + 4) * b + (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) * c + t ** 3 * d) / 6
def close(d, L, p): d = np.clip(d / L, 0, 1); return (1 - (1 - d) ** p) ** (1 / p)

def subsurf(V, F, level=1, creases=None):
    """Run a cage through Blender's Subdivision Surface modifier. Returns triangles with smooth normals."""
    me = bpy.data.meshes.new('cage'); me.from_pydata(V.tolist(), [], F.tolist() if hasattr(F, 'tolist') else F); ob = bpy.data.objects.new('cage', me); bpy.context.scene.collection.objects.link(ob)
    if creases is not None:
        a = me.attributes.new('crease_edge', 'FLOAT', 'EDGE'); a.data.foreach_set('value', np.array([creases(V[e.vertices[0]], V[e.vertices[1]], e.vertices[0], e.vertices[1]) for e in me.edges], np.float32))
    m = ob.modifiers.new('Subdivision', 'SUBSURF'); m.levels = m.render_levels = level; m.boundary_smooth = 'PRESERVE_CORNERS'
    for p in me.polygons: p.use_smooth = True
    out = grab(ob); bpy.data.objects.remove(ob); return out
def grab(ob):
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); m.calc_loop_triangles(); n = len(m.vertices); v = np.empty(n * 3, np.float32); m.vertices.foreach_get('co', v); w = np.empty(n * 3, np.float32); m.vertices.foreach_get('normal', w); t = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('vertices', t); e.to_mesh_clear(); return v.reshape(-1, 3).astype(float), w.reshape(-1, 3).astype(float), t.reshape(-1, 3)
def bevelled(V, F, w=.006, seg=2, sub=0):
    """A solid with rounded edges, through Blender's Bevel modifier."""
    me = bpy.data.meshes.new('part'); me.from_pydata([list(map(float, v)) for v in V], [], [list(map(int, f)) for f in F]); me.validate(); ob = bpy.data.objects.new('part', me); bpy.context.scene.collection.objects.link(ob)
    if sub: m = ob.modifiers.new('Subdivision', 'SUBSURF'); m.levels = sub
    else: m = ob.modifiers.new('Bevel', 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = .6
    v, n, t = grab(ob); bpy.data.objects.remove(ob); return soften(v, t, 50 if not sub else 180)
def soften(V, T, ang=40):
    """Normals that are smooth across gentle bends and crisp across sharp ones."""
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]; fn = np.cross(b - a, c - a); area = np.linalg.norm(fn, axis=1); keep = area > 1e-12; T = T[keep]; fn = fn[keep]; area = area[keep]; u = fn / area[:, None]
    key = np.unique(np.round(V, 5), axis=0, return_inverse=True)[1].reshape(-1); own = [[] for _ in range(key.max() + 1)]
    for i, t in enumerate(T):
        for k in t: own[key[k]].append(i)
    cs = math.cos(math.radians(ang)); P, N, out = [], [], np.empty_like(T); seen = {}
    for i, t in enumerate(T):
        for j, k in enumerate(t):
            o = own[key[k]]; d = u[o] @ u[i]; n = (fn[o] * (d > cs)[:, None]).sum(0); n /= max(np.linalg.norm(n), 1e-12); h = (key[k], *np.round(n, 3))
            if h not in seen: seen[h] = len(P); P.append(V[k]); N.append(n)
            out[i, j] = seen[h]
    return np.array(P), np.array(N), out

# ---------------------------------------------------------------- cutting clean lines into a smooth surface
def rounded(pts, r=.03, n=6):
    p = np.array(pts, float); out = []; m = len(p)
    for i in range(m):
        a, b, c = p[i - 1], p[i], p[(i + 1) % m]; la, lc = np.linalg.norm(a - b), np.linalg.norm(c - b); q = b + (a - b) / max(la, 1e-9) * min(r, la * .48); s = b + (c - b) / max(lc, 1e-9) * min(r, lc * .48)
        for t in np.linspace(0, 1, n): out.append((1 - t) ** 2 * q + 2 * t * (1 - t) * b + t * t * s)
    return np.array(out)
def smoothloop(pts, n=8):
    p = np.array(pts, float); m = len(p); out = []
    for i in range(m):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % m], p[(i + 2) % m]
        for t in np.linspace(0, 1, n, endpoint=False): out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)
def sdf(Q, poly):
    a = poly; b = np.roll(poly, -1, 0); lo, hi = poly.min(0) - .4, poly.max(0) + .4; out = np.full(len(Q), .5); near = np.all((Q > lo) & (Q < hi), 1); q = Q[near]
    if not len(q): return out
    e = (b - a)[None]; w = q[:, None] - a[None]; t = np.clip((w * e).sum(-1) / np.maximum((e * e).sum(-1), 1e-12), 0, 1); d = np.linalg.norm(w - e * t[..., None], axis=-1).min(1); y0, y1 = a[None, :, 1], b[None, :, 1]; x0, x1 = a[None, :, 0], b[None, :, 0]; qy, qx = q[:, 1:2], q[:, 0:1]
    cr = ((y0 > qy) != (y1 > qy)) & (qx < (x1 - x0) * (qy - y0) / np.where(np.abs(y1 - y0) < 1e-12, 1e-12, y1 - y0) + x0); out[near] = np.where(cr.sum(1) % 2 == 1, -d, d); return out

class Skin:
    """A triangle surface with material tags that can be cut along any line and have panels pushed in or out."""
    def __init__(s, V, N, T, mat): s.V, s.N, s.T = V, N, T; s.M = np.full(len(T), mat, object); s.extra = []
    def edges(s):
        E = np.sort(np.concatenate([s.T[:, [0, 1]], s.T[:, [1, 2]], s.T[:, [2, 0]]]), 1); u, inv = np.unique(E, axis=0, return_inverse=True); return u, inv.reshape(3, -1).T
    def _new(s, E, t):
        a, b = E[:, 0], E[:, 1]; t = t[:, None]; s.V = np.concatenate([s.V, lerp(s.V[a], s.V[b], t)]); s.N = np.concatenate([s.N, norm(lerp(s.N[a], s.N[b], t))])
    def refine(s, fn, size):
        size *= 1.7
        for it in range(5):
            f = fn(s); E, te = s.edges(); L = np.linalg.norm(s.V[E[:, 0]] - s.V[E[:, 1]], axis=1); fm = np.minimum(np.abs(f[E[:, 0]]), np.abs(f[E[:, 1]])); hit = ((f[E[:, 0]] * f[E[:, 1]] < 0) & (L > size * 1.5)) | ((fm < L * .5) & (L > np.maximum(size * 3, .012))); hit &= fm < .45
            if not hit.any(): return
            id = np.full(len(E), -1); id[hit] = len(s.V) + np.arange(hit.sum()); mid = lerp(s.V[E[hit, 0]], s.V[E[hit, 1]], .5); na, nb = s.N[E[hit, 0]], s.N[E[hit, 1]]; pa, pb = s.V[E[hit, 0]], s.V[E[hit, 1]]
            bulge = ((mid - pa) * na).sum(1, keepdims=True) * na + ((mid - pb) * nb).sum(1, keepdims=True) * nb; s._new(E[hit], np.full(hit.sum(), .5)); s.V[-hit.sum():] -= np.clip(bulge * .5, -.01, .01) * .5
            s._apply(id[te])
    def _apply(s, m):
        k = (m >= 0).sum(1); T, M = [s.T[k == 0]], [s.M[k == 0]]; add, am = [], []
        for i in np.nonzero(k)[0]:
            a, b, c = s.T[i]; x, y, z = m[i]
            if k[i] == 3: q = [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
            else:
                while x < 0 or (k[i] == 2 and y < 0): a, b, c, x, y, z = b, c, a, y, z, x
                q = [(a, x, c), (x, b, c)] if k[i] == 1 else [(x, b, y), (a, x, c), (x, y, c)]
            add += q; am += [s.M[i]] * len(q)
        if add: T.append(np.array(add)); M.append(np.array(am, object))
        s.T = np.concatenate(T); s.M = np.concatenate(M)
    def split(s, fn, only=None):
        """Cut every triangle that the line fn=0 passes through."""
        f = fn(s); f = np.where(np.abs(f) < 4e-4, 0., f); E, te = s.edges(); hit = f[E[:, 0]] * f[E[:, 1]] < 0
        if not hit.any(): return
        id = np.full(len(E), -1); id[hit] = len(s.V) + np.arange(hit.sum()); e = E[hit]; s._new(e, f[e[:, 0]] / (f[e[:, 0]] - f[e[:, 1]])); s._apply(id[te])
    def inside(s, fn): f = fn(s); return f[s.T].mean(1) < 0
    def cut(s, fn, mat, size=.014, depth=0., wall='gap', only=None, cover=None, line=0, wdir=None):
        g = fn
        if line: g = lambda q: np.abs(fn(q)) - line
        s.refine(fn, size)
        if line: s.split(lambda q: fn(q) - line); s.split(lambda q: fn(q) + line)
        else: s.split(fn)
        h = s.inside(g) if not line else np.abs(fn(s)[s.T].mean(1)) < line * .97      # measured across the line, so its edges never flicker in and out
        if only: h &= np.isin(s.M, only)
        if not h.any(): print('   nothing cut for', mat); return h
        if cover: s.extra.append((cover, s.V.copy(), s.N.copy(), s.T[h].copy()))
        if mat is None: 
            if depth: s._wall(h, depth, wall, wdir)
            s.T, s.M = s.T[~h], s.M[~h]; return
        s.M[h] = mat
        if depth: s._wall(h, depth, wall, wdir, move=True)
        return h
    def _wall(s, h, depth, mat, wdir=None, move=False):
        E = np.concatenate([s.T[:, [0, 1]], s.T[:, [1, 2]], s.T[:, [2, 0]]]); hh = np.concatenate([h, h, h]); inn = {tuple(e) for e in E[hh]}; out = {tuple(e) for e in E[~hh]}; rim = [e for e in inn if (e[1], e[0]) in out]
        old = np.unique(s.T[h]); new = np.full(len(s.V), -1); new[old] = len(s.V) + np.arange(len(old)); d = -s.N[old] * depth if wdir is None else np.tile(np.array(wdir, float) * abs(depth), (len(old), 1)); d[np.abs(s.V[old, 2]) < 1e-5, 2] = 0; s.V = np.concatenate([s.V, s.V[old] + d]); s.N = np.concatenate([s.N, s.N[old]])
        if move: s.T = s.T.copy(); s.T[h] = new[s.T[h]]
        if rim:
            r = np.array(rim); a, b = r[:, 0], r[:, 1]; A, B = new[a], new[b]; P = np.concatenate([s.V[a], s.V[b], s.V[A], s.V[B]]); k = len(r); i = np.arange(k); T = np.concatenate([np.stack([i, i + k, i + 2 * k], 1), np.stack([i + k, i + 3 * k, i + 2 * k], 1)]); q = np.cross(s.V[b] - s.V[a], s.V[A] - s.V[a]); q = norm(q); s.extra.append((mat, P, np.concatenate([q, q, q, q]), T))
    def tidy(s):
        a, b, c = s.V[s.T[:, 0]], s.V[s.T[:, 1]], s.V[s.T[:, 2]]; k = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-9; s.T, s.M = s.T[k], s.M[k]
    def parts(s): s.tidy(); return [(m, s.V, s.N, s.T[s.M == m]) for m in dict.fromkeys(s.M)] + s.extra
def grid(nu, nv, flip=False):
    i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv - 1), indexing='ij'); a = (i * nv + j).ravel(); q = np.stack([a, a + nv, a + nv + 1, a + 1], 1); return q[:, ::-1] if flip else q
def tris(q): return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
def sweep(path, rad, n=10, ry=None):
    """Tube along a smooth path; radius may vary."""
    p = np.array(path, float); k = max(8, len(p) * 5); t = np.linspace(0, len(p) - 1, k); P = np.zeros((k, 3)); i = np.minimum(t.astype(int), len(p) - 2); u = (t - i)[:, None]; g = lambda j: p[np.clip(i + j, 0, len(p) - 1)]; a, b, c, d = g(-1), g(0), g(1), g(2); P = .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3); D = norm(np.gradient(P, axis=0)); up = np.array([0, 1., 0]) if abs(D[:, 1]).mean() < .8 else np.array([1., 0, 0]); X = norm(np.cross(D, up)); Y = np.cross(X, D); R = np.interp(t, np.linspace(0, len(p) - 1, len(np.atleast_1d(rad))), np.atleast_1d(rad))[:, None, None]; an = np.linspace(0, 2 * np.pi, n + 1); V = P[:, None] + (X[:, None] * np.cos(an)[None, :, None] + Y[:, None] * np.sin(an)[None, :, None] * ((ry or 1))) * R; N = norm(V - P[:, None]); V, N = V.reshape(-1, 3), N.reshape(-1, 3); return V, N, facing(V, N, tris(grid(k, n + 1)))
def facing(V, N, T):
    f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); bad = (f * (N[T].sum(1))).sum(1) < 0; T = T.copy(); T[bad] = T[bad][:, ::-1]; return T
def lathe(prof, n=56, axis='z', ang=38):
    """Spin a (radius, offset) outline."""
    p = np.array(prof, float); a = np.linspace(0, 2 * np.pi, n, endpoint=False); V = np.stack([p[:, None, 0] * np.cos(a), p[:, None, 0] * np.sin(a), np.repeat(p[:, 1:2], n, 1)], -1).reshape(-1, 3); m = len(p); F = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m - 1) for j in range(n)]; V2, N2, T2 = soften(V, tris(np.array(F)), ang)
    return (V2, N2, T2)
def plate(outline, thick, w=.004, axis=1, at=0.):
    """Flat shape with thickness and rounded edges. The outline lies in the two axes other than `axis`."""
    o = np.array(outline, float); n = len(o); V = np.zeros((2 * n, 3)); k = [i for i in range(3) if i != axis]
    for i, s in enumerate((0, thick)): V[i * n:(i + 1) * n, k[0]] = o[:, 0]; V[i * n:(i + 1) * n, k[1]] = o[:, 1]; V[i * n:(i + 1) * n, axis] = at + s
    area = .5 * np.sum(o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]); F = [list(range(n))[::-1], list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    if (area < 0) != (axis == 1): F = [f[::-1] for f in F]
    return bevelled(V, F, min(w, thick * .45), 2)
def box(c, d, w=.006, rot=0.):
    s = np.array([[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], float) * .5 * np.array(d); R = np.array([[math.cos(rot), -math.sin(rot), 0], [math.sin(rot), math.cos(rot), 0], [0, 0, 1]]); return bevelled(s @ R.T + np.array(c), [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]], w, 2)
def blob(c, r, p=2.4, n=18, m=11, cutx=None):
    """Rounded pebble shape."""
    a = np.linspace(-np.pi / 2, np.pi / 2, m); b = np.linspace(0, 2 * np.pi, n + 1); pw = lambda v: np.sign(v) * np.abs(v) ** (2 / p); X = pw(np.sin(a))[:, None] * np.ones(n + 1); Y = pw(np.cos(a))[:, None] * pw(np.sin(b))[None]; Z = pw(np.cos(a))[:, None] * pw(np.cos(b))[None]; V = np.stack([X, Y, Z], -1).reshape(-1, 3) * np.array(r)
    if cutx is not None: V[:, 0] = np.maximum(V[:, 0], cutx)
    T = tris(grid(m, n + 1)); f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); T = np.where(((f * V[T].mean(1)).sum(1) < 0)[:, None], T[:, ::-1], T); return (lambda q: (q[0] + np.array(c), q[1], q[2]))(soften(V, T, 60))
