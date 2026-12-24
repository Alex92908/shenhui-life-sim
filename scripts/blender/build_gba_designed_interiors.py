"""Build original, dimensioned interior furniture and fixtures for the GBA simulator.

Run with Blender 5.x from the repository root. Each family is a separate
Draco-compressed PBR GLB; the runtime fits it to the authored room dimensions.
"""
import bpy
import math
import sys
import json
from pathlib import Path
from mathutils import Vector
import numpy as np

ROOT = Path.cwd()
sys.path.insert(0, str(ROOT / "scripts/blender"))
from gba_interior_families import HOME_FILES, CATEGORY

OUT = ROOT / "client/public/models/world/interiors/blender-designed"
OUT.mkdir(parents=True, exist_ok=True)

# All dimensions are meters. Front faces point toward Blender -Y (glTF +Z).
def material(name, color, rough, metal=0, texture=None, emission=0, alpha=1, clearcoat=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, alpha)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    p = nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["Alpha"].default_value = alpha
    if clearcoat > 0 and "Coat Weight" in p.inputs:
        p.inputs["Coat Weight"].default_value = clearcoat
        p.inputs["Coat Roughness"].default_value = 0.08
    if alpha < 1:
        m.surface_render_method = "BLENDED"
        p.inputs["Transmission Weight"].default_value = 0.78
        if "IOR" in p.inputs:
            p.inputs["IOR"].default_value = 1.52
    if emission:
        p.inputs["Emission Color"].default_value = (*color, 1)
        p.inputs["Emission Strength"].default_value = emission
    if texture:
        size = 128
        y, x = np.mgrid[0:size, 0:size] / size
        rng = np.random.default_rng(32)
        if texture == "wood":
            grain = np.sin(110 * y + 3 * np.sin(9 * x) + 1.3 * np.sin(25 * x + 7 * y))
            noise = grain * 0.075 + np.sin(28 * y + 2 * np.sin(6 * x)) * 0.06
        elif texture == "marble":
            # Flowing diagonal Calacatta / Nero Marquina stone veins
            warp = 0.55 * np.sin(x * math.tau * 3 + y * math.tau * 2) + 0.25 * np.sin(x * math.tau * 7 - y * math.tau * 5)
            vein = np.abs(np.sin((x * 2.4 + y * 1.8 + warp) * math.pi))
            sharp_vein = np.power(1.0 - vein, 5.5)
            soft_cloud = 0.045 * np.sin(x * math.tau * 2 + 1.1) * np.cos(y * math.tau * 2)
            vein_sign = -0.22 if sum(color) > 1.2 else 0.35
            noise = soft_cloud + sharp_vein * vein_sign + rng.normal(0, 0.012, (size, size))
        elif texture == "brushed":
            # Fine anisotropic brushed stainless steel / champagne brass streaks
            streak = rng.normal(0, 0.032, (size, 1)) + 0.018 * np.sin(y * math.tau * 32)
            noise = np.broadcast_to(streak, (size, size)) + rng.normal(0, 0.008, (size, size))
        elif texture == "terrazzo":
            # Modern mall speckled terrazzo stone
            noise = rng.normal(0, 0.018, (size, size))
            for _ in range(95):
                cx, cy = int(rng.integers(0, size)), int(rng.integers(0, size))
                rad = int(rng.integers(2, 5))
                tone = float(rng.choice([-0.14, -0.09, 0.08, 0.12]))
                yy, xx = np.ogrid[:size, :size]
                mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= rad * rad
                noise[mask] = tone
        elif texture == "leather":
            # Fine pebbled luxury leather grain
            noise = 0.045 * np.sin(x * math.tau * 36) * np.sin(y * math.tau * 36) + rng.normal(0, 0.028, (size, size))
        else:
            noise = (np.sin(x * math.tau * 48) * np.sin(y * math.tau * 48) * 0.07
                     + rng.normal(0, 0.025, (size, size)))
        pixels = np.ones((size, size, 4), dtype=np.float32)
        pixels[:, :, :3] = np.clip(np.array(color)[None, None, :] * (1 + noise[:, :, None]), 0, 1)
        img = bpy.data.images.new(name + " grain", width=size, height=size, alpha=True)
        img.pixels.foreach_set(pixels.ravel())
        img.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        links.new(tex.outputs["Color"], p.inputs["Base Color"])
        normal = np.ones((size, size, 4), dtype=np.float32)
        normal[:, :, 0] = 0.5 + (np.roll(noise, 1, axis=1) - noise) * 0.32
        normal[:, :, 1] = 0.5 + (np.roll(noise, 1, axis=0) - noise) * 0.32
        normal[:, :, 2] = 0.995
        ni = bpy.data.images.new(name + " relief", width=size, height=size, alpha=True)
        ni.colorspace_settings.name = "Non-Color"
        ni.pixels.foreach_set(normal.ravel())
        ni.pack()
        nt = nodes.new("ShaderNodeTexImage"); nt.image = ni
        nm = nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.32 if texture != "marble" else 0.16
        links.new(nt.outputs["Color"], nm.inputs["Color"])
        links.new(nm.outputs["Normal"], p.inputs["Normal"])
    return m

def setup():
    global M
    M = {
        "oak": material("Natural oak", (0.48, 0.29, 0.13), .42, texture="wood"),
        "walnut": material("Oiled walnut", (.19, .082, .035), .38, texture="wood"),
        "fabric": material("Woven oatmeal", (.52, .45, .34), .88, texture="fabric"),
        "teal": material("Woven petrol", (.055, .20, .19), .83, texture="fabric"),
        "wine": material("Upholstery oxblood", (.23, .043, .052), .72, texture="fabric"),
        "white": material("Glazed porcelain", (.82, .80, .75), .19),
        "stone": material("Honed limestone", (.47, .43, .37), .57, texture="fabric"),
        "dark": material("Graphite enamel", (.035, .043, .048), .32, .4),
        "black": material("Display glass", (.018, .028, .038), .12, .36),
        "chrome": material("Brushed steel", (.56, .59, .61), .25, .88),
        "brass": material("Satin brass", (.61, .36, .12), .28, .78),
        "glass": material("Clear glazing", (.65, .82, .85), .09, .05, alpha=.25),
        "light": material("Warm diffuser", (.95, .75, .47), .35, emission=2),
        "leaf": material("Leaf green", (.055, .25, .09), .47),
        "leaf2": material("Leaf highlights", (.14, .34, .12), .5),
        "paper": material("Paper", (.77, .69, .53), .84),
        "red": material("Enamel red", (.38, .045, .025), .31),
    }

def assign(o, mat):
    o.data.materials.clear()
    o.data.materials.append(M[mat])
    return o

def box(loc, size, mat="oak", bevel=.025):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        b = o.modifiers.new("Machined edges", "BEVEL")
        b.width = min(bevel, min(size) * .46); b.segments = 2
        bpy.ops.object.modifier_apply(modifier=b.name)
        for p in o.data.polygons: p.use_smooth = True
        n = o.modifiers.new("Corner normals", "WEIGHTED_NORMAL")
        n.keep_sharp = True; n.weight = 50
        bpy.ops.object.modifier_apply(modifier=n.name)
    return assign(o, mat)

def rod(a, b, radius, mat="chrome", radius2=None):
    a, b = Vector(a), Vector(b)
    v = b - a
    if v.length < .0001: return
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=radius,
        radius2=radius if radius2 is None else radius2, depth=v.length, location=(a+b)/2)
    o = bpy.context.object
    o.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    for p in o.data.polygons: p.use_smooth = True
    return assign(o, mat)

def sphere(loc, scale, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, location=loc)
    o = bpy.context.object; o.scale = scale
    for p in o.data.polygons: p.use_smooth = True
    return assign(o, mat)

def ring(loc, radius, thickness, mat="chrome", rotation=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=64, minor_segments=12,
        major_radius=radius, minor_radius=thickness, location=loc, rotation=rotation)
    o=bpy.context.object
    for p in o.data.polygons: p.use_smooth=True
    return assign(o, mat)

def legs(w, d, h, mat="walnut", inset=.12):
    for x in (-w/2+inset, w/2-inset):
        for y in (-d/2+inset, d/2-inset):
            rod((x*1.04,y*1.04,.025),(x,y,h), .026, mat, .035)
            rod((x*1.04,y*1.04,.005),(x*1.04,y*1.04,.028), .028, "dark")

def table(w=1.8, d=.9, h=.76, top="oak", metal=False):
    box((0,0,h-.045),(w,d,.09),top,.035)
    box((0,0,h-.11),(w-.15,d-.15,.045),"dark" if metal else "walnut",.014)
    legs(w,d,h-.13,"dark" if metal else "walnut",.12)

def curved_back():
    verts=[]; faces=[]; nx=28; nz=14
    for j in range(nz+1):
        t=j/nz
        for i in range(nx+1):
            u=2*i/nx-1
            verts.append((u*.245,.25-.075*u*u+.025*t,.51+t*.43))
    for j in range(nz):
        for i in range(nx):
            k=j*(nx+1)+i; faces.append((k,k+1,k+nx+2,k+nx+1))
    mesh=bpy.data.meshes.new("Moulded back shell"); mesh.from_pydata(verts,[],faces); mesh.update()
    obj=bpy.data.objects.new("Moulded back shell",mesh); bpy.context.collection.objects.link(obj); assign(obj,"oak")
    for p in mesh.polygons:p.use_smooth=True
    bpy.context.view_layer.objects.active=obj; obj.select_set(True)
    mod=obj.modifiers.new("Shell thickness","SOLIDIFY"); mod.thickness=.028
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mod=obj.modifiers.new("Soft rim","BEVEL"); mod.width=.012; mod.segments=3
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)

def chair(office=False, stool=False):
    h = .75 if stool else .46
    if office:
        rod((0,0,.09),(0,0,h-.04),.038,"chrome")
        for i in range(5):
            a=i*math.tau/5; x=.32*math.cos(a); y=.32*math.sin(a)
            rod((0,0,.13),(x,y,.075),.025,"dark")
            sphere((x,y,.05),(.048,.045,.047),"dark")
    else: legs(.50,.50,h-.05,"walnut",.045)
    box((0,0,h),(.52,.53,.105),"teal" if office else "fabric",.05)
    if stool:
        ring((0,0,.29),.23,.018,"chrome")
    else:
        if office:
            box((0,.215,h+.27),(.50,.105,.48),"teal",.05)
            box((0,.155,h+.28),(.42,.05,.36),"teal",.024)
        else:
            curved_back()
            box((0,.17,h+.26),(.36,.04,.30),"fabric",.045)
        if office:
            for x in (-.30,.30):
                rod((x,0,h),(x,0,h+.22),.022,"dark")
                box((x,-.03,h+.23),(.08,.33,.06),"dark",.025)

def upholstered_cushion(loc, size, mat="fabric", upright=False):
    # A softly crowned sewn cushion with compressed edges.
    nx, ny = 40, 16
    verts, faces = [], []
    def signed_power(v, p):
        return math.copysign(abs(v) ** p, v)
    for j in range(ny + 1):
        lat = -math.pi / 2 + math.pi * j / ny
        for i in range(nx):
            lon = math.tau * i / nx
            x = signed_power(math.cos(lat), .40) * signed_power(math.cos(lon), .32) * size[0] / 2
            y = signed_power(math.cos(lat), .40) * signed_power(math.sin(lon), .32) * size[1] / 2
            z = signed_power(math.sin(lat), .52) * size[2] / 2
            verts.append((x, y, z))
    for j in range(ny):
        for i in range(nx):
            a = j * nx + i
            b = j * nx + (i + 1) % nx
            faces.append((a, b, b + nx, a + nx))
    mesh = bpy.data.meshes.new("Crowned upholstery")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Upholstered cushion", mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    if upright: obj.rotation_euler.x = math.pi / 2
    assign(obj, mat)
    uv = mesh.uv_layers.new(name="Upholstery UV")
    for poly in mesh.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv = (v.x / size[0] + .5, v.y / size[1] + .5)

def sofa(arm=False, booth=False):
    w = 1.05 if arm else 2.3
    d = .96
    fabric = "wine" if booth else "fabric"
    legs(w,d,.18,"dark",.12)
    box((0,0,.255),(w-.025,d-.025,.17),fabric,.075)
    box((0,.39,.63),(w,.18,.56),fabric,.08)
    for x in (-w/2+.095,w/2-.095):
        box((x,0,.49),(.17,d-.025,.39),fabric,.075)
    n=1 if arm else 3
    cw=(w-.42)/n
    for i in range(n):
        x=-w/2+.21+cw*(i+.5)
        upholstered_cushion((x,-.075,.45),(cw-.018,.69,.19),fabric)
        upholstered_cushion((x,.245,.72),(cw-.018,.38,.19),fabric,True)

def bed(bunk=False, hospital=False):
    w,d=1.75,2.12
    for level in range(2 if bunk else 1):
        z=level*1.13
        if level==0: legs(w,d,.22,"dark",.14)
        box((0,0,z+.30),(w,d,.22),"walnut" if not hospital else "chrome",.045)
        box((0,.99,z+.70),(w,.14,.88),"fabric" if not hospital else "white",.065)
        box((0,0,z+.48),(w-.06,d-.05,.23),"white",.10)
        upholstered_cushion((0,-.30,z+.61),(w-.07,1.42,.13),"fabric")
        for x in (-.42,.42):
            upholstered_cushion((x,.68,z+.65),(.72,.42,.16),"white")
    if bunk:
        for x in (-.80,.80):
            for y in (-.98,.98): rod((x,y,.1),(x,y,1.65),.035,"dark")
        for z in (.28,.57,.86,1.15): rod((.82,-.85,z),(.82,-.30,z),.025,"chrome")

def cabinet(kind):
    if kind in ("wardrobe","shelf","rack","backbar"):
        w,d,h=1.55,.55,2.05
    elif kind in ("nightstand",): w,d,h=.62,.55,.64
    elif kind in ("dresser",): w,d,h=1.25,.56,1.02
    else: w,d,h=1.75,.53,.82
    mat="dark" if kind=="rack" else "oak" if kind in ("shelf","nightstand") else "walnut"
    box((0,0,.07),(w-.08,d-.05,.14),"dark",.02)
    if kind in ("shelf","rack","backbar"):
        for x in (-w/2+.025,w/2-.025):
            box((x,0,h/2),(.05,d,h),mat,.012)
        box((0,d/2-.02,h/2),(w,.04,h),mat,.01)
        for i in range(5):
            z=.15+i*(h-.2)/4
            box((0,0,z),(w,d,.045),mat,.012)
            if kind=="backbar" and i<4:
                for j in range(6):
                    x=-.61+j*.24
                    rod((x,0,z+.03),(x,0,z+.22),.044,"teal",.036)
                    rod((x,0,z+.22),(x,0,z+.29),.018,"brass")
        if kind=="rack":
            for i in range(4):
                box((0,-d/2,.37+i*.45),(w-.09,.035,.32),"dark",.01)
                for x in (-.5,-.25,0,.25,.5):
                    box((x,-d/2-.022,.37+i*.45),(.07,.012,.025),"teal",.004)
        return
    box((0,0,h/2+.04),(w,d,h-.08),mat,.025)
    box((0,0,h),(w+.035,d+.035,.05),"stone" if kind=="tvconsole" else mat,.015)
    count=2 if kind in ("wardrobe","sideboard","tvconsole") else 3 if kind=="dresser" else 1
    rows=4 if kind=="dresser" else 1
    for row in range(rows):
        for i in range(count):
            x=-w/2+w*(i+.5)/count
            z=.15+(h-.18)*(row+.5)/rows
            box((x,-d/2-.012,z),(w/count-.018,.035,(h-.18)/rows-.015),mat,.012)
            rod((x-.085,-d/2-.05,z),(x+.085,-d/2-.05,z),.012,"brass")

def kitchen(counter=False):
    w,d,h=(2.4,.82,1.05) if counter else (2.1,.85,.91)
    box((0,0,.09),(w-.10,d-.10,.18),"dark",.025)
    box((0,0,h/2),(w,d,h-.15),"walnut",.025)
    for i in range(5):
        x=-w/2+w*(i+.5)/5
        box((x,-d/2-.01,h*.52),(w/5-.018,.035,h-.23),"oak",.014)
        rod((x-.10,-d/2-.044,h-.18),(x+.10,-d/2-.044,h-.18),.012,"brass")
    box((0,0,h),(w+.10,d+.10,.085),"stone",.035)
    if counter: box((0,-d/2-.075,.24),(w,.035,.025),"brass",.008)

def sink():
    box((0,0,.055),(.62,.47,.11),"white",.05)
    box((0,0,.115),(.49,.34,.025),"chrome",.012)
    box((0,0,.125),(.43,.28,.02),"dark",.009)
    rod((0,.19,.11),(0,.19,.39),.023,"chrome")
    rod((0,.19,.39),(0,.02,.39),.023,"chrome")
    ring((0,0,.14),.028,.007,"chrome")

def toilet():
    # Glazed open bowl, seat ring, cistern and flush controls.
    verts=[]; faces=[]; n=64
    for rx,ry,z in [(.10,.14,.07),(.14,.20,.17),(.205,.29,.31),(.205,.29,.35),
                    (.16,.235,.35),(.14,.20,.30),(.07,.10,.23)]:
        for i in range(n):
            a=math.tau*i/n; verts.append((rx*math.cos(a),-.06+ry*math.sin(a),z))
    for j in range(6):
        for i in range(n):
            k=j*n+i; q=j*n+(i+1)%n; faces.append((k,q,q+n,k+n))
    mesh=bpy.data.meshes.new("Vitreous bowl"); mesh.from_pydata(verts,[],faces); mesh.update()
    obj=bpy.data.objects.new("Vitreous bowl",mesh); bpy.context.collection.objects.link(obj); assign(obj,"white")
    for p in mesh.polygons:p.use_smooth=True
    box((0,.20,.47),(.40,.20,.54),"white",.07)
    box((0,.20,.75),(.42,.22,.045),"white",.02)
    rod((0,.20,.775),(0,.20,.785),.045,"chrome")
    ring((0,-.06,.36),.18,.026,"white")
    rod((0,-.04,.01),(0,-.04,.09),.13,"white",.12)

def lamp(kind):
    if kind=="ceiling":
        rod((0,0,0),(0,0,.06),.32,"chrome")
        rod((0,0,.06),(0,0,.10),.29,"light")
    elif kind in ("pendant","chandelier"):
        rod((0,0,.58),(0,0,.62),.09,"brass")
        rod((0,0,.19),(0,0,.59),.012,"dark")
        ring((0,0,.18),.30,.027,"brass")
        ring((0,0,.15),.29,.018,"light")
        if kind=="chandelier":
            for i in range(12):
                a=i*math.tau/12
                sphere((.29*math.cos(a),.29*math.sin(a),.09),(.035,.035,.085),"glass")
    else:
        h=1.65 if kind=="floorlamp" else .52
        rod((0,0,.01),(0,0,.06),.19 if kind=="floorlamp" else .12,"brass")
        rod((0,0,.06),(0,0,h-.19),.024,"brass")
        rod((0,0,h-.24),(0,0,h),.19,"fabric",.12)
        rod((0,0,h-.23),(0,0,h-.21),.16,"light")

def booth():
    for y in (-.78,.78):
        box((0,y,.22),(1.75,.48,.40),"walnut",.045)
        box((0,y,.44),(1.74,.50,.14),"wine",.065)
        box((0,y*1.22,.68),(1.75,.14,.63),"wine",.065)
        for x in (-.57,0,.57):
            box((x,y*1.19,.70),(.55,.075,.49),"wine",.035)
    table(1.35,.78,.74,"walnut",True)

def display_case():
    kitchen(True)
    box((0,0,1.12),(2.25,.70,.10),"chrome",.035)
    box((0,.31,1.43),(2.22,.018,.60),"glass",.007)
    for x in (-1.10,1.10):
        box((x,0,1.43),(.018,.63,.60),"glass",.007)
        rod((x,-.31,1.16),(x,-.31,1.74),.018,"chrome")
    box((0,0,1.74),(2.22,.65,.025),"glass",.01)
    box((0,0,1.20),(2.05,.52,.035),"stone",.012)
    for x in (-.7,0,.7):
        rod((x,0,1.22),(x,0,1.25),.18,"white")

def vessel():
    # An open, elliptical shell with a rolled lip and a recessed basin.
    rings=[(.48,.27,.02),(.62,.36,.09),(.74,.43,.43),(.73,.42,.48),
           (.68,.37,.48),(.65,.34,.41),(.52,.25,.13),(.10,.05,.10)]
    verts=[]; faces=[]; n=64
    for rx,ry,z in rings:
        for i in range(n):
            a=math.tau*i/n; verts.append((rx*math.cos(a),ry*math.sin(a),z))
    for j in range(len(rings)-1):
        for i in range(n):
            k=j*n+i; q=j*n+(i+1)%n
            faces.append((k,q,q+n,k+n))
    mesh=bpy.data.meshes.new("Cast ceramic shell"); mesh.from_pydata(verts,[],faces); mesh.update()
    obj=bpy.data.objects.new("Cast ceramic shell",mesh); bpy.context.collection.objects.link(obj)
    assign(obj,"white")
    for p in mesh.polygons: p.use_smooth=True
    rod((0,.40,.35),(0,.40,.75),.025,"chrome")
    rod((0,.40,.75),(0,.22,.75),.025,"chrome")
    rod((0,0,.103),(0,0,.108),.032,"chrome")

def curtain():
    # Continuous softly pleated fabric with a hem and a metal rail.
    verts=[]; faces=[]; nx=120; nz=12
    for j in range(nz+1):
        z=2.1*j/nz
        for i in range(nx+1):
            x=-1+2*i/nx
            y=.065*math.sin(i/nx*math.tau*10)+.018*math.sin(i/nx*math.tau*20)
            verts.append((x,y,z+.012*math.cos(i/nx*math.tau*10)*(1-j/nz)))
    for j in range(nz):
        for i in range(nx):
            k=j*(nx+1)+i; faces.append((k,k+1,k+nx+2,k+nx+1))
    mesh=bpy.data.meshes.new("Pleated weave"); mesh.from_pydata(verts,[],faces); mesh.update()
    obj=bpy.data.objects.new("Pleated weave",mesh); bpy.context.collection.objects.link(obj); assign(obj,"fabric")
    for p in mesh.polygons:p.use_smooth=True
    rod((-1.05,0,2.14),(1.05,0,2.14),.023,"brass")
    for i in range(11):
        ring((-1+i*.2,0,2.12),.034,.007,"brass",(0,math.pi/2,0))

def plant(flowers=False):
    rod((0,0,.02),(0,0,.32),.17,"white",.23)
    ring((0,0,.32),.218,.016,"white")
    rod((0,0,.315),(0,0,.325),.195,"walnut")
    for i in range(13):
        a=i*2.39996; r=.13+.017*(i%5); z=.65+.045*(i%7)
        x,y=r*math.cos(a),r*math.sin(a)
        rod((0,0,.32),(x,y,z),.008,"leaf")
        # Tapered, curved leaf blade with a raised central vein.
        verts=[]; faces=[]
        for j in range(17):
            t=j/16; width=.075*math.sin(math.pi*t)**.75 + .001
            for side in (-1,0,1):
                verts.append((width*side, .32*t, .035*math.sin(math.pi*t)-abs(side)*.018*math.sin(math.pi*t)))
        for j in range(16):
            for side in range(2):
                k=j*3+side; faces.append((k,k+1,k+4,k+3))
        mesh=bpy.data.meshes.new("Leaf blade"); mesh.from_pydata(verts,[],faces); mesh.update()
        o=bpy.data.objects.new("Leaf blade",mesh); bpy.context.collection.objects.link(o)
        assign(o,"leaf2" if i%3==0 else "leaf")
        o.location=(x,y,z-.12); o.rotation_euler=(.4+.07*(i%4),0,a)
        for p in mesh.polygons:p.use_smooth=True
        if flowers and i%2==0:
            sphere((x,y,z+.08),(.065,.065,.055),"wine")

def appliance(kind):
    if kind in ("fridge","display_fridge","washer","oven","microwave","pc","rack","ac","hood"):
        if kind=="rack": cabinet("rack"); return
        w,d,h = {
            "fridge":(.84,.74,1.85), "display_fridge":(.84,.74,1.85),
            "washer":(.65,.66,.86), "oven":(.60,.57,.60), "microwave":(.53,.39,.32),
            "pc":(.30,.49,.52), "ac":(.92,.23,.30), "hood":(.95,.50,.55)
        }[kind]
        box((0,0,h/2),(w,d,h),"white" if kind in ("fridge","washer","ac") else "dark",.045)
        if kind in ("fridge","display_fridge"):
            for x in (-w/4,w/4):
                box((x,-d/2-.013,h*.52),(w/2-.014,.045,h*.94),
                    "black" if kind=="display_fridge" else "white",.018)
                rod((x*.34,-d/2-.055,h*.49),(x*.34,-d/2-.055,h*.76),.016,"chrome")
        elif kind=="washer":
            ring((0,-d/2-.025,h*.44),.215,.035,"chrome",(math.pi/2,0,0))
            sphere((0,-d/2-.035,h*.44),(.185,.028,.185),"black")
            rod((w*.3,-d/2,h*.86),(w*.3,-d/2-.04,h*.86),.04,"chrome")
        elif kind in ("oven","microwave","pc"):
            box((-.04,-d/2-.012,h*.45),(w*.74,.035,h*.63),"black",.025)
            rod((-w*.34,-d/2-.06,h*.81),(w*.25,-d/2-.06,h*.81),.014,"chrome")
        else:
            for i in range(5):
                box((0,-d/2-.008,h*(.18+i*.13)),(w*.83,.018,.012),"dark",.004)
        return
    if kind in ("monitor","tv","laptop","pos","board"):
        h=1.48 if kind=="board" else .48
        box((0,0,.025),(.43,.28,.05),"dark",.02)
        rod((0,0,.05),(0,0,h*.46),.026,"chrome")
        box((0,0,h*.65),(.79,.055,h*.70),"dark",.025)
        box((0,-.033,h*.65),(.74,.012,h*.64),"white" if kind=="board" else "black",.008)
        return
    if kind in ("kettle","cooker","espresso","toaster","dispenser","speaker"):
        h=1.2 if kind=="dispenser" else .40
        box((0,0,h/2),(.44,.36,h),"chrome" if kind=="espresso" else "dark",.06)
        box((0,-.19,h*.60),(.35,.035,h*.43),"black",.02)
        if kind=="espresso":
            box((0,-.22,.04),(.43,.18,.035),"chrome",.012)
            for x in (-.10,.10):
                rod((x,-.23,.21),(x,-.23,.30),.025,"chrome")
        elif kind=="speaker":
            for z in (.11,.28): ring((0,-.213,z),.062,.012,"chrome",(math.pi/2,0,0))
        return
    box((0,0,.025),(.42,.20,.05),"dark",.018)
    for i in range(5):
        box((-.16+i*.08,0,.057),(.065,.15,.018),"chrome",.008)

def prop(kind):
    if kind == "blanket":
        # A continuous woven throw with a soft hem and short fringes.
        nx, ny = 48, 32
        verts, faces = [], []
        for j in range(ny + 1):
            for i in range(nx + 1):
                x = (i / nx - .5) * .95
                y = (j / ny - .5) * .63
                z = .014 + .009 * math.sin(i / nx * 7 * math.pi + j / ny * 1.6)
                z += .004 * math.sin(j / ny * 4 * math.pi)
                verts.append((x, y, z))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                faces.append((a, a + 1, a + nx + 2, a + nx + 1))
        mesh = bpy.data.meshes.new("Woven throw surface")
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        obj = bpy.data.objects.new("Woven throw", mesh)
        bpy.context.collection.objects.link(obj)
        assign(obj, "fabric")
        for poly in mesh.polygons:
            poly.use_smooth = True
        # Explicit UVs retain the woven normal map on the cloth.
        uv = mesh.uv_layers.new(name="Cloth UV")
        for loop in mesh.loops:
            v = mesh.vertices[loop.vertex_index].co
            uv.data[loop.index].uv = (v.x / .95 + .5, v.y / .63 + .5)
        for i in range(38):
            x = -.455 + i * .91 / 37
            for side in (-1, 1):
                rod((x, side * .31, .014), (x + .006, side * .35, .009), .003, "fabric")
        return
    if kind in ("cup","vase","bowl","column"):
        h=.21 if kind=="cup" else .38
        r=.12 if kind!="bowl" else .23
        rod((0,0,.01),(0,0,h*.72),r*.65,"white",r)
        ring((0,0,h*.72),r*.94,.012,"white")
        rod((0,0,h*.72),(0,0,h*.72+.003),r*.84,"dark")
        if kind=="cup": ring((r,0,h*.44),.062,.014,"white",(math.pi/2,0,0))
    elif kind in ("books","dishes","tea","clothes","cushion","towel"):
        if kind=="dishes":
            for i in range(5):
                rod((0,0,.015+i*.022),(0,0,.025+i*.022),.19,"white")
                ring((0,0,.025+i*.022),.17,.01,"white")
        else:
            for i in range(3):
                box((.012*(i%2),0,.035+i*.07),(.35,.24,.065),
                    ("fabric","wine","teal")[i] if kind!="books" else ("oak","teal","wine")[i],.014)
    elif kind in ("mirror","window","door","screen","board","curtain"):
        w,h=1.0,1.65
        box((0,0,h/2),(w,.08,h),"walnut" if kind=="door" else "brass",.025)
        box((0,-.05,h/2),(w-.08,.025,h-.08),
            "black" if kind=="mirror" else "glass" if kind=="window" else "fabric" if kind=="curtain" else "oak" if kind=="door" else "white",.01)
        if kind=="door": rod((.35,-.08,.78),(.35,-.08,.99),.02,"brass")
        if kind=="screen":
            for x in (-.32,0,.32): box((x,-.07,h/2),(.018,.025,h-.10),"walnut",.006)
    elif kind in ("bin","basket","box","suitcase","tissue"):
        box((0,0,.20),(.34,.31,.40),"oak" if kind=="basket" else "dark",.055)
        box((0,0,.40),(.36,.33,.035),"chrome",.015)
        if kind=="suitcase": rod((-.09,0,.43),(.09,0,.43),.02,"dark")
    elif kind in ("clock","globe","sculpture","pet","toy"):
        if kind=="clock":
            rod((0,.02,.19),(0,-.02,.19),.17,"brass")
            rod((0,-.025,.19),(0,-.03,.19),.145,"white")
            rod((0,-.04,.19),(.07,-.04,.25),.008,"dark")
        else:
            rod((0,0,.01),(0,0,.04),.12,"brass")
            sphere((0,0,.20),(.14,.14,.16),"teal")
    elif kind=="phone":
        box((0,0,.018),(.15,.075,.036),"dark",.018)
        box((0,0,.037),(.13,.063,.006),"black",.003)
    else:
        box((0,0,.06),(.28,.20,.12),"fabric",.045)

def make(kind):
    if kind == "blanket": prop(kind)
    elif kind == "booth": booth()
    elif kind in ("sofa","armchair"): sofa(kind=="armchair")
    elif kind in ("bed","bunk","hospital_bed"): bed(kind=="bunk",kind=="hospital_bed")
    elif kind in ("chair","officechair","stool"): chair(kind=="officechair",kind=="stool")
    elif kind in ("table","desk","conference","coffee_table","roundtable","cafe_set"):
        if kind=="roundtable":
            rod((0,0,.70),(0,0,.76),.53,"oak")
            rod((0,0,.05),(0,0,.70),.06,"dark")
            rod((0,0,.01),(0,0,.06),.28,"dark")
        elif kind=="cafe_set":
            table(.82,.82,.74)
            for x in (-.68,.68):
                box((x,0,.46),(.42,.48,.10),"fabric",.05)
                box((x*1.25,0,.68),(.08,.48,.43),"oak",.035)
                for dx in (-.15,.15):
                    for y in (-.16,.16): rod((x+dx,y,0),(x+dx,y,.42),.023,"walnut")
        else:
            table(3.2 if kind=="conference" else 1.6, .85,
                  .44 if kind=="coffee_table" else .76, "stone" if kind=="coffee_table" else "oak",
                  kind=="desk")
    elif kind in ("wardrobe","shelf","rack","backbar","nightstand","dresser","sideboard","tvconsole"):
        cabinet(kind)
    elif kind in ("kitchen","counter"): kitchen(kind=="counter")
    elif kind in ("sink","vanity"):
        if kind=="vanity":
            cabinet("sideboard")
            box((0,0,.86),(1.75,.57,.065),"stone")
            box((0,.23,1.44),(1.05,.045,.85),"chrome")
            box((0,.20,1.44),(.98,.018,.78),"black")
        sink()
    elif kind=="toilet": toilet()
    elif kind=="bathtub": vessel()
    elif kind=="curtain": curtain()
    elif kind=="display": display_case()
    elif kind=="shower":
        box((0,0,.05),(1,1,.10),"white")
        for x in (-.48,.48):
            box((x,0,1.05),(.018,.96,2),"glass",.008)
            rod((x,.47,.1),(x,.47,2.05),.018,"chrome")
        box((0,.48,1.05),(.96,.018,2),"glass",.008)
        rod((0,.42,.8),(0,.42,1.92),.018,"chrome")
        rod((0,.42,1.92),(0,.13,1.92),.018,"chrome")
        rod((0,.13,1.89),(0,.13,1.92),.10,"chrome")
    elif kind in ("floorlamp","tablelamp","pendant","chandelier","ceiling","sconce"):
        lamp("tablelamp" if kind=="sconce" else kind)
    elif kind in ("plant","flowers"): plant(kind=="flowers")
    elif kind in ("fridge","display_fridge","washer","oven","microwave","pc","rack","ac","hood",
                  "monitor","tv","laptop","pos","board","kettle","cooker","espresso","toaster","dispenser","speaker","keyboard"):
        appliance(kind)
    elif kind in ("display","booth"):
        kitchen(True)
    elif kind=="cooktop":
        box((0,0,.025),(.6,.5,.05),"black")
        for x in (-.16,.16):
            for y in (-.13,.13): ring((x,y,.054),.09,.008,"chrome")
    elif kind=="rug":
        box((0,0,.012),(2,1.4,.024),"fabric",.011)
        for i in range(12):
            box((-.90+i*1.8/11,0,.025),(.012,1.30,.005),"teal",.002)
    elif kind=="arch":
        for x in (-.70,.70):
            box((x,0,.70),(.18,.32,1.4),"stone",.025)
            box((x,0,.08),(.25,.38,.16),"stone",.025)
        verts=[]; faces=[]; n=64
        for i in range(n+1):
            a=math.pi*i/n
            for r,y in [(.61,-.16),(.79,-.16),(.79,.16),(.61,.16)]:
                verts.append((r*math.cos(a),y,1.4+r*math.sin(a)))
        for i in range(n):
            for j in range(4):
                k=i*4+j; q=i*4+(j+1)%4; faces.append((k,q,q+4,k+4))
        mesh=bpy.data.meshes.new("Stone arch"); mesh.from_pydata(verts,[],faces); mesh.update()
        obj=bpy.data.objects.new("Stone arch",mesh); bpy.context.collection.objects.link(obj); assign(obj,"stone")
        for p in mesh.polygons:p.use_smooth=True
    elif kind=="outdoor":
        for i in range(5):
            box((0,-.22+i*.11,.48),(1.65,.095,.055),"oak",.018)
        for x in (-.60,.60):
            for y in (-.18,.18): rod((x,y,.02),(x,y,.46),.032,"dark")
    elif kind=="pergola":
        for x in (-1.4,1.4):
            for y in (-1.1,1.1): box((x,y,1.2),(.14,.14,2.4),"walnut",.025)
        for y in (-1.1,1.1): box((0,y,2.4),(3.1,.16,.20),"walnut")
        for i in range(14): box((-1.4+i*2.8/13,0,2.53),(.09,2.55,.12),"oak",.018)
    elif kind in ("gym_bench","treadmill"):
        box((0,0,.13),(1.3,.57,.16),"dark")
        if kind=="treadmill":
            box((0,0,.24),(1.05,.46,.08),"black")
            for x in (-.25,.25): rod((x,-.52,.18),(x,-.65,1.1),.025,"chrome")
            box((0,-.65,1.1),(.58,.19,.08),"dark")
        else:
            box((0,0,.45),(1.18,.43,.13),"fabric",.055)
            for x in (-.43,.43): rod((x,0,.18),(x,0,.42),.04,"chrome")
    elif kind=="dumbbell":
        for y in (-.18,.18):
            rod((-.25,y,.17),(.25,y,.17),.025,"chrome")
            for x in (-.24,.24):
                rod((x-.065,y,.17),(x+.065,y,.17),.15,"dark")
    else: prop(kind)

def utility(kind):
    if kind == "iv_stand":
        rod((0,0,.08),(0,0,1.85),.022,"chrome")
        for i in range(5):
            a=i*math.tau/5; x=.32*math.cos(a); y=.32*math.sin(a)
            rod((0,0,.13),(x,y,.08),.025,"chrome")
            sphere((x,y,.055),(.045,.045,.045),"dark")
        rod((-.25,0,1.85),(.25,0,1.85),.018,"chrome")
        for x in (-.25,.25): ring((x,0,1.80),.045,.009,"chrome",(math.pi/2,0,0))
    elif kind == "cart":
        for x in (-.30,.30):
            for y in (-.42,.42):
                sphere((x,y,.065),(.065,.065,.065),"dark")
                rod((x,y,.10),(x*.85,y*.85,.42),.018,"chrome")
        for z in (.43,.86):
            for x in (-.31,.31): rod((x,-.43,z),(x,.43,z),.014,"chrome")
            for y in (-.43,.43): rod((-.31,y,z),(.31,y,z),.014,"chrome")
        for i in range(8):
            y=-.40+i*.80/7
            for x in (-.30,.30): rod((x,y,.43),(x,y,.86),.007,"chrome")
        for i in range(6):
            x=-.28+i*.56/5
            for y in (-.42,.42): rod((x,y,.43),(x,y,.86),.007,"chrome")
        for x in (-.28,.28): rod((x,.42,.82),(x,.56,1.02),.018,"chrome")
        rod((-.28,.56,1.02),(.28,.56,1.02),.026,"dark")
    elif kind == "column":
        rod((0,0,.02),(0,0,.12),.30,"stone")
        rod((0,0,.12),(0,0,2.25),.21,"stone",.18)
        for i in range(24):
            a=math.tau*i/24; x=.195*math.cos(a); y=.195*math.sin(a)
            rod((x,y,.20),(x*.91,y*.91,2.17),.012,"white")
        rod((0,0,2.25),(0,0,2.37),.27,"stone")
        box((0,0,2.42),(.60,.60,.11),"stone")
    elif kind == "broom":
        rod((0,0,.14),(0,0,1.48),.018,"oak")
        box((0,0,.15),(.32,.095,.065),"walnut")
        for i in range(12): box((-.145+i*.026,0,.065),(.018,.08,.12),"fabric",.008)
    elif kind == "thermos":
        rod((0,0,.02),(0,0,.28),.075,"chrome")
        rod((0,0,.28),(0,0,.32),.077,"dark")
    elif kind == "med_strip":
        box((0,0,.08),(1.15,.14,.16),"white")
        for x in (-.42,-.21,0,.21,.42):
            rod((x,-.08,.08),(x,-.10,.08),.038,"chrome")

def run(kind):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup()
    if kind in {"iv_stand","cart","column","broom","thermos","med_strip"}: utility(kind)
    else: make(kind)
    bpy.ops.object.select_all(action="DESELECT")
    meshes=[o for o in bpy.context.scene.objects if o.type=="MESH"]
    if not meshes: raise RuntimeError("Empty family " + kind)
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active=meshes[0]
    bpy.ops.object.join()
    bpy.context.object.name="GBA " + kind
    bpy.ops.export_scene.gltf(filepath=str(OUT/(kind+".glb")), export_format="GLB",
        use_selection=True, export_animations=False, export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6)
    print("DESIGNED", kind, flush=True)

families = json.loads((ROOT / "scripts/blender/gba_interior_design_manifest.json").read_text())
import os
for family in sorted(families):
    if not os.environ.get("GBA_INTERIOR_FAMILY") or family in os.environ["GBA_INTERIOR_FAMILY"].split(","):
        run(family)
