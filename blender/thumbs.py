"""Studio pictures of every car for the garage and start screen."""
import sys, os, math; from car import *; import specs, addon_utils; from mathutils import Vector; from PIL import Image
addon_utils.enable('cycles'); i, n = int(sys.argv[1]), int(sys.argv[2]); out = '../drive/cars'
lin = lambda h: tuple(((int(h[k:k + 2], 16) / 255) ** 2.2) for k in (1, 3, 5))
for id in list(specs.ALL)[i::n]:
    P = specs.ALL[id]; c = CarBuild(id, P); M = c.merged(); scene(M, c.ax, c.r, c.wz, lin(P['col']), lin(P['rimC'])); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.max_bounces = 4; sc.cycles.use_denoising = True; sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = 480, 240; sc.render.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Standard'
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; b = wd.node_tree.nodes['Background']; b.inputs[0].default_value = (.62, .7, .78, 1); b.inputs[1].default_value = .55
    for loc, rot, size, e in [((0, 0, 5), (0, 0, 0), (1.4, 7), 420), ((1, -6, 3), (1.15, 0, 0), (7, 1), 420), ((7, -1, 2.6), (0, 1.2, 0), (1, 5), 300)]:
        l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = e; o = bpy.data.objects.new('a', l); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
    cam = bpy.data.cameras.new('c'); cam.lens = 69; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; k = P.get('viewk', 1) * (1.08 if P.get('box') else 1); co.location = Vector((5.4, -8.6, 1.9)) * k; co.rotation_euler = (Vector((.12, 0, .6 * k)) - co.location).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f'/tmp/th{i}.png'; bpy.ops.render.render(write_still=True); Image.open(f'/tmp/th{i}.png').save(f'{out}/{id}.webp', quality=82, method=6); print(id, flush=True)
