"""Bake the felt table, chair, ivory mahjong tile and linen playing card."""
from pathlib import Path
from math import cos, pi, sin
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name, color, roughness):
    item = bpy.data.materials.new(name)
    item.use_nodes = True
    bsdf = item.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    return item

def group(name):
    node = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(node)
    return node

def block(name, xyz, dims, material, parent, roundness):
    # Blender uses Z-up and the standard glTF exporter maps that to Y-up.
    x,y,z = xyz
    w,h,l = dims
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x,-z,y))
    mesh = bpy.context.object
    mesh.name = name
    mesh.dimensions = (w,l,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    mesh.parent = parent
    mesh.data.materials.append(material)
    bevel = mesh.modifiers.new('Rounded edges', 'BEVEL')
    bevel.width, bevel.segments = roundness, 4
    mesh.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')

oak = mat('Smoked walnut veneer',(.063,.030,.018),.37)
felt = mat('Deep jade wool felt',(.026,.165,.107),.91)
vinyl = mat('Saddle leather upholstery',(.16,.076,.037),.63)
ivory = mat('Warm ivory melamine',(.89,.84,.68),.30)
green = mat('Jade tile back',(.029,.22,.144),.29)
paper = mat('Linen card stock',(.91,.91,.87),.72)
back = mat('Indigo card back',(.054,.106,.28),.64)

table = group('Table')
block('Walnut table apron',(0,.676,0),(1.39,.13,1.39),oak,table,.032)
block('Inset playing surface',(0,.75,0),(1.29,.024,1.29),felt,table,.025)
for x in (-.56,.56):
    for z in (-.56,.56):
        block('Tapered table leg',(x,.34,z),(.096,.68,.096),oak,table,.018)
chair = group('Chair')
block('Padded seat',(0,.425,0),(.45,.059,.44),vinyl,chair,.028)
block('Padded chair back',(0,.683,-.196),(.434,.37,.056),vinyl,chair,.026)
for x in (-.18,.18):
    for z in (-.173,.173):
        block('Walnut chair leg',(x,.20,z),(.036,.41,.036),oak,chair,.007)
tile = group('MahjongTile')
block('Engravable ivory face',(0,.007,0),(.038,.015,.054),ivory,tile,.004)
block('Solid jade back',(0,0,0),(.037,.009,.053),green,tile,.003)
card = group('PlayingCard')
block('Linen cut edge',(0,0,0),(.062,.0028,.087),paper,card,.001)
block('Printed reverse',(0,-.0014,0),(.059,.0008,.084),back,card,.00035)
board = group('GridBoard')
wood = mat('Light maple board',(.48,.25,.102),.6)
black = mat('Polished black slate',(.016,.023,.033),.27)
white = mat('Polished shell stone',(.80,.79,.72),.29)
block('Maple board inlay',(0,.78,0),(.63,.032,.68),wood,board,.007)

def turned(name, profile, material):
    parent=group(name)
    segments=32
    vertices=[(r*cos(i*2*pi/segments),r*sin(i*2*pi/segments),z) for z,r in profile for i in range(segments)]
    faces=[(j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i)
           for j in range(len(profile)-1) for i in range(segments)]
    faces.extend([tuple(reversed(range(segments))), tuple(range(len(vertices)-segments,len(vertices)))])
    data=bpy.data.meshes.new(name)
    data.from_pydata(vertices,[],faces)
    obj=bpy.data.objects.new(name+' profile',data)
    bpy.context.collection.objects.link(obj)
    obj.parent=parent
    data.materials.append(material)
    for face in data.polygons: face.use_smooth=True
    return parent

turned('GoStone', [(.0,.012),(.002,.017),(.005,.019),(.009,.019),(.012,.016),(.014,.007)],black)
turned('XiangqiDisc', [(.0,.017),(.002,.021),(.009,.021),(.012,.019),(.013,.015)],white)
profiles = {
 'P':[(.019,.006),(.029,.007),(.032,.013),(.04,.013),(.048,.008),(.049,.002)],
 'R':[(.019,.011),(.037,.011),(.039,.016),(.048,.016),(.049,.014)],
 'N':[(.019,.010),(.034,.010),(.038,.012),(.049,.009),(.051,.006)],
 'B':[(.019,.006),(.037,.008),(.040,.014),(.047,.013),(.059,.004),(.060,.001)],
 'Q':[(.019,.006),(.049,.010),(.053,.016),(.065,.010),(.067,.006)],
 'K':[(.019,.007),(.049,.011),(.053,.015),(.066,.010),(.067,.005)],
}
for letter, profile in profiles.items():
    family = turned('Chess_'+letter, [(0,.015),(.003,.020),(.008,.020),(.014,.015),(.017,.013)]+profile,white)
    if letter == 'K':
        block('King finial',(0,.070,0),(.004,.018,.004),white,family,.001)
        block('King crossbar',(0,.073,0),(.012,.004,.004),white,family,.001)
    if letter == 'N':
        block('Carved knight head',(0,.047,.006),(.016,.018,.021),white,family,.004)
        for x in (-.005,.005):
            block('Knight ear',(x,.060,-.001),(.003,.009,.003),white,family,.001)

out = Path(__file__).resolve().parents[2] / 'client/public/models/world/activities/table-games.glb'
out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_apply=True)
