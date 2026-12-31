import sys, time; sys.path.insert(0, '.')
from car import *; import specs
def render(objs, out, w=480, h=270, views='fr', samples=20):
    from PIL import Image
    ims = []
    for id, P in objs:
        t = time.time(); c = CarBuild(id, P); meta, z, M = c.save(f'/tmp/{id}.bin'); print(id, 'tris', meta['tris'], 'wheel', meta['wtris'], 'KB', z // 1024, 's', round(time.time() - t, 1), flush=True)
        scene(M, c.ax, c.r, c.wz, tuple(((int(P['col'][i:i+2], 16) / 255) ** 2.2) for i in (1, 3, 5)), tuple(((int(P['rimC'][i:i+2], 16) / 255) ** 2.2) for i in (1, 3, 5))); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 4; sc.render.resolution_x, sc.render.resolution_y = w, h
        import bpy as b; me = b.data.meshes.new('floor'); me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)]); f = b.data.objects.new('floor', me); fm = b.data.materials.new('f'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.3, .31, .32, 1); fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .6; me.materials.append(fm); sc.collection.objects.link(f)
        wd = b.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .7, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = .7
        for loc, rot, size, e in [((0, 0, 6), (0, 0, 0), (1.2, 7), 420), ((0, -6, 3.5), (1.1, 0, 0), (7, .8), 380), ((0, 6, 3.5), (-1.1, 0, 0), (7, .8), 380), ((7, 0, 3), (0, 1.15, 0), (1, 5), 260), ((-7, 0, 3), (0, -1.15, 0), (1, 5), 260)]:
            l = b.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = e; o = b.data.objects.new('a', l); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
        cam = b.data.cameras.new('c'); cam.lens = 60; co = b.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; from mathutils import Vector; k = P.get('viewk', 1)
        for v in views:
            p = {'f': (5.6, -4.3, 1.75), 'r': (-5.8, -3.7, 2.0), 's': (0, -8.2, 1.2), 'b': (-7.2, 0, 1.75), 't': (.01, 0, 11), 'n': (7, -.6, 1.2)}[v]; co.location = Vector(p) * k; tgt = Vector((0, 0, .52 * k)); co.rotation_euler = (tgt - co.location).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = '/tmp/v.png'; b.ops.render.render(write_still=True); ims.append(Image.open('/tmp/v.png').convert('RGB').copy())
    n = max(len(views), 4 if len(views) == 2 else 1); s = Image.new('RGB', (w * n, h * -(-len(ims) // n)))
    for i, im in enumerate(ims): s.paste(im, ((i % n) * w, (i // n) * h))
    s.save(out)
if __name__ == '__main__':
    import addon_utils; addon_utils.enable('cycles'); names = sys.argv[2].split(','); L = specs.all() if hasattr(specs, 'all') else {'super': specs.SUPER}; render([(n, L[n]) for n in names], sys.argv[1], views=sys.argv[3] if len(sys.argv) > 3 else 'fr')
