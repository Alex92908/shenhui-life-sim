"""Create a lightweight, fitted Lingnan commuter rain jacket in metres."""
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'client/public/models/world/wardrobe/raincoat-commuter.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, color, rough=0.42, metallic=0.0, coat=0.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Roughness'].default_value=rough; p.inputs['Metallic'].default_value=metallic
    p.inputs['Coat Weight'].default_value=coat; p.inputs['Coat Roughness'].default_value=0.24
    return m

shell=mat('Matte waterproof shell · PBR', (0.055,0.18,0.23), .57, .0, .10)
lining=mat('Dark sealed lining',(.025,.055,.07),.58)
reflect=mat('Reflective silver tape',(.52,.62,.65),.22,.45,.35)
zipmat=mat('Weather sealed zip hardware',(.19,.24,.25),.28,.65)
hoodmat=mat('Hood inner facing',(.12,.24,.27),.52)

def uv(name, loc, scale, material, seg=32, rings=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=1, location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale; o.data.materials.append(material)
    bpy.ops.object.shade_smooth(); return o

def tube(name, a, b, radius, material, vertices=16):
    a=Vector(a); b=Vector(b); d=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius*.88, radius2=radius, depth=d.length, location=(a+b)*.5)
    o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'; o.rotation_quaternion=Vector((0,0,1)).rotation_difference(d.normalized()); o.data.materials.append(material); bpy.ops.object.shade_smooth(); return o

# Tailored shell, with open lower edge and separate sleeve panels.
def fabric_panel(name, rows, material, folds=0, animated=False):
    vertices, faces = [], []
    segments = 32
    from math import cos, sin, pi
    for height, width, depth, rear in rows:
        for i in range(segments):
            angle = 2*pi*i/segments
            fold = 1 + folds*(sin(7*angle+height*12)*.44 + sin(11*angle-height*8)*.32)
            vertices.append((width*cos(angle)*fold, height, rear + depth*sin(angle)*fold))
    for row in range(len(rows)-1):
        for i in range(segments):
            j, k = row*segments+i, row*segments+(i+1)%segments
            faces.append((j,k,k+segments,j+segments))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(material)
    for polygon in mesh.polygons: polygon.use_smooth = True
    if animated:
        obj.shape_key_add(name='Fabric rest')
        swing = obj.shape_key_add(name='Fabric flex')
        lo, hi = (1.0,.765) if name.startswith('Garment_Hem') else (rows[0][0], rows[-1][0])
        for i, (x,y,z) in enumerate(vertices):
            t = (y-lo)/(hi-lo)
            if name.startswith('Garment_Hem'):
                # Waist stays fixed as the looser hem drapes over thighs.
                swing.data[i].co.z += (t*t) * (.065 + .065*sin(i*2*pi/segments))
                swing.data[i].co.y += (t*t) * .026 * cos(i*2*pi/segments)
            else:
                arc = sin(t*pi)
                swing.data[i].co.z += arc*.020
                swing.data[i].co.x += arc*.010*sin(i*2*pi/segments)
    else:
        solid = obj.modifiers.new('Turned seam thickness', 'SOLIDIFY')
        solid.thickness = .002
    return obj

fabric_panel('Jacket torso', [
    (.98,.249,.166,.014),(1.03,.257,.173,.016),(1.12,.249,.184,.021),
    (1.22,.251,.203,.028),(1.31,.277,.219,.027),(1.39,.287,.209,.023),
    (1.45,.264,.185,.015),(1.49,.205,.147,.002),(1.515,.131,.114,-.003),
],shell, .06)
fabric_panel('Garment_Hem', [(1.0,.255,.155,0),(.95,.269,.166,0),(.88,.278,.174,0),(.81,.284,.182,0),(.765,.290,.185,0)],shell,.15,True)
fabric_panel('Garment_Hem_Tape', [(.795,.285,.185,0),(.774,.291,.189,0)],reflect,.15,True)
for side in (-1,1):
    name = 'Right' if side < 0 else 'Left'
    # Sections have a unit-length Y axis; their fit is driven by shoulder, elbow and wrist.
    fabric_panel(f'Garment_{name}_Upper', [(0,.100,.101,0),(.18,.098,.101,0),(.52,.082,.084,0),(.85,.070,.071,0),(1,.069,.071,0)],shell,.17,True)
    fabric_panel(f'Garment_{name}_Lower', [(0,.070,.071,0),(.22,.068,.069,0),(.58,.058,.060,0),(1,.047,.049,0)],shell,.22,True)
    fabric_panel(f'Garment_{name}_Cuff', [(.90,.049,.051,0),(1,.049,.051,0)],lining)
    uv(f'Garment_{name}_Elbow',(0,0,0),(.068,.067,.069),shell,22,16)
    # Shaped, welted chest pockets on the front plane.
    uv('Chest pocket',(side*.137,1.265,.216),(.079,.069,.009),shell,24,16)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(side*.133,1.313,.232)); o=bpy.context.object; o.name='Pocket flap'; o.dimensions=(.124,.016,.012); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(lining); bevel=o.modifiers.new('Soft sewn edges','BEVEL'); bevel.width=.014; bevel.segments=3; o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    # Side seam tape runs down each flank.
    tube('Sealed seam', (side*.247,1.40,-.018),(side*.236,1.03,-.008),.003,lining,8)

# The tape and storm flap follow the front profile rather than cutting straight through it.
zip_path = [(0,1.011,.181),(0,1.117,.209),(0,1.218,.238),(0,1.315,.252),(0,1.395,.237),(0,1.455,.204),(0,1.49,.154)]
for a,b in zip(zip_path,zip_path[1:]):
    tube('Storm flap', a,b,.012,shell,16)
    tube('Waterproof zip', (a[0],a[1],a[2]+.008),(b[0],b[1],b[2]+.008),.0028,zipmat,10)
uv('Zip pull',(0,1.36,.252),(.008,.018,.005),zipmat,16,12)
for side in (-1,1):
    uv('Lower welt pocket',(side*.155,1.13,.173),(.068,.017,.010),lining,24,16)

# Open face aperture, joined to a shaped rear hood and short rain visor.
from math import sin, cos, pi
def hood_surface(name, sections, material):
    count = 40
    vertices, faces = [], []
    for radius_x, radius_y, z, y in sections:
        for i in range(count):
            angle = 2*pi*i/count
            vertices.append((sin(angle)*radius_x, y+cos(angle)*radius_y, z + .039*cos(angle)))
    for row in range(len(sections)-1):
        for i in range(count):
            a, b = row*count+i, row*count+(i+1)%count
            faces.append((a,b,b+count,a+count))
    mesh=bpy.data.meshes.new(name); mesh.from_pydata(vertices,[],faces); mesh.update()
    obj=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(obj)
    mesh.materials.append(material)
    for face in mesh.polygons: face.use_smooth=True
    solid=obj.modifiers.new('Folded face seam', 'SOLIDIFY'); solid.thickness=.003

hood_surface('Garment_Hood_Shell', [
    (.114,.155,.096,1.654),(.132,.168,.062,1.658),(.147,.169,.005,1.663),
    (.143,.168,-.060,1.663),(.122,.147,-.114,1.653),(.075,.108,-.146,1.649),
    (.002,.002,-.162,1.648),
],shell)
hood_surface('Garment_Hood_Seam', [(.114,.155,.096,1.654),(.116,.157,.089,1.654)], lining)
for side in (-1,1):
    tube('Hood drawcord',(side*.10,1.50,.116),(side*.098,1.37,.151),.0027,zipmat,8)
    uv('Cord toggle',(side*.098,1.377,.154),(.006,.012,.005),zipmat,12,8)

# High-visibility shoulder + back yoke strips, not tourist-like oversized blocks.
for side in (-1,1):
    tube('Shoulder reflective piping',(side*.09,1.48,-.095),(side*.235,1.431,-.082),.006,reflect,10)

# Small seam stitches run on the flaps as shallow, clean parallel piping.
for side in (-1,1):
    tube('Chest welt stitch',(side*.10,1.232,.143),(side*.189,1.232,.123),.002,lining,6)

# These rigid trim meshes share the torso frame and can be batched without
# combining any sleeve, hood, or flexing fabric panel.
batches = {}
for obj in list(bpy.context.scene.objects):
    if obj.type == 'MESH' and not obj.name.startswith('Garment_'):
        batches.setdefault(obj.data.materials[0], []).append(obj)
for material, parts in batches.items():
    if len(parts) < 2:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    bpy.context.object.name = f'Torso {material.name}'

# Tailoring dimensions are in the character's Y-up space.
# Convert the garment to Blender coordinates before the exporter converts it back.
bpy.context.view_layer.update()
to_blender = Matrix.Rotation(1.5707963267948966, 4, 'X')
for obj in bpy.context.scene.objects:
    if obj.parent is None:
        obj.matrix_world = to_blender @ obj.matrix_world
bpy.context.view_layer.update()

OUT.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', export_apply=True,
    export_materials='EXPORT', export_image_format='AUTO', export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6)
