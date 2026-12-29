"""Asset studio and mesh pack. Run via mcp_build.py in an isolated Blender process."""
from pathlib import Path
import sys
import math
import tempfile

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import geometry
import meadow
import mori
import signals
import harbor
import biomes

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
parts = [p.finish() for p in (*mori.parts(), *mori.nari(), *mori.hats(), *meadow.flora(), *signals.navigation(), *signals.landmarks(), *harbor.parts(), *biomes.parts())]
library = {p.name: p for p in parts}
library_collection = bpy.data.collections.new('Kit')
scene.collection.children.link(library_collection)
for i, obj in enumerate(parts):
    scene.collection.objects.unlink(obj)
    library_collection.objects.link(obj)
    obj.location = ((i%8)*3.1, (i//8)*3.1, 0)
library_collection.hide_render = True
library_collection.hide_viewport = True

studio = bpy.data.collections.new('Mori • Lookdev')
scene.collection.children.link(studio)


def place(name, pos=(0, 0, 0), scale=1, yaw=0):
    obj = library[name].copy()
    obj.location = (pos[0], -pos[2], pos[1])
    obj.scale = (scale,)*3 if isinstance(scale, (float, int)) else (scale[0], scale[2], scale[1])
    obj.rotation_euler.z = yaw
    studio.objects.link(obj)
    return obj


def look(name, data, pos, target=(0, 0, .64)):
    obj = bpy.data.objects.new(name, data)
    studio.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    return obj


place('island', scale=(3.58, .9, 1.98))
for i in range(5):
    x = (i-2)*1.2
    place('goal' if i==4 else 'tile', (x, 0, 0))
    if 0 < i < 4:
        place('star', (x, .989, 0), 1, -.28)
for name, h in [('body', .31), ('head', 1.401), ('sprout', 1.775)]:
    place(name, (-2.40, h, 0))
place('eyes', (-2.4, 1.42, .439))
for s in (-1, 1):
    place('arm', (-2.40+s*.352, .94, 0))
    place('boot', (-2.40+s*.137, .31, .007))
place('tree', (-2.6, 0, -1.105), .761)
place('pine', (-1.461, 0, -1.36), .674)
place('fence', (-.242, 0, -1.57))
place('lighthouse', (2.08, .006, -1.169), .966)
place('flag', (2.826, .34, -.444), .77)
for i, name in enumerate(['bush', 'mushroom', 'daisy', 'tuft', 'bush', 'poppy', 'violet', 'stone', 'bush']):
    place(name, (-2.75+i*.686, .009, 1.068+math.sin(i)*.22), .83 if name!='stone' else .48)
for i in range(13):
    place('vine', (-2.59+i*.422, -.122, 1.91-.007*i), .62+.244*math.sin(i))

scene.world = bpy.data.worlds.new('Atmosphere')
scene.world.color = (.46, .72, .99)
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.20, .56, 1, 1)
for name, pos, energy, size, hue in [('Key', (-4, -4, 8), 970, 4, (1, .86, .68)),
                                      ('Bounce', (4, -3, 4), 331, 5, (.77, .89, 1)),
                                      ('Rim', (2, 4, 5), 667, 3, (1, .91, .76))]:
    light = bpy.data.lights.new(name, 'AREA')
    light.energy, light.shape, light.size, light.color = energy, 'DISK', size, hue
    look(name, light, pos)

camera = bpy.data.cameras.new('Studio')
camera.type = 'ORTHO'
camera.ortho_scale = 9.82
scene.camera = look('Camera', camera, (-5, -9, 6), (0, 0, .24))
scene.render.engine = 'CYCLES'
scene.cycles.samples = 6
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1152, 832
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = '//studio.png'
scene.view_settings.view_transform = 'AgX'
bpy.context.preferences.filepaths.save_version = 0

dest = HERE.parent / 'public' / 'models'
dest.mkdir(exist_ok=True, parents=True)
with tempfile.TemporaryDirectory(dir=HERE, prefix='.staging-') as folder:
    stage = Path(folder)
    geometry.export(parts, stage)
    bpy.ops.wm.save_as_mainfile(filepath=str(stage / 'LoopIsland.blend'), compress=True, relative_remap=False)
    bpy.ops.render.render(write_still=True)
    # Reuse the actual game meshes for UI portraits. No hand-drawn stand-ins.
    for obj in list(studio.objects):
        if obj.type == 'MESH':
            bpy.data.objects.remove(obj, do_unlink=True)
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = 480, 480
    scene.view_settings.view_transform = 'Khronos PBR Neutral'
    scene.cycles.samples = 10
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.42, .54, .91, 1)
    camera.ortho_scale = 2.12
    for is_pink in (False, True):
        prefix = 'nari' if is_pink else 'mori'
        target = Vector((0, 0, .935))
        scene.camera.location = (2.58 if is_pink else -2.58, -7, 2.323)
        scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat('-Z','Y').to_euler()
        place('nariBody' if is_pink else 'body')
        place('nariHead' if is_pink else 'head', (0, 1.092, 0))
        place('nariEyes' if is_pink else 'eyes', (0, 1.119, .45 if is_pink else .441))
        if is_pink:
            for side in (-1,1):
                ear = place('ear', (side*.221,1.365,-.037))
                ear.rotation_euler.y = side*.24
            place('blossom', (.352,1.386,.139),.767)
        else:
            place('sprout', (0,1.459,-.033))
        for side in (-1, 1):
            arm = place('nariArm' if is_pink else 'arm', (.361*side, .629, .005))
            arm.rotation_euler.y = -side*(1.952 if side==(1 if is_pink else -1) else .384)
            place('nariBoot' if is_pink else 'boot', (.137*side, 0, .011))
        scene.render.filepath = str(stage / (prefix+'.png'))
        bpy.ops.render.render(write_still=True)
        for obj in list(studio.objects):
            if obj.type == 'MESH':
                bpy.data.objects.remove(obj, do_unlink=True)
    # Island map medallions reuse the simulation meshes and camera.
    scene.render.resolution_x, scene.render.resolution_y = 360, 288
    camera.ortho_scale = 5.019
    target = Vector((0, 0, .262))
    scene.camera.location = (-2.15, -8, 3.804)
    scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat('-Z','Y').to_euler()
    for region, (tree, accent, signal, item) in enumerate([
        ('tree','bush','lighthouse','mushroom'), ('palm','coral','lighthouse','crab'),
        ('maple','pumpkin','mill','fox'),('moonTree','crystals','observatory','gem')], 1):
        island = place('islet',scale=(1.912,.514,1.282))
        if region!=1:
            island.data = island.data.copy()
            for slot in island.material_slots:
                colors = {
                    2: ['29a595','58c393','ffe299'],
                    3: ['b65f38','f1a442','ffc650'],
                    4: ['543c99','7361c1','a696ef'],
                }[region]
                if slot.material.name in ('488a45','80c845','a5dc4f'):
                    slot.material = geometry.surface(colors[['488a45','80c845','a5dc4f'].index(slot.material.name)])
        place(signal,(.723,0,-.229),.75, -.436)
        if region==3:
            place('sails',(.427,1.091,.369),.749,-.436)
        place(tree,(-.815,0,-.124),.785,-.293)
        place(accent,(-1.116,.012,.477),.73,-.39)
        place(item,(-.17,.343 if region==4 else 0,.665),.757,-.36)
        place('daisy',(.781,0,.682),.826)
        place('tuft',(.426,0,.79),.986)
        place('vine',(-.612,-.079,1.176),.88)
        place('vine',(.503,-.079,1.206),.657)
        scene.render.filepath = str(stage / f'zone{region}.png')
        bpy.ops.render.render(write_still=True)
        for obj in list(studio.objects):
            if obj.type=='MESH':
                bpy.data.objects.remove(obj, do_unlink=True)
    for name in ('mori.png','nari.png','zone1.png','zone2.png','zone3.png','zone4.png'):
        (stage / name).replace(HERE.parent / 'public' / 'art' / name)
    for name in ('LoopIsland.blend', 'studio.png'):
        (stage / name).replace(HERE / name)
    (stage / 'island.bin').replace(dest / 'island.bin')
print('LOOPISLAND_MODELS_READY', bpy.app.version_string)
