#!/usr/bin/env python3
"""Build the runtime wood textures in public/tex/ (run once; outputs are committed).

Side grain : Poly Haven "Cherry Veneer" (CC0) 1k diff / nor_gl / rough
             -> wood_side_albedo_{1k,512}.jpg  (luminance contrast x3, gain 0.9, hue kept)
             -> wood_side_nr_{1k,512}.jpg      (R,G = OpenGL normal XY, B = roughness), 4:4:4 JPEG
End grain  : procedural (this script, CC0) growth rings + rays + pores
             -> wood_end_albedo_512.jpg, wood_end_nr_512.jpg, plus _256 for the low tier
Usage: python3 tools/prepare-textures.py <dir with cherry_veneer_*_1k.jpg>
Sources: https://polyhaven.com/a/cherry_veneer (diff/nor_gl/rough 1k JPG)
"""
import sys, os
import numpy as np
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else '.'
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'tex')
os.makedirs(out, exist_ok=True)

def save(img, name, q=86):
    img.save(os.path.join(out, name), quality=q, subsampling=0, optimize=True, progressive=False)
    print(name, os.path.getsize(os.path.join(out, name)))

def lum_stretch(a, k=3.0, gain=0.9):
    l = a @ np.array([0.2126, 0.7152, 0.0722])
    m = l.mean()
    nl = np.clip(m + (l - m) * k, 0, 255) * gain
    return np.clip(a * (nl / np.maximum(l, 1))[..., None], 0, 255)

diff = np.asarray(Image.open(os.path.join(src, 'cherry_veneer_diff_1k.jpg')).convert('RGB')).astype(np.float64)
nor = np.asarray(Image.open(os.path.join(src, 'cherry_veneer_nor_gl_1k.jpg')).convert('RGB')).astype(np.float64)
rough = np.asarray(Image.open(os.path.join(src, 'cherry_veneer_rough_1k.jpg')).convert('L')).astype(np.float64)
alb = Image.fromarray(lum_stretch(diff).astype(np.uint8))
nr = Image.fromarray(np.dstack([nor[..., 0], nor[..., 1], rough]).astype(np.uint8))
for size, tag in ((1024, '1k'), (512, '512')):
    a = alb if size == 1024 else alb.resize((size, size), Image.LANCZOS)
    n = nr if size == 1024 else nr.resize((size, size), Image.LANCZOS)
    save(a, f'wood_side_albedo_{tag}.jpg', 84)
    save(n, f'wood_side_nr_{tag}.jpg', 88)

# ---- procedural end grain (tileable) ----
rng = np.random.default_rng(76)
N = 512
def tile_noise(n, cells, seed):
    r = np.random.default_rng(seed).random((cells, cells))
    x = np.linspace(0, cells, n, endpoint=False)
    i0 = np.floor(x).astype(int); f = x - i0; f = f * f * (3 - 2 * f)
    i1 = (i0 + 1) % cells
    a = r[np.ix_(i0, i0)]; b = r[np.ix_(i0, i1)]; c = r[np.ix_(i1, i0)]; d = r[np.ix_(i1, i1)]
    fy = f[:, None]; fx = f[None, :]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
def fbm(n, seed):
    return sum(tile_noise(n, 4 * 2 ** o, seed + o) / 2 ** o for o in range(4)) / 1.875
y, x = np.mgrid[0:N, 0:N] / N
# rings from a pith far outside the tile; use a periodic distance so the tile wraps
height = np.zeros((N, N))
warp = (fbm(N, 3) - 0.5) * 0.08
ang = 2 * np.pi
# periodic "distance": sum of cosines => concentric-looking bands that tile
# integer frequencies keep it tileable; a periodic bend makes the rings gently curved
d = 12 * x + 7 * y + 0.08 * np.sin(2 * np.pi * (x - 2 * y)) + warp * 3
ring = d % 1.0
late = np.clip((ring - 0.68) / 0.32, 0, 1) ** 1.3           # darker latewood band
height = 1 - late * 0.6 - 0.12 * ring
rays = (np.sin((0.38 * x - 0.62 * y) * ang * 37 + fbm(N, 9) * 6) > 0.97) * 0.25
pores = (rng.random((N, N)) > 0.993) * 0.35
pores = np.asarray(Image.fromarray((pores * 255).astype(np.uint8)).resize((N, N))).astype(float) / 255
height = np.clip(height - pores * 0.6 + rays * 0.3 + (fbm(N, 21) - 0.5) * 0.15, 0, 1)
base = np.array([182, 132, 94], float)    # cherry end grain, a bit darker than the side
darkc = np.array([132, 88, 58], float)
col = darkc + (base - darkc) * height[..., None]
col *= (0.92 + 0.16 * fbm(N, 33))[..., None]
gy, gx = np.gradient(height * 6.0)
hs = np.asarray(Image.fromarray((height * 255).astype(np.uint8)).filter(__import__('PIL.ImageFilter', fromlist=['x']).GaussianBlur(1.2))).astype(float) / 255
gx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) * 2.0
gy = (np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) * 2.0
nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
nrr = np.dstack([(-gx * nz + 1) * 127.5, (gy * nz + 1) * 127.5, (0.78 + 0.12 * (1 - height)) * 255])
ea = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))
en = Image.fromarray(np.clip(nrr, 0, 255).astype(np.uint8))
for size in (512, 256):
    save(ea if size == 512 else ea.resize((size, size), Image.LANCZOS), f'wood_end_albedo_{size}.jpg', 84)
    save(en if size == 512 else en.resize((size, size), Image.LANCZOS), f'wood_end_nr_{size}.jpg', 82)
