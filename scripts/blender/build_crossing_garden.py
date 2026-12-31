"""Meter-scale, instanced bridge planters and two-sided pedestrian signal."""
import bpy, math, random
from math import sin, cos, tau
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
rng=random.Random(148)
def begin():
    global v,f,c
    v=[]; f=[]; c=[]
def part(points,faces,color):
    start=len(v)
    v.extend((x,-z,y) for x,y,z in points)
    f.extend(tuple(start+i for i in face) for face in faces)
    c.extend([color]*len(points))
def end(name):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(v,[],f);mesh.update()
    colors=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    for i,col in enumerate(c): colors.data[i].color=(*col,1)
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
def box(x,y,z,w,h,d,col,bevel=.005):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z,y))
    o=bpy.context.object;o.scale=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new('Edge','BEVEL');b.width=bevel;b.segments=3
    bpy.ops.object.modifier_apply(modifier=b.name)
    part([(p.co.x+x,p.co.z+y,z-p.co.y) for p in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons],col)
    bpy.data.objects.remove(o,do_unlink=True)
def leaf(x,y,z,a,l,w,rise,col):
    points=[];faces=[]
    for i in range(6):
        t=i/5
        for side in (-1,0,1):
            u=w*sin(math.pi*t)*side
            points.append((x+cos(a)*l*t-sin(a)*u,y+rise*t+.032*sin(math.pi*t)-abs(u)*.42,z+sin(a)*l*t+cos(a)*u))
        if i:
            for j in (0,1):
                k=3*(i-1)+j;faces.append((k,k+1,k+4,k+3))
    part(points,faces,col)
begin()
box(0,-.08,0,.32,.18,.88,(.059,.072,.078),.018)
box(0,.01,0,.35,.037,.91,(.12,.135,.14))
box(0,.03,0,.31,.015,.87,(.053,.026,.012))
for z in (-.27,.27):box(.187,.024,z,.18,.07,.065,(.16,.18,.19))
buds=[]
for i in range(22):
    x,z=rng.uniform(-.1,.1),rng.uniform(-.42,.42)
    h=rng.uniform(.115,.235)
    for j in range(6):
        a=j*2.4+i
        leaf(x,.04+(h-.04)*j/5,z,a,rng.uniform(.09,.163),rng.uniform(.035,.06),rng.uniform(-.05,.09),rng.choice([(.015,.091,.024),(.029,.18,.045),(.075,.265,.047)]))
    buds.append((x,h,z))
end('Foliage')
begin()
for i,(x,h,z) in enumerate(buds):
    for j in range(3):
        leaf(x,h,z,i+j*tau/3,.069,.035,rng.uniform(.028,.075),rng.choice([(.72,.016,.14),(.94,.076,.29),(.52,.007,.084)]))
end('Flowers')
begin()
box(0,2.48,0,.30,.68,.24,(1,1,1),.024)
for y in (2.33,2.63):
    for side in (1,-1):
        pts=[];faces=[]
        for k in range(49):
            a=tau*k/48
            for r,d in ((.119,.115),(.116,.142),(.105,.142),(.105,.12)):
                pts.append((r*cos(a),y+r*sin(a),side*d))
            if k:
                for j in range(3):
                    n=(k-1)*4+j;faces.append((n,n+4,n+5,n+1))
        part(pts,faces,(1,1,1))
        pts=[];faces=[]
        for k in range(33):
            a=math.pi*k/32
            for d in (.14,.16+.09*sin(a)):
                pts.append((.115*cos(a),y+.115*sin(a),side*d))
            if k:faces.append((2*k-2,2*k-1,2*k+1,2*k))
        part(pts,faces,(1,1,1))
end('Housing')
out=Path.cwd()/'client/public/models/world/crossing-garden.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_animations=False,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
