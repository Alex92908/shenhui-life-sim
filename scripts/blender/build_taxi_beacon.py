"""Roof beacon. X along the axle, base at z=0, metres."""
from pathlib import Path
import bpy
from math import pi

bpy.ops.wm.read_factory_settings(use_empty=True)
def finish(name,color,roughness,glow=0):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    p=mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Roughness'].default_value=roughness
    p.inputs['Emission Color'].default_value=(*color,1)
    p.inputs['Emission Strength'].default_value=glow
    return mat

seal=finish('Rubber gasket',(0.009,0.012,0.018),0.47)
lens=finish('Amber diffuser',(1,0.56,0.055),0.24,0.52)
def housing(w,d,h,z,r,mat):
    bpy.ops.mesh.primitive_cube_add(location=(0,0,z))
    obj=bpy.context.object
    obj.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.data.materials.append(mat)
    bevel=obj.modifiers.new('Radius','BEVEL')
    bevel.width=r
    bevel.segments=8
    bevel.harden_normals=True
    bpy.ops.object.modifier_apply(modifier=bevel.name)

housing(.59,.214,.044,.012,.018,seal)
housing(.553,.17,.132,.09,.032,lens)
for sign in (-1,1):
    bpy.ops.object.text_add(location=(0,sign*.0855,.09),rotation=(pi/2,0,pi if sign>0 else 0))
    t=bpy.context.object.data
    t.body='TAXI'
    t.size=.105
    t.space_character=1.23
    t.align_x='CENTER'
    t.align_y='CENTER'
    t.extrude=.0007
    t.offset=.001
    t.materials.append(seal)
    bpy.ops.object.convert(target='MESH')
    for side in (-1,1):
        for j in range(4):
            bpy.ops.mesh.primitive_cube_add(location=(side*(.164+.019*j),sign*.086,.09+(-1)**j*.009),
                scale=(.009,.0008,.009))
            bpy.context.object.data.materials.append(seal)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.join()
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
bpy.context.object.name='TaxiBeacon'
out=Path(__file__).resolve().parents[2]/'client/public/models/vehicles/taxi-beacon.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True)
