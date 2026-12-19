"""Keep the existing bulldozer and separate one original tread link for instancing."""
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

models = Path(__file__).resolve().parents[2] / 'client/public/models/vehicles'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(models / 'bulldozer-street.glb'))
body = bpy.data.objects['Bulldozer']
track_index = next(i for i, material in enumerate(body.data.materials) if material.name == 'Track')

# The top run has a straight link centered at (−0.95, −0.0025, 0.785).
# Keep its original steel details and UVs in local link coordinates.
link = body.copy()
link.data = body.data.copy()
link.name = 'Track_Pad'
bpy.context.collection.objects.link(link)
edit = bmesh.new()
edit.from_mesh(link.data)
to_local = body.matrix_world.copy()
for face in edit.faces:
    face.tag = face.material_index == track_index and all(
        (v := to_local @ vert.co).x < -0.62 and -0.086 < v.y < 0.082 and v.z > 0.72 for vert in face.verts
    )
bmesh.ops.delete(edit, geom=[face for face in edit.faces if not face.tag], context='FACES')
if not edit.faces:
    raise RuntimeError('Original top-run tread was not found')
for vertex in edit.verts:
    vertex.co = to_local @ vertex.co - Vector((-0.95, -0.0025, 0.785))
edit.to_mesh(link.data)
edit.free()
link.parent = None
link.matrix_world.identity()

edit = bmesh.new()
edit.from_mesh(body.data)
bmesh.ops.delete(edit, geom=[face for face in edit.faces if face.material_index == track_index], context='FACES')
edit.to_mesh(body.data)
edit.free()

def marker(name, position, parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    if parent:
        bpy.context.view_layer.update()
        transform = obj.matrix_world.copy()
        obj.parent = parent
        obj.matrix_world = transform
    return obj

marker('Driver_Hip', (0, 0.79, 1.62))
for side, x in [('L', 0.40), ('R', -0.40)]:
    # Isolate the existing knob and shaft from the rigid body. Rotate around
    # the point where the lever enters the console and carry the hand anchor.
    stick = marker('Dozer_Lever_' + side, (x, 0.61, 1.55))
    lever = body.copy()
    lever.data = body.data.copy()
    lever.name = 'Dozer_Joystick_' + side
    bpy.context.collection.objects.link(lever)
    edit = bmesh.new()
    edit.from_mesh(body.data)
    black = next(i for i, mat in enumerate(body.data.materials) if mat.name == 'Paint_Black')
    for face in edit.faces:
        face.tag = face.material_index == black and all(
            abs((v := to_local @ vert.co).x - x) < 0.036 and 0.50 < v.y < 0.65 and 1.54 < v.z < 1.84
            for vert in face.verts
        )
    def save_part(data, keep):
        part = edit.copy()
        bmesh.ops.delete(part, geom=[f for f in part.faces if f.tag != keep], context='FACES')
        bmesh.ops.delete(part, geom=[v for v in part.verts if not v.link_faces], context='VERTS')
        if keep:
            # The two original short levers sat at knee height. Lengthen
            # their shafts while keeping the knobs round and bases planted.
            inverse = to_local.inverted()
            for vert in part.verts:
                world = to_local @ vert.co
                t = min(1, max(0, (world.z - 1.55) / 0.215))
                world += Vector((-x * 0.175, -0.11, 0.14)) * t
                vert.co = inverse @ world
        part.to_mesh(data)
        part.free()
    save_part(lever.data, True)
    save_part(body.data, False)
    edit.free()
    bpy.context.view_layer.update()
    lever.parent = stick
    lever.matrix_world = to_local
    marker('Dozer_Grip_' + side, (x * 0.825, 0.443, 1.94), stick)
marker('Dozer_Foot_L', (0.15, 0.27, 1.27))
marker('Dozer_Foot_R', (-0.15, 0.27, 1.27))
marker('Track_Front', (0.95, -1.26, 0.425))
marker('Track_Rear', (0.95, 1.49, 0.425))
blade = bpy.data.objects['Blade']
marker('Dozer_Cutting_Edge', (0, -2.68, 0.035), blade)
marker('Dozer_Arm_Pin_L', (0.79, -2.09, 0.85), blade)
marker('Dozer_Arm_Pin_R', (-0.79, -2.09, 0.85), blade)
bpy.ops.export_scene.gltf(
    filepath=str(models / 'bulldozer-rigged.glb'),
    export_format='GLB',
    export_extras=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
