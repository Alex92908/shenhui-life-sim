"""Run in Blender. Keep the mapped deck, road markings and collisions in elevatedRoads.
Local +Y points along the bridge. Dimensions are visual approximations in game metres.
"""
import math
from pathlib import Path
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_8_gba_scenic_batch5 as kit

kit.OUT_DIR = str(Path(__file__).resolve().parents[2] / 'client/public/models/world/landmarks/pack100')


def start():
    global porcelain, metal, cable, accent
    kit.clear_scene()
    porcelain = kit.make_mat('Pearl concrete', (.83, .84, .81), .08, .5)
    metal = kit.make_mat('Steel saddles', (.22, .26, .31), .65, .33)
    cable = kit.make_mat('Stay sheath', (.76, .77, .74), .24, .38)
    accent = kit.make_mat('Bronze trim', (.84, .46, .12), .56, .32)
    batches.clear()


batches = {}


def sweep(path, radius, material, sides=16):
    """Sweep a continuous section with parallel transported frames, batched by finish."""
    vertices, faces = batches.setdefault(material, ([], []))
    points = list(map(Vector, path))
    start_index = len(vertices)
    normal = None
    for i, p in enumerate(points):
        axis = (points[min(i + 1, len(points)-1)] - points[max(0, i-1)]).normalized()
        if normal is None:
            normal = axis.orthogonal().normalized()
        normal = (normal - axis * axis.dot(normal)).normalized()
        tangent = axis.cross(normal)
        r = radius(i / (len(points)-1)) if callable(radius) else radius
        base = len(vertices)
        for j in range(sides):
            angle = math.tau * j / sides
            vertices.append(p + r * (math.cos(angle)*normal + math.sin(angle)*tangent))
            if i:
                a, b = base + j, base + (j+1) % sides
                faces.append((a-sides, b-sides, b, a))
    faces.extend([tuple(reversed(range(start_index, start_index+sides))), tuple(range(base, base+sides))])


def finish(name):
    for mat, (vertices, faces) in batches.items():
        mesh = bpy.data.meshes.new(mat.name)
        mesh.from_pydata(vertices, [], faces)
        assert not mesh.validate()
        mesh.materials.append(mat)
        for f in mesh.polygons:
            f.use_smooth = len(f.vertices) == 4
        bpy.context.collection.objects.link(bpy.data.objects.new(mat.name, mesh))
    kit.export_draco(name+'.glb')


def suspension(shell):
    start()
    width = 19 if shell else 22
    height = 116 if shell else 133
    for sign in (-1, 1):
        def leg(t):
            return sign * (width + (5*math.sin(math.pi*t) - 16*t*t if shell else -3*t))
        for rib in (-1, 1):
            sweep([(leg(i/64), rib*2, i/64*height) for i in range(65)],
                  lambda t: 3.1-t, porcelain, 32)
        for side in (-1, 1):
            def main(t):
                return (leg(1)*(1-t)**2 + sign*width*(2*t-t*t),
                        side*t*(168 if shell else 420), 17+(height-18)*(1-t)**2)
            sweep([main(i/80) for i in range(81)], .52, cable if shell else accent)
            for i in range(1, 31):
                x,y,h = main(i/31)
                foot = (sign*width,y,4.6)
                sweep([foot,(x,y,h)], .115, cable)
                sweep([foot,(sign*width,y,6)], .26, metal)
            sweep([(sign*width,0,4.3),(sign*width,main(1)[1],4.3)], .68, metal)
        sweep([(leg(1),0,height-2),(leg(1),0,height+1)], 2.5, metal, 32)
    for h in ([height-2] if shell else [46,95,128]):
        for offset in (-1,1):
            sweep([(leg(h/height)*s,0,h+offset) for s in (-1,1)], 2.1, porcelain)
    for y in range(-160 if shell else -420, 161 if shell else 421, 10):
        sweep([(-width,y,4),(width,y,4)], .55, metal)
    finish('gz-liede-bridge-pylon' if shell else 'dg-humen-bridge-tower')


def qingzhou():
    start()
    for station in (-231,231):
        for s in (-1,1):
            sweep([(s*x,station,h) for x,h in [(19,0),(19,12),(16,61),(4,103),(3,156)]],
                  lambda t: 3.5-1.4*t, porcelain, 32)
            for i in range(3):
                sweep([(s*(6+9*math.sin(math.tau*j/80)),station+i-1,75+j*.94)
                       for j in range(81)], .83, accent)
            for side in (-1,1):
                for i in range(18):
                    a = (s*18,station+side*(38+10*i),4.5)
                    b = (s*3,station,105+i*2.8)
                    sweep([a,b], .165, cable)
                    sweep([a,Vector(a).lerp(Vector(b),.015)], .36, metal)
        sweep([(-19,station,4),(19,station,4)], 1, metal)
    for s in (-1,1):
        sweep([(s*18,-445,4),(s*18,445,4)], .72, metal)
    for y in range(-440,441,10):
        sweep([(-18,y,4),(18,y,4)], .55, metal)
    finish('zh-hongkong-bridge-tower')


def haixin():
    # https://gzwxb.gov.cn/context/contextId/206860
    # Variable section and twist estimated from published descriptions.

    start()
    # Follow the outer side of OSM footway 1024168459, keeping both footways clear.
    import gzip, json
    tile = Path(__file__).resolve().parents[2]/'client/public/world2/cities/full/tiles/-33_-32.json.gz'
    with gzip.open(tile) as f:
        road = next(r for r in json.load(f)['roads'] if r['osmId']==1024168459)
    knots = [(x+65580,-62560-z) for x,z in road['points']]
    def edge(t):
        y = 123-183*t
        for (a,b),(c,d) in zip(knots,knots[1:]):
            if b >= y >= d and b>d:
                return a+(c-a)*(b-y)/(b-d)+3.65*math.hypot(1,(c-a)/(b-d)),y,4.65
        raise ValueError('outside mapped deck')
    def arch(t):
        u = 4*t*(1-t)
        return 20+15*t+8*u,123-183*t,4.7+43*u
    # Closed rolled elliptical arch, with an ochre reveal on each edge.
    verts, faces = batches.setdefault(porcelain, ([], []))
    ribs = [[], []]
    n = 40
    for i in range(161):
        t = i/160
        center = Vector(arch(t))
        axis = (Vector(arch(t+.001))-Vector(arch(t-.001))).normalized()
        u = axis.cross(Vector((0,0,1))).normalized()
        v = axis.cross(u)
        phi = .84*math.sin(math.pi*t)-.38
        major = (u*math.cos(phi)+v*math.sin(phi))*(2.85-4*t*(1-t))
        minor = (v*math.cos(phi)-u*math.sin(phi))*(1.78-2*t*(1-t))
        for j in range(n):
            a = math.tau*j/n
            verts.append(center + major*math.cos(a)+minor*math.sin(a))
            if i:
                p,q = i*n+j,i*n+(j+1)%n
                faces.append((p-n,q-n,q,p))
        ribs[0].append(center + major)
        ribs[1].append(center - major)
    faces.extend([tuple(reversed(range(n))),tuple(range(160*n,161*n))])
    for rib in ribs:
        sweep(rib,.095,accent,12)
    for i in range(1,40):
        t = i/40
        sweep([edge(t),arch(t)], .095, cable)
        sweep([edge(t),Vector(edge(t)).lerp(Vector(arch(t)),.06)], .18, metal)
    sweep([edge(i/100) for i in range(101)], .58, accent)
    for t in (0,1):
        x,y,h = arch(t)
        sweep([(x,y,0),(x,y,h)], 2.1, metal)
    for i in range(41):
        x,y,h = edge(i/40)
        # Cross beams and gussets sit below the walkable mesh.
        sweep([(x,y,h-.37),(x-6.6,y,h-.37)], .31, metal)
        sweep([(x,y,h-.48),(x-2.5,y,h-.97)], .18, porcelain)
    sweep([(x-2.5,y,h-.9) for x,y,h in map(edge,[i/180 for i in range(181)])], .46, porcelain)
    finish('gz-haixin-bridge')


if __name__ == '__main__':
    haixin()
    suspension(True)
    suspension(False)
    qingzhou()
    kit.build_sz_bay_bridge_pylon(overlay=True)
