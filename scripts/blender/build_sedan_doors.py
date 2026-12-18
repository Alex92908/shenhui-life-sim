"""Separate the graphite sedan's actual front doors along their panel seams."""
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

root = Path(__file__).resolve().parents[2]
models = root / 'client/public/models/vehicles'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(models / 'graphite-sedan-street.glb'))

shell = next(obj for obj in bpy.data.objects if obj.name.startswith('Watertight 14-station body shell'))
body = shell.parent
# Source sedan points down -X. Blender axes here are X / -street Z / street Y.
left_boundary = 0.115
front_boundary = -1.278
sill = 0.312
belt = 0.951
inner = 0.708

def part(parent, obj):
    transform = obj.matrix_world.copy()
    obj.parent = parent
    obj.matrix_world = transform

# The glTF importer can split body into meshes organized by material. Process
# every primitive of the shell while preserving materials and UV coordinates.
bpy.context.view_layer.update()
basis = body.matrix_world.copy()
mesh = bmesh.new()
mesh.from_mesh(shell.data)
to_body = basis.inverted() @ shell.matrix_world
mesh.transform(to_body)
for axis, value in ((0,left_boundary),(0,front_boundary),(1,-inner),(1,inner),(2,sill),(2,belt)):
    normal = Vector((axis == 0, axis == 1, axis == 2))
    bmesh.ops.bisect_plane(mesh, geom=[*mesh.verts,*mesh.edges,*mesh.faces], dist=0.00001,
                          plane_co=normal*value, plane_no=normal)
mesh.normal_update()

def side_at(face):
    x,y,z = face.calc_center_median()
    if front_boundary < x < left_boundary and sill < z < belt and abs(y) > inner:
        return 'Left' if y < 0 else 'Right'
    return None

def convert(name, keep):
    result = mesh.copy()
    bmesh.ops.delete(result, geom=[face for face in result.faces if not keep(side_at(face))], context='FACES')
    bmesh.ops.delete(result, geom=[vertex for vertex in result.verts if not vertex.link_faces], context='VERTS')
    data = bpy.data.meshes.new(name)
    for material in shell.data.materials:
        data.materials.append(material)
    result.to_mesh(data)
    result.free()
    data.update()
    return data

shell.data = convert('Sedan body with real front door openings', lambda side: side is None)
shell.matrix_world = basis
for side, sign, suffix in [('Left',-1,''),('Right',1,'.002')]:
    hinge = bpy.data.objects.new('Sedan_Door_' + side, None)
    bpy.context.collection.objects.link(hinge)
    hinge.parent = body
    hinge.location = (-1.207, sign*.850, .593)
    panel = bpy.data.objects.new(side + ' pressed door skin', convert(side + ' front door skin', lambda s: s == side))
    bpy.context.collection.objects.link(panel)
    panel.parent = body
    bpy.context.view_layer.update()
    part(hinge, panel)
    names = ['Door panel shut line' + suffix, 'Satin door pull handle' + suffix,
             'Front side door glass' + ('' if sign < 0 else '.001'),
             'Front side door glass rubber seal' + ('' if sign < 0 else '.001')]
    for name in names:
        obj = bpy.data.objects.get(name)
        if obj:
            part(hinge, obj)

mesh.free()
bpy.ops.export_scene.gltf(filepath=str(models / 'graphite-sedan-hinged.glb'), export_format='GLB', export_apply=True)
