"""Detailed, metric rail cabin and street entrance models. Run through world2-blender build.py."""
import bpy, bmesh, math, os
from mathutils import Matrix, Vector
from pathlib import Path

root = Path(__file__).resolve().parents[2]
kind = os.environ.get("RAIL_ASSET", "metro")
bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, color, rough=.4, metal=0, alpha=1, emission=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, alpha)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Alpha"].default_value = alpha
    if emission:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emission
    if alpha < 1:
        m.surface_render_method = 'DITHERED'
    return m

mats = {
    "shell": material("Ceramic enamel", (.71,.76,.77), .35, .20),
    "steel": material("Brushed stainless", (.58,.64,.66), .25, .82),
    "dark": material("Rubber seals", (.035,.045,.052), .68, .12),
    "floor": material("Resilient non-slip flooring", (.19,.23,.25), .78),
    "seat": material("Moulded seat upholstery", (.065,.29,.30) if kind != "hsr" else (.12,.20,.35), .64),
    "head": material("Woven headrest", (.77,.79,.76), .76),
    "glass": material("Laminated safety glass", (.42,.66,.71), .12, .12, .24),
    "line": material("LineAccent", (.015,.39,.20), .34, .20),
    "lamp": material("Diffused LED", (.75,.87,.91), .24, .02, 1, 1.4),
    "warning": material("Safety yellow", (.82,.54,.035), .48),
}
meshes = {k:bmesh.new() for k in mats}

# Game coordinates are x, up, forward. Blender exports x, up, forward
# from x, -forward, up.
def box(k, x,y,z, w,h,d, bevel=.015):
    bm=meshes[k]
    verts=bmesh.ops.create_cube(bm,size=1)["verts"]
    mat=Matrix.Translation((x,-z,y)) @ Matrix.Diagonal((w,d,h,1))
    bmesh.ops.transform(bm,matrix=mat,verts=verts)
    if bevel:
        edges=list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm,geom=edges,offset=min(bevel,w*.24,h*.24,d*.24),segments=3,affect='EDGES',clamp_overlap=True)

def tube(k,x,y,z,r,length,axis="y"):
    bm=meshes[k]
    rot=Matrix.Identity(4)
    if axis=="z": rot=Matrix.Rotation(math.pi/2,4,'X')
    if axis=="x": rot=Matrix.Rotation(math.pi/2,4,'Y')
    mat=Matrix.Translation((x,-z,y)) @ rot
    bmesh.ops.create_cone(bm,cap_ends=True,cap_tris=False,segments=24,
        radius1=r,radius2=r,depth=length,matrix=mat)

if kind in ("metro","hsr"):
    hsr=kind=="hsr"
    box("floor",0,.79,0,2.88,.16,15.6)
    box("shell",0,3.16,0,2.35,.12,15.6)
    for side in (-1,1):
        box("shell",side*1.4,2.88,0,.12,.44,15.6)
        box("line",side*1.325,2.72,0,.04,.065,15.25)
        box("steel",side*1.32,.91,0,.08,.10,15.4)
        box("lamp",side*.84,3.07,0,.14,.035,14.8)
        # Narrow recessed ventilation slots and ceiling panel seams
        for z in [i*.28-7.0 for i in range(51)]:
            box("dark",side*1.12,3.075,z,.10,.018,.12,.004)
        if hsr:
            box("shell",side*1.4,1.24,-.825 if side==1 else 0,.12,.88,13.95 if side==1 else 15.6)
            box("steel",side*.72,2.58,0,.06,.06,14.6)
            for z in range(-6,7,2):
                box("shell",side*1.4,2.16,z,.13,1.06,.36)
                if not(side==1 and z==6):
                    box("glass",side*1.39,2.16,z+1,.025,.98,1.62,.004)
            for z in [i*1.35-5.4 for i in range(9)]:
                for sx in (side*.64,side*1.12):
                    box("seat",sx,1.18,z,.44,.12,.48,.045)
                    box("seat",sx,1.62,z-.22,.43,.76,.11,.045)
                    box("head",sx,1.92,z-.25,.36,.22,.12,.04)
                    box("dark",sx,.98,z,.30,.28,.34)
                    box("dark",sx+side*.22,1.40,z-.02,.055,.065,.4)
            for z in (-6.65,6.65):
                tube("steel",side*.54,1.96,z,.025,2.14)
            tube("steel",side*.54,1.48,6.2,.025,.70,"z")
        else:
            box("shell",side*1.4,1.24,-.825 if side==1 else 0,.12,.88,13.95 if side==1 else 15.6)
            tube("steel",side*.74,2.82,0,.018,14.8,"z")
            for z in (-6.15,-2.05,2.05,6.15):
                if side==1 and z==6.15: continue
                box("steel",side*1.4,2.16,z+1.35,.11,1.18,1.08)
                box("glass",side*1.35,2.18,z+1.35,.03,.94,.88)
                box("line",side*1.31,2.76,z+1.35,.03,.22,1.18)
                box("glass",side*1.395,2.18,z,.035,.91,2.22,.004)
                box("seat",side*1.10,1.24,z,.52,.11,2.28,.045)
                box("seat",side*1.31,1.54,z,.10,.54,2.28,.04)
                box("steel",side*1.12,1.02,z,.44,.34,2.22)
                box("glass",side*1.08,1.72,z+1.16,.52,.95,.04)
                tube("steel",side*.74,1.98,z+1.75,.022,2.28)
                for shift in (-.62,0,.62):
                    tube("dark",side*.74,2.70,z+shift,.008,.22)
                    box("line",side*.74,2.57,z+shift,.026,.09,.11)
    for z in (-7.68,7.68):
        for side in (-1,1):
            box("shell",side*.99,1.98,z,.86,2.36,.12)
            box("dark",side*.53,1.92,z,.06,2.10,.18)
        box("shell",0,2.94,z,1.14,.44,.12)
elif kind=="cab":
    # Driver compartment, attached to the outer ends of the train.
    box("floor",0,.79,1.0,2.80,.16,2.05)
    box("shell",0,3.16,1.0,2.42,.12,2.05)
    for side in (-1,1):
        box("shell",side*1.36,1.35,1.0,.12,.96,2.05)
        box("glass",side*1.35,2.30,1.0,.035,1.0,1.90)
        box("steel",side*1.35,2.30,1.94,.12,1.1,.10)
        box("shell",side*.99,1.98,0,.86,2.36,.12)
    box("dark",0,1.40,0,1.12,1.06,.10)
    box("dark",0,2.86,0,1.12,.22,.10)
    for x in (-.47,.47):
        box("dark",x,2.35,0,.18,.94,.10)
    box("glass",0,2.29,-.065,.72,.95,.025)
    box("steel",.43,1.65,-.085,.045,.23,.055)
    box("shell",0,1.29,1.96,2.72,.85,.12)
    box("glass",0,2.32,1.96,2.62,1.19,.045)
    box("dark",0,1.68,1.65,2.45,.25,.58,.04)
    for x in (-.77,0,.77):
        box("steel",x,1.82,1.59,.53,.035,.34)
        box("line",x,1.845,1.59,.45,.018,.26)
    box("seat",-.40,1.29,.76,.52,.13,.52,.05)
    box("seat",-.40,1.65,.51,.52,.71,.12,.05)
    box("steel",-.40,1.03,.76,.25,.32,.30)
elif kind=="concourse":
    y=-3.35
    box("floor",13.5,y-.12,.5,13,.24,7.2)
    box("shell",13.5,y+3.31,.5,13,.14,7.2)
    box("shell",20,y+1.62,.5,.18,3.24,7.2)
    for x in (8.5,11.5,14.5,17.5):
        box("lamp",x,y+3.20,.5,.20,.06,6.8)
        for z in (-1.5,2.5):
            box("steel",x,y+3.14,z,.08,.09,2.3)
    for side in (-1,1):
        edge=.5+side*3.6
        back=edge+side*2.8
        box("floor",13.5,y-.12,edge+side*1.4,13,.24,2.8)
        box("shell",13.5,y+3.31,edge+side*1.4,13,.14,2.8)
        box("shell",13.5,y+1.62,back,13,3.24,.18)
        for x in (7.1,10.3,13.5,16.7,19.9):
            box("steel",x,y+1.62,edge,.22,3.24,.22)
        for x in (8.7,15.1):
            box("glass",x,y+1.62,edge,2.95,3.24,.12)
            box("line",x,y+.48,edge-side*.04,2.9,.95,.15)
        for x in (11.9,18.3):
            box("line",x,y+2.94,edge,2.95,.60,.16)
            box("steel",x,y+.47,back-side*.42,2.2,.94,.65)
            box("dark",x,y+.96,back-side*.42,2.25,.07,.69)
            for h in (1.35,1.85,2.35):
                box("steel",x,y+h,back-side*.13,2.35,.07,.30)
            box("lamp",x,y+3.18,edge+side*1.4,1.9,.055,1.8)
else:
    # Street entrance pavilion, with an open passage and detailed metal/glass canopy.
    box("floor",0,.035,0,2.62,.075,1.8)
    for x in (-1.33,1.33):
        for z in (-.86,.86):
            box("steel",x,1.42,z,.14,2.84,.14)
            box("dark",x,.10,z,.24,.12,.24)
        box("line",x,.46,0,.12,.92,1.9)
        box("glass",x,1.83,0,.055,1.78,1.64)
        tube("steel",x*.88,1.05,0,.03,1.65,"z")
    box("shell",0,2.90,0,3.05,.17,2.15)
    box("line",0,2.80,1.0,3.05,.24,.12)
    for x in [i*.18-1.35 for i in range(16)]:
        box("steel",x,2.80,0,.04,.06,1.9,.008)
    box("lamp",0,2.76,0,2.3,.035,.13)

for k,bm in meshes.items():
    if not bm.verts: continue
    bm.normal_update()
    mesh=bpy.data.meshes.new(k)
    bm.to_mesh(mesh); bm.free()
    obj=bpy.data.objects.new(k,mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats[k])
out=root/"client/public/models/train"/("gba-rail-"+kind+"-detail.glb")
out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out),export_format="GLB",export_yup=True,
    export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6)
