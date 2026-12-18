"""Generate ultra-crisp 1024x1024 Skyworth-grade GBA architectural PBR facade maps.

Replaces the old muddy ambientCG office/commercial/residential facade textures in
client/public/textures/ambientcg/ so ALL 352,987 Pro-Block buildings across all
11 Greater Bay Area cities render with authentic, crisp, clean modern architecture:
- ZERO muddy dark-green grime
- ZERO random bright yellow daytime polka-dots
- Crisp anodized mullions, recessed shadow reveals, real sky-reflection gradients,
  accurate per-pixel Roughness maps (glossy glass vs matte stone/stucco), and
  Sobel-derived Normal maps for 3D facade depth at 0 FPS cost.
"""

from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / "client/public/textures/ambientcg"
OUT.mkdir(parents=True, exist_ok=True)


def height_to_normal_rgb(h: np.ndarray, strength: float = 3.2) -> np.ndarray:
    # Wrap-around Sobel gradient for seamless tiling
    hx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    hy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h)
    norm = np.sqrt(hx * hx + hy * hy + nz * nz)
    nx = (-hx / norm) * 0.5 + 0.5
    ny = (-hy / norm) * 0.5 + 0.5
    nz = (nz / norm) * 0.5 + 0.5
    return np.clip(np.stack([nx, ny, nz], axis=-1) * 255.0, 0, 255).astype(np.uint8)


def save_pack(name: str, col: np.ndarray, rough: np.ndarray, hmap: np.ndarray, nrm_strength: float = 3.2):
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB").save(OUT / f"{name}_color.jpg", quality=92)
    r_u8 = np.clip(rough * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(r_u8, "L").save(OUT / f"{name}_rough.jpg", quality=90)
    nrm = height_to_normal_rgb(hmap, nrm_strength)
    Image.fromarray(nrm, "RGB").save(OUT / f"{name}_normal.jpg", quality=90)
    print(f"GENERATED ambientcg/{name}_{{color,rough,normal}}.jpg (1024x1024)")


def generate_office(size: int = 1024):
    """Skyworth-grade Shenzhen/HK silver-blue low-E glass curtain wall."""
    rng = np.random.default_rng(2026)
    col = np.zeros((size, size, 3), dtype=np.float32)
    rough = np.full((size, size), 0.12, dtype=np.float32)
    hmap = np.full((size, size), 0.45, dtype=np.float32)

    floors, cols = 8, 12
    fh, cw = size // floors, size // cols

    for r in range(floors):
        y0, y1 = r * fh, (r + 1) * fh
        spandrel_h = int(fh * 0.24)
        for c in range(cols):
            x0, x1 = c * cw, (c + 1) * cw
            # Subtle per-pane glass reflection variation (clean, never loud yellow!)
            var = rng.uniform(-7.0, 7.0)
            blind_drop = rng.uniform(0.18, 0.46) if rng.random() < 0.45 else 0.0

            # Glass pane vertical sky reflection gradient
            gy = np.linspace(0.0, 1.0, fh - spandrel_h, dtype=np.float32)[:, None]
            glass_r = 88.0 + gy * 34.0 + var
            glass_g = 122.0 + gy * 40.0 + var
            glass_b = 152.0 + gy * 44.0 + var

            # Subtle recessed interior venetian blind shadow at top of glass
            if blind_drop > 0.0:
                bh = int((fh - spandrel_h) * blind_drop)
                glass_r[:bh] = glass_r[:bh] * 0.86 + 16.0
                glass_g[:bh] = glass_g[:bh] * 0.86 + 18.0
                glass_b[:bh] = glass_b[:bh] * 0.86 + 20.0

            col[y0 + spandrel_h : y1, x0:x1, 0] = glass_r
            col[y0 + spandrel_h : y1, x0:x1, 1] = glass_g
            col[y0 + spandrel_h : y1, x0:x1, 2] = glass_b
            rough[y0 + spandrel_h : y1, x0:x1] = 0.10
            hmap[y0 + spandrel_h : y1, x0:x1] = 0.40

            # Horizontal floor-slab spandrel panel (architectural slate-silver)
            col[y0 : y0 + spandrel_h, x0:x1] = (64.0 + var * 0.4, 80.0 + var * 0.4, 96.0 + var * 0.4)
            rough[y0 : y0 + spandrel_h, x0:x1] = 0.42
            hmap[y0 : y0 + spandrel_h, x0:x1] = 0.62

            # Crisp drop shadow right under spandrel
            col[y0 + spandrel_h : y0 + spandrel_h + 3, x0:x1] *= 0.68
            hmap[y0 + spandrel_h : y0 + spandrel_h + 3, x0:x1] = 0.22

            # Crisp 3px vertical brushed silver-champagne anodized aluminum mullion
            col[y0:y1, x0 : x0 + 4] = (204.0, 210.0, 218.0)
            rough[y0:y1, x0 : x0 + 4] = 0.34
            hmap[y0:y1, x0 : x0 + 4] = 0.92
            col[y0:y1, x0 + 4 : x0 + 6] *= 0.72

        # Horizontal transom bar
        col[y0 : y0 + 3, :] = (196.0, 203.0, 212.0)
        rough[y0 : y0 + 3, :] = 0.36
        hmap[y0 : y0 + 3, :] = 0.90
        col[y0 + spandrel_h - 2 : y0 + spandrel_h, :] = (188.0, 196.0, 206.0)
        hmap[y0 + spandrel_h - 2 : y0 + spandrel_h, :] = 0.88

    save_pack("office", col, rough, hmap, nrm_strength=3.4)


def generate_commercial(size: int = 1024):
    """Warm champagne travertine / limestone piers + dark panoramic luxury mall glazing."""
    rng = np.random.default_rng(2027)
    col = np.zeros((size, size, 3), dtype=np.float32)
    rough = np.full((size, size), 0.84, dtype=np.float32)
    hmap = np.full((size, size), 0.72, dtype=np.float32)

    floors, cols = 6, 8
    fh, cw = size // floors, size // cols

    # Subtle micro-stone grain
    grain = rng.normal(0.0, 2.8, (size, size, 1)).astype(np.float32)
    col[:, :] = np.array([218.0, 210.0, 196.0], dtype=np.float32) + grain

    for r in range(floors):
        y0, y1 = r * fh, (r + 1) * fh
        band_h = int(fh * 0.28)
        # Subtle stone course horizontal joint
        col[y0 : y0 + 2, :] = (168.0, 160.0, 148.0)
        hmap[y0 : y0 + 2, :] = 0.30
        col[y0 + band_h // 2 : y0 + band_h // 2 + 2, :] = (186.0, 178.0, 166.0)
        hmap[y0 + band_h // 2 : y0 + band_h // 2 + 2, :] = 0.45

        for c in range(cols):
            x0, x1 = c * cw, (c + 1) * cw
            pier_w = int(cw * 0.14)
            var = rng.uniform(-5.0, 5.0)
            # Stone pier tonal variation
            col[y0:y1, x0 : x0 + pier_w] += var * 0.6
            col[y0:y1, x1 - pier_w : x1] += var * 0.6

            # Panoramic dark-tinted retail/office glazing bay
            gx0, gx1 = x0 + pier_w, x1 - pier_w
            gy0, gy1 = y0 + band_h, y1 - 6
            gy = np.linspace(0.0, 1.0, gy1 - gy0, dtype=np.float32)[:, None]
            col[gy0:gy1, gx0:gx1, 0] = 56.0 + gy * 28.0 + var
            col[gy0:gy1, gx0:gx1, 1] = 80.0 + gy * 34.0 + var
            col[gy0:gy1, gx0:gx1, 2] = 100.0 + gy * 38.0 + var
            rough[gy0:gy1, gx0:gx1] = 0.12
            hmap[gy0:gy1, gx0:gx1] = 0.28

            # Shadow reveal under limestone lintel
            col[gy0 : gy0 + 6, gx0:gx1] *= 0.62
            hmap[gy0 : gy0 + 6, gx0:gx1] = 0.14

            # Champagne-bronze window frame & center mullion
            col[gy0:gy1, gx0 : gx0 + 3] = (176.0, 150.0, 110.0)
            col[gy0:gy1, gx1 - 3 : gx1] = (176.0, 150.0, 110.0)
            mid_x = (gx0 + gx1) // 2
            col[gy0:gy1, mid_x - 1 : mid_x + 2] = (176.0, 150.0, 110.0)
            rough[gy0:gy1, mid_x - 1 : mid_x + 2] = 0.30
            hmap[gy0:gy1, mid_x - 1 : mid_x + 2] = 0.65

            # Stone sill
            col[gy1 : gy1 + 5, gx0 - 2 : gx1 + 2] = (232.0, 225.0, 214.0)
            hmap[gy1 : gy1 + 5, gx0 - 2 : gx1 + 2] = 0.88

    save_pack("commercial", col, rough, hmap, nrm_strength=3.6)


def generate_residential(size: int = 1024):
    """Clean modern Shenzhen/GZ/HK high-rise residential: light warm-ivory stone, recessed balconies, glass balustrades, AC louvers."""
    rng = np.random.default_rng(2028)
    col = np.zeros((size, size, 3), dtype=np.float32)
    rough = np.full((size, size), 0.88, dtype=np.float32)
    hmap = np.full((size, size), 0.74, dtype=np.float32)

    floors, cols = 8, 8
    fh, cw = size // floors, size // cols

    grain = rng.normal(0.0, 2.4, (size, size, 1)).astype(np.float32)
    # Clean warm pearl-ivory architectural stone/stucco (NEVER muddy dark-green!)
    col[:, :] = np.array([224.0, 221.0, 214.0], dtype=np.float32) + grain

    for r in range(floors):
        y0, y1 = r * fh, (r + 1) * fh
        slab_h = int(fh * 0.18)
        # Bright projecting floor-slab cornice band + shadow below
        col[y0 : y0 + slab_h, :] = (238.0, 236.0, 230.0)
        hmap[y0 : y0 + slab_h, :] = 0.92
        col[y0 + slab_h : y0 + slab_h + 4, :] *= 0.76
        hmap[y0 + slab_h : y0 + slab_h + 4, :] = 0.55

        for c in range(cols):
            x0, x1 = c * cw, (c + 1) * cw
            var = rng.uniform(-4.5, 4.5)
            pad_x = int(cw * 0.11)
            gx0, gx1 = x0 + pad_x, x1 - pad_x
            gy0, gy1 = y0 + slab_h + 4, y1 - 4

            # Recessed balcony & sliding-door glass bay
            if c % 4 == 3:
                # Neat architectural AC louver grille column every 4th bay
                col[gy0:gy1, gx0:gx1] = (156.0, 162.0, 168.0)
                for ly in range(gy0, gy1, 5):
                    col[ly : ly + 2, gx0:gx1] = (108.0, 114.0, 120.0)
                    hmap[ly : ly + 2, gx0:gx1] = 0.35
                rough[gy0:gy1, gx0:gx1] = 0.52
            else:
                # Upper dark-tinted sliding glass window
                balc_y = gy0 + int((gy1 - gy0) * 0.62)
                gy = np.linspace(0.0, 1.0, balc_y - gy0, dtype=np.float32)[:, None]
                col[gy0:balc_y, gx0:gx1, 0] = 52.0 + gy * 24.0 + var
                col[gy0:balc_y, gx0:gx1, 1] = 74.0 + gy * 28.0 + var
                col[gy0:balc_y, gx0:gx1, 2] = 92.0 + gy * 34.0 + var
                rough[gy0:balc_y, gx0:gx1] = 0.14
                hmap[gy0:balc_y, gx0:gx1] = 0.24

                # Balcony ceiling soffit shadow
                col[gy0 : gy0 + 7, gx0:gx1] *= 0.62

                # Dark anodized window mullions
                mid_x = (gx0 + gx1) // 2
                col[gy0:balc_y, mid_x - 1 : mid_x + 2] = (54.0, 60.0, 66.0)
                col[gy0:balc_y, gx0 : gx0 + 3] = (54.0, 60.0, 66.0)
                col[gy0:balc_y, gx1 - 3 : gx1] = (54.0, 60.0, 66.0)

                # Lower translucent frosted-blue glass balcony balustrade + aluminum handrail
                col[balc_y : balc_y + 3, gx0:gx1] = (188.0, 194.0, 200.0)
                hmap[balc_y : balc_y + 3, gx0:gx1] = 0.88
                col[balc_y + 3 : gy1, gx0:gx1] = (132.0 + var, 152.0 + var, 166.0 + var)
                rough[balc_y + 3 : gy1, gx0:gx1] = 0.22
                hmap[balc_y + 3 : gy1, gx0:gx1] = 0.78

    save_pack("residential", col, rough, hmap, nrm_strength=3.6)


if __name__ == "__main__":
    generate_office(1024)
    generate_commercial(1024)
    generate_residential(1024)
