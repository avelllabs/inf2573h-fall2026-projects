# Tiny pixel-art engine matching FridgePal's 32x32 food sprites.
import math
N = 32
INK = "#2B2B3A"
HL = "#FFF4C7"
R = {  # ramps: (shade, base, light)
 'red':    ("#8B2530", "#D1483D", "#F08A74"),
 'apple':  ("#762E31", "#B62F3D", "#E84C50"),
 'orange': ("#B4581E", "#E8732E", "#F7A75C"),
 'yellow': ("#E6A72C", "#F7D154", "#FFF4C7"),
 'gold':   ("#B4781E", "#E6A72C", "#F7D154"),
 'green':  ("#2F6B3A", "#4B9B4E", "#7FC46A"),
 'leaf':   ("#3A7E3E", "#69B85A", "#A6E07E"),
 'lime':   ("#4B9B4E", "#A6E07E", "#E3F5C4"),
 'brown':  ("#4A3018", "#6B4A23", "#A75C2B"),
 'crust':  ("#A75C2B", "#D9894A", "#F4CF87"),
 'tan':    ("#C98A4A", "#E7A95C", "#F4CF87"),
 'cream':  ("#DDD4B9", "#F9F2D8", "#FFFFFF"),
 'white':  ("#B9C2C9", "#E9EDF0", "#FFFFFF"),
 'purple': ("#4E2C66", "#7B4B9E", "#B98FD1"),
 'pink':   ("#A6463D", "#D9756B", "#F08A74"),
 'salmon': ("#C9603F", "#F08A60", "#FFC1A0"),
 'blue':   ("#3E7FA0", "#6EB1C9", "#D8F2F6"),
 'glass':  ("#8ACFE1", "#D8F2F6", "#FFFFFF"),
 'gray':   ("#6E6E73", "#A1A1A6", "#D9D6CF"),
 'dark':   ("#1D1D26", "#3A3A48", "#5A5A6E"),
 'cola':   ("#2A160C", "#4A2A1A", "#7A4A2A"),
 'amber':  ("#B4781E", "#E6A72C", "#F7D154"),
 'rose':   ("#8B2F4A", "#C94F6D", "#E88AA0"),
 'mint':   ("#3A9E77", "#69C7A3", "#BDE8D4"),
 'peach':  ("#D9756B", "#F7A75C", "#FFD1A0"),
 'skin':   ("#C98A4A", "#E7C08A", "#F7E3C0"),
 'olive':  ("#4A5A22", "#7A8A32", "#A9B85A"),
 'navy':   ("#2A3266", "#4A5BA8", "#8A9BE0"),
 'teal':   ("#2E6E7A", "#3E9AA8", "#8AD3DD"),
}

class Shape:
    def __init__(self, test): self.test = test
    def __contains__(self, p): return self.test(p[0] + .5, p[1] + .5)
    def __or__(self, o): return Shape(lambda x, y: self.test(x, y) or o.test(x, y))
    def __sub__(self, o): return Shape(lambda x, y: self.test(x, y) and not o.test(x, y))
    def __and__(self, o): return Shape(lambda x, y: self.test(x, y) and o.test(x, y))

def ell(cx, cy, rx, ry): return Shape(lambda x, y: ((x-cx)/rx)**2 + ((y-cy)/ry)**2 <= 1)
def circ(cx, cy, r): return ell(cx, cy, r, r)
def rect(x0, y0, x1, y1, r=0):
    def t(x, y):
        if not (x0 <= x <= x1 and y0 <= y <= y1): return False
        if r <= 0: return True
        cx = min(max(x, x0 + r), x1 - r); cy = min(max(y, y0 + r), y1 - r)
        return (x-cx)**2 + (y-cy)**2 <= r*r
    return Shape(t)
def poly(*pts):
    def t(x, y):
        inside = False; n = len(pts)
        for i in range(n):
            x1, y1 = pts[i]; x2, y2 = pts[(i+1) % n]
            if (y1 > y) != (y2 > y) and x < (x2-x1)*(y-y1)/(y2-y1) + x1: inside = not inside
        return inside
    return Shape(t)
def line(x0, y0, x1, y1, w=1.0):
    def t(x, y):
        dx, dy = x1-x0, y1-y0; L = dx*dx+dy*dy or 1
        u = max(0, min(1, ((x-x0)*dx+(y-y0)*dy)/L))
        return (x-x0-u*dx)**2 + (y-y0-u*dy)**2 <= (w/2)**2
    return Shape(t)
def rot(shape, cx, cy, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return Shape(lambda x, y: shape.test(cx + (x-cx)*c + (y-cy)*s, cy - (x-cx)*s + (y-cy)*c))

def mask(shape): return {(x, y) for x in range(N) for y in range(N) if (x, y) in shape}

SCALE = 1.12
def _sc(shape):
    if not isinstance(shape, Shape): return shape
    return Shape(lambda x, y: shape.test(16 + (x - 16) / SCALE, 17 + (y - 17) / SCALE))
def _sp(p): return (round(16 + (p[0] + .5 - 16) * SCALE - .5), round(17 + (p[1] + .5 - 17) * SCALE - .5))

class Sprite:
    def __init__(self): self.px = {}
    def part(self, shape, ramp, outline=True, shade=True, light=True, flat=None):
        m = mask(_sc(shape)) if isinstance(shape, Shape) else {_sp(p) for p in shape}
        if outline:
            for (x, y) in m:
                for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                    q = (x+dx, y+dy)
                    if q not in m and 0 <= q[0] < N and 0 <= q[1] < N: self.px[q] = INK
        sh, base, li = (flat, flat, flat) if flat else R[ramp]
        for (x, y) in m:
            c = base
            if shade and ((x+1, y+1) not in m or (x, y+2) not in m): c = sh
            elif light and ((x-1, y-1) not in m) and ((x-2, y) not in m or (x, y-2) not in m): c = li
            self.px[(x, y)] = c
        return m
    def fill(self, shape, color):
        for p in (mask(_sc(shape)) if isinstance(shape, Shape) else [_sp(q) for q in shape]): self.px[p] = color
    def dots(self, pts, color):
        for p in pts: self.px[_sp(p)] = color
    def svg(self):
        # heavier bottom edge, like the hand-drawn sprites: double the ink under every bottom outline pixel
        for (x, y), c in list(self.px.items()):
            if c == INK and (x, y - 1) in self.px and self.px[(x, y - 1)] != INK and (x, y + 1) not in self.px:
                self.px[(x, y + 1)] = INK
        rows = {}
        for (x, y), c in self.px.items():
            if 0 <= x < N and 0 <= y < N: rows.setdefault(c, set()).add((x, y))
        order = [INK] + [c for c in rows if c != INK]
        out = []
        for c in order:
            if c not in rows: continue
            cells = rows[c]; d = []
            for y in range(N):
                xs = sorted(x for (x, yy) in cells if yy == y); i = 0
                while i < len(xs):
                    j = i
                    while j + 1 < len(xs) and xs[j+1] == xs[j] + 1: j += 1
                    d.append(f"M{xs[i]} {y}h{xs[j]-xs[i]+1}v1h-{xs[j]-xs[i]+1}z"); i = j + 1
            out.append(f'<path fill="{c}" d="{"".join(d)}" />')
        return ('<svg preserveAspectRatio="none" overflow="visible" style="display: block;" width="32" height="32" '
                'viewBox="0 0 32 32" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">' + ''.join(out) + '</svg>')
