"""Street openings, Y up on export, +Z faces the approach.
Dimensions are gameplay clearances aligned with metroStationInterior, not survey data.
"""
import bpy
from math import pi, atan2, hypot
from pathlib import Path
out = Path('client/public/models/train').resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgb, metal=0, rough=.48, emit=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    inputs = m.node_tree.nodes.get('Principled BSDF').inputs
    inputs['Base Color'].default_value = (*rgb, 1)
    inputs['Roughness'].default_value = rough
    inputs['Metallic'].default_value = metal
    if emit:
        inputs['Emission Color'].default_value = (*rgb, 1)
        inputs['Emission Strength'].default_value = emit
    return m


stone = material('Flamed granite', (.31,.33,.34), 0,.77)
sand = material('Limestone', (.72,.68,.56), 0,.69)
blue = material('Enamel', (.018,.075,.11), .28)
steel = material('Brushed steel', (.48,.56,.57), .78,.29)
trim = material('LineAccent', (.01,.31,.17), .2)
amber = material('Tactile', (.98,.63,.075),0,.61)
led = material('Cove light', (1,.92,.74),0,.27,2.6)
black = material('Rubber', (.019,.027,.033),.08)
by_mat = {}


def box(mat, x, y, z, w, h, d, tilt=0, bevel=.012):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z,y))
    obj=bpy.context.object
    obj.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.rotation_euler.x=tilt
    if bevel:
        mod=obj.modifiers.new('Edge','BEVEL')
        mod.width=min(bevel,min(w,d,h)*.26)
        mod.segments=3
        mod.harden_normals=True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    by_mat.setdefault(mat,[]).append(obj)


def export(name):
    for mat,objects in by_mat.items():
        bpy.ops.object.select_all(action='DESELECT')
        for ob in objects: ob.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1: bpy.ops.object.join()
        bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
        objects[0].name=mat.name
    bpy.ops.export_scene.gltf(filepath=str(out/f'gba-rail-{name}-detail.glb'),export_format='GLB',
        export_draco_mesh_compression_enable=True,export_draco_position_quantization=14)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    by_mat.clear()


def build(style):
    plaza=style=='plaza'
    up=style=='up'
    garage=style=='garage'
    w=10 if plaza else 6
    top=3.35 if up else -3.35
    run=20 if garage else 7.5
    deep=run+2
    slope=atan2(top,run)
    length=hypot(run,top)
    half=w/2
    # Edge coping, hand rails, lighting, retaining faces.
    for s in (-1,1):
        x=s*(half+.12)
        if not up and not garage:
            box(stone,x,top/2+.12,-deep/2,.28,-top+.24,deep)
            box(sand,x,.27,-deep/2,.34,.09,deep)
            box(steel,x,1.09,-deep/2,.085,.085,deep,0,.04)
            box(steel,x,.59,-deep/2,.045,.045,deep)
            for i in range(10):
                box(steel,x,.68,-.12-i*1.025,.052,.87,.052)
        elif up:
            box(blue,x,top/2-.27,-run/2,.26,.55,length,slope)
            box(stone,x,1.57,-run-1,.30,3.14,1.94)
        for i in range(6):
            t=(i+.5)/6
            box(led,s*(half-.02),top*t+.27,-run*t,.045,.095,.32,slope)
        if not garage:
            for j in range(9):
                t=j/8
                box(steel,s*(half-.2),top*t+.48,-run*t,.064,.97,.064)
            box(steel,s*(half-.2),top/2+.96,-run/2,.078,.078,length+.54,slope,.036)
        if not plaza and not garage:
            for z in (-.2,-4.5,-9.25):
                y=top*min(-z/run,1) if up else 0
                box(blue,x,y+1.53,z,.18,3.06,.22)
    if garage:
        box(blue,0,3.12,-.16,6.58,.42,.78)
        box(amber,0,2.88,-.12,6.52,.08,.67)
        for x in (-3.11,3.11):box(blue,x,1.47,-.16,.22,2.94,.47)
    elif not plaza:
        incline=slope if up else 0
        y0=top/2 if up else 0
        box(blue,0,3.08+y0,-run/2,w+.94,.19,length+.94 if up else run+.94,incline)
        box(sand,0,2.96+y0,-run/2,w+.62,.06,length+.73 if up else run+.73,incline)
        box(blue,0,3.08+(top if up else 0),-8.67,w+.94,.19,2.4)
        for s in (-1,1):
            box(led,s*(half-.85),2.9+y0,-run/2,.13,.046,length if up else run,incline)
        box(trim,0,2.99,.36,w+.96,.34,.17)
        box(blue,0,2.73,.26,4.55,.58,.15)
    else:
        for x in (-half-.12,half+.12):
            box(blue,x,1.69,-.2,.24,3.38,.23)
            box(led,x,1.98,-.074,.072,1.45,.04)
        box(blue,0,3.25,-.2,w+.52,.36,.41)
        box(trim,0,3.45,-.2,w+.52,.074,.42)
        box(blue,0,2.95,-.11,5.35,.76,.25)
        box(led,0,2.56,-.11,5.31,.04,.18)
    count=22
    if garage:
        box(stone,0,top/2-.12,-run/2,w,.24,length,slope)
        for x in (-2.66,0,2.66):
            box(amber, x,top/2+.02,-run/2,.10,.02,length,slope)
        for i in range(18):
            t=(i+.5)/18
            box(black,0,top*t+.022,-run*t,5.15,.024,.043,slope)
    else:
        for j in range(count):
            t=(j+.5)/count
            y=top*t
            z=-run*t
            box(stone,1.03,y-.113,z,w-2.06,.226,run/count+.002,0,.006)
            box(amber,1.03,y+.005,z+(.133 if up else -.133),w-2.11,.012,.048)
            box(black,-half+1.03,y-.11,z,1.68,.22,run/count+.002)
            box(steel,-half+1.03,y+.005,z,1.62,.01,.045)
        for x in (-half+.23,-half+1.95):
            box(steel,x,top/2+.42,-run/2,.105,.95,length,slope)
            box(black,x,top/2+.96,-run/2,.137,.115,length+.32,slope,.043)
        for i in range(2):
            box(amber,0,.04,.24+i*.22,w-.25,.045,.18)
    box(stone,0,top-.105,-run-1,w,.21,2.04)
    # Recessed return into hall or garage beneath the back coping.
    if garage:
        # Covered ramp and generic practice deck. Only the mouth is georeferenced.
        box(stone,0,top/2+3.22,-run/2,w+.4,.24,length,slope)
        for x in (-3.08,3.08):
            box(sand,x,top/2+1.52,-run/2,.20,3.25,length,slope)
            box(blue,x*.961,top/2+.83,-run/2,.05,.28,length,slope)
            box(led,x*.71,top/2+3.02,-run/2,.16,.06,length-.24,slope)
        for x in (-3.06,3.06):
            box(sand,x,top+1.52,-21,.18,3.15,2.1)
        box(blue,0,top+3.22,-21,6.4,.25,2.14)
    elif not up:
        box(sand,0,-.11,-deep,w+.56,.3,.36)
        box(blue,0,-.42,-deep,w,.38,.26)
        box(led,0,-.63,-deep,w-.14,.036,.15)
        box(black,0,top/2,-deep-2,w,-top,.12)
        box(stone,0,top-.1,-deep-1,w,.20,2)
        for s in (-1,1):box(stone,s*half,top/2,-deep-1,.1,-top,2)
    export(style)


for style in ('plaza','down','up','garage'):
    build(style)

# Pack separately so the simulator never draws basement bays on the street.
y=-3.35
box(stone,0,y-.13,-34,24,.26,24)
box(sand,0,y+3.23,-34,24,.24,24)
for side in (-1,1):
    box(sand,side*7.5,y+1.55,-22.04,9,3.14,.14)
    box(sand,side*12,y+1.55,-34,.20,3.14,24)
    box(blue,side*11.88,y+.97,-34,.06,.57,24)
    for i in range(9):
        z=-23.6-2.6*i
        box(sand,side*8.65,y+.01,z,5.6,.018,.085)
        if i<8:
            for t in (-.48,.48):
                box(black,side*10.52,y+.065,z-1.30+t,.16,.13,.56)
                box(amber,side*10.52,y+.133,z-1.30+t,.14,.02,.27)
    for i in range(4):
        z=-25-6*i
        box(led,side*3.5,y+2.94,z,.18,.065,3.6)
        box(blue,side*8.55,y+3,z,6.8,.22,.36)
        box(led,side*8.55,y+2.85,z,2.8,.08,.17)
    for z in (-23.6,-34,-44.4):
        box(stone,side*6.2,y+1.52,z,.50,3.10,.56)
        box(trim,side*6.2,y+1.8,z,.53,.86,.59)
        for j in range(6):
            box(amber if j%2 else black,side*6.2,y+.14+j*.18,z,.54,.18,.6)
box(sand,0,y+1.55,-46,24,3.14,.20)
box(trim,0,y+1.05,-45.88,24,.47,.055)
for i in range(6):box(amber,0,y+.012,-24-i*3.7,.12,.018,1.85)
export('bays')
