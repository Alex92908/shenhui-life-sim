"""Build short and full-length box bodies and a service van from the project fleet."""
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parents[2] / 'client/public/models/vehicles'


def part(position, size, material):
    bpy.ops.mesh.primitive_cube_add(location=position)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    edge = obj.modifiers.new('Folded edge', 'BEVEL')
    edge.width = min(size)*0.32
    edge.segments = 4
    bpy.ops.object.modifier_apply(modifier=edge.name)
    return obj


def build(name, van=False, shorten=0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    donor = 'electric-delivery' if van else 'rigid-box-truck'
    bpy.ops.import_scene.gltf(filepath=str(ROOT / (donor+'-street.glb')))
    body = bpy.data.objects['Electric_Van' if van else 'Body']
    blue = (0.018, 0.115, 0.48, 1) if shorten else (0.038, 0.088, 0.16, 1)
    for m in bpy.data.materials:
        if m.name.startswith('Paint_') or m.name == 'Stripe_Red':
            shader = next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
            shader.inputs['Base Color'].default_value = blue
            shader.inputs['Base Color'].links and m.node_tree.links.remove(shader.inputs['Base Color'].links[0])
            shader.inputs['Metallic'].default_value = 0.37
            shader.inputs['Roughness'].default_value = 0.24
    # Change wheelbase only behind the cab. Keep pivots, driver contacts and tyres rigid.
    if shorten:
        for obj in bpy.context.scene.objects:
            if obj == body:
                for v in obj.data.vertices:
                    v.co.y -= shorten * min(1, max(0, (v.co.y+1.28)/4.34))
            elif obj.location.y > 0:
                obj.location.y -= shorten * min(1, (obj.location.y+1.28)/4.34)
            obj.location.y += shorten/2
    alloy = bpy.data.materials.new('Anodized rails')
    alloy.use_nodes = True
    bs = alloy.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (0.42,0.48,0.54,1)
    bs.inputs['Metallic'].default_value = 0.8
    bs.inputs['Roughness'].default_value = 0.32
    trim = []
    if van:
        for y in (-0.25,0.9,1.95):
            for x in (-0.68,0.68):
                trim.append(part((x,y,2.51),(.09,.14,.23),alloy))
            trim.append(part((0,y,2.63),(1.86,.083,.057),alloy))
    else:
        for sign in (-1,1):
            for i in range(10 if shorten else 14):
                y = -1.16+shorten/2 + 0.30*i
                trim.append(part((sign*1.19,y,2.49),(.032,.054,1.16),alloy))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [body,*trim]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    bpy.ops.export_scene.gltf(filepath=str(ROOT/(name+'-street.glb')), export_format='GLB',
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_extras=True)


build('delivery', shorten=1.12)
build('truck')
build('van', van=True)
