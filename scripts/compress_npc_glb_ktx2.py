#!/usr/bin/env python3
"""
Compress >=2048px textures inside character/NPC GLB files into GPU-compressed
KTX2 (KHR_texture_basisu) while preserving full 2048x2048 resolution and
pre-generating mipmaps.

Eliminates 30-42 ms synchronous main-thread texImage2D + generateMipmap stalls
on first NPC appearance without downgrading resolution.

Requires:
  - basisu (Basis Universal >= 2.50, e.g. `brew install basisu`)
  - Pillow (`PIL`) for decoding WebP/JPEG/PNG to lossless PNG for basisu input

Usage:
  python3 scripts/compress_npc_glb_ktx2.py [--min-dim 2048] [--dry-run] <file.glb> ...
"""

from __future__ import annotations

import argparse
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image


def read_glb(path: Path) -> tuple[dict, bytes]:
    raw = path.read_bytes()
    magic, version, total_len = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError(f"{path}: not a glTF 2.0 GLB")
    offset = 12
    json_len, json_type = struct.unpack_from("<I4s", raw, offset)
    if json_type != b"JSON":
        raise ValueError(f"{path}: missing JSON chunk")
    offset += 8
    gltf = json.loads(raw[offset : offset + json_len].decode("utf-8"))
    offset += json_len
    bin_data = b""
    if offset < total_len:
        bin_len, bin_type = struct.unpack_from("<I4s", raw, offset)
        if bin_type != b"BIN\x00":
            raise ValueError(f"{path}: unexpected second chunk {bin_type!r}")
        offset += 8
        bin_data = raw[offset : offset + bin_len]
    return gltf, bin_data


def write_glb(path: Path, gltf: dict, bin_data: bytes) -> None:
    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * json_pad

    bin_pad = (4 - (len(bin_data) % 4)) % 4
    bin_bytes = bin_data + (b"\x00" * bin_pad)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    out = bytearray()
    out += struct.pack("<4sII", b"glTF", 2, total_len)
    out += struct.pack("<I4s", len(json_bytes), b"JSON")
    out += json_bytes
    out += struct.pack("<I4s", len(bin_bytes), b"BIN\x00")
    out += bin_bytes

    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_bytes(out)
    tmp_path.replace(path)


def collect_image_usages(gltf: dict) -> dict[int, set[str]]:
    tex_to_img: dict[int, int] = {}
    for ti, tex in enumerate(gltf.get("textures", [])):
        src = tex.get("source")
        if src is None:
            for ext_val in tex.get("extensions", {}).values():
                if isinstance(ext_val, dict) and "source" in ext_val:
                    src = ext_val["source"]
                    break
        if src is not None:
            tex_to_img[ti] = int(src)

    img_usages: dict[int, set[str]] = {}
    for mat in gltf.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness", {})
        for slot in ("baseColorTexture", "metallicRoughnessTexture"):
            if slot in pbr:
                ti = pbr[slot]["index"]
                if ti in tex_to_img:
                    img_usages.setdefault(tex_to_img[ti], set()).add(slot)
        for slot in ("normalTexture", "occlusionTexture", "emissiveTexture"):
            if slot in mat:
                ti = mat[slot]["index"]
                if ti in tex_to_img:
                    img_usages.setdefault(tex_to_img[ti], set()).add(slot)
    return img_usages


def encode_ktx2(basisu_bin: str, img_bytes: bytes, is_linear: bool, rdo_lambda: float) -> bytes:
    with tempfile.TemporaryDirectory(prefix="glb_ktx2_") as td:
        in_png = Path(td) / "input.png"
        out_ktx2 = Path(td) / "input.ktx2"

        # Decode JPEG/PNG/WebP cleanly into PNG for basisu
        with Image.open(io.BytesIO(img_bytes)) as im:
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
            im.save(in_png, format="PNG")

        cmd = [
            basisu_bin,
            "-ktx2",
            "-uastc",
            "-uastc_level",
            "2",
            "-uastc_rdo_l",
            f"{rdo_lambda:.2f}",
            "-mipmap",
            "-linear" if is_linear else "-srgb",
            "-output_path",
            td,
            str(in_png),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not out_ktx2.exists():
            raise RuntimeError(f"basisu failed ({res.returncode}):\n{res.stdout}\n{res.stderr}")
        return out_ktx2.read_bytes()


def verify_ktx2(data: bytes) -> tuple[int, int, int]:
    if len(data) < 48 or data[:12] != b"\xabKTX 20\xbb\r\n\x1a\n":
        raise ValueError("invalid KTX2 header")
    _, _, w, h, _, _, _, mips, _ = struct.unpack_from("<9I", data, 12)
    return w, h, mips


def compress_glb(path: Path, basisu_bin: str, min_dim: int, dry_run: bool) -> bool:
    gltf, bin_data = read_glb(path)
    images = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    usages = collect_image_usages(gltf)

    to_convert: dict[int, tuple[int, int, bool, float, bytes]] = {}
    for idx, img in enumerate(images):
        mime = img.get("mimeType", "")
        if mime == "image/ktx2":
            continue
        bv_idx = img.get("bufferView")
        if bv_idx is None:
            continue
        bv = bvs[bv_idx]
        off = bv.get("byteOffset", 0)
        length = bv["byteLength"]
        raw_img = bin_data[off : off + length]
        with Image.open(io.BytesIO(raw_img)) as im:
            w, h = im.size
        if max(w, h) < min_dim:
            continue
        slots = usages.get(idx, set())
        is_linear = bool(slots & {"normalTexture", "metallicRoughnessTexture", "occlusionTexture"})
        # Normal/linear maps use tighter RDO (1.0) to preserve tangent-space accuracy;
        # sRGB diffuse maps use 1.5 for crisp visuals + smaller Zstd payload.
        rdo = 1.0 if is_linear else 1.5
        to_convert[idx] = (w, h, is_linear, rdo, raw_img)

    if not to_convert:
        print(f"[SKIP] {path}: no non-KTX2 textures >= {min_dim}px")
        return False

    orig_mb = path.stat().st_size / (1024 * 1024)
    print(f"[WORK] {path} ({orig_mb:.2f} MB) -> {len(to_convert)} texture(s) >= {min_dim}px")

    if dry_run:
        for idx, (w, h, is_linear, rdo, raw_img) in to_convert.items():
            name = images[idx].get("name", f"img_{idx}")
            print(
                f"  dry-run img[{idx}] {name}: {w}x{h} "
                f"{'linear' if is_linear else 'sRGB'} UASTC(rdo={rdo}) "
                f"({len(raw_img)/1024:.1f} KB)"
            )
        return False

    new_ktx2_by_img: dict[int, bytes] = {}
    for idx, (w, h, is_linear, rdo, raw_img) in to_convert.items():
        name = images[idx].get("name", f"img_{idx}")
        ktx2_bytes = encode_ktx2(basisu_bin, raw_img, is_linear, rdo)
        kw, kh, mips = verify_ktx2(ktx2_bytes)
        if kw != w or kh != h:
            raise RuntimeError(f"{path} img[{idx}] dimension mismatch: {w}x{h} vs {kw}x{kh}")
        new_ktx2_by_img[idx] = ktx2_bytes
        print(
            f"  img[{idx}] {name}: {w}x{h} {'linear' if is_linear else 'sRGB'} "
            f"mips={mips} {len(raw_img)/1024:.1f} KB -> {len(ktx2_bytes)/1024:.1f} KB"
        )

    # Map bufferView -> image index (check if any bufferView is shared)
    bv_ref_count: dict[int, int] = {}
    for img in images:
        if "bufferView" in img:
            bv_ref_count[img["bufferView"]] = bv_ref_count.get(img["bufferView"], 0) + 1
    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            bv_ref_count[acc["bufferView"]] = bv_ref_count.get(acc["bufferView"], 0) + 1
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            draco = prim.get("extensions", {}).get("KHR_draco_mesh_compression")
            if draco and "bufferView" in draco:
                bv_ref_count[draco["bufferView"]] = bv_ref_count.get(draco["bufferView"], 0) + 1

    replace_bv: dict[int, bytes] = {}
    append_imgs: list[int] = []
    for idx, ktx2_bytes in new_ktx2_by_img.items():
        bv_idx = images[idx]["bufferView"]
        if bv_ref_count.get(bv_idx, 0) == 1:
            replace_bv[bv_idx] = ktx2_bytes
        else:
            append_imgs.append(idx)

    # Rebuild BIN buffer preserving 4-byte alignment for every bufferView
    new_bin = bytearray()
    for bv_idx, bv in enumerate(bvs):
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin += b"\x00" * pad
        if bv_idx in replace_bv:
            chunk = replace_bv[bv_idx]
        else:
            off = bv.get("byteOffset", 0)
            chunk = bin_data[off : off + bv["byteLength"]]
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(chunk)
        new_bin += chunk

    for idx in append_imgs:
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin += b"\x00" * pad
        chunk = new_ktx2_by_img[idx]
        new_bv_idx = len(bvs)
        bvs.append({"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(chunk)})
        images[idx]["bufferView"] = new_bv_idx
        new_bin += chunk

    gltf["buffers"][0]["byteLength"] = len(new_bin)

    # Update image mimeTypes
    for idx in new_ktx2_by_img:
        images[idx]["mimeType"] = "image/ktx2"

    # Update texture bindings to KHR_texture_basisu
    webp_still_used = False
    for tex in gltf.get("textures", []):
        src = tex.get("source")
        webp_src = tex.get("extensions", {}).get("EXT_texture_webp", {}).get("source")
        effective_src = src if src is not None else webp_src
        if effective_src in new_ktx2_by_img:
            tex.pop("source", None)
            exts = tex.setdefault("extensions", {})
            exts.pop("EXT_texture_webp", None)
            exts["KHR_texture_basisu"] = {"source": effective_src}
        elif webp_src is not None:
            webp_still_used = True

    for key in ("extensionsUsed", "extensionsRequired"):
        arr = gltf.setdefault(key, [])
        if "KHR_texture_basisu" not in arr:
            arr.append("KHR_texture_basisu")
        if not webp_still_used and "EXT_texture_webp" in arr:
            arr.remove("EXT_texture_webp")

    write_glb(path, gltf, bytes(new_bin))
    new_mb = path.stat().st_size / (1024 * 1024)
    print(f"[DONE] {path}: {orig_mb:.2f} MB -> {new_mb:.2f} MB")
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert >=2048px GLB textures to KTX2 (KHR_texture_basisu)")
    parser.add_argument("files", nargs="+", help="GLB file paths to process")
    parser.add_argument("--min-dim", type=int, default=2048, help="Minimum width/height to compress (default: 2048)")
    parser.add_argument("--dry-run", action="store_true", help="Inspect without modifying files")
    args = parser.parse_args()

    basisu_bin = shutil.which("basisu")
    if not basisu_bin:
        print("Error: `basisu` not found in PATH. Install with `brew install basisu`.", file=sys.stderr)
        return 1

    for f in args.files:
        compress_glb(Path(f), basisu_bin, args.min_dim, args.dry_run)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
