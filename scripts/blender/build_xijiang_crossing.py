"""Run with Blender -b -t 4 -P scripts/blender/build_xijiang_crossing.py.
Metres, north = +Y. Dimensions from china-qiao zqql022 and PRD cultural heritage.
Arch profiles, facade trim, foundations and finish colours estimated from photos.
"""
from pathlib import Path
from math import pi, sin, cos
from collections import defaultdict
import bpy
from mathutils import Vector
OUT = Path(__file__).resolve().parents[2]/'client/public/models/world/landmarks'
bpy.ops.wm.read_factory_settings(use_empty=True)
parts = defaultdict(lambda: ([],[],[]))
materials = {}
def finish(k,hexcode,r=.7,m=0):
    mat = bpy.data.materials.new(k)
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*(pow(i/255,2.2) for i in bytes.fromhex(hexcode)),1)
    bs.inputs['Roughness'].default_value=r
    bs.inputs['Metallic'].default_value=m
    materials[k]=mat
finish('limestone','e3dfd2')
finish('cable','dadcd9',.34,.32)
finish('steel','646a70',.37,.55)
finish('granite','948e85')
finish('stone','b6ab97')
finish('lime','ded3bd')
finish('clay','a18265')
finish('lacquer','793d30',.39)
finish('tile','444747',.48)
finish('shade','261f1d')
finish('bronze','ac8857',.36,.63)
def skin(k,rings,smooth=False,cap=True):
    verts,faces,soft=parts[k]
    n=len(rings[0]); start=len(verts)
    for row in rings:verts.extend(row)
    for j in range(len(rings)-1):
        a=start+n*j
        for i in range(n):
            b=a+(i+1)%n
            faces.append((a+i,b,b+n,a+n+i));soft.append(smooth)
    if cap:
        faces.extend((list(reversed(range(start,start+n))),list(range(len(verts)-n,len(verts)))))
        soft.extend((False,False))
def lathe(k,x,y,profile,n=32,soft=True):
    skin(k,[[(x+r*cos(2*pi*(i+.5)/n),y+r*sin(2*pi*(i+.5)/n),h) for i in range(n)] for h,r in profile],soft)
def beam(k,a,b,r,n=12,w=None):
    a,b=Vector(a),Vector(b)
    d=(b-a).normalized()
    u=d.orthogonal().normalized() if w is None else Vector((0,0,1)).cross(d).normalized()
    v=d.cross(u)
    section=[u*(r*cos(2*pi*i/n))+v*(r*sin(2*pi*i/n)) for i in range(n)] if w is None else [u*s*r+v*t*w for s,t in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    skin(k,[[tuple(p+q) for q in section] for p in [a,b]],w is None)
def export(name):
    for key,(verts,faces,soft) in parts.items():
        mesh=bpy.data.meshes.new(key)
        mesh.from_pydata(verts,[],faces);mesh.update()
        mesh.materials.append(materials[key])
        for p,s in zip(mesh.polygons,soft):p.use_smooth=s
        ob=bpy.data.objects.new(name+'-'+key,mesh)
        bpy.context.collection.objects.link(ob)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',export_yup=True)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
    parts.clear()

# Cast piers with chamfered pile cap, shaft, recessed neck and bearing.
lathe('granite',0,0,[(-.5,.48),(-.485,.5),(-.45,.5),(-.435,.405),(.32,.405),(.4,.485),(.405,.5),(.46,.5),(.465,.47),(.467,.39),(.50,.39)],32)
# Recessed laminated bearing and cap edge in the shared concrete pier mesh.
lathe('granite',0,0,[(.466,.427),(.47,.44),(.476,.44),(.48,.419),(.485,.427),(.491,.427)],32)
export('viaduct-bearing')
# Twin loop pylons, centred between the two surveyed carriageways.
for y in (-160,160):
    lathe('clay',0,y,[(-11,12),(-9.4,12),(-9,11.6)],8,False)
    lathe('granite',0,y,[(-9,11.5),(-8.7,11.2),(-8.6,10.7)],8,False)
    lathe('limestone',0,y,[(-8.6,6),(-8.25,5.7),(-4,5.7),(-3,7)],32)
    rings=[]
    for i in range(161):
        t=2*pi*i/160
        rings.append([(1.64*cos(a),y+(8.9+1.97*sin(a))*cos(t),42.5+(42.5+1.97*sin(a))*sin(t)) for a in [2*pi*j/24 for j in range(24)]])
    skin('limestone',rings,True,False)
    for h in range(17,80,5):
        run=8.9*(1-((h-42.5)/42.5)**2)**.5
        beam('limestone',(0,y-run,h),(0,y+run,h),.64,w=.67)
    for side in [-1,1]:
        for x in [-1,1]:
            for i in range(24):
                h=40+i*1.8
                run=8.9*(1-((h-42.5)/42.5)**2)**.5
                a=Vector((x,y+side*run,h)); b=Vector((x,y+side*(17+6*i),.5))
                beam('cable',a,b,.112,12)
                beam('steel',b,b.lerp(a,.026),.225,16)
                # Cable termination ferrules and tower-side weather sleeves.
                beam('steel',b.lerp(a,.026),b.lerp(a,.033),.255,16)
                beam('steel',a,a.lerp(b,.048),.196,16)
                beam('limestone',(x,b.y,-.25),(x,b.y,.68),.34,16)
for x in [-1.88,1.88]:
    beam('granite',(x,-320,-.18),(x,320,-.18),.42,w=.42)
    beam('steel',(x,-320,.58),(x,320,.58),.065)
    for y in range(-320,321,4):beam('steel',(x,y,0),(x,y,.58),.058)
for x in [-7.8,7.8]:
    beam('granite',(x,-320,-1.96),(x,320,-1.96),5,w=1.8)
    beam('limestone',(x,-320,-.75),(x,320,-.75),7.75,w=.55)
    for y in [-320,320]:
        lathe('granite',x,y,[(-11,3.5),(-9,3.5),(-8.7,2.4),(-5,2.4),(-3.75,3.6)])
# Longitudinal service conduits and cross diaphragms under the deck.
for x in (-14.1,14.1):
    beam('steel',(x,-320,-1.65),(x,320,-1.65),.18,16)
    for y in range(-318,319,12):
        beam('steel',(x,y,-1.86),(x,y,-1.15),.215,12)
for y in range(-310,311,20):
    beam('granite',(-13.2,y,-2.05),(13.2,y,-2.05),.36,w=1.06)
export('yuejiang')
# Octagonal masonry pagoda. Individual eave tiles, balcony balusters and arched recesses.
def drum(k,profile):lathe(k,0,0,profile,8,False)
drum('granite',[(0,7.6),(.32,7.6),(.48,7.28),(1.5,7.28),(1.64,7.5),(1.84,7.5)])
for level in range(9):
    z=1.84+level*5.82; r=6.75-level*.373
    drum('lime',[(z,r),(z+5.82,r-.24)])
    for dz,dr,k in [(.06,.1,'granite'),(.42,.03,'stone'),(3.82,.02,'clay'),(4,.15,'lacquer'),(4.31,.32,'stone')]:
        drum(k,[(z+dz,r+dr),(z+dz+.13,r+dr)])
    drum('tile',[(z+4.49,r+.41),(z+4.88,r+1.27),(z+5.01,r+1.29),(z+5.58,r-.04)])
    drum('stone',[(z+5.57,r+.48),(z+5.76,r+.52),(z+5.82,r+.42)])
    for i in range(8):
        a=i*pi/4
        def pt(s,d,h):return (cos(a)*d-sin(a)*s,sin(a)*d+cos(a)*s,z+h)
        f=r*cos(pi/8)
        def bar(k,s1,s2,d,h,depth,half):beam(k,pt(s1,d,h),pt(s2,d,h),depth,w=half)
        k='shade' if i%2==1 else 'lacquer'
        bar(k,-.64,.64,f-.022,1.5,.026,1.09)
        if k=='lacquer':
            for s in (-.48,-.24,0,.24,.48):
                bar('clay',s-.025,s+.025,f+.029,1.5,.032,.99)
            for h in (.66,1.61,2.34):
                bar('bronze',-.58,.58,f+.065,h,.022,.032)
        for j in range(12):
            u=pi*j/12;v=u+pi/12
            beam('stone',pt(.72*cos(u),f+.025,2.56+.72*sin(u)),pt(.72*cos(v),f+.025,2.56+.72*sin(v)),.115,8)
            s=.64*cos((u+v)/2)
            if j<6:bar(k,-s,s,f-.015,2.56+.32*sin(u+pi/24),.03,.32*sin(u+pi/24)+.03)
        for sign in (-1,1):
            bar('stone',sign*.72-.09,sign*.72+.09,f+.02,1.48,.105,1.1)
        if level:
            width=(r+.7)*sin(pi/8)
            for h in [.52,.97]:bar('lacquer',-width,width,f+.59,h,.056,.058)
            for j in range(9):
                s=width*(j/4-1)
                beam('lacquer',pt(s,f+.59,0),pt(s,f+.59,1.07),.057,8)
        for j in range(26):
            t=j/13-1
            beam('tile',pt(t*(r+1.29)*sin(pi/8),f+1.2,5.04),pt(t*(r-.04)*sin(pi/8),f-.04,5.61),.055,8)
        for j in range(7):
            s=(j/3-1)*r*.366
            bar('lacquer',s-.09,s+.09,f+.22,4.47,.37,.14)
drum('tile',[(54.20,4.74),(54.36,4.74),(55.28,1.16),(55.46,.77)])
lathe('bronze',0,0,[(55.43,.63),(55.76,.44),(55.9,.59),(56.16,.28),(56.5,.27),(57.5,.035)])
export('chongxi')
