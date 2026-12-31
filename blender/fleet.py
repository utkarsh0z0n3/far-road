"""Collects the per-car notes from export.py into js/fleet.js."""
import json, sys
F = {}; [F.update(json.load(open(f'/tmp/fleet{i}.json'))) for i in range(2)]; O = ['road', 'hatch', 'suv', 'muscle', 'classic', 'super', 'hyper', 'track', 'offroad', 'monster']; ids = sorted(F, key=lambda i: (O.index(F[i]['type']), i))
open('../drive/js/fleet.js', 'w').write("// Written by blender/export.py: the 50 cars, their files and sizes.\nexport const FLEET = {\n" + ",\n".join(f"  {i}: {json.dumps(F[i], separators=(',', ':'))}" for i in ids) + ",\n};\n"); print(len(ids))
