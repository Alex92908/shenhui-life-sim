"""Road headwall, profiled wing returns and coping. +Y points into bore.
Reference proportions from the supplied underpass photographs, not survey dimensions.
One 7.8 m clear module. Runtime fits the header to each measured road ring.
"""
import bpy, math
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
target = Path("client/public/models/world/tunnels/road-portal.glb").resolve()
target.parent.mkdir(parents=True,exist_ok=True)
groups = {}

def finish(name, color, rough, metal=0, glow=0):
    m=bpy.data.materials.new("Portal "+name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value=(*color,1)
    bs.inputs["Roughness"].default_value=rough
    bs.inputs["Metallic"].default_value=metal
    if glow:
        bs.inputs["Emission Color"].default_value=(*color,1)
        bs.inputs["Emission Strength"].default_value=glow
    groups[m]=[]
    return m

cement=finish("precast",(.43,.45,.44),.83)
stone=finish("coping",(.65,.67,.64),.71)
steel=finish("galvanized",(.125,.16,.175),.39,.64)
gasket=finish("joints",(.049,.061,.069),.76)
tile=finish("reflectors",(.97,.62,.12),.37,0,.68)

def prism(m,verts,shift,bevel=.015):
    n=len(verts)
    mesh=bpy.data.meshes.new("cast")
    mesh.from_pydata(verts+[tuple(a+b for a,b in zip(v,shift)) for v in verts],[],
                     [tuple(reversed(range(n))),tuple(range(n,2*n))]+
                     [(k,(k+1)%n,(k+1)%n+n,k+n) for k in range(n)])
    mesh.update()
    obj=bpy.data.objects.new("section",mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(m)
    groups[m].append(obj)
    if bevel:
        b=obj.modifiers.new("edge break","BEVEL")
        b.width=bevel
        b.segments=3
        b.harden_normals=True
        b.limit_method="ANGLE"

def box(m,x,y,z,w,d,h,b=.012):
    prism(m,[(x+u*w/2,y+v*d/2,z-h/2) for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]],(0,0,h),b)

# The soffit and side wall interfaces sit outside the running clearance.
box(cement,0,.66,5.70,9.15,2.12,.96,.045)
box(gasket,0,-.412,5.31,7.80,.04,.14)
box(steel,0,-.44,6.14,9.35,.11,.10)
box(stone,0,.63,6.24,9.42,2.34,.12,.023)
for i in range(8):
    box(stone,(i-3.5)*1.13,-.434,5.745,1.116,.069,.644,.018)
for x in [-4.4,-3.3,-2.2,-1.1,0,1.1,2.2,3.3,4.4]:
    box(steel,x,-.17,6.78,.062,.076,1.01)
    box(steel,x,-.17,6.33,.16,.19,.07)
for z in [6.56,6.89,7.28]:
    box(steel,0,-.17,z,9.12,.073,.074,.024)

for s in [-1,1]:
    box(cement,s*4.25,.64,2.55,.66,2.09,5.4,.027)
    # Narrow chamfered haunch, matching the interior at the ceiling.
    arc=[(s*(3.22+.68*math.cos(t)), -.419, 4.535+.68*math.sin(t)) for t in [i*math.pi/36 for i in range(19)]]
    prism(stone,arc+[(s*3.99,-.419,5.26)],(0,.57,0),.009)
    for k in range(8):
        box(stone,s*4.22,-.436,.33+k*.646,.606,.075,.629,.014)
    # Flared return with a descending cap and individual reflector inserts.
    def side(y,z):
        return (s*(3.94+(-y-.48)*.106),y,z)
    top=[(-.48,5.14),(-1.36,4.84),(-4.27,1.34),(-5.15,.94)]
    prism(cement,[side(y,h) for y,h in top]+[side(-5.15,-.13),side(-.48,-.13)],(s*.43,0,0),.035)
    for (y,h),(v,t) in zip(top,top[1:]):
        prism(stone,[side(y,h),side(v,t),side(v,t+.12),side(y,h+.12)],(s*.49,0,0),.016)
    for y in [-1,-2.8,-4.6]:
        x=side(y,0)[0]
        box(gasket,x-s*.02,y,.57,.052,.27,.18)
        box(tile,x-s*.052,y,.57,.021,.18,.096,.005)

for mat,items in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in items: o.select_set(True)
    bpy.context.view_layer.objects.active=items[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    o=bpy.context.object
    o.name=mat.name
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv=o.data.uv_layers.new()
    for poly in o.data.polygons:
        normal=max(range(3),key=lambda j:abs(poly.normal[j]))
        for k in poly.loop_indices:
            p=o.data.vertices[o.data.loops[k].vertex_index].co
            uv.data[k].uv=(p[(normal+1)%3]/3,p[(normal+2)%3]/3)

bpy.ops.export_scene.gltf(filepath=str(target),export_format="GLB",export_yup=True,
    export_draco_mesh_compression_enable=True,export_draco_position_quantization=14)
