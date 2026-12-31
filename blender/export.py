"""blender python export.py part parts : builds every car and writes compact files for the game."""
import sys, os, hashlib, json, time
from car import *; import specs
i, n = int(sys.argv[1]), int(sys.argv[2]); out = '../drive/cars'; os.makedirs(out, exist_ok=True); info = {}
for id in list(specs.ALL)[i::n]:
    P = specs.ALL[id]; c = CarBuild(id, P); tmp = f'{out}/{id}.tmp'; meta, kb, M = c.save(tmp); h = hashlib.md5(open(tmp, 'rb').read()).hexdigest()[:8]
    for f in os.listdir(out):
        if f.startswith(id + '.') and f.endswith('.bin'): os.remove(f'{out}/{f}')
    os.rename(tmp, f'{out}/{id}.{h}.bin'); info[id] = dict(name=P['name'], maker=P['maker'], note=P['note'], type=next(k for k, _ in specs.FAMILIES if id.rstrip('0123456789') == k), paint=P['col'], rimC=P['rimC'], file=f'{id}.{h}.bin', wb=round(P['wb'], 3), front=P['front'], r=P['r'], mk=P['mir'][3], track=round(2 * (c.wz[0] + c.wz[1]) / 2, 3), tris=meta['tris'] + 4 * meta['wtris']); print(id, kb // 1024, 'KB', meta['tris'], flush=True)
json.dump(info, open(f'/tmp/fleet{i}.json', 'w'))
