"""Original furniture for the residence collection. Run from the repository root in Blender."""
import bpy, math, os, runpy
from mathutils import Matrix, Vector
os.environ["GBA_INTERIOR_FAMILY"] = "_none"
kit = runpy.run_path("scripts/blender/build_gba_designed_interiors.py")
out = "client/public/models/world/interiors/blender-designed/"
os.makedirs(out, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit["setup"]()

def export(name):
    bpy.ops.object.select_all(action="DESELECT")
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    bpy.context.object.name = name
    bpy.ops.export_scene.gltf(filepath=out+name+".glb", export_format="GLB", use_selection=True,
        export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)

def transform_new(before, center, angle):
    bpy.context.view_layer.update()
    t = Matrix.Translation(Vector(center)) @ Matrix.Rotation(angle, 4, "Z")
    for obj in set(bpy.context.scene.objects) - before:
        obj.matrix_world = t @ obj.matrix_world

reset()
box, cushion, rod = kit["box"], kit["upholstered_cushion"], kit["rod"]
# Five upholstered modules follow a shallow arc. Each has a recessed plinth,
# a seat, a back cushion and a fine welt along its front edge.
for i in range(5):
    a = (i-2)*0.18
    center = (3.9*math.sin(a), 3.9*(1-math.cos(a))-.22, 0)
    before = set(bpy.context.scene.objects)
    box((0,0,.13),(.77,.78,.14),"dark",.045)
    box((0,0,.29),(.82,.92,.23),"fabric",.09)
    cushion((0,-.08,.49),(.80,.73,.20),"fabric")
    cushion((0,.32,.76),(.82,.49,.23),"fabric",True)
    rod((-.34,-.435,.45),(.34,-.435,.45),.006,"fabric")
    if i in (0,3):
        cushion((0,.10,.69),(.34,.34,.14),"teal",True)
    if i in (0,4):
        box(((-1 if i==0 else 1)*.38,0,.53),(.13,.87,.41),"fabric",.06)
    transform_new(before,center,a)
export("residence_curved_sofa")

reset()
# Use the same CC0 stone scan as the runtime surfaces for the honed tabletop.
stone = kit["setup"].__globals__["M"]["stone"]
nodes, links = stone.node_tree.nodes, stone.node_tree.links
principled = nodes.get("Principled BSDF")
for channel, socket in (("diff", "Base Color"), ("rough", "Roughness"), ("nor", "Normal")):
    image = bpy.data.images.load(str(kit["ROOT"] / ("client/public/textures/residence/marble_01_" + channel + ".jpg")), check_existing=True)
    if channel != "diff": image.colorspace_settings.name = "Non-Color"
    image.pack()
    tex = nodes.new("ShaderNodeTexImage"); tex.image = image
    if channel == "nor":
        normal = nodes.new("ShaderNodeNormalMap"); normal.inputs["Strength"].default_value = .25
        links.new(tex.outputs["Color"], normal.inputs["Color"])
        links.new(normal.outputs["Normal"], principled.inputs[socket])
    else:
        links.new(tex.outputs["Color"], principled.inputs[socket])
# Honed oval stone top with a softly eased edge and twin recessed metal bases.
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=1, depth=.12, location=(0,0,.43))
top = bpy.context.object
top.scale = (.86,.49,1)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
bev=top.modifiers.new("Eased stone edge","BEVEL"); bev.width=.025; bev.segments=4
bpy.ops.object.modifier_apply(modifier=bev.name)
for p in top.data.polygons: p.use_smooth=True
n=top.modifiers.new("Stone normals","WEIGHTED_NORMAL"); bpy.ops.object.modifier_apply(modifier=n.name)
kit["assign"](top,"stone")
for x in (-.43,.43):
    rod((x,0,.04),(x,0,.37),.16,"brass",.13)
    rod((x,0,.025),(x,0,.06),.18,"dark")
export("residence_stone_table")

reset()
# A low-pile wool rug with a tonal bound edge, sized for the seating group.
box((0,0,.012),(3.2,2.4,.024),"fabric",.012)
for y in (-1.16, 1.16):
    box((0,y,.024),(3.12,.018,.006),"fabric",.003)
for x in (-1.56, 1.56):
    box((x,0,.024),(.018,2.32,.006),"fabric",.003)
export("residence_rug")

# Small, independently placed pieces keep the rooms furnished at eye level.
# Each export is a single material-preserving mesh, reused across rooms.
import random
random.seed(21)

def turned(profile, mat, segments=48):
    verts = [(r*math.cos(math.tau*i/segments), r*math.sin(math.tau*i/segments), z)
             for r,z in profile for i in range(segments)]
    faces = [(j*segments+i, j*segments+(i+1)%segments,
              (j+1)*segments+(i+1)%segments, (j+1)*segments+i)
             for j in range(len(profile)-1) for i in range(segments)]
    mesh=bpy.data.meshes.new("Turned profile"); mesh.from_pydata(verts,[],faces); mesh.update()
    obj=bpy.data.objects.new("Turned ceramic",mesh); bpy.context.collection.objects.link(obj)
    for p in mesh.polygons: p.use_smooth=True
    return kit["assign"](obj,mat)

def move_objects(before, xyz, angle=0):
    transform_new(before, xyz, angle)

def oval(loc, scale, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, location=loc)
    o=bpy.context.object; o.scale=scale
    for p in o.data.polygons: p.use_smooth=True
    return kit["assign"](o,mat)

# Fluted walnut console with inset feet and a stone cap.
reset()
box((0,0,.35),(2.12,.45,.39),"walnut",.055)
box((0,0,.57),(2.20,.50,.065),"stone",.025)
for x in (-.84,.84):
    for y in (-.15,.15): rod((x,y,.015),(x,y,.18),.035,"brass")
for i in range(55):
    x=-1.01+i*2.02/54
    rod((x,-.225,.19),(x,-.225,.51),.011,"walnut")
for x in (-.53,.53): box((x,-.25,.38),(.14,.022,.018),"brass",.008)
export("residence_fluted_console")

# Floor reading lamp with weighted foot, jointed stem and a linen shade.
reset()
rod((0,0,.012),(0,0,.055),.24,"dark")
rod((0,0,.055),(0,0,1.49),.024,"brass")
rod((0,0,1.49),(.20,0,1.54),.023,"brass")
before=set(bpy.context.scene.objects)
turned([(.19,1.37),(.20,1.38),(.15,1.68),(.145,1.69)],"fabric")
kit["ring"]((0,0,1.38),.193,.009,"brass")
oval((0,0,1.45),(.065,.065,.085),"light")
move_objects(before,(.20,0,0))
export("residence_reading_lamp")

# Hand-thrown vessel and a loose arrangement of fine stems and leaves.
reset()
turned([(.001,0),(.11,0),(.13,.025),(.16,.11),(.15,.21),
        (.095,.29),(.065,.33),(.066,.36),(.052,.36),(.052,.33),(.075,.29)],"white")
kit["ring"]((0,0,.345),.064,.007,"brass")
for i in range(7):
    a=i*math.tau/7
    x,y=.18*math.cos(a),.18*math.sin(a)
    z=.60+random.random()*.18
    rod((0,0,.22),(x,y,z),.006,"walnut",.003)
    for t in (.70,.87):
        px,py=x*t,y*t; pz=.22+(z-.22)*t
        leaf=oval((px+.035*math.cos(a+1),py+.035*math.sin(a+1),pz),(.065,.024,.018),"leaf2")
        leaf.rotation_euler=(0,-.35,a+1)
export("residence_vase")

# Book stack and a small brass object on a shallow serving tray.
reset()
box((0,0,.018),(.58,.36,.036),"walnut",.018)
for y in (-.17,.17): box((0,y,.043),(.56,.018,.045),"brass",.008)
for i,mat in enumerate(("teal","wine","fabric")):
    before=set(bpy.context.scene.objects)
    z=.052+i*.043
    box((0,0,z+.019),(.25,.17,.029),"paper",.006)
    for dz in (0,.036): box((0,0,z+dz),(.265,.18,.008),mat,.003)
    move_objects(before,(-.10,.015,0),(.09,-.12,.04)[i])
oval((.16,0,.12),(.07,.07,.07),"brass")
export("residence_tray_books")

# Four place settings with glazed plates, folded linen, cutlery and tumblers.
reset()
for x in (-.73,.73):
    for y in (-.32,.32):
        before=set(bpy.context.scene.objects)
        turned([(.001,.012),(.075,.012),(.13,.025),(.14,.04),
                (.13,.046),(.075,.026),(.001,.026)],"white",32)
        kit["ring"]((0,0,.041),.128,.003,"brass")
        box((-.18,0,.022),(.055,.21,.023),"fabric",.009)
        rod((.17,-.10,.025),(.17,.08,.025),.008,"chrome")
        oval((.17,.09,.025),(.018,.032,.009),"chrome")
        turned([(.001,.01),(.038,.01),(.043,.10),(.037,.10),(.032,.02)],"glass",24)
        # Move the tumbler separately in a second pass below.
        tumbler=bpy.context.object
        tumbler.location.x=.17; tumbler.location.y=.15
        move_objects(before,(x,y,0),0 if y<0 else math.pi)
export("residence_table_settings")

# Loose cushions, with differing woven covers and soft crowned silhouettes.
reset()
for x,mat,angle in ((-.18,"teal",-.12),(.18,"fabric",.10)):
    before=set(bpy.context.scene.objects)
    kit["upholstered_cushion"]((0,0,.19),(.36,.37,.15),mat,True)
    move_objects(before,(x,0,0),angle)
export("residence_cushions")

# Books and a small ceramic object for the study shelving.
reset()
for i in range(9):
    x=-.37+i*.075
    h=(.26,.29,.27,.32,.30,.25,.31,.28,.27)[i]
    mat=("wine","teal","walnut","fabric")[i%4]
    box((x,0,h/2),(.063,.20,h),mat,.007)
    for z in (.055,h-.05): box((x,-.102,z),(.044,.006,.009),"brass",.002)
oval((.40,0,.105),(.065,.07,.105),"white")
export("residence_shelf_books")

# Linear suspended luminaire, with a brass canopy and opal light tubes.
reset()
box((0,0,.625),(1.35,.16,.05),"brass",.022)
for x in (-.52,.52):
    rod((x,0,.18),(x,0,.61),.009,"brass")
box((0,0,.18),(1.42,.11,.055),"brass",.018)
for x in (-.57,-.38,-.19,0,.19,.38,.57):
    rod((x,0,.045),(x,0,.16),.042,"light")
    oval((x,0,.045),(.042,.042,.035),"light")
export("residence_linear_light")

# Pleated linen curtain panels. A shaped hem and fine folds catch side light.
reset()
def curtain_panel(center, width):
    verts=[]; faces=[]; nx=72; nz=12
    for j in range(nz+1):
        t=j/nz
        for i in range(nx+1):
            u=i/nx
            x=center+(u-.5)*width*(1+.035*(1-t))
            y=.045*math.sin(u*math.tau*6)+.012*math.sin(u*math.tau*12)
            z=.01+t*2.71+.010*(1-t)*math.cos(u*math.tau*6)
            verts.append((x,y,z))
    for j in range(nz):
        for i in range(nx):
            k=j*(nx+1)+i; faces.append((k,k+1,k+nx+2,k+nx+1))
    mesh=bpy.data.meshes.new("Pleated linen"); mesh.from_pydata(verts,[],faces); mesh.update()
    o=bpy.data.objects.new("Linen drape",mesh); bpy.context.collection.objects.link(o); kit["assign"](o,"fabric")
    for p in mesh.polygons:p.use_smooth=True
    uv=mesh.uv_layers.new(name="Linen UV")
    for p in mesh.polygons:
        for li in p.loop_indices:
            v=mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv=(v.x*2,v.z*2)
curtain_panel(-.84,.48); curtain_panel(.84,.48)
rod((-1.08,0,2.74),(1.08,0,2.74),.018,"brass")
export("residence_drapery")

# Grand piano and matching bench. A shaped lacquer case surrounds the keyboard.
reset()
def extruded_outline(points, bottom, top, mat, bevel=.02):
    n=len(points)
    verts=[(x,y,z) for z in (bottom,top) for x,y in points]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh=bpy.data.meshes.new("Shaped case"); mesh.from_pydata(verts,[],faces); mesh.update()
    obj=bpy.data.objects.new("Shaped case",mesh); bpy.context.collection.objects.link(obj); kit["assign"](obj,mat)
    bpy.context.view_layer.objects.active=obj; obj.select_set(True)
    if bevel:
        b=obj.modifiers.new("Polished edges","BEVEL"); b.width=bevel; b.segments=3
        bpy.ops.object.modifier_apply(modifier=b.name)
        nrm=obj.modifiers.new("Case normals","WEIGHTED_NORMAL"); bpy.ops.object.modifier_apply(modifier=nrm.name)
    obj.select_set(False)
    return obj
# Smooth sampled cubic outline of the bent rim.
def bezier2(a,b,c,d,steps=16):
    return [tuple((1-t)**3*a[k]+3*(1-t)**2*t*b[k]+3*(1-t)*t*t*c[k]+t**3*d[k] for k in range(2))
            for t in (i/steps for i in range(steps))]
outline=[(-.76,-.79),(.76,-.79)]
outline+=bezier2((.76,-.70),(.80,-.05),(.19,-.05),(.29,.52))
outline+=bezier2((.29,.52),(.40,1.13),(-.64,1.20),(-.76,.64))
outline+=[(-.76,.64)]
extruded_outline(outline,.65,.81,"black",.025)
extruded_outline(outline,.81,.85,"black",.012)
for x,y in ((-.64,-.62),(.60,-.62),(-.53,.72)):
    rod((x*1.05,y*1.04,.07),(x,y,.65),.055,"black",.075)
    rod((x*1.05,y*1.04,.025),(x*1.05,y*1.04,.09),.052,"brass")
box((0,-.87,.685),(1.52,.28,.09),"black",.025)
for i in range(52):
    x=-.715+(i+.5)*1.43/52
    box((x,-.89,.747),(1.43/52-.0015,.21,.035),"white",.003)
    if i%7 in (0,1,3,4,5) and i<51:
        box((x+1.43/104,-.846,.775),(.014,.12,.035),"black",.003)
# Classic twin-post pedal lyre connecting pedals cleanly to the underside of the piano case.
box((0,-.60,.11),(.26,.09,.07),"black",.012)
for x in (-.085,.085):
    rod((x,-.60,.12),(x,-.58,.65),.019,"black")
    rod((x,-.59,.13),(x*1.6,-.34,.65),.011,"black")
for x in (-.06,0,.06):
    rod((x,-.58,.23),(x,-.68,.09),.012,"brass")
    box((x,-.71,.09),(.035,.075,.018),"brass",.008)
box((0,-1.21,.43),(.72,.37,.12),"wine",.055)
for x in (-.28,.28):
    for y in (-1.34,-1.08): rod((x,y,.02),(x,y,.38),.028,"black")
export("residence_grand_piano")

# Illuminated wine cabinet with glass shelving, individual bottles and brass trim.
reset()
box((0,0,.10),(1.76,.43,.16),"dark",.025)
box((0,.19,1.19),(1.8,.06,2.12),"walnut",.025)
for x in (-.87,.87):
    box((x,0,1.18),(.065,.46,2.16),"walnut",.018)
for z in (.18,.66,1.14,1.62,2.23):
    box((0,0,z),(1.76,.46,.055),"walnut",.014)
    box((0,-.218,z-.018),(1.65,.018,.014),"brass",.005)
for level,z in enumerate((.21,.69,1.17,1.65)):
    for i in range(7):
        x=-.70+i*.23
        before=set(bpy.context.scene.objects)
        turned([(.001,0),(.052,0),(.052,.20),(.047,.23),(.021,.27),(.019,.34),(.019,.35)],"teal" if (i+level)%2 else "wine",24)
        rod((0,0,.32),(0,0,.355),.021,"brass")
        rod((0,0,.075),(0,0,.15),.053,"paper")
        move_objects(before,(x,.025,z))
for x in (-.84,.84):
    box((x,-.235,1.2),(.022,.025,2.04),"brass",.007)
export("residence_wine_cabinet")

# Low upholstered ottoman, piping and a recessed plinth.
reset()
box((0,0,.09),(1.05,.65,.13),"dark",.045)
box((0,0,.25),(1.17,.78,.23),"walnut",.07)
kit["upholstered_cushion"]((0,0,.43),(1.2,.8,.24),"teal")
for x in (-.32,0,.32):
    for y in (-.19,.19): oval((x,y,.545),(.022,.022,.009),"teal")
export("residence_ottoman")

# Architectural fireplace surround with an inset hearth, charred oak logs, glowing embers & organic layered flames.
reset()
M=kit["setup"].__globals__["M"]
M["ember"]=kit["material"]("Amber ember",(.72,.14,.012),.42,emission=1.3)
M["flame"]=kit["material"]("Warm flame",(.98,.38,.045),.32,emission=2.2)
M["flame_core"]=kit["material"]("Golden core",(1.0,.78,.24),.25,emission=2.8)
box((0,0,.085),(2.28,.48,.17),"stone",.03)
box((0,.16,1.38),(2.20,.18,2.57),"stone",.025)
box((0,-.025,.69),(1.76,.06,.53),"black",.02)
for x in (-.98,.98): box((x,-.06,.67),(.16,.32,1.1),"stone",.025)
box((0,-.045,1.16),(2.2,.37,.15),"stone",.025)
# Subtle brushed brass architectural reveal along mantel lip & firebox surround
box((0,-.232,1.16),(2.16,.012,.018),"brass",.004)
box((0,-.075,.45),(1.68,.22,.028),"dark",.01)
# Charred ceramic/oak fireplace logs nestled across the linear hearth
for lx, ly, lz, lrot, llen in (
    (-.52,-.08,.50,.18,.44), (-.16,-.06,.51,-.22,.48), (.22,-.09,.50,.14,.46),
    (.54,-.07,.51,-.19,.42), (-.32,-.09,.54,-.35,.36), (.05,-.08,.55,.28,.38), (.36,-.08,.54,-.26,.34),
):
    c=math.cos(lrot); s=math.sin(lrot)
    rod((lx-c*llen*.5, ly-s*llen*.5, lz), (lx+c*llen*.5, ly+s*llen*.5, lz+.02), .028, "dark", .022)
# Glowing ember pebbles & warm coal bed under the logs
for i in range(42):
    x=-.78+i*1.56/41
    y=-.085+math.sin(i*1.7)*.045
    oval((x,y,.475),(.032+0.012*(i%3),.038,.015),"ember" if i%4 else "flame")
# Organic 3-layer volumetric flames (tallest in center, naturally waving & overlapping)
random.seed(42)
for i in range(28):
    u=i/27.0
    x=-.74+u*1.48+(random.random()-.5)*.035
    bell=math.sin(math.pi*(0.12+0.76*u))**0.8
    layer=i%3  # 0=core yellow, 1=mid orange, 2=outer amber
    base_h=(.12 if layer==0 else .21 if layer==1 else .17)*bell
    height=max(.045, base_h*(0.72+random.random()*0.55))
    sway=(random.random()-.5)*.055
    y_off=-.075+(random.random()-.5)*.04
    base_r=(.026 if layer==0 else .036 if layer==1 else .030)*(0.8+0.4*bell)
    verts=[]; faces=[]; seg=10
    for j in range(8):
        t=j/7
        radius=base_r*math.sin(math.pi*(0.08+0.91*t))**0.65*(1-0.35*t)
        cx=x+sway*t*t+math.sin(t*math.pi*1.5+i)*.012*t
        cy=y_off+math.cos(t*math.pi+i)*.008*t
        for k in range(seg):
            a=math.tau*k/seg
            verts.append((cx+radius*math.cos(a),cy+radius*.58*math.sin(a),.48+height*t))
    for j in range(7):
        for k in range(seg):
            a=j*seg+k; b=j*seg+(k+1)%seg
            faces.append((a,b,b+seg,a+seg))
    mesh=bpy.data.meshes.new("Flame tongue"); mesh.from_pydata(verts,[],faces); mesh.update()
    obj=bpy.data.objects.new("Flame tongue",mesh); bpy.context.collection.objects.link(obj)
    for p in mesh.polygons: p.use_smooth=True
    kit["assign"](obj,"flame_core" if layer==0 else "flame" if layer==1 else "ember")
export("residence_fireplace")
