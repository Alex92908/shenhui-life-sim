"""Rebuild the reference's scarlet, glossy long raincoat with articulated cloth."""
from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'client/public/models/world/wardrobe/raincoat-scarlet-long.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, rgb, roughness, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Coat Weight'].default_value = coat
    shader.inputs['Coat Roughness'].default_value = .23
    return mat

red = material('Scarlet lacquered waterproof shell', (.58,.003,.013), .32, .33)
edge = material('Heat sealed scarlet seam', (.43,.005,.016), .38, .25)
lining = material('Crimson hood facing', (.27,.008,.023), .52)
snaps = material('Scarlet enamel snaps', (.54,.014,.031), .27, .33)

def mesh(name, vertices, faces, mat, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    for face in data.polygons:
        face.use_smooth = smooth
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj

def sheet(name, rows, sample, mat, columns=56):
    vertices = [sample(row, i / columns) for row in rows for i in range(columns + 1)]
    stride = columns + 1
    faces = [(j*stride+i, j*stride+i+1, (j+1)*stride+i+1, (j+1)*stride+i)
             for j in range(len(rows)-1) for i in range(columns)]
    return mesh(name, vertices, faces, mat)

def shape(obj, name, move):
    if obj.data.shape_keys is None:
        obj.shape_key_add(name='Fabric rest')
    key = obj.shape_key_add(name=name)
    key.value = 0.0
    for i, vertex in enumerate(obj.data.vertices):
        key.data[i].co = move(*vertex.co)

def stitch(name, points, mat, radius=.0028):
    path = bpy.data.curves.new(name, 'CURVE')
    path.dimensions = '3D'
    path.bevel_depth = radius
    path.bevel_resolution = 2
    line = path.splines.new('POLY')
    line.points.add(len(points)-1)
    for p, xyz in zip(line.points, points):
        p.co = (*xyz, 1)
    node = bpy.data.objects.new(name, path)
    bpy.context.collection.objects.link(node)
    node.data.materials.append(mat)
    return node

# Body and knee-length skirt have a shaped front slit and increasingly deep
# long folds. The waist is the shared registration line between the two pieces.
body_rows = [(1.00,.251,.194),(1.06,.252,.192),(1.12,.252,.196),
             (1.18,.259,.201),(1.24,.272,.211),(1.30,.282,.218),
             (1.35,.285,.220),(1.39,.288,.212),(1.43,.277,.197),
             (1.46,.249,.181),(1.48,.209,.152),(1.51,.144,.121),(1.53,.131,.110),(1.56,.128,.108)]
hem_rows = [(1,.251,.194),(.95,.255,.194),(.90,.263,.198),(.85,.267,.201),
            (.80,.272,.205),(.75,.281,.207),(.70,.285,.210),(.65,.291,.214),
            (.60,.298,.219),(.55,.302,.225),(.50,.306,.231),(.45,.309,.235),
            (.41,.312,.238),(.385,.315,.238)]

def body_point(row, u):
    y, half_width, half_depth = row
    drop = max(0, (1-y)/.615)
    gap = .025 + .13*drop**1.5
    a = gap + (2*pi - 2*gap)*u
    depth = .0045*sin(7*a+4*y) + .0032*sin(13*a-18*y)
    depth += drop*.018*(.74*sin(9*a+.9*y)+.38*sin(17*a+4*y))
    height = y + drop**3*(.012*cos(5*a)+.008*sin(11*a))
    return (sin(a)*(half_width+depth), height, .018+cos(a)*(half_depth+depth))

sheet('Long coat body with front opening', body_rows, body_point, red)
hem = sheet('Garment_Hem_Long', hem_rows, body_point, red)
sweep = lambda y: min(1., max(0., (1-y)/.615))

def swing(x, y, z):
    weight = sweep(y)**1.5
    return x + weight*.034*cos(12*y+z*8), y + weight*.012*sin(x*11), z + weight*.045*sin(x*9+1)

def seated(x, y, z):
    weight = sweep(y)**.85
    front = min(1.,max(0., (z+.09)/.32))
    # Drape up and outward over the legs; raise the back from the wheel.
    return x*(1+.20*weight) + (.079 if x>0 else -.079)*weight*front, y+weight*(.39+.08*front), z+weight*(.035+.22*front)

shape(hem, 'Wind drape', swing)
shape(hem, 'Seated clearance', seated)

# Overlapping placket with a fine bonded seam and matching press studs.
def flap_point(row, u):
    x,y,z = body_point(row, 0)
    return (x-.036+.088*u, y, z+.010+.004*sin(pi*u))

sheet('Folded storm placket', body_rows[1:-1], flap_point, red, 8)
stitch('Placket heat weld', [flap_point(row,.82) for row in body_rows[1:-1]], edge, .0022)
hem_flap = sheet('Garment_Hem_Placket', hem_rows, flap_point, red, 8)
shape(hem_flap, 'Wind drape', swing)
shape(hem_flap, 'Seated clearance', seated)
for y in (1.08,1.19,1.30,1.41):
    d = min(body_rows,key=lambda row:abs(row[0]-y))[2]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, location=(.023,y,d+.031))
    obj=bpy.context.object
    obj.name='Enamel press studs'
    obj.scale=(.006,.006,.0025)
    obj.data.materials.append(snaps)
    for f in obj.data.polygons:
        f.use_smooth=True

# Sleeve panels meet at the elbow, with uneven compression folds above each cuff.
for side in ('Left','Right'):
    for panel in ('Upper','Lower','Cuff'):
        rows = [i/24 for i in range(25)] if panel != 'Cuff' else [.91,.94,.978,1.01]
        if panel == 'Upper':
            rows[:0] = [-.14, -.06]
        def sleeve_point(t,u):
            a = u*2*pi
            if panel == 'Upper':
                radius = (.097+.24*t) if t<0 else .102-.033*t
            else:
                radius = .070-.019*t if panel == 'Lower' else .053
            fold = max(0,sin(pi*t))**.55 if 0<t<1 else 0
            elbow_ridge = 1 - min(1,abs(t-(.79 if panel=='Upper' else .20))*3.8)
            cuff_ridge = max(0,(t-.62)*2.9) if panel=='Lower' else 0
            wrinkles = .40 + .52*elbow_ridge + .51*cuff_ridge
            crumple = fold*wrinkles*(.008*sin(3*a+17*t)+.007*sin(2*a-28*t)+.003*sin(7*a+19*t))
            return ((radius+crumple)*cos(a), t, (radius*.94+crumple)*sin(a))
        sleeve = sheet(f'Garment_{side}_{panel}', rows, sleeve_point, edge if panel=='Cuff' else red, 42)
        if panel!='Cuff':
            shape(sleeve,'Elbow drape',lambda x,y,z:(x*(1+.13*sin(pi*y)),y,z+.026*sin(pi*y)))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12)
    elbow = bpy.context.object
    elbow.name=f'Garment_{side}_Elbow'
    elbow.scale=(.069,.065,.066)
    elbow.data.materials.append(red)
    for f in elbow.data.polygons:
        f.use_smooth=True

# Hood front follows the face aperture, with a short uneven crown, rain lip,
# and a darker turned seam. Coordinates match the game's head pivot.
hood_sections = [
    (.120,.163,.102,1.652),(.126,.173,.078,1.664),(.145,.176,.039,1.671),
    (.150,.178,-.017,1.668),(.142,.171,-.072,1.662),
    (.117,.150,-.117,1.658),(.074,.098,-.149,1.653),(.001,.001,-.167,1.649),
]
def hood_point(row,u):
    w,h,z,y=row
    a=u*2*pi
    wrinkle=.004*sin(a*7+z*31)+.0028*sin(a*12-z*52)
    return ((w+wrinkle)*sin(a)+.004*cos(2*a),y+(h+wrinkle)*cos(a),z+.044*cos(a))
sheet('Garment_Hood_Shell',hood_sections,hood_point,red,56)
sheet('Garment_Hood_Rolled_edge',
      [(.117,.159,.101,1.652),(.120,.163,.102,1.652),(.124,.166,.095,1.654)],hood_point,edge,56)
sheet('Garment_Hood_Facing',
      [(.117,.159,.101,1.652),(.119,.160,.085,1.654),(.129,.161,.054,1.658)],hood_point,lining,56)
for sign in (-1,1):
    stitch('Hood drawstring',[(sign*.102,1.53,.146),(sign*.113,1.43,.179),
                              (sign*.097,1.366,.209),(sign*.060,1.40,.220)],edge,.0029)

# Preserve named movable pieces; batch jacket-only accents by material.
parts_by_material = {}
for obj in list(bpy.context.scene.objects):
    if obj.name.startswith('Garment_'):
        continue
    parts_by_material.setdefault(obj.data.materials[0],[]).append(obj)
for parts in parts_by_material.values():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.convert(target='MESH')
    if len(parts)>1:
        bpy.ops.object.join()

bpy.context.view_layer.update()
axes=Matrix.Rotation(pi/2,4,'X')
for obj in bpy.context.scene.objects:
    if obj.parent is None:
        obj.matrix_world=axes@obj.matrix_world
bpy.context.view_layer.update()
OUT.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',export_apply=True,
                         export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6)
