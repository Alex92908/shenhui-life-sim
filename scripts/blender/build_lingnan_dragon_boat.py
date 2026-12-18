"""Build a detailed Guangdong dragon boat with individually animated paddles."""
from pathlib import Path
import bpy
import bmesh
from math import sin, cos, pi
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'client/public/models/world/activities/lingnan-dragon-boat.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, color, rough=.4, metal=0, coat=0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1); p.inputs['Roughness'].default_value=rough; p.inputs['Metallic'].default_value=metal; p.inputs['Coat Weight'].default_value=coat
    return m

red=mat('Vermilion marine lacquer',(0.42,.025,.035),.27,.12,.55)
cream=mat('Ivory pinstripe',(.89,.76,.47),.34,.12,.24)
gold=mat('Carved dragon gold',(.79,.43,.075),.25,.62,.28)
dark=mat('Black lacquer',(.035,.025,.022),.32,.25,.25)
wood=mat('Oiled ash paddle',(0.25,.095,.035),.48,.03,.12)
blade=mat('Red paddle blade',(.66,.055,.035),.3,.08,.28)
drumred=mat('Festival drum hide',(.58,.04,.055),.4,.02,.1)

def mesh_obj(name, verts, faces, material, smooth=False):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.materials.append(material); me.update()
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob)
    if smooth:
        for p in me.polygons:p.use_smooth=True
    bevel=ob.modifiers.new('Hand-finished edges','BEVEL'); bevel.width=.025; bevel.segments=2
    ob.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return ob

def ellipsoid(name, loc, scale, material, vertices=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=vertices, ring_count=16, radius=1, location=loc); o=bpy.context.object; o.name=name; o.scale=scale; o.data.materials.append(material); bpy.ops.object.shade_smooth(); return o

def beam(name, a, b, radius, material, vertices=12):
    a=Vector(a); b=Vector(b); d=b-a; bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=d.length, location=(a+b)*.5); o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'; o.rotation_quaternion=Vector((0,0,1)).rotation_difference(d.normalized()); o.data.materials.append(material); bpy.ops.object.shade_smooth(); return o

# Build an open hull with an exterior, interior and a rim that joins them.
sections = [
    (-6.75, .12, .27), (-6.1, .47, .39), (-5, .72, .48),
    (-2.5, .94, .52), (0, .99, .54), (2.5, .94, .52),
    (5, .72, .48), (6.1, .47, .39), (6.75, .12, .27),
]
verts, faces = [], []
for z, width, rim in sections:
    rise = .10 if abs(z) > 5 else 0
    verts += [
        (-width, rim, z), (-.68 * width, rise + .04, z), (0, rise - .035, z),
        (.68 * width, rise + .04, z), (width, rim, z),
        (width - .045, rim, z), (.62 * width, rise + .17, z), (0, rise + .13, z),
        (-.62 * width, rise + .17, z), (-width + .045, rim, z),
    ]
ring = 10
for i in range(len(sections) - 1):
    for j in range(ring):
        a, b = i * ring + j, i * ring + (j + 1) % ring
        faces.append((a, b, b + ring, a + ring))
faces.append(tuple(reversed(range(ring))))
faces.append(tuple(range(len(verts) - ring, len(verts))))
hull = mesh_obj('Sculpted cedar hull', verts, faces, red, True)
hull.data.materials.append(wood)
for poly in hull.data.polygons:
    if poly.index < (len(sections) - 1) * ring and 5 <= poly.index % ring <= 8:
        poly.material_index = 1
# A closed shell separates the water outside from the usable interior.
hull_mesh = bmesh.new()
hull_mesh.from_mesh(hull.data)
assert all(edge.is_manifold for edge in hull_mesh.edges)
bmesh.ops.recalc_face_normals(hull_mesh, faces=list(hull_mesh.faces))
hull_mesh.to_mesh(hull.data)
hull_mesh.free()

# Oiled floorboards and bent ribs give the cockpit usable depth.
floor_wood = mat('Teak floorboards', (.35, .145, .055), .48, .05, .10)
deck_base = mat('Sealed dark cedar deck', (.16, .052, .021), .54, .02, .06)
# One continuous opaque deck below the individual slats. The narrow seams
# show dark cedar, and the taper closes at the bow and stern.
deck_sections = [(-6.4, .22), (-5.5, .37), (-4.25, .51), (-2.5, .60),
                 (0, .64), (2.5, .60), (4.25, .51), (5.5, .37), (6.4, .22)]
deck_verts, deck_faces = [], []
for z, width in deck_sections:
    deck_verts.extend([(-width,.18,z), (width,.18,z), (-width,.15,z), (width,.15,z)])
for i in range(len(deck_sections)-1):
    a, b = i * 4, (i + 1) * 4
    deck_faces.extend([(a,b,b+1,a+1), (a+2,a+3,b+3,b+2), (a,a+2,b+2,b), (a+1,b+1,b+3,a+3)])
end = len(deck_verts) - 4
deck_faces.extend([(0,1,3,2), (end,end+2,end+3,end+1)])
mesh_obj('Closed cockpit deck', deck_verts, deck_faces, deck_base)

def plank(name, x, y, z, half_width, half_depth, thickness, material):
    return mesh_obj(name, [
        (xx, yy, zz) for zz in (z-half_depth, z+half_depth)
        for yy in (y-thickness, y) for xx in (x-half_width, x+half_width)
    ], [(0, 2, 3, 1), (4, 5, 7, 6), (0, 4, 6, 2), (1, 3, 7, 5),
        (0, 1, 5, 4), (2, 6, 7, 3)], material)

for z in (-4.4, -3.3, -2.2, -1.1, 0, 1.1, 2.2, 3.3, 4.4):
    half_width = .48 if abs(z) < 3.5 else .40
    for x in (-half_width * .5, half_width * .5):
        plank('Teak floor slat', x, .19, z, half_width * .5 - .009, .54, .045, floor_wood)

# Keep the trim on the curved rim instead of cutting straight across the bow.
for side in (-1, 1):
    for (za, wa, ya), (zb, wb, yb) in zip(sections, sections[1:]):
        beam('Ash gunwale', (side * wa, ya, za), (side * wb, yb, zb), .036, dark, 12)
# Solid plank seats span the open compartment.
for row, z in enumerate((3.4, 1.7, 0, -1.7), 1):
    w = .82 if row == 1 else .91
    y = .49
    plank(f'Bench_{row:02d}', 0, y, z, w, .19, .064, wood)
    for side in (-1, 1):
        beam('Bench knee brace', (side * .55, .20, z), (side * .78, .46, z), .028, dark, 8)
        tube_z = z + .3
        beam('Bent cedar rib', (side * .45, .20, tube_z), (side * .83, .51, tube_z), .036, wood, 10)
    anchor = bpy.data.objects.new(f'Seat_{row:02d}', None)
    bpy.context.collection.objects.link(anchor)
    anchor.location = (0, y, z)
ornaments_before = set(bpy.context.scene.objects)
# Dragon head: long raised neck, expressive jaw, eyes, swept horns, nostrils, mane scales.
beam('Swan-neck carving',(0,.32,4.8),(0,.88,5.35),.20,gold,20)
ellipsoid('Dragon cranium',(0,1.00,5.33),(.43,.34,.55),gold,32)
ellipsoid('Dragon jaw',(0,.80,5.48),(.35,.14,.42),red,28)
for side in (-1,1):
    ellipsoid('Eye socket',(side*.285,1.08,5.36),(.12,.11,.18),dark,20)
    ellipsoid('Amber eye',(side*.34,1.10,5.39),(.045,.055,.075),cream,16)
    beam('Swept horn',(side*.22,1.23,5.34),(side*.43,1.56,5.14),.075,gold,16)
    beam('Whisker',(side*.25,.91,5.55),(side*.55,.78,5.83),.035,cream,10)
    # Mane ridges along both sides.
    for k in range(3): ellipsoid('Mane scale',(side*(.36+.03*k),1.20-.10*k,5.03-.18*k),(.09,.12,.14),red,16)
# Tail rises at stern and gets individual feather carvings.
beam('Upturned tail',(0,.26,-4.85),(0,.83,-5.58),.20,gold,18)
for side in (-1,1):
    beam('Tail feather',(0,.78,-5.42),(side*.26,.92,-5.62),.045,cream,10)
# Hand-lacquered drum at bow-center with hoops and studs.
bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=.37, depth=.40, location=(0,.82,3.50), rotation=(pi/2,0,0)); drum=bpy.context.object; drum.name='Racing drum'; drum.data.materials.append(drumred); bpy.ops.object.shade_smooth()
for y in (.62,1.02):
    bpy.ops.mesh.primitive_torus_add(major_radius=.34, minor_radius=.018, major_segments=32, minor_segments=8, location=(0,y,3.50), rotation=(pi/2,0,0)); bpy.context.object.data.materials.append(gold)
for i in range(12):
    a=2*pi*i/12; ellipsoid('Drum rim stud',(.35*cos(a),.83,3.50+.35*sin(a)),(.025,.025,.025),cream,10)
for obj in bpy.context.scene.objects:
    if obj in ornaments_before:
        continue
    obj.location.z += (1.0 if obj.location.z > 4.5 else -1.0 if obj.location.z < -4.5 else .93)

# Each paddle runs continuously through both hand contacts into the blade.
for row, z in enumerate((3.4, 1.7, 0, -1.7), 1):
    for side, suffix in ((-1, 'L'), (1, 'R')):
        if row == 3 and suffix == 'L':
            continue
        pivot = bpy.data.objects.new(f'Paddle_{suffix}_{row:02d}', None)
        bpy.context.collection.objects.link(pivot)
        pivot.location = (side * .77, .52, z + .34)
        top = Vector((-side * .72, .78, .055))
        blade_end = Vector((side * .73, -.96, -.07))
        shaft_end = top.lerp(blade_end, .88)
        shaft = beam(f'{suffix} oar shaft {row}', top, shaft_end, .030, wood, 12)
        shaft.parent = pivot
        for name, fraction in (('Top_Grip', .08), ('Lower_Grip', .35)):
            anchor = bpy.data.objects.new(name, None)
            bpy.context.collection.objects.link(anchor)
            anchor.parent = pivot
            anchor.location = top.lerp(blade_end, fraction)
        spoon = ellipsoid(f'{suffix} spoon blade {row}', top.lerp(blade_end, .92), (.13, .31, .047), blade, 20)
        spoon.parent = pivot
        spoon.rotation_mode = 'QUATERNION'
        spoon.rotation_quaternion = Vector((0, 1, 0)).rotation_difference((top - blade_end).normalized())

# The authored dimensions use y for height and +z for the bow.
# Convert the entire rig to Blender Z-up before its glTF Y-up export.
bpy.context.view_layer.update()
authoring_to_blender = Matrix.Rotation(pi / 2, 4, 'X')
for obj in bpy.context.scene.objects:
    if obj.parent is None:
        obj.matrix_world = authoring_to_blender @ obj.matrix_world
bpy.context.view_layer.update()

OUT.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', export_apply=True,
    export_materials='EXPORT', export_image_format='AUTO', export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6)
