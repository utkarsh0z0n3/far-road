from lib import *
import json, gzip, struct, os, sys
UP = np.array([0, 1., 0])
class CarBuild:
    """One original car. Every body is a single smooth skin; glass, lamps, doors, vents and grilles are cut from it."""
    def __init__(s, id, P):
        s.id, s.P = id, P; s.out = []; g = P.get; s.r = P['r']; s.ax = [P['wb'] * (1 - P['front']), -P['wb'] * P['front']]; s.xF, s.xR = P['xF'], P['xR']; s.box = g('box', 0); s.fd = S(P['deck'], g('sig', .1)); s.fs = S(P['belt'], g('sig', .1)); s.fb = S(P['bot'], .1); s.fw = S(P['wid'], .12); s.fr = S(P['roof'], g('rsig', .1)); s.fg = S(P['gw'], .12); s.cy = s.r + g('archy', .012); s.Ra = s.r * P['arch']; P['nose'][0] = (P['nose'][0][0], max(P['nose'][0][1], 2.2 + 1.3 * P['nose'][0][0])); P['crest'] = list(P['crest'])
        # The bodywork always clears the wheels: raise each wing until there is metal above the arch.
        for i, a in enumerate(s.ax):
            for _ in range(60):
                W = s.side(a, max(s.cy, float(s.fb(a)) + .2)); lo = min(s.topy(a + dx, W - .2) + .05 * abs(dx) / s.Ra - (s.cy + math.sqrt(max(s.Ra ** 2 - dx ** 2, 0))) for dx in (-.6 * s.Ra, -.3 * s.Ra, 0, .3 * s.Ra, .6 * s.Ra))
                if lo > .035: break
                P['crest'][i] += .008
        s.wz = [s.side(a, max(s.cy + s.Ra * .2, float(s.fb(a)) + .2)) - P['tyre'] * .53 - .012 if not g('lift') else P['track'] / 2 for a in s.ax]
        s.body(); s.canopy(); s.cuts(); s.solids(); s.wheels()
    def add(s, mat, g, mirror=True, uv=None): s.out.append((mat, *g, mirror, uv))
    # -------------------------------------------------------- main skin
    def ends(s, x):
        P = s.P; n, t = P['nose'], P['tail']; a, b = s.xF - x, x - s.xR; f = lambda k: close(a, n[k][0], n[k][1]) , 0
        return [close(a, n[i][0], n[i][1]) for i in range(3)], [close(b, t[i][0], t[i][1]) for i in range(3)]
    def sec(s, x):
        """Control points of the cross-section at x: from the centre of the floor, round the side, to the centre of the bonnet."""
        P = s.P; x = np.asarray(x, float); (nw, nt, nb), (tw, tt, tb) = s.ends(x); yn, yt = P['yn'], P['yt']; mix = lambda y: yt + (yn - yt) * np.clip((x - s.xR) / (s.xF - s.xR), 0, 1); ym = np.where(x > 0, yn, yt)
        dk, sh, bt = s.fd(x), s.fs(x), s.fb(x); dk = ym + (dk - ym) * nt * tt; sh = ym + (np.minimum(sh, s.fd(x) - .004) - ym) * nt * tt; bt = ym + (bt - ym) * nb * tb; W = s.fw(x) * nw * tw; fl = P['flare']; cr = P['crest']; sig = s.r * P.get('fsig', 1.35); G = [np.exp(-np.abs((x - a) / sig) ** 2.4) for a in s.ax]; F = (G[0] * fl[0] + G[1] * fl[1]) * nw * tw; C = (G[0] * cr[0] + G[1] * cr[1]) * nt * tt; mid = np.exp(-((x - (s.ax[0] + s.ax[1]) / 2) / (P['wb'] * .27)) ** 4); sc = P.get('scal', .03) * mid; tk = P.get('tuck', .05); h = sh - bt; bx = s.box; o = np.zeros_like(x)
        K = [(o, bt), (W * .6, bt), (W * .9 - .01, bt), (W * (.965 + .02 * bx) + F * .5 - sc * .6, bt + h * .07), (W + F - sc, bt + h * .3), (W + F - sc * .45, bt + h * .56), (W * (1 - .012 * (1 - bx)) + F * .95, bt + h * .82), (W * (1 - tk * .6) + F * .7, sh + C * .55 - .01), (W * (.94 - tk) + F * .35, sh + C * .95 + lerp(.012, .02, bx)), (W * .72, lerp(sh, dk, .5) + C * .62 + .008), (W * .42, lerp(sh, dk, .86) + C * .1), (W * .18, dk), (o, dk)]
        return np.stack([np.stack([np.broadcast_to(a, x.shape), np.broadcast_to(b, x.shape)], -1) for a, b in K], -2)
    def stations(s, a, b, n, ea, eb, k=9):
        t = np.linspace(0, np.pi / 2, k); return np.concatenate([a + ea * (1 - np.cos(t)), np.linspace(a + ea, b - eb, n)[1:-1], b - eb * (1 - np.cos(t[::-1]))])
    def body(s):
        P = s.P; X = s.stations(s.xR, s.xF, 30, .42, .6, 8); q = bspline(s.sec(X), 20); rake, top = P.get('rake', 0), P.get('nrake', 0); V = np.zeros((len(X), 20, 3)); V[..., 0] = X[:, None]; V[..., 1] = q[..., 1]; V[..., 2] = q[..., 0]
        hgt = (V[..., 1] - s.fb(X)[:, None]) / .6; V[..., 0] += -rake * (hgt - .5) * ss(.7, 0, X - s.xR)[:, None] - top * (hgt - .5) * ss(.9, 0, s.xF - X)[:, None]; V[:, [0, -1], 2] = 0
        for fn in P.get('sculpt', []): V = fn(s, V)
        c = P.get('crease', 0); nv = 20; row = {int(k) for k in P.get('crow', [15])}; cre = (lambda a, b, i, j: c if (i % nv == j % nv and i % nv in row) else 0.) if c else None
        v, n, t = subsurf(V.reshape(-1, 3), grid(len(X), nv), 1, cre); t = facing(v, n, t)
        ctr = np.stack([np.clip(v[:, 0], s.xR + .5, s.xF - .5), np.full(len(v), (P['yn'] + P['yt']) / 2), np.zeros(len(v))], 1)
        if ((v - ctr) * n).sum() < 0: n = -n; t = t[:, ::-1]
        z = v[:, 2] < 1e-4; v[z, 2] = 0; n[z, 2] = 0; s.skin = Skin(v, norm(n), t, 'paint'); s.V0 = v.copy(); s.Yf = float(v[np.abs(v[:, 0] - s.ax[0]) < .12, 1].max()); s.Yr = float(v[v[:, 0] < s.xR + .25, 1].max())
    def side(s, x, y):
        """Half width of the body at a height."""
        q = bspline(s.sec(np.array([x])), 60)[0]; i = np.argmin(np.abs(q[8:52, 1] - y)) + 8; return q[i, 0]
    def topy(s, x, z): q = bspline(s.sec(np.array([x])), 80)[0]; q = q[30:]; return np.interp(z, q[::-1, 0], q[::-1, 1])
    # -------------------------------------------------------- glasshouse
    def dome(s, x, ph):
        P = s.P; x = np.asarray(x, float); a, b = P['roof'][0][0], P['roof'][-1][0]; w = s.fg(x) * close(x - a, *P.get('cr', (.7, 2.2))) * close(b - x, *P.get('cf', (.75, 2.3))); y0 = np.minimum(s.fs(x), s.fd(x)) - .1; y1 = np.maximum(s.fr(x), y0 + .01); n, m = P.get('gn', (2.5, 2.3)); th = ph * np.pi / 2; lean = P.get('lean', .0)
        c, d = np.cos(th) ** (2 / n), np.sin(th) ** (2 / m); return np.stack([np.broadcast_to(x, np.shape(c * w)), y0 + (y1 - y0) * d, w * c * (1 - lean * d)], -1)
    def canopy(s):
        P = s.P; a, b = P['roof'][0][0], P['roof'][-1][0]; X = s.stations(a, b, 20, .35, .4, 6); ph = np.linspace(0, 1, 14); V = s.dome(X[:, None], ph[None]); V[:, -1, 2] = 0; v, n, t = subsurf(V.reshape(-1, 3), grid(len(X), 14), 1); t = facing(v, n, t)
        if (n[:, 1]).sum() < 0: n = -n; t = t[:, ::-1]
        z = v[:, 2] < 1e-4; v[z, 2] = 0; n[z, 2] = 0; s.cab = Skin(v, norm(n), t, P.get('roofMat', 'paint'))
    def phi(s, q):
        """Angle around the glasshouse: 0 at the waist, 1 on the roof centre."""
        V = q.V; P = s.P; x = V[:, 0]; a, b = P['roof'][0][0], P['roof'][-1][0]; w = np.maximum(s.fg(x) * close(x - a, *P.get('cr', (.7, 2.2))) * close(b - x, *P.get('cf', (.75, 2.3))), 1e-3); y0 = np.minimum(s.fs(x), s.fd(x)) - .1; y1 = np.maximum(s.fr(x), y0 + .01); n, m = P.get('gn', (2.5, 2.3)); d = np.clip((V[:, 1] - y0) / (y1 - y0), 0, 1); c = np.clip(V[:, 2] / (w * (1 - P.get('lean', 0.) * d)), 0, 1); return np.arctan2(d ** (m / 2), np.maximum(c, 0) ** (n / 2)) / (np.pi / 2)
    def capsdf(s, poly): return lambda q: sdf(np.stack([q.V[:, 0], s.phi(q) * .9], 1), poly)
    # -------------------------------------------------------- cuts
    def proj(s, kind, poly, lim=None):
        def f(q):
            V, N = q.V, q.N
            if kind == 'side': Q, ok = V[:, :2], (V[:, 2] > .3) & (N[:, 2] > -.2)
            elif kind == 'top': Q, ok = V[:, [0, 2]], N[:, 1] > .05
            elif kind == 'front': Q, ok = V[:, [2, 1]], V[:, 0] > (lim if lim is not None else s.xF - .9)
            else: Q, ok = V[:, [2, 1]], V[:, 0] < (lim if lim is not None else s.xR + .5)
            if lim is not None and kind in ('side', 'top'): ok &= lim(V)
            d = sdf(Q, poly); return np.where(ok, d, np.maximum(np.abs(d), .02))
        return f
    def cuts(s):
        P = s.P; g = P.get; k, c = s.skin, s.cab; F, B, xa, xb = P['roofF'], P['roofR'], P['xa'], P['xb']; a0, b0 = P['roof'][0][0], P['roof'][-1][0]
        # Opening under the glasshouse
        def hole(q):
            V = q.V; x = V[:, 0]; w = s.fg(x) * close(x - a0, *g('cr', (.7, 2.2))) * close(b0 - x, *g('cf', (.75, 2.3))); y0 = np.minimum(s.fs(x), s.fd(x)) - .1; y1 = np.maximum(s.fr(x), y0 + .01); n, m = g('gn', (2.5, 2.3)); d = np.clip((V[:, 1] - y0) / (y1 - y0), 0, 1); lim = w * (1 - d ** m) ** (1 / n) - .035; ok = (x > g('holeR', B - .35)) & (V[:, 1] > y0 - .05); return np.where(ok, V[:, 2] - lim, .3) if True else 0
        k.cut(hole, None, .03)
        # Wheel arches with a returned lip
        cy, Ra = s.cy, s.Ra; sq = g('archsq', 2.)
        for a in s.ax: 
            zi = s.side(a, max(cy, float(s.fb(a)) + .2)) - P['tyre'] - .1 if not g('lift') else .5; f = lambda q, a=a, zi=zi: np.where(q.V[:, 2] > zi, ((np.abs(q.V[:, 0] - a) ** sq + np.abs(np.maximum(q.V[:, 1] - cy, -.6)) ** sq) ** (1 / sq) - Ra), .3)
            if g('clad'): k.cut(lambda q: f(q) - g('clad'), 'black', .025, -.02, 'black')
            k.cut(f, None, .02, .05, 'black', wdir=(0, 0, -1))
        # Lower sill in dark trim
        if g('sill'): 
            y = g('sill'); k.cut(s.proj('side', np.array([[s.ax[1] - .0, -.5], [s.ax[0], -.5], [s.ax[0], y], [s.ax[1], y + g('sillup', 0)]])), 'gloss' if not s.box else 'black', .03, .012, only=['paint'])
        for spec in g('cutlist', []): s.one(k, *spec)
        s.stern(k); s.details(k)
        # Doors, bonnet, boot
        d = P['door']; sh = lambda poly, kind='side': k.cut(s.proj(kind, poly), 'gap', .02, .004, 'gap', only=['paint'], line=.0028); sh(rounded(d, .07)); 
        if g('bonnet'): sh(rounded(g('bonnet'), .08), 'top')
        if g('boot'): sh(rounded(g('boot'), .06), 'top')
        for q in g('seams', []): sh(rounded(q[1], q[2] if len(q) > 2 else .04), q[0])
        # Glass
        G = lambda poly, m='glass', r=.05: (c.cut(s.capsdf(rounded(poly, r)), m, .03, .006 if m == 'glass' else .003, 'gloss'))
        pa, pr = g('pa', .16), g('pr', .52); wv = .9
        ws = np.array([[F, 1.3], [F, (pr + .07) * wv], [lerp(F, xa, .5), (lerp(pr, pa, .5) + .075) * wv], [xa, (pa + .05) * wv], [xa + .12, .02], [b0 + .3, -.02], [b0 + .3, 1.3]])
        side = np.array(g('dlo') or [[B + .02, pr * wv], [F, pr * wv], [lerp(F, xa, .5), (lerp(pr, pa, .5)) * wv], [xa - .08, (pa - .02) * wv], [xa - .22, .045], [g('dx', B - .25), .045], [g('dx', B - .25) + .02, .12]])
        rim = lambda p, r=.05: c.cut(lambda q: s.capsdf(rounded(p, r))(q) - .014, 'gloss', .03, 0)
        rim(ws); rim(side)
        if g('rear'): rim(np.array(g('rear')))
        G(ws); G(side)
        if g('rear'): G(np.array(g('rear')))
        for x in ([xb] if xb is not None else []) + g('pil', []): c.cut(s.capsdf(np.array([[x - .035, 0], [x + .035, 0], [x + .02, (pr + .01) * wv], [x - .03, (pr + .01) * wv]])), 'gloss', .03, -.004, 'gloss', only=['glass'])
        for spec in g('roofcuts', []): s.one(c, *spec)
        # Ceiling and pillars as seen from inside
        h = np.isin(c.M, ['paint', 'gloss']) & (c.V[c.T].mean(1)[:, 0] > B - .25); V = c.V - c.N * .022; s.add('cabin', (V, -c.N, c.T[h][:, ::-1]))
        for sk in (k, c):
            for m, V, N, T in sk.parts(): s.add(m, (V, N, T), uv=V[:, [2, 1]] / np.array([.036, .0624]) if m == 'mesh' else None)
    def details(s, k):
        """Small things every car has: fuel flap, door handles, marker lamps, parking sensors and a badge front and back. Each goes only where there is room."""
        P = s.P; cl = P.get('cutlist', []); xy = [np.array(q[1]) for q in cl if q[0] == 'side']; boxes = [(a[:, 0].min(), a[:, 0].max(), a[:, 1].min(), a[:, 1].max()) for a in xy]; D = np.array(P['door']); fam = s.id.rstrip('0123456789'); line = lambda poly, kind='side', w=.0024: k.cut(s.proj(kind, poly, s.xR + .5 if kind == 'rear' else None), 'gap', .012, .003, 'gap', only=['paint'], line=w)
        belt = lambda x: float(min(s.fs(x), s.fd(x)))
        def clear(x, y, rx, ry, gap=.03):
            for a in s.ax:
                if math.hypot(max(abs(x - a) - rx, 0), max(abs(y - s.cy) - ry, 0)) < s.Ra + .03 + (P.get('clad') or 0): return False
            if any(x + rx > b[0] - gap and x - rx < b[1] + gap and y + ry > b[2] - gap and y - ry < b[3] + gap for b in boxes): return False
            return y + ry < min(belt(x - rx), belt(x + rx)) - .05 and y - ry > float(s.fb(x)) + .1 and s.xR + .22 < x - rx and x + rx < s.xF - .25
        oval = lambda x, y, a, b, n=36, p=1.: np.stack([x + a * np.sign(np.cos(t := np.linspace(0, 2 * np.pi, n, endpoint=False))) * np.abs(np.cos(t)) ** p, y + b * np.sign(np.sin(t)) * np.abs(np.sin(t)) ** p], 1)
        back, front = D[:, 0].min(), D[:, 0].max(); take = lambda x, y, rx, ry: boxes.append((x - rx, x + rx, y - ry, y + ry))
        # Fuel flap behind the door
        for dy in np.arange(.12, .34, .03):
            x = next((x for x in np.arange(back - .14, s.xR + .4, -.05) if clear(x, belt(x) - dy, .068, .068)), None)
            if x is not None: y = belt(x) - dy; line(oval(x, y, .062, .062)) if fam in ('classic', 'hyper', 'super') else line(oval(x, y, .07, .058, p=.45)); take(x, y, .08, .08); break
        # Flush door handle
        if not P.get('handle') and fam not in ('monster',):
            for x in np.arange(back + .19, back + .5, .05):
                y = belt(x) - .115
                if clear(x, y, .085, .015): s.one(k, 'side', oval(x, y, .08, .0125, p=.4), 'gloss', .007, dict(r=0, size=.008)); take(x, y, .09, .03); break
        # Marker lamps on the wings
        for mat, xs in (('amber', [s.ax[0] - s.Ra - .11, s.ax[0] + s.Ra + .11, s.ax[0] - s.Ra - .18]), ('tail', [s.ax[1] - s.Ra - .11, s.ax[1] - s.Ra - .17])):
            for x in xs:
                y = next((y for y in (s.cy + .2, s.cy + .14, s.cy + .27, s.cy + .08, s.cy + .33) if clear(x, y, .04, .01, .015)), None)
                if y is not None: s.one(k, 'side', oval(x, y, .036, .0075, p=.5), mat, .002, dict(r=0, size=.006, rim=(.004, 'gloss', .003))); take(x, y, .05, .03); break
        # Badge: a small polished oval with a dark heart
        def spots(K):
            out = []
            for q in cl:
                if q[0] != K: continue
                if len(q[1]) == 1: f, v, a, b = q[1][0]; c = s.zy(K, f, v); pts = np.array([[c[0] - a, c[1] - b], [c[0] + a, c[1] + b]])
                else: pts = np.array([s.zy(K, *u) for u in q[1]])
                out.append((pts[:, 0].min() if pts[:, 0].min() * pts[:, 0].max() > 0 else 0, pts[:, 1].min(), pts[:, 1].max()))
            return out
        for K, vs in (('F', (.5, .42, .6, .33, .7, .22, .8, .12, .02)), ('R', (.34, .42, .26, .5, .18, .6, .08))):
            b = spots(K) + ([(0, s.plateat[1] - .1, s.plateat[1] + .1)] if K == 'R' and s.plateat else []) + [(z - r, y - r, y + r) for x, y, z, r, q in s.exh() if K == 'R' and z < .2]
            for v in vs:
                y = float(s.zy(K, 0, v)[1])
                if all(q[0] > .07 or y + .04 < q[1] or y - .04 > q[2] for q in b): s.one(k, {'F': 'front', 'R': 'rear'}[K], oval(0, y, .044, .027), 'chrome', -.0035, dict(r=0, size=.006, lim=s.xF - 1. if K == 'F' else s.xR + .5, subs=[(oval(0, y, .033, .018), 'gloss', .0025, dict(r=0, size=.006, lim=s.xF - 1. if K == 'F' else s.xR + .5))])); break
        # Parking sensors
        if fam in ('road', 'hatch', 'suv', 'super'):
            for K, v in (('F', -.3), ('R', -.42)):
                for f in (.26, .66):
                    z, y = s.zy(K, f, v); n = 'front' if K == 'F' else 'rear'; free = all(not (q[1] - .02 < y < q[2] + .02) or z < q[0] - .02 for q in spots(K)) and not (K == 'R' and s.plateat and abs(y - s.plateat[1]) < .09 and z < .31)
                    if free: s.one(k, n, oval(z, y, .011, .011, 20), 'gloss', .0012, dict(r=0, size=.005, lim=s.xF - 1. if K == 'F' else s.xR + .5))
    def stern(s, k):
        """The back every car shares: a recess with a number plate, a line where the bumper meets the body, and two low red lamps."""
        P = s.P; busy = []; s.plateat = None; W, H = .262, .06; low = s.fb(s.xR + .25)
        for q in P.get('cutlist', []):
            if q[0] == 'R':
                if len(q[1]) == 1: f, v, a, b = q[1][0]; c = s.zy('R', f, v); pts = np.array([[c[0] - a, c[1] - b], [c[0] + a, c[1] + b]])
                else: pts = np.array([s.zy('R', *u) for u in q[1]])
                e = (q[3] if len(q) > 3 else {}) ; r = .03; z0, z1 = pts[:, 0].min() - r, pts[:, 0].max() + r; y0, y1 = pts[:, 1].min() - r, pts[:, 1].max() + r; busy.append((min(abs(z0), abs(z1)) if z0 * z1 > 0 else 0, y0, y1, max(abs(z0), abs(z1))))
        for f, v, r, q in P.get('exh', []): z, y = s.zy('R', f, v); busy.append((max(0, z - r - .02), y - r * q - .03, y + r * q + .03, z + r))
        for f in P.get('extra', []):
            if 'bumper' in getattr(f, '__qualname__', '') and f.__code__.co_freevars: y = dict(zip(f.__code__.co_freevars, [c.cell_contents for c in f.__closure__])).get('y'); busy.append((0, y - .07, y + .1, 2)) if isinstance(y, float) else None
        def room(w, y0, y1, z0=0): return all(b[0] > w or b[3] < z0 or b[1] > y1 or b[2] < y0 for b in busy)
        for v in (-.3, -.22, -.4, -.12, -.5, -.02, .12, .25, -.62):
            y = float(s.zy('R', 0, v)[1])
            if y - H - .05 > low and room(W + .03, y - H - .025, y + H + .025):
                R = [(-W - .025, y - H - .02), (-W - .012, y + H + .03), (W + .012, y + H + .03), (W + .025, y - H - .02)]; x = s.surf('R', 0, y); tilt = math.atan2(s.surf('R', 0, y + .05) - s.surf('R', 0, y - .05), .1); s.one(k, 'rear', R, 'gloss', .016, dict(r=.016, lim=s.xR + .5)); s.plateat = [round(x + .007, 4), round(y, 4), round(tilt, 4)]; busy.append((0, y - H - .03, y + H + .03, W + .04)); break
        if s.box or P.get('lift'): return
        zl = s.fw(s.xR + .3)
        for v in (-.66, -.72, -.58, -.5, -.8):
            y = float(s.zy('R', 0, v)[1]); a, b = .66 * zl, .86 * zl
            if y - .03 > low and room(b, y - .02, y + .02, a): s.one(k, 'rear', [(a, y - .012), (a, y + .012), (b, y + .02), (b, y - .004)], 'tail', .003, dict(r=.006, size=.008, rim=(.007, 'gloss', .004), lim=s.xR + .5)); break
        for v in (-.08, -.14, .02, .08):
            y = float(s.zy('R', 0, v)[1])
            if room(2, y - .004, y + .004): k.cut(s.proj('rear', rounded([(-2, -.5), (-2, y), (2, y), (2, -.5)], .01), s.xR + .6), 'gap', .02, .004, 'gap', only=['paint'], line=.0026); break
    def zy(s, kind, f, v):
        P = s.P
        if kind == 'F': W = s.fw(s.ax[0]); y0, y1, b = P['yn'], s.Yf, s.fb(s.xF - .3)
        else: W = s.fw(s.xR + .3); y0, y1, b = P['yt'], s.Yr, s.fb(s.xR + .25)
        return np.array([f * W, y0 + (y1 - y0) * v if v > 0 else y0 + (y0 - b) * v])
    def surf(s, kind, z, y):
        V = s.V0; m = V[:, 0] > s.xF - 1.1 if kind == 'F' else V[:, 0] < s.xR + .6; Q = V[m]; d = np.hypot(Q[:, 2] - z, Q[:, 1] - y); i = np.argsort(d)[:4]; w = 1 / (d[i] + 1e-3); return float((Q[i, 0] * w).sum() / w.sum())
    def one(s, k, kind, poly, mat, depth=0., o=None):
        """A panel: lamp, vent, grille or stripe."""
        o = dict(o or {}); r = o.get('r', .03)
        if kind in 'FR':
            if len(poly) == 1: f, v, a, b = poly[0]; c = s.zy(kind, f, v); an = np.linspace(0, 2 * np.pi, 40, endpoint=False); pw = lambda q: np.sign(q) * np.abs(q) ** o.get('sq', 1.); poly = c + np.stack([pw(np.cos(an)) * a, pw(np.sin(an)) * b], 1); r = 0
            else: poly = np.array([s.zy(kind, *q) for q in poly])
            o.setdefault('lim', s.xF - 1.0 if kind == 'F' else s.xR + .5); kind = 'front' if kind == 'F' else 'rear'
        p = np.array(poly) if r == 0 else smoothloop(poly) if o.get('smooth') else rounded(poly, r); f = s.proj(kind, p, o.get('lim'))
        if o.get('ends'):       # stripes run over the nose and tail and stop on a level line there
            yf, yr = (float(s.zy(K, 0, .42)[1]) for K in 'FR'); f = lambda q, p=p: np.maximum(sdf(q.V[:, [0, 2]], p), np.maximum(np.where(q.V[:, 0] > 0, yf, yr) - q.V[:, 1], -.35 - q.N[:, 1]))
        base = o.get('only', ['paint']); size = o.get('size', .004 if mat in ('drl', 'tail', 'amber') else .014)
        if 'rim' in o: k.cut(lambda q: f(q) - o['rim'][0], o['rim'][1], size, o['rim'][2] if len(o['rim']) > 2 else 0, 'gap', only=base); base = base + [o['rim'][1]]
        k.cut(f, mat, size, depth, o.get('wall', 'gloss'), only=base, cover=o.get('cover'), line=o.get('line', 0))
        for sub in o.get('subs', []): s.one(k, {'front': 'F', 'rear': 'R'}.get(kind, kind), sub[0], sub[1], sub[2], {**(sub[3] if len(sub) > 3 else {}), 'only': [mat]})
    # -------------------------------------------------------- separate parts
    def outline(s, x0, x1, grow, n=26, y=None):
        """Half outline of the car seen from above, for splitters and skirts."""
        x = np.linspace(x0, x1, n); return x, np.array([s.side(q, s.fb(q) + .12 if y is None else y) for q in x]) + grow
    def solids(s):
        P = s.P; g = P.get; xF, xR = s.xF, s.xR
        # Dark floor, wheel wells, lamps
        X = np.linspace(xR + .2, xF - .25, 30); W = s.fw(X) * .8; V = np.concatenate([np.stack([X, s.fb(X) + .012, -W * 0], 1), np.stack([X, s.fb(X) + .012, W], 1)]); n = len(X); T = tris(np.stack([np.arange(n - 1), np.arange(1, n), n + np.arange(1, n), n + np.arange(n - 1)], 1)); s.add('gap', (V, np.tile([0, -1., 0], (2 * n, 1)), facing(V, np.tile([0, -1., 0], (2 * n, 1)), T)))
        for a in s.ax:
            w = s.side(a, max(s.cy + s.Ra * .5, float(s.fb(a)) + .2)) - .02; an = np.linspace(-.45, np.pi + .45, 34); R = s.Ra + .004; fl = s.sec(np.cos(an) * R + a)[:, 0, 1]; ok = (np.sin(an) * R + s.cy > fl + .09) & (np.cos(an) * R + a > s.xR + .06) & (np.cos(an) * R + a < s.xF - .06); zq = max(.2, w - P['tyre'] - .1); ok &= np.array([s.side(q * R + a, max(u * R + s.cy, float(s.fb(q * R + a)) + .06)) > zq + .08 for q, u in zip(np.cos(an), np.sin(an))]); an = np.linspace(an[ok].min(), an[ok].max(), 34); c, d = np.cos(an) * R + a, np.sin(an) * R + s.cy; zi = max(.2, w - P['tyre'] - .1); d = np.minimum(d, np.array([min(s.topy(q, zi), s.topy(q, (w + zi) / 2), s.topy(q, w - .06)) for q in c]) - .045 - .06 * np.abs(np.cos(an))); V = np.concatenate([np.stack([c, d, np.full(34, w - .02)], 1), np.stack([c, d, np.full(34, zi)], 1), [[a, s.cy, zi]]]); N = np.concatenate([np.tile(np.stack([-np.cos(an), -np.sin(an), an * 0], 1), (2, 1)), [[0, 0, 1.]]]); i = np.arange(33); T = np.concatenate([tris(np.stack([i, i + 1, i + 35, i + 34], 1)), np.stack([i + 34, i + 35, np.full(33, 68)], 1)]); s.add('gap', (V, N, facing(V, N, T)))
        s.lampat = None
        for L in g('balls', []):       # projector lenses: position across and up the nose, radius, inset
            f, v, r = L[:3]; z, y = s.zy('F', f, v); x = s.surf('F', z, y) - (L[3] if len(L) > 3 else .02) - r * .5; s.lampat = s.lampat or [x + .1, float(y), float(z)]
            s.add('lens', blob((x, y, z), (r * .55, r, r), 2)); s.add('chrome', (lambda q: (q[0][:, [2, 1, 0]] * [-1, 1, 1] + np.array([x + r * .1, y, z]), q[1][:, [2, 1, 0]] * [-1, 1, 1], q[2]))(lathe([(r * 1.02, -.012), (r * 1.18, -.012), (r * 1.18, .01), (r * 1.02, .01), (r * 1.02, -.012)], 28)))
        if g('split'):
            L, gr, th = g('split'); L = min(L, xF - (s.ax[0] + s.Ra + .015)); x, z = s.outline(xF - L, xF - .06, gr); x = np.append(x, xF + gr * .9); z = np.append(z, 0); t = np.linspace(0, 1, len(x)); z[-7:-1] = z[-7:-1] ; o = np.concatenate([np.stack([x, z], 1), [[xF - L, 0]]]); o = o[np.concatenate([[True], np.linalg.norm(np.diff(o, axis=0), axis=1) > .004])]; s.add('black', plate(o, th, .005, 1, s.fb(xF - .25) - .012))
        if g('skirt'):
            gr, th = g('skirt'); x, z = s.outline(s.ax[1] + s.Ra + .02, s.ax[0] - s.Ra - .02, 0., 18); z = z + gr * np.sin(np.linspace(.25, np.pi - .5, 18)) ** .4; o = np.concatenate([np.stack([x, z], 1), np.stack([x[::-1], z[::-1] * 0 + z.min() - .22], 1)]); s.add('black', plate(o, th, .005, 1, s.fb(0) - .004))
        if g('diff'):
            n, dx, dh, w = g('diff'); y = s.fb(xR + .5); 
            ramp = np.array([[xR + .85, y + .004], [xR + .45, y + dh * .34], [xR + .16, y + dh * .72], [xR + dx + .03, y + dh * .9]]); V = np.array([[q[0], q[1], zz] for q in ramp for zz in (0., w + .06)]); N = np.tile([-.35, -.93, 0.], (8, 1)); s.add('black', (V, N, facing(V, N, tris(grid(4, 2)))))
            for i in range(n):
                z = lerp(.0 if n % 2 else .1, w, i / max(n - 1, 1)); o = [[xR + .8, y - .004], [xR + .35, y - .012], [xR + dx + .05, y + dh * .22], [xR + dx, y + dh * .5], [xR + dx + .05, y + dh], [xR + .4, y + dh * .6]]; s.add('black', plate(rounded(o, .04, 4), .012, .004, 2, z - .006), mirror=z > .01)
        for e in s.exh():
            x, y, z, r, q = e; ring = lathe([(r * .86, -.07), (r * .9, .012), (r, .016), (r * 1.06, .008), (r * 1.06, -.07)], 30); f = lambda V: V[:, [2, 1, 0]] * [-1, q, 1]; s.add('chrome', (f(ring[0]) + [x, y, z], norm(f(ring[1]) / [1, q * q, 1]), ring[2])); d = lathe([(.0001, -.03), (r * .88, -.03)], 24); V = f(d[0]) + [x, y, z]; N = np.tile([-1., 0, 0], (len(V), 1)); s.add('gap', (V, N, facing(V, N, d[2])))
        if g('wing'): s.wing(**g('wing'))
        for f in g('extra', []): f(s)
        # Door mirrors
        mx, my, mz, k = g('mir'); z0 = s.dome(np.array([mx]), np.array([.12]))[0, 2]; zo = z0 + mz; ybase = max(s.topy(mx, z0 - .01), my - .09) if not s.box else my - .05
        s.add('black', sweep([[mx + .06, ybase - .02, z0 - .03], [mx + .02, lerp(ybase, my, .55), z0 + mz * .35], [mx, my - .035 * k, zo - .02]], [.022, .012, .012], 8, .5)); s.add('paint', blob((mx + .0, my, zo), (.1 * k, .062 * k, .105 * k), 2.5, 26, 18, -.018)); s.add('gloss', blob((mx - .016, my, zo), (.006, .052 * k, .092 * k), 3, 22, 8)); s.mirrorAt = [mx - .026, my, zo]
        fam = s.id.rstrip('0123456789')
        if fam in ('road', 'hatch', 'suv', 'muscle') and not s.P.get('open'):      # aerial fin
            xs = g('roofR') + .3; yy = float(s.fr(xs)); yb = float(s.fr(xs - .15)); o = [[xs, yy - .012], [xs - .05, yy + .012], [xs - .115, yb + .046], [xs - .15, yb + .05], [xs - .158, yb - .014]]; s.add('gloss', plate(rounded(o, .012, 3), .022, .007, 2, -.011), mirror=False)
        if fam == 'classic':      # whip aerial
            xa_ = s.ax[1] - .1; za = .55; ya = s.topy(xa_, za); s.add('steel', sweep([[xa_, ya - .02, za], [xa_ - .04, ya + .3, za + .01], [xa_ - .12, ya + .62, za + .02]], [.004, .0028, .0016], 6), mirror=False); s.add('chrome', blob((xa_, ya, za), (.014, .01, .014), 2, 12, 8), mirror=False)
        s.add('amber', blob((mx + .07 * k, my - .012 * k, zo + .07 * k), (.03 * k, .006, .038 * k), 2.2, 14, 8))      # indicator in the mirror
        # Handles
        if g('handle'): x, y = g('handle'); z = s.side(x, y); s.add(g('handleMat', 'chrome'), blob((x, y, z + .006), (.085, .011, .01), 3, 16, 12))
    def exh(s):
        out = []
        for f, v, rr, q in s.P.get('exh', []): z, y = s.zy('R', f, v); out.append((s.surf('R', z, y) + .015, float(y), float(z), rr, q))
        return out
    def wing(s, x=-2.1, y=1.1, span=.85, chord=.3, sweep_=.05, droop=.0, end=.16, posts=(.45,), mat='gloss', att=.12, thick=.026, arch=0., fold=0.):
        n, m = 21, 22; t = np.linspace(0, 1, n); z = span * t; an = np.linspace(0, 2 * np.pi, m, endpoint=False); V = np.zeros((n, m, 3))
        for i in range(n):
            c = chord * (1 - .22 * t[i] ** 3); X = .5 * c * np.cos(an); th = thick * np.sin(an) * (1 + .55 * np.cos(an)) * (1 - .0 * t[i]) ; cam = -.32 * thick * 2.4 * (1 - (np.cos(an)) ** 2); q = att; V[i, :, 0] = x + X * math.cos(q) + (th + cam) * math.sin(q) * 0 - sweep_ * t[i] ** 2; V[i, :, 1] = y + (th + cam) - X * math.sin(q) + arch * (1 - t[i] ** 2) - droop * max(0, t[i] - .72) ** 2 * 12; V[i, :, 2] = z[i]
        F = [[i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j] for i in range(n - 1) for j in range(m)] + [[(n - 1) * m + j for j in range(m)]]
        v, nn, tt = soften(V.reshape(-1, 3), np.array([tri for f in F for tri in ([[f[0], f[j], f[j + 1]] for j in range(1, len(f) - 1)])]), 45); c0 = v - np.stack([np.full(len(v), x), np.full(len(v), y), v[:, 2] * .98], 1)
        if (c0 * nn).sum() < 0: tt = tt[:, ::-1]; nn = -nn
        nn[v[:, 2] < 1e-5, 2] = 0; s.add(mat, (v, norm(nn), tt))
        if end: e = end; o = smoothloop([[x - chord * .62, y - e * .45], [x + chord * .35, y - e * .55], [x + chord * .62, y - e * .1], [x + chord * .5, y + e * .32], [x - chord * .3, y + e * .5], [x - chord * .72, y + e * .36]], 6); s.add(mat, plate(o, .012, .004, 2, span - .004))
        for p in posts:
            xb = x + chord * .32; yb = s.topy(xb, p) - .03; o = smoothloop([[x - .06, y - .01], [x + .05, y - .015], [xb + .1, lerp(y, yb, .5)], [xb + .13, yb], [xb - .05, yb], [xb - .01, lerp(y, yb, .55)]], 6); s.add('gloss', plate(o, .016, .005, 2, p - .008))
    # -------------------------------------------------------- wheels
    def wheels(s):
        P = s.P; R = s.r; W = P['tyre']; h = W / 2; Rr = R * P['rim']; st = P['spoke']; s.wh = {}; put = lambda m, q: s.wh.setdefault(m, []).append(q); lp = lerp; bg = P.get('knob')
        if not bg:
            g = lambda z: [(R, z - .006), (R - .007, z - .0045), (R - .007, z + .0045), (R, z + .006)]; put('rubber', lathe([(Rr * .97, -h * .8), (Rr * 1.0, -h * .97), (lp(Rr, R, .35), -h * 1.05), (lp(Rr, R, .7), -h * 1.02), (R * .982, -h * .88), (R * .996, -h * .74), *g(-h * .45), *g(0), *g(h * .45), (R * .996, h * .74), (R * .982, h * .88), (lp(Rr, R, .7), h * 1.02), (lp(Rr, R, .35), h * 1.05), (Rr * 1.0, h * .97), (Rr * .97, h * .8)], 60))
        else:
            put('rubber', lathe([(Rr * .97, -h * .8), (Rr * 1.0, -h * .97), (lp(Rr, R, .35), -h * 1.08), (lp(Rr, R, .7), -h * 1.05), (R * .95, -h * .92), (R * .965, -h * .6), (R * .965, h * .6), (R * .95, h * .92), (lp(Rr, R, .7), h * 1.05), (lp(Rr, R, .35), h * 1.08), (Rr * 1.0, h * .97), (Rr * .97, h * .8)], 44)); n, dp = bg
            lug = [box((0, R - .045 * dp, 0), (R * .16, .1 * dp, h * .62), .012 * dp)]
            for i in range(n):
                for sg in (-1, 1):
                    a = (i + (.5 if sg > 0 else 0)) / n * 2 * np.pi; V, N, T = lug[0]; b = sg * .32; M = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]]); Z = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); put('rubber', ((V @ M.T + [0, 0, sg * h * .56]) @ Z.T, N @ M.T @ Z.T, T)); put('rubber', ((V * [.8, 1, .5] + [0, -.012, sg * h * .1]) @ Z.T, N @ Z.T, T)) if dp < 1.5 else None
        put('rim', lathe([(Rr * .9, -h * .85), (Rr * .985, -h * .92), (Rr * .86, -h * .3), (Rr * .87, h * .45), (Rr * .925, h * .78), (Rr * .965, h * .9), (Rr * 1.0, h * .96), (Rr * 1.015, h * .92), (Rr * 1.0, h * .84)], 60, ang=50))
        n, kind, conc = st; hub, face = Rr * .2, h * P.get('face', .72)
        def bar(a0, a1, w0, w1, r0=None, r1=None, th=.03, bend=0.):
            r0 = r0 or hub * .8; r1 = r1 or Rr * .94; m = 11; t = np.linspace(0, 1, m); r = lp(r0, r1, t); an = a0 + (a1 - a0) * t ** 1.4 + bend * np.sin(t * np.pi); w = lp(w0, w1, t ** .8) * Rr; zf = face - conc * h * (1 - t ** 2.2) * 1.0 + .012 * t; c = np.stack([np.cos(an), np.sin(an)], 1); p = np.stack([-np.sin(an), np.cos(an)], 1); prof = np.array([[-.5, -1], [-.5, -.3], [-.34, 0], [.34, 0], [.5, -.3], [.5, -1]]); V = np.zeros((m, 6, 3))
            for j, (u, v) in enumerate(prof): V[:, j, :2] = c * r[:, None] + p * (u * w)[:, None]; V[:, j, 2] = zf + v * th
            F = [[i * 6 + j, i * 6 + (j + 1) % 6, i * 6 + 6 + (j + 1) % 6, i * 6 + 6 + j] for i in range(m - 1) for j in range(6)]; v, nn, tt = soften(V.reshape(-1, 3), tris(np.array(F)), 32); ctr = np.stack([np.interp(np.hypot(v[:, 0], v[:, 1]), r, c[:, 0] * r), np.interp(np.hypot(v[:, 0], v[:, 1]), r, c[:, 1] * r), np.interp(np.hypot(v[:, 0], v[:, 1]), r, zf - th * .5)], 1)
            if ((v - ctr) * nn).sum() < 0: nn = -nn; tt = tt[:, ::-1]
            return v, nn, tt
        S0 = []; q = 2 * np.pi / n
        if kind == 'five': S0 = [bar(0, 0, .3, .2)]
        elif kind == 'twin': S0 = [bar(-.1 * q, -.13 * q, .1, .08), bar(.1 * q, .13 * q, .1, .08)]
        elif kind == 'y': S0 = [bar(0, 0, .15, .12, r1=Rr * .56), bar(0, -.24 * q, .1, .075, r0=Rr * .48), bar(0, .24 * q, .1, .075, r0=Rr * .48)]
        elif kind == 'multi': S0 = [bar(0, 0, .085, .06)]
        elif kind == 'swirl': S0 = [bar(0, .55 * q, .16, .1, bend=-.05), bar(.18 * q, .86 * q, .07, .06, bend=-.05)]
        elif kind == 'mesh': S0 = [bar(-.25 * q, .5 * q, .055, .05), bar(.25 * q, -.5 * q, .055, .05)]
        elif kind == 'turbine': S0 = [bar(0, .3 * q, .1, .24, th=.02)]
        elif kind == 'steel': S0 = [bar(0, 0, .34, .3, th=.022)]
        for i in range(n):
            a = i * q; Z = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
            for v, nn, tt in S0: put('rim', (v @ Z.T, nn @ Z.T, tt))
        zc = face - conc * h; put('rim', lathe([(hub * 1.12, zc - .03), (hub * 1.08, zc - .002), (hub * .95, zc + .006), (hub * .55, zc + .008), (hub * .5, zc + .02), (hub * .001, zc + .024)], 28)); 
        for i in range(5): a = i / 5 * 2 * np.pi + .3; v = box((math.cos(a) * hub * .76, math.sin(a) * hub * .76, zc + .012), (.018, .018, .016), .003); put('chrome', v)
        dr = Rr * P.get('disc', .8); put('steel', lathe([(dr, h * .06), (dr, h * .06 + .028), (dr * .58, h * .06 + .028), (dr * .55, h * .06 + .05), (hub * .9, h * .06 + .05)], 44)); an = np.linspace(2.25, 3.35, 12); o = np.concatenate([np.stack([np.cos(an), np.sin(an)], 1) * dr * 1.07, np.stack([np.cos(an[::-1]), np.sin(an[::-1])], 1) * dr * .66]); put('chrome', lathe([(hub * .3, zc + .02), (hub * .3, zc + .0262), (hub * .24, zc + .0275), (.0001, zc + .0275)], 24)); a = .9; put('black', box((math.cos(a) * Rr * .9, math.sin(a) * Rr * .9, h * .7), (.012, .012, .03), .002)); s.cal = plate(rounded(o, .02, 3), .085, .008, 2, h * .06 - .03)
    # -------------------------------------------------------- output
    def merged(s):
        D = {}
        for m, V, N, T, mir, uv in s.out:
            if len(T): u, i = np.unique(T, return_inverse=True); V, N, T = V[u], N[u], i.reshape(-1, 3); uv = uv[u] if uv is not None else None; D.setdefault(m, []).append((V, N, T, uv)); 
            if len(T) and mir: k = np.array([1, 1, -1.]); D[m].append((V * k, N * k, T[:, ::-1], uv))
        W = {'w_' + m: [(V, N, T, None) for V, N, T in L] for m, L in s.wh.items()}; W['w_caliper'] = [(*s.cal, None)]; D.update(W); out = {}
        for m, L in D.items():
            o = 0; V, N, T, U = [], [], [], []
            for v, n, t, u in L: V.append(v); N.append(n); T.append(t + o); U.append(u if u is not None else np.zeros((len(v), 2))); o += len(v)
            out[m] = (np.concatenate(V), norm(np.concatenate(N)), np.concatenate(T), np.concatenate(U) if m == 'mesh' else None)
        return out
    def curves(s):
        X = np.linspace(s.xR, s.xF, 41); c = s.sec(X); q = lambda y: [[round(float(a), 3), round(float(b), 4)] for a, b in zip(X, y)]; rx = np.linspace(s.P['roof'][0][0], s.P['roof'][-1][0], 25)
        return dict(deck=q(c[:, -1, 1]), belt=q(c[:, 7, 1]), bot=q(c[:, 0, 1]), wid=q(c[:, 5, 0]), roof=[[round(float(a), 3), round(float(b), 4)] for a, b in zip(rx, s.fr(rx))], gw=[[round(float(a), 3), round(float(b), 4)] for a, b in zip(rx, s.dome(rx, np.full(25, .25))[:, 2])])
    def save(s, path):
        M = s.merged(); head, blob_ = [], b''
        for m, (V, N, T, U) in M.items():
            big = len(V) > 65535; a = np.round(V * 10000).astype('<i2').tobytes(); a += b'\0' * (-len(a) % 4); b = octa(N); t = T.astype('<u4' if big else '<u2').tobytes(); t += b'\0' * (-len(t) % 4); u = np.round(U * 256).clip(-32767, 32767).astype('<i2').tobytes() if U is not None else b''; head.append([m, len(V), len(T) * 3, int(big), int(U is not None)]); blob_ += a + b + u + t
        meta = dict(id=s.id, mats=head, xF=s.xF, xR=s.xR, ax=[round(float(a), 4) for a in s.ax], wz=[round(float(a), 4) for a in s.wz], mirrorAt=[round(float(a), 4) for a in s.mirrorAt], **s.curves(), **s.P['meta'], exh=[[round(float(a), 3) for a in e[:4]] for e in s.exh()], plate=s.plateat, lamps=[round(float(a), 3) for a in (s.lampat or [s.xF - .2, s.zy('F', .75, .6)[1], s.zy('F', .75, .6)[0]])], tris=int(sum(len(t[2]) for k, t in M.items() if k[:2] != 'w_')), wtris=int(sum(len(t[2]) for k, t in M.items() if k[:2] == 'w_'))); j = json.dumps(meta, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); raw = struct.pack('<I', len(j)) + j + blob_; z = gzip.compress(raw, 9); open(path, 'wb').write(z); return meta, len(z), M
def octa(N):
    n = N / np.maximum(np.abs(N).sum(1, keepdims=True), 1e-9); o = n[:, :2].copy(); neg = n[:, 2] < 0; sg = np.where(o >= 0, 1., -1.); f = (1 - np.abs(o[:, ::-1])) * sg; o[neg] = f[neg]; return np.round(np.clip(o, -1, 1) * 32767).astype('<i2').tobytes()
COL = dict(paint=(.55, .02, .02), roof=(.02, .02, .02), glass=(.02, .025, .03), gloss=(.012, .012, .013), black=(.03, .03, .032), gap=(.004, .004, .004), chrome=(.7, .72, .74), lens=(.8, .85, .9), drl=(1, 1, 1), tail=(.6, .01, .01), amber=(.6, .2, .02), mesh=(.03, .03, .03), steel=(.4, .42, .43), cabin=(.05, .05, .05), rubber=(.012, .012, .013), rim=(.35, .36, .38), caliper=(.5, .05, .03), trim=(.1, .1, .1))
def scene(M, ax, r, wz, paint=None, rimc=None):
    """Put the finished car into a Blender scene, with wheels, for a studio render or a .blend file."""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    def mat(n):
        m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; c = COL.get(n, (.2, .2, .2)); c = paint if n == 'paint' and paint else rimc if n == 'rim' and rimc else c; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = dict(paint=.28, glass=.03, gloss=.12, chrome=.12, lens=.05, rubber=.85, rim=.28, gap=1, mesh=.5).get(n, .5); b.inputs['Metallic'].default_value = dict(chrome=1, rim=.9, steel=.9, paint=.35).get(n, 0); 
        if n == 'paint': b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .02
        if n in ('drl', 'tail', 'lens'): b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = dict(drl=4, tail=2.5, lens=.6)[n]
        return m
    B = lambda V: V[:, [0, 2, 1]] * [1, -1, 1]
    for n, (V, N, T, U) in M.items():
        k = n[2:] if n[:2] == 'w_' else n; at = [(0, 0, 0, 1)] if k == n else [(x, r, sg * w, sg) for x, w in zip(ax, wz) for sg in (1, -1)]; m = mat(k)
        me = bpy.data.meshes.new(n); me.from_pydata(B(V).tolist(), [], T.tolist()); me.materials.append(m); me.shade_smooth(); a = me.attributes.new('custom_normal', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', B(N).astype(np.float32).ravel())
        for x, y, z, sg in at: o = bpy.data.objects.new(n, me); o.location = (x, -z, y); o.rotation_euler = (0, 0, 0 if sg > 0 else math.pi); bpy.context.scene.collection.objects.link(o)
