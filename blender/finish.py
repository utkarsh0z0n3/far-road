"""python finish.py : writes drive/js/assets.js, the small table the game reads: which plant file to fetch, and how steep each ground picture's bumps are."""
import numpy as np, glob, os, json
from PIL import Image
W = {'grass': .62, 'floor': .5, 'litter': .6, 'dirt': .55, 'sand': .2, 'snow': .1, 'rock': .62, 'asphalt': .5, 'bark': .85, 'concrete': .1}; out = {}
for n, want in W.items():
    r = []; im = Image.open(f'../drive/tex/{n}_h.webp').convert('L')
    for s in (2048, 1024, 512): a = np.asarray(im.resize((s, s), Image.LANCZOS) if s < 2048 else im, float) / 255; gx = np.roll(a, 1, 1) - np.roll(a, -1, 1); gy = np.roll(a, 1, 0) - np.roll(a, -1, 0); r.append(round(want / float(np.sqrt((gx ** 2 + gy ** 2).mean() / 2)), 2))
    c = (np.asarray(Image.open(f'../drive/tex/{n}_s.webp').convert('RGB'), float) / 255); c = np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).mean((0, 1)); out[n] = dict(k=r, mean=[round(float(v), 4) for v in c])
f = os.path.basename(glob.glob('../drive/tex/flora.*.bin')[0]); open('../drive/js/assets.js', 'w').write(f'// Written by blender/finish.py\nexport const FLORA = {json.dumps(f)};\nexport const GROUND = {json.dumps(out)};\n'); print(open('../drive/js/assets.js').read())
