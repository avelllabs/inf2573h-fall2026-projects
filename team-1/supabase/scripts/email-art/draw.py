"""Draws Sprout and the email hero scenes in the app's Paper riso style (grainy fills, a darker side,
an off-register outline), reusing the Paper food illustrations from mobile/assets/theme-art/paper.

    python3 supabase/scripts/email-art/draw.py <out-dir>

Writes hero-*.png (1040x440, shown at 580x245), food-*.png (96x96, shown at 40x40) and sprout-icon.png,
then bundles them into supabase/functions/email-art/assets.ts for the email-art function.
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
FOOD = ROOT / 'mobile/assets/theme-art/paper'
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'email-art')
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(11)

INK = (43, 43, 58)
BODY = (125, 190, 146)
BODY_DARK = (92, 162, 118)
LEAF = (78, 158, 110)
LEAF_DARK = (61, 140, 98)
CHEEK = (238, 150, 140)
BLUE = (86, 124, 190)
RED = (217, 92, 80)
YELLOW = (242, 200, 91)
CREAM = (255, 252, 244)
SS = 4  # supersampling for smooth edges


class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.rgb = np.zeros((h, w, 3))
        self.a = np.zeros((h, w))

    def mask(self, draw):
        im = Image.new('L', (self.w * SS, self.h * SS), 0)
        draw(ImageDraw.Draw(im), SS)
        return np.asarray(im.resize((self.w, self.h), Image.LANCZOS), dtype=float) / 255

    def paint(self, m, color, grain=True, alpha=1.0):
        if grain:
            n = rng.random(m.shape)
            g = np.where(n < 0.86, 0.80 + 0.20 * rng.random(m.shape), 0.35)
        else:
            g = 1.0
        a = np.clip(m * g * alpha, 0, 1)
        c = np.array(color, dtype=float) / 255
        out_a = a + self.a * (1 - a)
        safe = np.where(out_a == 0, 1, out_a)
        self.rgb = (c * a[..., None] + self.rgb * (self.a * (1 - a))[..., None]) / safe[..., None]
        self.a = out_a

    def image(self):
        arr = np.dstack([self.rgb * 255, self.a * 255]).clip(0, 255).astype(np.uint8)
        return Image.fromarray(arr, 'RGBA')


def ell(cx, cy, rx, ry):
    return lambda d, s: d.ellipse([(cx - rx) * s, (cy - ry) * s, (cx + rx) * s, (cy + ry) * s], fill=255)


def poly(points):
    return lambda d, s: d.polygon([(x * s, y * s) for x, y in points], fill=255)


def leaf_points(cx, cy, length, width, angle):
    pts = []
    for i in range(41):
        t = i / 40 * math.pi * 2
        x = math.cos(t) * length / 2
        y = math.sin(t) * width / 2 * (1 - 0.35 * math.cos(t))
        a = math.radians(angle)
        pts.append((cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)))
    return pts


def line(points, width):
    def draw(d, s):
        d.line([(x * s, y * s) for x, y in points], fill=255, width=int(width * s), joint='curve')
        for x, y in (points[0], points[-1]):
            r = width * s / 2
            d.ellipse([x * s - r, y * s - r, x * s + r, y * s + r], fill=255)
    return draw


def arc(cx, cy, rx, ry, a0, a1, width, jitter=0.8):
    pts = []
    for i in range(60):
        t = math.radians(a0 + (a1 - a0) * i / 59)
        pts.append((cx + math.cos(t) * rx + rng.normal(0, jitter), cy + math.sin(t) * ry + rng.normal(0, jitter)))
    return line(pts, width)


def sprout(c: Canvas, x, y, k=1.0, mood='happy'):
    """Sprout centred at (x, y) on its belly, k = scale (1.0 is about 150px tall)."""
    P = lambda px, py: (x + px * k, y + py * k)  # noqa: E731

    # Leaves on a little stem (droop when wilting).
    stem_top = P(0, -88) if mood != 'wilt' else P(10, -78)
    c.paint(c.mask(line([P(0, -46), stem_top], 5 * k)), LEAF_DARK)
    if mood == 'wilt':
        c.paint(c.mask(poly(leaf_points(*P(30, -70), 50 * k, 22 * k, 35))), LEAF)
        c.paint(c.mask(poly(leaf_points(*P(-6, -86), 36 * k, 18 * k, 120))), LEAF_DARK)
    else:
        c.paint(c.mask(poly(leaf_points(*P(24, -100), 52 * k, 24 * k, -28))), LEAF)
        c.paint(c.mask(poly(leaf_points(*P(-20, -96), 40 * k, 20 * k, 205))), LEAF_DARK)
        c.paint(c.mask(line([P(4, -96), P(40, -112)], 2 * k)), CREAM, alpha=0.7)

    # Feet, then the body with a darker left side.
    for fx in (-24, 24):
        c.paint(c.mask(ell(*P(fx, 52), 16 * k, 9 * k)), BODY_DARK)
    body = c.mask(ell(*P(0, 0), 64 * k, 56 * k))
    c.paint(body, BODY)
    shade = body * (1 - c.mask(ell(*P(12, -10), 60 * k, 54 * k)))
    c.paint(shade, BODY_DARK, alpha=0.75)

    # Arms.
    if mood in ('cheer', 'party'):
        for side in (-1, 1):
            c.paint(c.mask(poly(leaf_points(*P(side * 70, -38), 34 * k, 16 * k, -60 * side))), BODY_DARK)
    elif mood == 'wave':
        c.paint(c.mask(poly(leaf_points(*P(72, -36), 34 * k, 16 * k, -60))), BODY_DARK)
        c.paint(c.mask(poly(leaf_points(*P(-62, 18), 28 * k, 14 * k, 200))), BODY_DARK)
        for i, (r, a) in enumerate(((92, -70), (104, -58))):
            c.paint(c.mask(arc(*P(70, -36), r * k * 0.5, r * k * 0.5, a - 25, a + 25, 2.2 * k)), BLUE, grain=False, alpha=0.8)
    else:
        for side in (-1, 1):
            c.paint(c.mask(poly(leaf_points(*P(side * 62, 18), 28 * k, 14 * k, 200 if side < 0 else -20))), BODY_DARK)

    # Face.
    if mood in ('sleepy',):
        for ex in (-20, 20):
            c.paint(c.mask(arc(*P(ex, -6), 8 * k, 5 * k, 10, 170, 3 * k, 0.2)), INK, grain=False)
    elif mood == 'wilt':
        for ex in (-20, 20):
            c.paint(c.mask(ell(*P(ex, -4), 5 * k, 6 * k)), INK, grain=False)
        c.paint(c.mask(arc(*P(-28, -26), 8 * k, 4 * k, 200, 330, 2.5 * k, 0.2)), INK, grain=False)
        c.paint(c.mask(arc(*P(28, -26), 8 * k, 4 * k, 210, 340, 2.5 * k, 0.2)), INK, grain=False)
    else:
        for ex in (-20, 20):
            c.paint(c.mask(ell(*P(ex, -6), 5.5 * k, 7 * k)), INK, grain=False)
            c.paint(c.mask(ell(*P(ex + 2, -9), 1.8 * k, 2.2 * k)), CREAM, grain=False)
    for cx_ in (-38, 38):
        c.paint(c.mask(ell(*P(cx_, 12), 10 * k, 6 * k)), CHEEK, alpha=0.85)
    if mood == 'wilt':
        c.paint(c.mask(arc(*P(0, 22), 9 * k, 5 * k, 200, 340, 3 * k, 0.2)), INK, grain=False)
        c.paint(c.mask(poly([P(52, -30), P(46, -16), P(52, -12), P(58, -16)])), BLUE, alpha=0.8)
    elif mood in ('cheer', 'party'):
        c.paint(c.mask(poly([P(-12, 10), P(12, 10), P(9, 20), P(0, 24), P(-9, 20)])), INK, grain=False)
        c.paint(c.mask(ell(*P(0, 19), 5 * k, 3 * k)), CHEEK, grain=False)
    else:
        c.paint(c.mask(arc(*P(0, 10), 9 * k, 7 * k, 20, 160, 3 * k, 0.2)), INK, grain=False)

    # Off-register outline, like the food art.
    c.paint(c.mask(arc(*P(5, 4), 65 * k, 57 * k, -70, 75, 2.4 * k)), BLUE, grain=False, alpha=0.85)

    # Props.
    if mood == 'sleepy':
        for i, (zx, zy, s) in enumerate(((58, -70, 1.0), (82, -96, 1.3))):
            zs = 10 * s * k
            pts = [P(zx, zy), P(zx + zs / k, zy), P(zx, zy + zs / k), P(zx + zs / k, zy + zs / k)]
            c.paint(c.mask(line(pts, 3 * k)), BLUE, grain=False)
    if mood == 'chef':
        c.paint(c.mask(ell(*P(0, -66), 40 * k, 22 * k)), CREAM, grain=False)
        for hx in (-22, 0, 22):
            c.paint(c.mask(ell(*P(hx, -84), 18 * k, 18 * k)), CREAM, grain=False)
        c.paint(c.mask(arc(*P(2, -80), 42 * k, 34 * k, 175, 365, 2.6 * k)), BLUE, grain=False, alpha=0.9)
        c.paint(c.mask(poly([P(-38, -56), P(38, -56), P(38, -48), P(-38, -48)])), RED, alpha=0.85)
    if mood == 'party':
        c.paint(c.mask(poly([P(-26, -48), P(26, -48), P(0, -112)])), RED)
        c.paint(c.mask(poly([P(-10, -76), P(10, -76), P(6, -86), P(-6, -86)])), YELLOW, grain=False)
        c.paint(c.mask(ell(*P(0, -114), 9 * k, 9 * k)), YELLOW)


def confetti(c: Canvas, n, box, colors=(RED, YELLOW, BLUE, LEAF)):
    x0, y0, x1, y1 = box
    for _ in range(n):
        x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
        col = colors[rng.integers(len(colors))]
        if rng.random() < 0.5:
            r = rng.uniform(4, 7)
            c.paint(c.mask(ell(x, y, r, r)), col)
        else:
            a = rng.uniform(0, 180)
            c.paint(c.mask(poly(leaf_points(x, y, 18, 6, a))), col)


def food(name, size):
    im = Image.open(FOOD / f'{name}.png').convert('RGBA')
    return im.resize((size, size), Image.LANCZOS)


BUTTER = (247, 222, 150)
BLUSH = (245, 196, 186)
SKY = (196, 214, 240)
MINT = (200, 232, 210)


def scene(name, mood, foods, sun=BUTTER, sprout_k=1.3, sx=520, extra=None, after=None):
    """A 1040x440 hero: a grainy sun, Sprout, and Paper food illustrations sitting on one ground line."""
    W, H = 1040, 440
    c = Canvas(W, H)
    c.paint(c.mask(ell(sx, 210, 190, 190)), sun, alpha=0.9)
    c.paint(c.mask(arc(sx + 6, 214, 192, 192, 200, 300, 2.6)), BLUE if sun != SKY else RED, grain=False, alpha=0.6)
    c.paint(c.mask(ell(sx, 362, 300, 16)), (60, 60, 70), alpha=0.10)
    if extra:
        extra(c)
    sprout(c, sx, 282, sprout_k, mood)
    img = c.image()
    for fname, dx, s in foods:  # dx: offset from Sprout; everything sits on the ground at y=365
        f = food(fname, s)
        img.alpha_composite(f, (int(sx + dx - s / 2), int(365 - s * 0.92)))
    if after:
        after(img)
    img.quantize(colors=128, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(OUT / f'hero-{name}.png', optimize=True)


def receipt(c):
    pts = [(700, 120), (800, 104), (836, 350), (736, 366)]
    c.paint(c.mask(poly(pts)), CREAM, grain=False)
    c.paint(c.mask(line([pts[0], pts[1], pts[2], pts[3], pts[0]], 2.4)), BLUE, grain=False, alpha=0.7)
    for i in range(6):
        c.paint(c.mask(line([(720 + i * 4.6, 150 + i * 34), (795 + i * 4.6, 139 + i * 34)], 4)), (180, 180, 190), grain=False)


def heart(c, x, y, r, col=RED):
    c.paint(c.mask(ell(x - r * 0.5, y, r * 0.6, r * 0.6)), col)
    c.paint(c.mask(ell(x + r * 0.5, y, r * 0.6, r * 0.6)), col)
    c.paint(c.mask(poly([(x - r * 1.08, y + r * 0.15), (x + r * 1.08, y + r * 0.15), (x, y + r * 1.25)])), col)


# ---------- Heroes, one per moment ----------
scene('wave', 'wave', [('apple', -230, 160), ('bread', -340, 130), ('carton', 240, 180)], sun=SKY)
scene('hello', 'happy', [('spinach', -230, 170), ('egg', 230, 140), ('orange', 340, 120)], sun=BUTTER)
scene('scan', 'happy', [('bread', -240, 160), ('cheese', -360, 130)], sun=SKY, sx=470, extra=receipt)
scene('rescue', 'happy', [('spinach', -235, 180), ('tub', 230, 150), ('apple', 340, 120)], sun=MINT)
scene('chef', 'chef', [('bowl', 250, 190), ('spinach', -240, 150), ('egg', -350, 110)], sun=BLUSH)
scene('cheer', 'cheer', [('apple', -230, 150), ('banana', 240, 170), ('egg', 350, 110)], sun=BUTTER,
      extra=lambda c: confetti(c, 70, (120, 20, 920, 250)))
scene('party', 'party', [('orange', -230, 140), ('cheese', 240, 160)], sun=BLUSH,
      extra=lambda c: confetti(c, 90, (100, 10, 940, 260)))
scene('peek', 'happy', [('spinach', 150, 230)], sun=MINT, sx=470, sprout_k=1.15)
scene('sleepy', 'sleepy', [('carton', 240, 170), ('jar', -235, 130)], sun=SKY)
scene('wilt', 'wilt', [('bowl', -245, 150), ('bottle', 235, 160)], sun=BLUSH)
scene('bye', 'wave', [], sun=MINT, extra=lambda c: heart(c, 700, 120, 22))

# ---------- Sprout's face for speech bubbles ----------
ic = Canvas(260, 260)
sprout(ic, 130, 150, 0.95, 'happy')
face = ic.image()
face = face.crop(face.getbbox())
side = max(face.size) + 8
square = Image.new('RGBA', (side, side), (0, 0, 0, 0))
square.alpha_composite(face, ((side - face.size[0]) // 2, side - face.size[1] - 4))
square.resize((128, 128), Image.LANCZOS).save(OUT / 'sprout-icon.png', optimize=True)

# ---------- Food icons for item rows ----------
for p in FOOD.glob('*.png'):
    food(p.stem, 96).save(OUT / f'food-{p.stem}.png', optimize=True)
# ---------- Bundle for the email-art edge function ----------
import base64  # noqa: E402

bundle = ROOT / 'supabase/functions/email-art/assets.ts'
lines = ['// Generated by supabase/scripts/email-art/draw.py. Do not edit by hand.', 'export const ASSETS: Record<string, string> = {']
for f in sorted(OUT.glob('*.png')):
    lines.append(f"  '{f.name}': '{base64.b64encode(f.read_bytes()).decode()}',")
lines.append('};')
bundle.write_text('\n'.join(lines) + '\n')
print('done', len(list(OUT.glob('*.png'))), f'{bundle.stat().st_size // 1024} KB bundle')
