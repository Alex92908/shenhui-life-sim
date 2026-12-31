"""Guia lighthouse. Dimensions from https://www.icm.gov.mo/chd/2021/gb/detail.aspx?lang=S&queryID=opening1
Lantern, gallery, openings and trim are visual estimates. Metres, native Z up.
"""
from pathlib import Path
from math import sin, cos, pi, tau
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
def finish(name, color, rough, metal=0, glow=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes['Principled BSDF'].inputs
    bs['Base Color'].default_value=(*color,1)
    bs['Roughness'].default_value=rough
    bs['Metallic'].default_value=metal
    if glow:
        bs['Emission Color'].default_value=(1,.76,.38,1)
        bs['Emission Strength'].default_value=glow
    return m

lime=finish('Guia limewash',(.86,.82,.72),.87)
gold=finish('Ochre mouldings',(.87,.48,.086),.72)
iron=finish('Ironwork',(.047,.065,.059),.36,.67)
glass=finish('Lantern lens',(.37,.56,.6),.15,.32,.48)
wood=finish('Dark teak',(.114,.054,.019),.68)
def part(m,bevel=0):
    o=bpy.context.object
    o.data.materials.append(m)
    if bevel:
        mod=o.modifiers.new('Rounded arris','BEVEL')
        mod.width=bevel
        mod.segments=3
        mod.limit_method='ANGLE'
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return o

def drum(z,h,a,b,m,x=0,y=0,n=96,bevel=.016):
    bpy.ops.mesh.primitive_cone_add(vertices=n,radius1=a,radius2=b,depth=h,location=(x,y,z+h/2))
    obj=part(m,bevel)
    for face in obj.data.polygons:
        face.use_smooth=abs(face.normal.z)<.98

def panel(y,z,w,d,h,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,y,z))
    bpy.context.object.scale=(w,d,h)
    bpy.ops.object.transform_apply(scale=True)
    part(m,.019)

drum(0,10.7,3.5,2.5,lime)
for z,h,a,b,m in [(0,.34,3.54,3.54,gold),(.34,.13,3.54,3.44,gold),
 (9.58,.13,2.71,2.71,gold),(9.71,.56,2.65,3.34,lime),
 (10.27,.13,3.36,3.36,gold),(10.4,.18,3.44,3.44,lime),
 (10.58,.11,3.46,3.46,gold),(10.69,.76,1.85,1.85,lime),
 (11.45,.14,1.95,1.95,iron),(11.59,1.64,1.77,1.77,glass),
 (13.23,.12,1.96,1.96,iron),(13.35,.16,2.04,1.89,gold),
 (14.46,.22,.2,.13,iron),(14.68,.32,.055,.012,iron)]:
    drum(z,h,a,b,m)
for i in range(12):
    def r(j): return 1.89*cos(j*pi/24)
    def z(j): return 13.51+.98*sin(j*pi/24)
    drum(z(i),z(i+1)-z(i),r(i),r(i+1),lime,bevel=0)
for count,rad,z,h,w in [(40,3.26,10.68,1.03,.036),(16,1.78,11.55,1.71,.046)]:
    for i in range(count):
        a=tau*i/count
        drum(z,h,w,w,iron,rad*cos(a),rad*sin(a),16,0)
    for off in (.48,.99):
        bpy.ops.mesh.primitive_torus_add(major_radius=rad,minor_radius=.038,major_segments=96,minor_segments=10,location=(0,0,z+h*off))
        part(iron)
for z,w,h in [(1.26,1.31,2.52),(4.86,.78,1.28),(8.03,.78,1.28)]:
    y=-3.5+z/10.7
    panel(y,z,w+.33,.43,h+.23,gold)
    panel(y-.19,z,w,.11,h,wood if z<2 else iron)
    panel(y-.06,z+h/2+.14,w+.55,.52,.14,lime)
    for i in range(1,8):
        panel(y-.25,z-h/2+i*h/8,w-.08,.036,.036,wood if z<2 else lime)
for m in list(bpy.data.materials):
    objs=[o for o in bpy.context.scene.objects if o.active_material==m]
    if not objs: continue
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs: obj.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    if len(objs)>1: bpy.ops.object.join()
    objs[0].name=m.name
    objs[0]['preserveFacade']=True
path=Path(__file__).resolve().parents[2]/'client/public/models/world/landmarks/pack100/sc-mo-guia.glb'
bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_extras=True,
    export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6)
