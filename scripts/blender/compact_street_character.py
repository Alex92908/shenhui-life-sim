"""Pack the athletic street rig per material without changing its appearance or motion.

Run with Python, or with Blender in background mode to also import the result
and verify the armature and locomotion actions.
"""
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / 'client/public/models/characters'
SOURCE = MODELS / 'athletic_man.glb'
OUTPUT = MODELS / 'athletic-woman-street.glb'

source = SOURCE.read_bytes()
json_length = struct.unpack_from('<I', source, 12)[0]
model = json.loads(source[20:20 + json_length])
binary = memoryview(source)[28 + json_length:]
old_accessors = model['accessors']
old_views = model['bufferViews']
new_binary = bytearray()
views = []
accessors = []
formats = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
components = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def bytes_for(view):
    spec = old_views[view]
    start = spec.get('byteOffset', 0)
    return binary[start:start + spec['byteLength']]


def push_view(data, metadata=None):
    aligned = (-len(new_binary)) % 4
    new_binary.extend(bytes(aligned))
    start = len(new_binary)
    new_binary.extend(data)
    views.append({**(metadata or {}), 'buffer': 0, 'byteOffset': start, 'byteLength': len(data)})
    return len(views) - 1


def push_accessor(spec):
    accessors.append(spec)
    return len(accessors) - 1


copied_views = {}
def copy_view(index):
    if index not in copied_views:
        copied_views[index] = push_view(bytes_for(index), old_views[index])
    return copied_views[index]


copied_accessors = {}
def copy_accessor(index):
    if index not in copied_accessors:
        spec = dict(old_accessors[index])
        if 'bufferView' in spec:
            spec['bufferView'] = copy_view(spec['bufferView'])
        copied_accessors[index] = push_accessor(spec)
    return copied_accessors[index]


def compact_attribute(index, used, remap):
    source_spec = old_accessors[index]
    spec = {k: v for k, v in source_spec.items() if k not in {'bufferView', 'byteOffset', 'sparse', 'min', 'max'}}
    spec['count'] = len(used)
    fmt = struct.Struct('<' + formats[spec['componentType']] * components[spec['type']])
    if 'bufferView' in source_spec:
        view_index = source_spec['bufferView']
        stride = old_views[view_index].get('byteStride', fmt.size)
        start = source_spec.get('byteOffset', 0)
        data = bytes_for(view_index)
        packed = b''.join(data[start + v*stride:start + v*stride + fmt.size] for v in used)
        spec['bufferView'] = push_view(packed, {'target': 34962})
        if 'min' in source_spec:
            axes = tuple(zip(*fmt.iter_unpack(packed)))
            spec['min'] = [min(values) for values in axes]
            spec['max'] = [max(values) for values in axes]

    sparse = source_spec.get('sparse')
    if sparse:
        indices, values = sparse['indices'], sparse['values']
        sparse_fmt = struct.Struct('<' + formats[indices['componentType']])
        sparse_ids = list(sparse_fmt.iter_unpack(bytes_for(indices['bufferView'])[indices.get('byteOffset', 0):]))
        keep = [(remap[v], i) for i, (v,) in enumerate(sparse_ids) if v in remap]
        if keep:
            data = bytes_for(values['bufferView'])[values.get('byteOffset', 0):]
            packed = b''.join(data[i*fmt.size:(i+1)*fmt.size] for _, i in keep)
            spec['sparse'] = {
                'count': len(keep),
                'indices': {'componentType': 5123, 'bufferView': push_view(b''.join(struct.pack('<H', v) for v, _ in keep))},
                'values': {'bufferView': push_view(packed)},
            }
            if 'min' in source_spec:
                axes = tuple(zip(*fmt.iter_unpack(packed)))
                spec['min'] = [min(0, min(values)) for values in axes]
                spec['max'] = [max(0, max(values)) for values in axes]
    return push_accessor(spec)


for mesh in model['meshes']:
    for primitive in mesh['primitives']:
        indices = old_accessors[primitive['indices']]
        fmt = '<' + formats[indices['componentType']]
        bitstream = bytes_for(indices['bufferView'])[indices.get('byteOffset', 0):]
        triangles = [v for (v,) in struct.iter_unpack(fmt, bitstream)]
        used = sorted(set(triangles))
        remap = {vertex: i for i, vertex in enumerate(used)}
        primitive['indices'] = push_accessor({
            'bufferView': push_view(struct.pack(f'<{len(triangles)}H', *(remap[v] for v in triangles)), {'target': 34963}),
            'componentType': 5123, 'type': 'SCALAR', 'count': len(triangles),
        })
        for group in [primitive['attributes'], *primitive.get('targets', [])]:
            for key, index in group.items():
                group[key] = compact_attribute(index, used, remap)
        print(f"{model['materials'][primitive['material']]['name']}: {len(used)} vertices")

for skin in model['skins']:
    skin['inverseBindMatrices'] = copy_accessor(skin['inverseBindMatrices'])
for animation in model['animations']:
    for sampler in animation['samplers']:
        for key in ('input', 'output'):
            sampler[key] = copy_accessor(sampler[key])
for image in model['images']:
    image['bufferView'] = copy_view(image['bufferView'])

model['accessors'] = accessors
model['bufferViews'] = views
new_binary.extend(bytes((-len(new_binary)) % 4))
model['buffers'] = [{'byteLength': len(new_binary)}]
manifest = json.dumps(model, separators=(',', ':')).encode()
manifest += b' ' * ((-len(manifest)) % 4)
OUTPUT.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(manifest) + len(new_binary)) +
                   struct.pack('<I4s', len(manifest), b'JSON') + manifest +
                   struct.pack('<I4s', len(new_binary), b'BIN\0') + new_binary)

try:
    import bpy
except ImportError:
    pass
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(OUTPUT))
    assert any(obj.type == 'ARMATURE' for obj in bpy.context.scene.objects)
    assert {'Idle', 'Walk', 'Run'} <= {action.name for action in bpy.data.actions}
