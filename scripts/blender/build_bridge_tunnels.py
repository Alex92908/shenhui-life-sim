"""Four ENU-local bores. OSM alignments, inferred profile and fixtures.
Run with the project Blender builder using tunnels/263954726.glb as first output.
Cross sections follow render/roadTunnel.ts. Lighting is baked into vertex colors.
"""
import bpy, bisect, json, math, subprocess
from collections import defaultdict
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parents[2]
out = root/'client/public/models/world/tunnels'
out.mkdir(parents=True,exist_ok=True)
sections = json.loads(subprocess.check_output([root/'standalone/node_modules/.bin/tsx',root/'scripts/blender/tunnel_sections.mts'],cwd=root))
assert len(sections)==4
bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, color, rough=.55, metal=0, emission=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    nodes=m.node_tree.nodes
    link=m.node_tree.links.new
    bs=nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Base Color'].default_value=(*color,1)
    if emission:
        bs.inputs['Emission Color'].default_value=(*color,1)
        bs.inputs['Emission Strength'].default_value=emission
    return m

deck=material('Porous asphalt',(.095,.1,.106),.88)
tile=material('Glazed ivory panels',(.58,.59,.54),.28)
metal=material('Anodised edge',(.28,.31,.34),.34,.65)
black=material('Charcoal soffit',(.04,.048,.057),.79)
paint=material('Road enamel',(.84,.82,.72),.62)
curb=material('Granite kerb',(.24,.23,.215),.83)
lamp=material('Neutral LED',(.86,.94,1),.22,0,5)
amber=material('Reflector',(1,.39,.027),.3,0,1.4)
openled=material('Lane_Open',(.02,1,.32),.24,0,4)
red=material('Fire cabinet',(.48,.023,.019),.33,.21)
closedled=material('Lane_Closed',(1,.02,.01),.24,0,4)
stone=material('Portal granite',(.32,.33,.32),.84)
coping=material('Portal cap',(.16,.18,.19),.65)
louver=material('Portal louvre',(.06,.075,.08),.47,.32)
turf=material('Portal planting',(.068,.131,.038),.94)
for data in sections:
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    origin=Vector(data['points'][0])
    path=[Vector(p)-origin for p in data['points']]
    h=data['heights']
    w=data['width']/2
    n=data['lanes']
    stripe=material('Guidance ribbon '+str(data['osmId']),(.023,.21,.25) if n>1 else (.11,.19,.4),.32)
    d=[0]
    for a,b in zip(path,path[1:]):d.append(d[-1]+(b-a).length)
    L=d[-1]
    axes=[]
    for i,p in enumerate(path):
        v=(path[min(i+1,len(path)-1)]-path[max(i-1,0)]).normalized()
        axes.append(Vector((-v.y,v.x)))
    def vertex(s,x,y):
        i=max(0,min(len(d)-2,bisect.bisect_right(d,s)-1))
        t=(s-d[i])/(d[i+1]-d[i])
        p=(path[i]+axes[i]*x).lerp(path[i+1]+axes[i+1]*x,t)
        return (p.x,-p.y,h[i]*(1-t)+h[i+1]*t+y)
    batches=defaultdict(lambda:[[],[],[],[]])
    def face(m,coords):
        vs,fs,uv,col=batches[m]
        fs.append(tuple(range(len(vs),len(vs)+len(coords))))
        for s,x,y in coords:
            vs.append(vertex(s,x,y))
            uv.append((s/5,(x+y)/5))
            power=.77+.17*math.cos(s*math.pi/4)+.05*math.cos(s*math.pi/16)
            col.append((power,power,power,1))
    def strip(m,x,y,u,v,start=0,end=L):
        stops=[start]+[a for a in d if start<a<end]+[end]
        for a,b in zip(stops,stops[1:]):
            face(m,[(a,x,y),(a,u,v),(b,u,v),(b,x,y)])
    def box(m,a,b,x,u,y,v):
        for p,q,r,t in [(x,y,u,y),(u,y,u,v),(u,v,x,v),(x,v,x,y)]:
            strip(m,p,q,r,t,a,b)
        for s in [a,b]:face(m,[(s,x,y),(s,u,y),(s,u,v),(s,x,v)])
    # Continuous structural envelope, including the roof. The two end rings stay open.
    strip(deck,-w,0,w,0)
    strip(black,-w,5.2,w,5.2)
    for side in [-1,1]:
        x=side*w
        strip(tile,x,0,x,5.2)
        box(curb,0,L,x,x-side*.32,0,.19)
        strip(stripe,x-side*.016,.82,x-side*.016,1.13)
        strip(metal,x-side*.022,1.15,x-side*.022,1.19)
        strip(paint,x-side*.46,.016,x-side*.61,.016)
        strip(metal,x-side*.01,4.16,x-side*.78,5.19)
        for y in [.44,1.76,2.36,2.96,3.56]:
            strip(metal,x-side*.012,y,x-side*.012,y+.016)
        for s in range(3,int(L)-1,4):
            strip(metal,x-side*.014,.19,x-side*.014,4.2,s,s+.024)
            if s%12==3:box(amber,s,s+.17,x-side*.34,x-side*.36,.07,.16)
        for j in range(2):
            # overhead cable trays
            a=side*(w-.85-j*.24)
            box(black,0,L,a,a+.115,4.94,5.18)
        a=side*w*.48
        box(metal,0,L,a-.15,a+.15,4.96,5.19)
        for s in range(1,int(L)-3,4):
            if min(s,L-s)>75 and s%8!=1:continue
            box(lamp,s,s+2.55,a-.10,a+.10,4.91,4.96)
        # Recessed emergency equipment cabinets and reflective safety edging.
        for s in range(24 if side==1 else 60,int(L)-2,96):
            a=x-side*.045
            box(metal,s,s+1.16,a,x-side*.07,.38,2.2)
            strip(black,x-side*.08,.45,x-side*.08,2.1,s+.06,s+1.1)
            strip(red,x-side*.09,.52,x-side*.09,1.91,s+.1,s+1.06)
            box(metal,s+.78,s+.83,x-side*.10,x-side*.13,1.04,1.36)
            box(lamp,s+.38,s+.78,x-side*.09,x-side*.13,1.99,2.04)
        strip(paint,x-side*.327,.135,x-side*.327,.161)
    for j in range(1,n):
        x=(j-n/2)*3.4
        if n==2:
            strip(paint,-.075,.019,.075,.019)
        else:
            for s in range(0,int(L)-3,9):strip(paint,x-.075,.016,x+.075,.016,s,s+3)
    for s in range(10,int(L)-2,240):
        box(metal,s,s+.28,-w,w,4.75,4.93)
        for j in range(n):
            x=(j-(n-1)/2)*3.4
            if n==2 and j==1:continue
            box(black,s-.12,s+.2,x-.55,x+.55,3.91,4.82)
            # Separate signal batches allow mutually exclusive red / green indications.
            for sign in [-1,1]:
                face(closedled,[(s-.16,x+sign*u,4.37+v) for u,v in [(-.32,-.25),(-.25,-.32),(.32,.25),(.25,.32)]])
                face(openled,[(s-.16,x+sign*u,4.37+v) for u,v in [(0,-.35),(.34,-.01),(.27,.06),(0,-.21)]])
            face(openled,[(s-.16,x+u,4.37+v) for u,v in [(-.055,-.25),(.055,-.25),(.055,.32),(-.055,.32)]])
    if n==2:
        # The approaching lane at the opposite mouth has its own overhead arrow.
        s,x=L-10,1.7
        box(metal,s,s+.28,-w,w,4.75,4.93)
        box(black,s-.12,s+.2,x-.55,x+.55,3.91,4.82)
        for sign in [-1,1]:
            face(openled,[(s+.24,x+sign*u,4.37+v) for u,v in [(0,-.35),(.34,-.01),(.27,.06),(0,-.21)]])
            face(closedled,[(s+.24,x+sign*u,4.37+v) for u,v in [(-.32,-.25),(-.25,-.32),(.32,.25),(.25,.32)]])
        face(openled,[(s+.24,x+u,4.37+v) for u,v in [(-.055,-.25),(.055,-.25),(.055,.32),(-.055,.32)]])
    # Cover the exposed crown with a planted lid. The retaining lip, parapets
    # and recessed service grilles distinguish this from a drivable approach.
    if n>1:
        for at_end in [False,True]:
            def span(m,start,end,x1,x2,y1,y2):
                end=min(end,L*.5)
                a,b=(L-end,L-start) if at_end else (start,end)
                box(m,a,b,x1,x2,y1,y2)
            span(stone,0,172,-w-.6,w+.6,5.21,5.85)
            span(turf,1.12,172,-w-.42,w+.42,5.85,6.04)
            span(coping,0,1.1,-w-.78,w+.78,5.82,6.24)
            span(stone,0,.92,-w-.78,w+.78,6.24,6.85)
            span(coping,0,1.01,-w-.82,w+.82,6.85,6.97)
            for side in [-1,1]:
                x=side*w
                span(stone,0,162,x,x+side*.6,-.2,5.23)
                span(coping,0,162,x+side*.41,x+side*.66,5.84,6.17)
                span(coping,0,1.1,x,x+side*.78,-.1,5.85)
                for j in range(7):
                    span(amber,0,.035,x+side*.09,x+side*.2,.32+j*.36,.50+j*.36)
            for j in range(n):
                x=(j-(n-1)/2)*3.4
                span(louver,-.04,.03,x-1.48,x+1.48,6.29,6.79)
                for k in range(5):
                    span(metal,-.095,-.025,x-1.46,x+1.46,6.31+k*.098,6.335+k*.098)
    for m,(vertices,faces,uv,colors) in batches.items():
        m.use_backface_culling=False
        mesh=bpy.data.meshes.new(m.name)
        mesh.from_pydata(vertices,[],faces)
        mesh.materials.append(m)
        ob=bpy.data.objects.new(m.name,mesh)
        bpy.context.collection.objects.link(ob)
        ob['preserveFacade']=True
        tex=mesh.uv_layers.new()
        tex.data.foreach_set('uv',[f for pt in uv for f in pt])
        if m not in (lamp,openled,closedled,amber):
            attr=mesh.color_attributes.new(name='Light',type='FLOAT_COLOR',domain='POINT')
            attr.data.foreach_set('color',[f for c in colors for f in c])
    bpy.ops.export_scene.gltf(filepath=str(out/(str(data['osmId'])+'.glb')), export_format='GLB',
        export_extras=True,export_vertex_color='ACTIVE',export_draco_mesh_compression_enable=True,
        export_draco_position_quantization=20,export_draco_texcoord_quantization=18)
