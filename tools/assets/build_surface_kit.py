#!/usr/bin/env python3
"""Bake tileable surface maps with Blender's noise. These are shared design
samples for every road, park, woodland, beach and mapped water polygon, not
surveyed photographs of a particular place.

Run: /Applications/Blender.app/Contents/MacOS/Blender --background --python tools/assets/build_surface_kit.py
"""

import math
from pathlib import Path

import bpy
import mathutils

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "client/public/models/world/surfaces"
SIZE = 256


def tile_noise(u, v, z):
    # Two circles make the field repeat on both edges. Blender's noise takes
    # a 3-vector, so each circle is sampled on its own and averaged.
    along = mathutils.noise.noise((math.cos(u * math.tau), math.sin(u * math.tau), math.cos(v * math.tau) + z))
    across = mathutils.noise.noise((math.cos(v * math.tau), math.sin(v * math.tau), math.sin(u * math.tau) + z + 2))
    return (along + across) * 0.5


def sample(kind, u, v):
    coarse = tile_noise(u, v, 0.2)
    fine = tile_noise(u * 4, v * 4, 1.7)
    grit = tile_noise(u * 11, v * 9, 3.1)
    if kind == "asphalt":
        wear = tile_noise(u * 2, v, 5.0)
        speck = 46 if grit > 0.28 else 0
        value = 168 + coarse * 28 + fine * 12 + speck + wear * 10
        return (value, value + 1, value - 3)
    if kind == "concrete":
        joint = (u % 0.25) < 0.018 or (v % 0.25) < 0.018
        value = 226 + coarse * 8 + grit * 6
        value = 168 if joint else value
        return (value, value - 1, value - 4)
    if kind == "grass":
        clump = tile_noise(u * 3, v * 3, 2.2)
        shade = 0.58 + 0.42 * max(0, min(1, clump * 0.5 + 0.5))
        return (92 * shade, 158 * shade, 64 * shade)
    if kind == "forest":
        shade = 0.48 + 0.4 * max(0, min(1, coarse * 0.5 + 0.5))
        return (62 * shade, 96 * shade, 46 * shade)
    if kind == "sand":
        ripple = math.sin((u + coarse * 0.04) * math.tau * 6) * 16
        return (214 + ripple + grit * 10, 186 + ripple * 0.7, 132 + fine * 8)
    if kind == "rock":
        crack = 0.62 if abs(tile_noise(u * 2, v * 2, 4.4)) > 0.34 else 1
        shade = (0.78 + coarse * 0.22) * crack
        return (176 * shade, 166 * shade, 148 * shade)
    crest = math.sin((u * 7 + coarse) * math.tau) * math.sin((v * 3) * math.tau)
    value = 232 + crest * 14 + fine * 5
    return (value - 4, value, value + 3)


def bake(kind):
    image = bpy.data.images.new(kind, SIZE, SIZE, alpha=False)
    pixels = [0.0] * (SIZE * SIZE * 4)
    for y in range(SIZE):
        for x in range(SIZE):
            red, green, blue = sample(kind, x / SIZE, y / SIZE)
            i = (y * SIZE + x) * 4
            pixels[i] = min(1, max(0, red / 255))
            pixels[i + 1] = min(1, max(0, green / 255))
            pixels[i + 2] = min(1, max(0, blue / 255))
            pixels[i + 3] = 1
    image.pixels.foreach_set(pixels)
    path = OUT / f"{kind}.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    print(f"SURFACE {kind} bytes={path.stat().st_size}", flush=True)
    bpy.data.images.remove(image)


for name in ("asphalt", "concrete", "grass", "forest", "sand", "rock", "water"):
    bake(name)
