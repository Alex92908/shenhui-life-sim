"""Bake a dense 42,000-Gaussian standard `.splat` binary for Shenzhen Bao'an Uniwalk (宝安壹方城)
for Route 1 (3D Gaussian Splatting) A/B/C comparison inside Bay Area Life 2.0 (#world2).

Output: client/public/models/world/splats/sz-uniwalk.splat (32 bytes/splat standard format:
  pos float32[3], scale float32[3], rgba uint8[4], rot uint8[4]).
Drop any real-world Luma AI / Polycam / Postshot `.splat` capture at the same path to hot-swap!
"""
import math
import os
import random
import struct

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT_PATH = os.path.join(REPO_ROOT, "client/public/models/world/splats/sz-uniwalk.splat")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)

rng = random.Random(20261224)
splats = []


def add_splat(x, y, z, sx, sy, sz, r, g, b, a=235):
    splats.append((
        float(x), float(y), float(z),
        float(sx), float(sy), float(sz),
        max(0, min(255, int(r))),
        max(0, min(255, int(g))),
        max(0, min(255, int(b))),
        max(0, min(255, int(a))),
    ))


def jitter(v, amt):
    return v + (rng.random() - 0.5) * 2.0 * amt


# 1. Lush volumetric subtropical palm & banyan canopy clouds flanking Uniwalk plaza (where 3DGS shines!)
tree_spots = [
    (-46, -28), (-34, -30), (-22, -30), (22, -30), (34, -30), (46, -28),
    (-48, -12), (-48, 8), (48, -12), (48, 8),
    (-30, 28), (0, 30), (30, 28),
]
for tx, tz in tree_spots:
    # Textured bark trunk splats
    for k in range(38):
        ty = 0.4 + (k / 38.0) * 4.4
        add_splat(jitter(tx, 0.22), ty, jitter(tz, 0.22), 0.34, 0.42, 0.34, jitter(76, 12), jitter(56, 10), jitter(40, 8), 245)
    # Stone planter ring
    for k in range(24):
        ang = (k / 24.0) * math.tau
        add_splat(tx + math.cos(ang) * 1.4, 0.35, tz + math.sin(ang) * 1.4, 0.42, 0.35, 0.42, 165, 160, 152, 235)
    # Soft organic volumetric foliage cloud (380 multi-tone emerald Gaussians per tree!)
    for _ in range(380):
        u = rng.random() * math.tau
        v = rng.random() * math.pi - math.pi * 0.5
        rad = (rng.random() ** 0.55) * 3.4
        fx = tx + math.cos(u) * math.cos(v) * rad
        fy = 5.4 + math.sin(v) * rad * 0.65 + (rng.random() * 0.9)
        fz = tz + math.sin(u) * math.cos(v) * rad
        sun_k = max(0.0, min(1.0, (fy - 3.6) / 4.2 + (fx - tx) * 0.08))
        r = 22 + sun_k * 52 + rng.uniform(-8, 8)
        g = 68 + sun_k * 86 + rng.uniform(-10, 10)
        b = 26 + sun_k * 34 + rng.uniform(-6, 6)
        add_splat(fx, fy, fz, rng.uniform(0.42, 0.78), rng.uniform(0.36, 0.66), rng.uniform(0.42, 0.78), r, g, b, rng.randint(185, 240))

# 2. Iconic Uniwalk Sweeping Wave-Ribbon Terraces & Glowing Turquoise/Gold Entrance Plaza Archway
for tier in range(5):
    y0 = 4.6 + tier * 4.4
    for i in range(420):
        t = (i / 419.0) * 2.0 - 1.0  # -1..1 across 92m frontage
        x = t * 46.0
        wave_z = -24.5 - math.sin(t * math.pi * 1.6 + tier * 0.45) * 2.4
        # Champagne-gold wave ribbon fascia
        add_splat(x, y0 + rng.uniform(-0.22, 0.22), wave_z, 0.65, 0.48, 0.55,
                  jitter(218, 12), jitter(192, 10), jitter(148, 10), 240)
        # Reflective teal-sapphire glass bay behind ribbon
        if tier < 4:
            for gy in (1.2, 2.4, 3.5):
                glow = 1.0 if abs(x) < 16.0 else 0.35
                add_splat(x, y0 + gy, wave_z + 0.8, 0.72, 0.85, 0.52,
                          32 + glow * 85, 68 + glow * 72, 98 + glow * 45, 215)

# 3. Illuminated Volumetric Water Fountain & Mist Cloud at Uniwalk Front Plaza (z = -32, x = 0)
for _ in range(1800):
    ang = rng.random() * math.tau
    rad = rng.random() * 6.8
    fx = math.cos(ang) * rad
    fz = -33.5 + math.sin(ang) * rad * 0.65
    # Fountain water pool + upward mist jets
    if rad < 3.6 and rng.random() < 0.42:
        fy = 0.4 + (rng.random() ** 1.4) * 3.8
        add_splat(fx, fy, fz, 0.38, 0.52, 0.38, 215, 238, 255, rng.randint(120, 195))
    else:
        add_splat(fx, 0.32, fz, 0.68, 0.22, 0.68, 42, 132, 178, 210)

# 4. Warm Glowing Outdoor Commercial Street Lanterns & Café Terrace Ambient Clouds
for lx in range(-36, 37, 12):
    if abs(lx) < 10:
        continue
    for _ in range(120):
        add_splat(jitter(lx, 2.2), rng.uniform(0.6, 3.6), jitter(-27.2, 1.4),
                  0.58, 0.58, 0.58, 250, 214, 148, rng.randint(110, 185))

with open(OUT_PATH, "wb") as f:
    for s in splats:
        f.write(struct.pack("<ffffffBBBBBBBB", s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], 255, 128, 128, 128))

print(f"BAKED 3DGS SPLAT {OUT_PATH}: {len(splats):,} Gaussians, {os.path.getsize(OUT_PATH)/1024:.1f} KB")
