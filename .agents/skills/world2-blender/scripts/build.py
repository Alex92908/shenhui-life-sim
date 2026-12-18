"""Run a project Blender recipe and check its freshly exported glTF binary."""
import argparse
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import time

ROOT = Path(__file__).resolve().parents[4]


def inspect_glb(path, required_nodes):
    with path.open("rb") as stream:
        magic, version, length, size, kind = struct.unpack("<4sIII4s", stream.read(20))
        if (magic, version, kind) != (b"glTF", 2, b"JSON") or length != path.stat().st_size or size > length - 20:
            raise ValueError("Invalid GLB header or truncated export")
        doc = json.loads(stream.read(size))
        binary_size, binary_kind = struct.unpack("<I4s", stream.read(8))
        if binary_kind != b"BIN\0" or stream.tell() + binary_size != length:
            raise ValueError("Missing or invalid binary chunk")
    nodes = doc.get("nodes", [])
    missing = set(required_nodes) - {n.get("name") for n in nodes}
    if missing:
        raise ValueError(f"Missing attachment nodes: {sorted(missing)}")
    primitives = [p for mesh in doc.get("meshes", []) for p in mesh["primitives"]]
    if not primitives or not doc.get("materials"):
        raise ValueError("Expected geometry and materials")
    vertices = sum(doc["accessors"][p["attributes"]["POSITION"]]["count"] for p in primitives)
    if not vertices:
        raise ValueError("Empty geometry")
    print(json.dumps(dict(file=str(path), bytes=length, vertices=vertices, primitives=len(primitives),
        materials=[m.get("name") for m in doc["materials"]], animations=len(doc.get("animations", [])),
        draco=sum("KHR_draco_mesh_compression" in p.get("extensions", {}) for p in primitives),
        preserved=sum(n.get("extras", {}).get("preserveFacade") is True for n in nodes)), ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recipe", type=Path, help="Blender Python file relative to project root")
    parser.add_argument("glb", type=Path, help="Expected output relative to project root")
    parser.add_argument("--node", action="append", default=[], help="Required glTF node, repeatable")
    args = parser.parse_args()
    recipe = (ROOT / args.recipe).resolve(strict=True)
    out = (ROOT / args.glb).resolve()
    if not recipe.is_relative_to(ROOT) or recipe.suffix != ".py" or not out.is_relative_to(ROOT) or out.suffix != ".glb":
        parser.error("Use a project .py recipe and .glb output")
    blender = os.environ.get("BLENDER_BIN") or shutil.which("blender") or "/Applications/Blender.app/Contents/MacOS/Blender"
    started = time.time_ns()
    subprocess.run([blender, "--background", "--factory-startup", "--python-exit-code", "1",
                    "--python", str(recipe)], cwd=ROOT, check=True)
    if not out.exists() or out.stat().st_mtime_ns < started:
        raise SystemExit("Recipe did not write the expected GLB")
    inspect_glb(out, args.node)


if __name__ == "__main__":
    main()
