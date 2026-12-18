"""Bake a telescopic carbon rod with a spinning reel and articulated crank."""
from math import pi
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
out = Path(__file__).resolve().parents[2] / 'client/public/models/world/activities/spinning-fishing-rod.glb'

def material(name, color, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    surface = mat.node_tree.nodes.get('Principled BSDF')
    surface.inputs['Base Color'].default_value = (*color, 1)
    surface.inputs['Metallic'].default_value = metallic
    surface.inputs['Roughness'].default_value = roughness
    return mat

def finish(name, mat, parent):
    obj = bpy.context.object
    obj.name = name
    obj.parent = parent
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return obj

def anchor(name, position, parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = position
    return obj

def tube(name, a, b, start, end, mat, parent):
    a, b = Vector(a), Vector(b)
    axis = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=start, radius2=end, depth=axis.length, location=(a+b)/2)
    obj = finish(name, mat, parent)
    obj.rotation_euler = Vector((0, 0, 1)).rotation_difference(axis.normalized()).to_euler()
    return obj

def ring(name, location, radius, wire, mat, parent, axis=(0, 1, 0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=8, location=location, major_radius=radius, minor_radius=wire)
    obj = finish(name, mat, parent)
    obj.rotation_euler = Vector((0, 0, 1)).rotation_difference(Vector(axis)).to_euler()
    return obj

carbon = material('Satin carbon fiber', (.023,.035,.043), .46,.25)
cork = material('Fine grain cork', (.34,.17,.069), 0,.64)
rubber = material('Molded EVA rubber', (.019,.022,.027), 0,.65)
aluminium = material('Machined anodized aluminium', (.31,.37,.40), .84,.26)
gold = material('Bronze titanium trim', (.48,.25,.08), .71,.29)
line = material('Braided line on spool', (.14,.29,.23), .05,.54)
rod = anchor('Fishing_Rod', (0,0,0))
anchor('Rod_Grip', (0,0,0), rod)
tube('Cork main grip', (0,-.21,0),(0,.095,0),.015,.017,cork,rod)
tube('Rubber butt cap', (0,-.228,0),(0,-.208,0),.017,.016,rubber,rod)
tube('Reel seat', (0,.09,0),(0,.29,0),.013,.011,carbon,rod)
for y in (.094,.11,.26,.283):
    ring('Reel seat ferrule', (0,y,0),.012,.0015,gold,rod)
tube('Reel foot', (0,.12,.014),(0,.23,.014),.009,.008,aluminium,rod)
tube('Reel stem', (0,.181,.012),(0,.155,.061),.009,.017,aluminium,rod)
tube('Reel housing', (0,.117,.061),(0,.205,.061),.023,.027,carbon,rod)
tube('Spool core', (0,.197,.061),(0,.259,.061),.027,.025,aluminium,rod)
tube('Spool braid', (0,.207,.061),(0,.245,.061),.028,.028,line,rod)
for y in (.204,.247,.257):
    ring('Machined spool lip', (0,y,.061),.027,.0024,gold,rod)
ring('Reel bail', (0,.216,.061),.035,.0022,aluminium,rod,axis=(0,.866,.5))
anchor('Reel_Line_Guide', (0,.225,.092), rod)
crank = anchor('Reel_Crank', (.034,.157,.061),rod)
tube('Crank axle', (0,0,0),(.02,0,0),.008,.006,aluminium,crank)
tube('Swept crank arm', (.016,0,0),(.025,.058,-.009),.006,.0048,aluminium,crank)
tube('EVA crank grip', (.024,.058,-.009),(.056,.058,-.009),.011,.012,rubber,crank)
anchor('Reel_Knob', (.041,.058,-.009),crank)

parent = rod
for index, (length, base, tip) in enumerate(((.36,.011,.0085),(.34,.008,.006),(.32,.0056,.0038),(.30,.0035,.0018)), 1):
    segment = anchor(f'Rod_Section_{index}', (0,.27 if index == 1 else previous - .015,0), parent)
    tube('Carbon blank', (0,0,0),(0,length,0),base,tip,carbon,segment)
    ring('Telescopic ferrule', (0,.027,0),base,.0012,gold,segment)
    offset = .014 - index * .0014
    guide = Vector((0,length-.013,offset))
    tube('Guide foot', (0,length-.042,0),guide,.0023,.0015,aluminium,segment)
    ring('Ceramic line eye', guide,.009-index*.0013,.00145,aluminium,segment)
    anchor('Rod_Tip' if index == 4 else f'Rod_Guide_{index}', guide,segment)
    parent, previous = segment, length

bpy.context.view_layer.update()
rod.matrix_world = Matrix.Rotation(pi/2, 4, 'X') @ rod.matrix_world
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_apply=True)
