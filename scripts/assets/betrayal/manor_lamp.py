"""Run from repository root with Blender --background --factory-startup --python."""
import bpy
from math import sin, cos, tau
from pathlib import Path

if not bpy.app.background:
    raise RuntimeError("Use a fresh background process")
bpy.ops.wm.read_factory_settings(use_empty=True)
root = Path(__file__).resolve().parents[3]


def surface(name, color, metal, rough, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    if emission:
        shader.inputs['Emission Color'].default_value = (*color, 1)
        shader.inputs['Emission Strength'].default_value = emission
    return mat


bronze = surface('Burnished bronze', (.43, .22, .066), .78, .36)
iron = surface('Blued iron', (.048, .037, .026), .69, .44)
glass = surface('Honey opal', (1, .37, .076), 0, .31, 2.4)
flame = surface('Wick', (1, .75, .36), 0, .28, 5)


def lathe(name, material, outline, sides=24, offset=(0, 0)):
    verts, faces = [], []
    for j, (z, radius) in enumerate(outline):
        for i in range(sides):
            angle = tau * i / sides
            verts.append((offset[0] + radius*cos(angle), offset[1] + radius*sin(angle), z))
            if j:
                a = (j-1)*sides + i
                b = (j-1)*sides + (i+1) % sides
                faces.append((a, b, b+sides, a+sides))
    faces.extend([list(reversed(range(sides))), list(range(len(verts)-sides, len(verts)))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))


lathe('Spun copper foot', bronze, [(-.51,.022),(-.46,.064),(-.431,.04),(-.39,.04),(-.375,.094),(-.34,.104),(-.282,.227),(-.252,.245),(-.24,.229),(-.209,.24)])
lathe('Slag glass', glass, [(-.21,.193),(.225,.235)], 8)
lathe('Milled rim', bronze, [(.21,.242),(.226,.268),(.25,.27),(.27,.249)], 8)
lathe('Cap', iron, [(.265,.293),(.3,.285),(.36,.154),(.415,.101),(.433,.091)], 8)
lathe('Rose', bronze, [(.426,.105),(.456,.108),(.48,.053),(.525,.04),(.55,.071),(.585,.01)])
for i in range(8):
    a = tau*i/8
    axis = (cos(a), sin(a))
    lathe('Filigree', bronze, [(-.23,.018),(-.163,.025),(-.138,.013),(.134,.012),(.166,.023),(.229,.019)], 8, tuple(.222*x for x in axis))
    lathe('Rivet', flame, [(-.3,.008),(-.28,.016),(-.259,.008)], 8, tuple(.227*x for x in axis))
for j in range(9):
    bpy.ops.mesh.primitive_torus_add(major_segments=14, minor_segments=6, major_radius=.052, minor_radius=.009, location=(0,0,.602+j*.112), rotation=(tau/4,0,j*tau/4))
    obj = bpy.context.object
    obj.scale.y = 1.48
    obj.data.materials.append(iron)
lathe('Ceiling plate', bronze, [(1.53,.042),(1.57,.13),(1.61,.146)])
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = bpy.context.scene.objects[0]
bpy.ops.object.join()
bpy.context.object.name = 'Hall lantern'
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
bpy.ops.object.shade_auto_smooth(angle=.84)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'evidence/betrayal/manor-local/manor-lamp.blend'))
bpy.ops.export_scene.gltf(filepath=str(root/'public/assets/betrayal/models/manor-lamp.glb'), export_apply=True, export_texcoords=True)
