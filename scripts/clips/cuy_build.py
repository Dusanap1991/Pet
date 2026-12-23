#!/usr/bin/env python3
"""
El cuy realista: convierte 11 fotos (media/cuy/*.jpg, fondo verde) en los mismos videos que usa
el perro, para que la app lo mueva con el mismo motor.

    python3 scripts/clips/cuy_build.py [clip…]        # → assets/cuy/*.webm, siluetas y manifiesto
    PET_DIR=assets/cuy python3 scripts/clips/transitions.py
    PET_DIR=assets/cuy python3 scripts/clips/flows.py
    CUY_COLOR=negro python3 scripts/clips/cuy_build.py  # otro pelaje (cuy_colores.py): solo los videos

Entre dos poses, cada parte del cuerpo viaja por una malla (RAFT + ajuste de silueta, ver
flows.py). Encima van los gestos: respirar, mover la nariz, pestañear, asentir… Caminar y
correr salen de una sola foto: cada pata es una capa que se mueve a la velocidad del suelo.
"""
import json
import os
import sys
from functools import lru_cache
from multiprocessing import Pool

os.environ.setdefault('OMP_NUM_THREADS', '1')
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cuy_colores
import cuy_fotos
import process

ROOT = cuy_fotos.ROOT
# Otro pelaje (ver cuy_colores.py): solo cambian los videos, que quedan en su propia carpeta.
COLOR = os.environ.get('CUY_COLOR', '')
OUT = os.path.join(ROOT, 'assets', 'cuy', COLOR)
CACHE = os.environ.get('CUY_CACHE', '/tmp/cuy-cache')
W, H = 1344, 912           # lienzo de trabajo
CX, GROUND = 668, 812      # punto de apoyo
K = 0.578                  # del lienzo de trabajo al video
FPS = 24
LOW = (448, 304)
# Colgando, la foto lo muestra más lejos: así la cara mide casi lo mismo que de frente.
ZOOM = {'colgando': 1.22}

# Cada foto: cuánto moverla para que calce con las demás (el suelo se alinea solo).
SHIFT = {'01-perfil': 0, '02-frente': -4, '03-tres-cuartos': 16, '04-casi-frente': 14, '05-echado': 14, '06-dormido': 14,
         '07-comer': 26, '08-chillar': 30, '09-parado': -100, '10-paso-a': -8, '12-colgando': -4}
NAMES = {'perfil': '01-perfil', 'frente': '02-frente', 'tres': '03-tres-cuartos', 'casi': '04-casi-frente', 'echado': '05-echado', 'dormido': '06-dormido',
         'comer': '07-comer', 'chillar': '08-chillar', 'parado': '09-parado', 'paso': '10-paso-a', 'colgando': '12-colgando'}
# Rasgos, en px de la foto a 2000 de ancho: ojos, nariz, y el eje del cuello.
MARKS = {
    'perfil': dict(eyes=[(1447, 435)], nose=(1640, 575), neck=(1180, 600), ear=(1270, 370), mouth=(1575, 668)),
    'frente': dict(eyes=[(888, 430), (1112, 430)], nose=(1000, 597), neck=(1000, 760), mouth=(1000, 690)),
    'casi': dict(eyes=[(1098, 435), (1318, 435)], nose=(1220, 600), neck=(1180, 760), mouth=(1215, 692)),
    'tres': dict(eyes=[(1288, 437)], nose=(1465, 590), neck=(1180, 640), mouth=(1420, 684)),
    'echado': dict(eyes=[(1500, 530)], nose=(1690, 680), neck=(1230, 680), mouth=(1620, 765)),
    'dormido': dict(eyes=[(1525, 672)], nose=(1690, 845), neck=(1230, 700), mouth=(1610, 912)),
    'comer': dict(eyes=[(1535, 697)], nose=(1675, 885), neck=(1240, 640), mouth=(1590, 935)),
    'chillar': dict(eyes=[(1450, 368)], nose=(1662, 420), neck=(1190, 560), mouth=(1612, 552)),
    'parado': dict(eyes=[(1288, 250)], nose=(1468, 322), neck=(1080, 420), mouth=(1420, 412)),
    'paso': dict(eyes=[(1550, 458)], nose=(1722, 592), neck=(1280, 600), mouth=(1650, 678)),
    'colgando': dict(eyes=[(921, 257), (1077, 257)], nose=(1000, 372), neck=(1000, 520), mouth=(1000, 437)),
}
# Las patas en el lienzo de trabajo (cerca/lejos, adelante/atrás). "tapada": existe pero no se ve.
PAWS = {
    'perfil': dict(nf=(845, 790), ff=(935, 770), nh=(435, 780)),
    'echado': dict(nf=(945, 790), ff=(1070, 755), nh=(355, 780)),
    'dormido': dict(nf=(940, 795), nh=(355, 780), ff_tapada=(1040, 765)),
    'comer': dict(nf=(855, 790), nh=(375, 780), ff_tapada=(930, 765)),
    'chillar': dict(nf=(865, 795), ff=(980, 765), nh=(390, 780)),
    'paso': dict(nf=(960, 770), ff=(800, 775), nh=(235, 790)),
    'tres': dict(nf=(795, 790), ff=(955, 770), nh=(425, 760)),
    'parado': dict(nf=(742, 638), ff=(797, 617), nh=(470, 785)),
}
# De casi de frente a frente, el cuerpo se esconde detrás de la cabeza: hacen falta más puntos (con "x_").
# Cada fila: el mismo punto en 'casi' y en 'frente'.
ROUND = np.float32([
    [730, 795, 565, 795], [930, 780, 780, 795], [430, 750, 430, 740], [650, 400, 505, 395], [985, 385, 843, 385], [755, 440, 593, 435], [900, 438, 742, 435], [833, 545, 668, 545], [833, 610, 668, 612],
    [825, 293, 668, 290], [700, 330, 550, 325], [935, 330, 790, 325], [833, 700, 668, 700], [833, 755, 668, 755],
    # Anca y lomo: el contorno del cuerpo.
    [660, 365, 508, 402], [580, 356, 478, 425], [500, 375, 452, 455], [420, 440, 425, 500], [365, 510, 410, 550], [340, 590, 401, 610], [343, 660, 403, 660], [360, 720, 415, 705],
    # Franjas: naranja del lomo, blanca, y el comienzo de la cabeza.
    [400, 560, 412, 590], [500, 540, 444, 570], [505, 660, 462, 680], [590, 560, 474, 570], [625, 660, 500, 660], [650, 480, 492, 480], [540, 690, 480, 710],
    # Del otro lado la mejilla es el borde; el resto del cuerpo queda detrás.
    [990, 500, 838, 480], [999, 590, 853, 580], [985, 670, 835, 670], [955, 720, 815, 720],
])
# Línea de la panza entre la pata trasera y la delantera (x0, x1, alturas): más abajo solo hay sombra.
BELLY = {'perfil': (489, 735, 771, 771, 773, 779, 784), 'chillar': (437, 700, 763, 763, 766, 772, 775), 'echado': (406, 850, 782, 782, 782, 786, 792), 'dormido': (406, 850, 784, 784, 784, 788, 794),
         'comer': (432, 760, 763, 763, 766, 774, 786), 'tres': (476, 680, 761, 761, 762, 766, 772), 'parado': (519, 560, 764, 764)}
Y, X = np.mgrid[0:H, 0:W].astype(np.float32)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ease(t):
    return float(sm(0, 1, t))


@lru_cache(None)
def cut(name):
    """El recorte de una foto, en caché (premultiplicado, a 1344 px de ancho)."""
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name + '.npy')
    if not os.path.exists(path):
        a = cuy_fotos.cutout(name)
        np.save(path, np.dstack([a[..., :3] * a[..., 3:], a[..., 3]]).astype(np.float32))
    return np.load(path)


@lru_cache(None)
def offset(pose):
    a = cut(NAMES[pose])[..., 3]
    foot = np.nonzero((a > 0.5).any(axis=1))[0].max()
    return SHIFT[NAMES[pose]], GROUND - foot


@lru_cache(None)
def photo(pose):
    return colored(pose, COLOR) if COLOR else original(pose)


def colored(pose, color, im=None):
    return cuy_colores.tint(original(pose) if im is None else im, color, mark(pose, 'eyes'), mark(pose, 'nose'), mark(pose, 'mouth'), X, Y, GROUND)


def placed(pose):
    dx, dy = offset(pose)
    return cv2.warpAffine(cut(NAMES[pose]), np.float32([[1, 0, dx], [0, 1, dy]]), (W, H))


def in_photo(pose):
    """La foto en sus propias coordenadas (sin mover), con el pelaje que toca."""
    if not COLOR:
        return cut(NAMES[pose])
    dx, dy = offset(pose)
    return cv2.warpAffine(colored(pose, COLOR, placed(pose)), np.float32([[1, 0, -dx], [0, 1, -dy]]), (W, H))[:756]


def original(pose):
    im = placed(pose)
    if pose in BELLY:
        x0, x1, *ys = BELLY[pose]
        line = np.interp(X[0], np.linspace(x0, x1, len(ys)), ys) + 34 * (sm(14, 0, X[0] - x0) + sm(55, 0, x1 - X[0]))
        im = im * (1 - sm(-2.5, 2.5, Y - line) * ((X > x0 - 8) & (X < x1)))[..., None]
    return unshade(im) if pose in ('frente', 'casi') else im


def unshade(im):
    """Quita los restos de sombra negra que quedan bajo la panza y entre los dedos."""
    a = im[..., 3]
    light = cv2.GaussianBlur(im[..., :3].max(2), (0, 0), 1.5) / np.maximum(cv2.GaussianBlur(a, (0, 0), 1.5), 0.05)
    band = sm(748, 764, Y)
    b = a * (1 - band * sm(0.27, 0.15, light))
    b = b * (1 - band) + np.minimum(b, sm(0.35, 0.75, cv2.GaussianBlur(cv2.medianBlur(b, 5), (0, 0), 1.6))) * band
    n, lab, stats, _ = cv2.connectedComponentsWithStats((b > 0.3).astype(np.uint8))
    for k in range(1, n):
        if stats[k, 4] < 900 and stats[k, 1] > 740:
            b[cv2.dilate((lab == k).astype(np.uint8), np.ones((5, 5))) > 0] = 0
    return im * (b / np.maximum(a, 1e-3))[..., None]


def points(pose):
    """Los puntos que tienen que calzar entre dos fotos: patas, ojos y nariz."""
    out = dict(PAWS.get(pose, {}))
    eyes = mark(pose, 'eyes')
    if pose not in ('casi', 'frente', 'colgando'):
        out['eye'] = eyes[0]
        out['nose'] = mark(pose, 'nose')
    return out


def mark(pose, key):
    dx, dy = offset(pose)
    v = MARKS[pose][key]
    f = lambda p: (p[0] * 0.672 + dx, p[1] * 0.672 + dy)
    return [f(p) for p in v] if isinstance(v, list) else f(v)


# ---------- gestos: cada uno devuelve de dónde sale cada punto ----------
def sample(im, qx, qy):
    return cv2.remap(im, qx.astype(np.float32), qy.astype(np.float32), cv2.INTER_CUBIC, borderValue=0).clip(0, 1)


class Act:
    """Junta varios gestos y los aplica de una vez (una sola interpolación: no se pierde detalle)."""

    def __init__(self, pose):
        self.pose, self.x, self.y = pose, X.copy(), Y.copy()

    def breathe(self, k, amp=5.0, center=None, radius=250):
        cx, cy = center or (CX - 110, GROUND - 215)
        dx, dy = (self.x - cx) / radius, (self.y - cy) / (radius * 0.75)
        g = np.exp(-(dx ** 2 + dy ** 2)) * k * amp * sm(GROUND - 20, GROUND - 150, self.y)
        self.x = self.x - dx * g * 0.8
        self.y = self.y - dy * g * 1.5 + g * 0.35
        return self

    def nose(self, k, amp=3.2):
        nx, ny = mark(self.pose, 'nose')
        g = np.exp(-(((self.x - nx) / 40) ** 2 + ((self.y - ny) / 34) ** 2))
        self.y = self.y + g * k * amp
        return self

    def nod(self, deg, dx=0.0, dy=0.0, reach=170):
        """Mueve la cabeza sobre el cuello."""
        if not deg and not dx and not dy:
            return self
        px, py = mark(self.pose, 'neck')
        w = sm(-reach * 0.45, reach, self.x - px) * sm(GROUND - 40, GROUND - 150, self.y)
        a = np.radians(deg) * w
        ux, uy = self.x - px - dx * w, self.y - py - dy * w
        self.x = px + ux * np.cos(a) + uy * np.sin(a)
        self.y = py - ux * np.sin(a) + uy * np.cos(a)
        return self

    def tilt(self, deg, dx=0.0, dy=0.0):
        """De frente: ladea la cabeza."""
        px, py = mark(self.pose, 'neck')
        w = sm(60, -130, self.y - py)
        a = np.radians(deg) * w
        ux, uy = self.x - px - dx * w, self.y - py - dy * w
        self.x = px + ux * np.cos(a) + uy * np.sin(a)
        self.y = py - ux * np.sin(a) + uy * np.cos(a)
        return self

    def close(self, at, c, rx, ry, slope=0.0):
        """Cierra un ojo (o la boca): lo de arriba y lo de abajo se juntan en una línea."""
        if c <= 0.01:
            return self
        dx, d = self.x - at[0], self.y - at[1] - slope * (self.x - at[0])
        side = sm(2.1, 1.0, np.abs(dx) / rx)
        r = ry * 2.3
        n = np.clip(np.abs(d) / r, 1e-4, 1)
        far = r * n ** (1 - 0.8 * c * side)
        self.y = np.where(np.abs(d) < r, self.y - d + np.sign(d) * far, self.y)
        return self

    def blink(self, c):
        one = len(mark(self.pose, 'eyes')) == 1
        for ex, ey in mark(self.pose, 'eyes'):
            self.close((ex, ey + 5), c * (0.93 if one else 0.8), 22 if one else 16, 21)
        return self

    def on(self, im):
        return sample(im, self.x, self.y)


def rigid(im, deg=0.0, dx=0.0, dy=0.0, sx=1.0, sy=1.0, pivot=None):
    px, py = pivot or (CX, GROUND)
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    m = np.float32([[c * sx, s * sy, px + dx - px * c * sx - py * s * sy], [-s * sx, c * sy, py + dy + px * s * sx - py * c * sy]])
    return cv2.warpAffine(im, m, (W, H), flags=cv2.INTER_CUBIC, borderValue=0).clip(0, 1)


def over(top, under):
    return top + under * (1 - top[..., 3:])


# ---------- de una pose a otra ----------
_mover = None


def pin(f, pairs):
    """Obliga a la malla a llevar cada punto a su lugar."""
    k = LOW[0] / W
    x, y = np.meshgrid(np.arange(LOW[0]), np.arange(LOW[1]))
    for _ in range(3):
        for (ax, ay), (bx, by), size in pairs:
            now = f[:, min(LOW[1] - 1, round(ay * k)), min(LOW[0] - 1, round(ax * k))]
            miss = np.float32([(bx - ax) * k, (by - ay) * k]) - now
            f = f + miss[:, None, None] * np.exp(-(((x - ax * k) / (size * k)) ** 2 + ((y - ay * k) / (size * k * 0.8)) ** 2))[None]
    return f


def matches(pa, pb):
    pairs = []
    for k, v in pa.items():
        to = pb.get(k) or pb.get(k + '_tapada')
        if to and not k.endswith('_tapada'):
            pairs.append((v, to, min(85, 55 + np.hypot(to[0] - v[0], to[1] - v[1]) * 0.35) if k in ('nf', 'ff', 'nh', 'fh') else 30))
    return pairs


# De frente se ve también el otro costado: al girar se esconde detrás de la mejilla.
FAR_SIDE = np.float32([[1001, 480, 895, 480], [1004, 590, 930, 600], [1002, 590, 885, 590], [985, 690, 915, 690], [975, 735, 905, 740]])


def warp(pts, hidden):
    """Una deformación suave que lleva cada punto a su par (y la inversa)."""
    from scipy.interpolate import RBFInterpolator
    k = LOW[0] / W
    x, y = np.meshgrid(np.arange(LOW[0]), np.arange(LOW[1]))
    at = np.stack([x.ravel(), y.ravel()], 1).astype(np.float64)
    one = lambda p, q: RBFInterpolator(p * k, (q - p) * k, kernel='thin_plate_spline', smoothing=1.0)(at).T.reshape(2, LOW[1], LOW[0])
    return np.stack([one(pts[:, :2], pts[:, 2:]), one(np.vstack([pts, hidden])[:, 2:], np.vstack([pts, hidden])[:, :2])]).astype(np.float32)


def mesh(a, b, key, pa=None, pb=None):
    path = os.path.join(CACHE, f'malla-{key}.npy')
    if os.path.exists(path):
        return np.load(path)
    if key == 'casi-frente':
        out = warp(ROUND, FAR_SIDE)
        np.save(path, out)
        return out
    global _mover
    import torch
    import flows as F
    torch.set_num_threads(1)
    F.W, F.H, F.SMALL, F.GRID, F.FIT = LOW[0], LOW[1], LOW, (56, 38), (224, 152)
    _mover = _mover or F.Mover()
    low = lambda im: cv2.resize(cv2.GaussianBlur(im, (0, 0), 1.2), LOW, interpolation=cv2.INTER_AREA) * 255
    a, b = a.astype(np.float32), b.astype(np.float32)
    la, lb = low(a), low(b)
    f, g = _mover.between(la, lb)
    f = F.fit([(la, lb)], [f.transpose(2, 0, 1)])[0]
    g = F.fit([(lb, la)], [g.transpose(2, 0, 1)])[0]
    if pa and pb:
        full = lambda m: cv2.resize(m.transpose(1, 2, 0), LOW, interpolation=cv2.INTER_CUBIC).transpose(2, 0, 1)
        f, g = pin(full(f), matches(pa, pb)), pin(full(g), matches(pb, pa))
    out = np.stack([f, g]).astype(np.float32)
    np.save(path, out)
    return out


def tween(a, b, t, key, pa=None, pb=None, mix=(0.25, 0.75)):
    """`t` de 0 (pose a) a 1 (pose b): cada parte del cuerpo hace el camino."""
    if t <= 0.001:
        return a
    if t >= 0.999:
        return b
    f, g = mesh(a, b, key, pa, pb)
    half = (W // 2, H // 2)
    x, y = np.meshgrid(np.arange(half[0], dtype=np.float32), np.arange(half[1], dtype=np.float32))

    def go(im, flow, k):
        fl = cv2.resize(flow.transpose(1, 2, 0), half, interpolation=cv2.INTER_CUBIC) * (half[0] / LOW[0])
        qx, qy = x.copy(), y.copy()
        for _ in range(9):
            fx = cv2.remap(fl[..., 0], qx, qy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            fy = cv2.remap(fl[..., 1], qx, qy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            qx, qy = qx * 0.4 + (x - k * fx) * 0.6, qy * 0.4 + (y - k * fy) * 0.6
        up = lambda q: cv2.resize(q * 2 + 0.5, (W, H), interpolation=cv2.INTER_LINEAR)
        return sample(im, up(qx), up(qy))
    w = float(sm(*mix, t))
    if key == 'casi-frente' and 0 < w < 1:
        # Lo que una foto ya no muestra lo pone la otra: nada queda translúcido.
        p, q = go(a, f, t), go(b, g, 1 - t)
        c = (p * (1 - w) + q * w) / np.maximum(p[..., 3:] * (1 - w) + q[..., 3:] * w, 1e-3)
        al = np.maximum(p[..., 3:] * sm(0.05, 0.35, 1 - w), q[..., 3:] * sm(0.05, 0.35, w))
        return np.dstack([(c[..., :3] * al).clip(0, 1), al])
    m = (go(a, f, t) if w < 1 else 0) * (1 - w) + (go(b, g, 1 - t) if w > 0 else 0) * w
    al = np.clip((m[..., 3:] - 0.5) * (1 + 9 * min(w, 1 - w)) + 0.5, 0, 1)
    return np.dstack([m[..., :3] / np.maximum(m[..., 3:], 0.01) * al, al])


def go(p, q, t):
    # Al echarse cambia temprano a la segunda foto: a medio camino ya es una sola (ahí se queda "sentado").
    return tween(photo(p), photo(q), t, f'{p}-{q}', points(p), points(q), (0.12, 0.42) if q == 'echado' else (0.25, 0.75))


SIT = 0.5


@lru_cache(None)
def settled():
    """Acomodado: a medio camino entre parado y echado."""
    return go('perfil', 'echado', SIT)


# ---------- caminar ----------
def poly(pts, soft):
    m = np.zeros((H, W), np.float32)
    cv2.fillPoly(m, [np.int32(pts)], 1.0, lineType=cv2.LINE_AA)
    return cv2.GaussianBlur(m, (0, 0), soft)


class Walker:
    """Separa la foto en cuerpo y cuatro patas (coordenadas de la foto a 1344 px) y las mueve."""

    def __init__(self, pose):
        self.pose = pose
        im = np.zeros((H, W, 4), np.float32)
        im[:756] = in_photo(pose)
        self.dx, self.dy = offset(pose)
        if pose == 'paso':
            front = poly([(800, 470), (900, 480), (945, 540), (1035, 590), (1035, 640), (905, 640), (850, 590), (800, 575)], 7) * sm(478, 560, Y)
            hind = poly([(150, 440), (330, 440), (345, 560), (300, 585), (300, 660), (150, 660)], 7) * sm(440, 540, Y) * (1 - sm(300, 350, X))
            farh = poly([(350, 555), (400, 572), (440, 577), (560, 574), (560, 640), (350, 640)], 1.2)
            farf = poly([(742, 578), (842, 592), (862, 650), (742, 650)], 1.2)
            belly = ([150, 163, 178, 198, 225, 260, 300, 360, 420, 560, 700, 800, 860, 905, 955, 995, 1020, 1042, 1344], [395, 452, 494, 530, 556, 574, 583, 580, 576, 572, 575, 580, 568, 543, 521, 501, 487, 640, 700])
            self.legs = {'fh': (self.longer(im * farh[..., None], 580, 50), 1, 530, 592, (420, 600), 14), 'ff': (self.longer(im * farf[..., None], 584, 75), -1, 505, 596, (770, 610), 14),
                         'nh': (im * hind[..., None], -1, 450, 600, (215, 625), 18), 'nf': (im * front[..., None], 1, 480, 590, (925, 600), 20)}
            keep = 1 - np.maximum(farh, farf)
        else:
            front = poly([(745, 500), (850, 500), (872, 590), (885, 650), (765, 650), (740, 590)], 6) * sm(515, 580, Y)
            hind = poly([(225, 520), (330, 520), (400, 585), (420, 660), (250, 660), (225, 600)], 6) * sm(520, 590, Y)
            belly = ([150, 200, 235, 262, 300, 420, 560, 700, 780, 850, 885, 1344], [430, 520, 560, 588, 596, 594, 592, 598, 602, 610, 800, 800])
            nf, nh = im * front[..., None], im * hind[..., None]
            far = lambda l, dx, dy: np.dstack([cv2.warpAffine(l, np.float32([[1, 0, dx], [0, 1, dy]]), (W, H))[..., :3] * 0.5, cv2.warpAffine(l[..., 3], np.float32([[1, 0, dx], [0, 1, dy]]), (W, H))])
            self.legs = {'fh': (far(nh, 46, -9), 0, 520, 596, (350, 610), 10), 'ff': (far(nf, 34, -9), 0, 520, 596, (850, 600), 10),
                         'nh': (nh, 0, 530, 600, (330, 625), 12), 'nf': (nf, 0, 525, 600, (820, 610), 12)}
            keep = 1
        under = 1 - sm(-5, 5, Y - np.interp(X[0], *belly)[None])
        self.body = im * (keep * under)[..., None]

    @staticmethod
    def longer(l, y, up):
        """La parte de arriba de una pata lejana, que en la foto tapa el cuerpo."""
        row, out = l[y + 5:y + 9].mean(0), l.copy()
        for k in range(-5, up):
            out[y - k] = np.maximum(out[y - k], np.roll(row, -k // 4, axis=0) * (1 - 0.25 * max(k, 0) / up))
        return out

    @staticmethod
    def foot(ph, duty):
        """(posición de 1 adelante a -1 atrás, altura, inclinación)."""
        ph %= 1
        if ph < duty:
            return 1 - 2 * ph / duty, 0.0, 0.0
        u = (ph - duty) / (1 - duty)
        return -1 + 2 * (u - np.sin(2 * np.pi * u) / (2 * np.pi) * 0.8), np.sin(np.pi * u) ** 1.2, np.sin(2 * np.pi * u)

    def leg(self, key, ph, stride, duty, lift):
        im, home, top, ankle, pivot, high = self.legs[key]
        s, h, a = self.foot(ph, duty)
        dx, dy = (s - home) * stride / 2, -h * high * lift
        qx, qy = X, Y
        for _ in range(10):
            w = sm(top, ankle, qy)
            qx, qy = X - dx * w, Y - dy * w
        if h:
            w = sm(ankle - 25, ankle + 15, qy) * np.float32(np.radians(-a * 16))
            ux, uy = qx - pivot[0], qy - pivot[1]
            c, sn = np.cos(-w), np.sin(-w)
            qx, qy = pivot[0] + ux * c - uy * sn, pivot[1] + ux * sn + uy * c
        return sample(im, qx, qy)

    def paws(self, p, stride, duty, phases=(0.0, 0.5, 0.56, 0.06)):
        out = {}
        for key, ph in zip(('fh', 'ff', 'nh', 'nf'), phases):
            _, home, _, _, (px, py), high = self.legs[key]
            s, h, _ = self.foot(p + ph, duty)
            out[key] = (px + (s - home) * stride / 2 + self.dx, py - h * high + self.dy)
        return out

    def frame(self, p, stride=150.0, duty=0.6, lift=1.0, bounce=1.0, phases=(0.0, 0.5, 0.56, 0.06), rock=0.0):
        """El paso en la fase `p` (0..1). phases: atrás lejana, adelante lejana, atrás cercana, adelante cercana."""
        bob = 3.2 * bounce * np.cos(4 * np.pi * (p - 0.05))
        hx = sm(640, 900, X)
        amp = bob * (1 - sm(500, 585, Y) * 0.4) + hx * 2.6 * bounce * np.cos(4 * np.pi * (p - 0.18)) + rock * (X - 640) / 400 * np.sin(2 * np.pi * p)
        lat = 1.5 * np.sin(2 * np.pi * p) * sm(560, 300, Y)
        out = over(self.leg('fh', p + phases[0], stride, duty, lift), np.zeros((H, W, 4), np.float32))
        out = over(self.leg('ff', p + phases[1], stride, duty, lift), out)
        out = over(sample(self.body, X - lat, Y - amp), out)
        out = over(self.leg('nh', p + phases[2], stride, duty, lift), out)
        out = over(self.leg('nf', p + phases[3], stride, duty, lift), out)
        return cv2.warpAffine(out.astype(np.float32), np.float32([[1, 0, self.dx], [0, 1, self.dy]]), (W, H))


@lru_cache(None)
def walker(pose):
    return Walker(pose)


WALK_N, STRIDE, DUTY = 18, 150.0, 0.6
RUN_N, RUN_STRIDE, RUN_DUTY = 14, 190.0, 0.5
SNIFF_N, SNIFF_STRIDE, SNIFF_DUTY = 20, 84.0, 0.62


def walk_points(p):
    return {**walker('paso').paws(p % 1, STRIDE, DUTY), 'eye': mark('paso', 'eyes')[0], 'nose': mark('paso', 'nose')}


STAND = {**PAWS['perfil'], 'fh_tapada': (520, 760)}


def walk(p):
    return walker('paso').frame(p % 1, STRIDE, DUTY)


def ground(stride, duty, n):
    """Velocidad del suelo (px del video por segundo)."""
    return stride / (duty * n) * K * FPS


# ---------- ritmo de los gestos ----------
def window(i, start, rise, hold, fall):
    """0 → 1 → 0, a partir del cuadro `start`."""
    k = i - start
    if k <= 0 or k >= rise + hold + fall:
        return 0.0
    return ease(k / rise) if k < rise else 1.0 if k <= rise + hold else ease((rise + hold + fall - k) / fall)


def blinks(i, at):
    return max([window(i, a, 2.5, 1.2, 3.5) for a in at] or [0])


def twitch(i, n, bursts):
    """La nariz del cuy no para: temblor rápido, en ráfagas."""
    e = 0.35 * np.sin(np.pi * i / n) ** 0.5 + sum(window(i, a, 4, d, 5) for a, d in bursts)
    return min(1.0, e) * np.sin(i * 2 * np.pi * 7.2 / FPS)


def breath(i, n, cycles):
    return np.sin(2 * np.pi * cycles * i / n)


def idle(pose, im, i, n, cycles, bursts=(), at=(), nods=(), amp=5.0, center=None, front=False):
    a = Act(pose).nose(twitch(i, n, bursts)).blink(blinks(i, at))
    deg = sum(window(i, s, r, h, f) * d for s, r, h, f, d in nods)
    a = a.tilt(deg) if front else a.nod(deg)
    return a.breathe(breath(i, n, cycles), amp, center).on(im)


FRONT_AT = (CX, GROUND - 200)


# ---------- los videos ----------
def c_quieto(i, n=132):
    return idle('perfil', photo('perfil'), i, n, 5, [(18, 16), (70, 22)], [40, 98], [(52, 12, 26, 14, 3.5), (12, 10, 14, 12, -2.5)])


def c_caminar(i, n=WALK_N):
    return walk(i / n)


def c_correr(i, n=RUN_N * 3):
    p = i / RUN_N
    return walker('paso').frame(p % 1, RUN_STRIDE, RUN_DUTY, 1.5, 2.0, (0.05, 0.42, 0.5, 0.0), rock=5)


def c_olfatear(i, n=SNIFF_N * 3):
    im = walker('comer').frame((i / SNIFF_N) % 1, SNIFF_STRIDE, SNIFF_DUTY, 1.0, 0.7, (0.0, 0.5, 0.52, 0.02))
    t = 2 * np.pi * i / n
    return Act('comer').nose(np.sin(i * 2 * np.pi * 18 / n), 4).nod(1.6 * np.sin(t * 3)).on(im)


def c_arrancar(i, n=14):
    # Termina justo antes del primer cuadro de caminar.
    p = -((n - i) / WALK_N) * (0.45 + 0.55 * ease(i / (n - 1)))
    t = ease((i + 1) / 9)
    return tween(photo('perfil'), walk(p), t, f'arrancar-{i}', {**STAND, **points('perfil')}, walk_points(p))


BRAKE = WALK_N * 2
BRAKE_N = BRAKE + 20


def brake_phase(i):
    """Fase del paso y velocidad (0..1) al frenar."""
    if i < BRAKE:
        return i / WALK_N, 1.0
    m = 12
    u = min(1.0, (i - BRAKE) / m)
    return (BRAKE + m * (u - u * u / 2)) / WALK_N, 1 - u


def c_frenar(i, n=BRAKE_N):
    p, _ = brake_phase(i)
    return tween(walk(p), photo('perfil'), ease((i - BRAKE - 3) / 15), f'frenar-{i}', walk_points(p), {**STAND, **points('perfil')})


def c_sentarse(i, n=22):
    return go('perfil', 'echado', SIT * ease(i / (n - 1)))


def c_levantarse(i, n=22):
    return c_sentarse(n - 1 - i, n)


def c_sentado(i, n=144):
    return idle('perfil', settled(), i, n, 5, [(26, 20), (92, 16)], [58, 112], [(70, 14, 30, 16, 3), (16, 12, 18, 12, -3)])


def c_echarse(i, n=34):
    return go('perfil', 'echado', ease(i / (n - 1)))


def c_pararse(i, n=34):
    return c_echarse(n - 1 - i, n)


def c_echado(i, n=168):
    return idle('echado', photo('echado'), i, n, 6, [(30, 22), (110, 20)], [22, 76, 84, 140], [(60, 16, 30, 18, -3), (120, 14, 20, 14, 2.5)])


def c_dormir(i, n=120):
    return Act('dormido').nose(window(i, 70, 6, 14, 8) * np.sin(i * 1.9), 1.6).breathe(breath(i, n, 2), 8.5).on(photo('dormido'))


def eating(i, n, down, up):
    """Baja la cabeza, mordisquea y la vuelve a subir masticando."""
    t = ease(i / down) if i < down else ease((n - 1 - i) / up) if i > n - 1 - up else 1.0
    im = go('perfil', 'comer', t)
    if t == 1.0:
        k = i - down
        e = min(1, k / 5, (n - 1 - up - i) / 5)
        return Act('comer').nose(e * np.sin(k * 1.9), 4.5).nod(e * (1.3 * np.sin(k * 1.9 + 1) + 1.6 * np.sin(k * 0.33)), dx=e * 5 * np.sin(k * 0.33)).on(im)
    if i > n - 1 - up:
        return im
    return im


def c_comer(i, n=126):
    return eating(i, n, 14, 18)


def c_atrapar(i, n=40):
    return eating(i, n, 9, 12)


def c_feliz(i, n=60):
    """Popcorn: el salto de alegría de los cuyes."""
    out = None
    for start, height, spin in ((4, 105, 1.0), (30, 70, -0.8)):
        k = i - start
        if 0 <= k <= 22:
            if k < 5:
                s = ease(k / 5) * 0.09
                return rigid(photo('perfil'), 0, sx=1 + s * 0.4, sy=1 - s)
            if k < 17:
                u = (k - 5) / 12
                h = 4 * u * (1 - u)
                im = go('perfil', 'paso', ease(min(1, u * 3.2, (1 - u) * 3.2)))
                deg = spin * (12 * np.cos(np.pi * u) + 4 * np.sin(2 * np.pi * u)) * sm(0, 0.3, min(u, 1 - u))
                kick = np.sin(np.pi * u) * spin
                return rigid(im, deg, dy=-h * height - abs(np.sin(np.radians(deg))) * 250, sx=1 - 0.05 * abs(kick), sy=1 + 0.03 * h, pivot=(CX, GROUND - 200))
            u = (k - 17) / 5
            s = 0.10 * (1 - ease(u))
            return rigid(photo('perfil'), 0, sx=1 + s * 0.4, sy=1 - s)
    out = photo('perfil')
    return Act('perfil').nose(np.sin(i * 1.9) * min(1, i / 3, (n - i) / 3)).on(out)


def c_ladrar(i, n=72):
    """Chilla: levanta la cabeza y abre la boca tres veces."""
    t = ease(i / 9) if i < 9 else ease((n - i) / 12) if i > n - 12 else 1.0
    im = go('perfil', 'chillar', t)
    if t < 1:
        return im
    opens = max(window(i, a, 3, 8, 4) for a in (6, 24, 42))
    shut = (1 - opens) * min(1, (i - 9) / 3 + 0.0, (n - 12 - i) / 4 + 0.0) if 9 <= i <= n - 12 else 0
    m = mark('chillar', 'mouth')
    return Act('chillar').close(m, max(0, shut) * 0.85, 26, 24, slope=-0.45).nod(-2.6 * opens + 1.2 * np.sin(i * 1.6) * opens).breathe(opens, 6).on(im)


def c_colgando(i, n=96):
    im = photo('colgando')
    s = 2 * np.pi * i / n
    a = Act('colgando').nose(twitch(i, n, [(20, 20), (66, 14)])).blink(blinks(i, [38, 80]))
    # Las patas de atrás se mecen, y a ratos patalea.
    w = sm(GROUND - 330, GROUND - 40, a.y)
    kick = window(i, 50, 8, 10, 8)
    a.x = a.x - w * (9 * np.sin(s * 2) + 9 * kick * np.sin(i * 1.1))
    a.y = a.y + w * np.sign(a.x - CX) * (5 * np.sin(s * 2 + 1) + 10 * kick * np.sin(i * 1.1))
    return a.breathe(breath(i, n, 4), 5, (CX, GROUND - 330), 170).on(im)


def c_frente(i, n=120):
    return idle('frente', photo('frente'), i, n, 5, [(14, 18), (74, 20)], [34, 92], [(50, 12, 18, 14, 3)], center=FRONT_AT, front=True)


def c_ladear(i, n=44):
    d = window(i, 1, 13, 12, 17)
    return Act('frente').nose(np.sin(i * 1.9) * d).tilt(11 * d, dx=6 * d).blink(blinks(i, [17])).on(photo('frente'))


def c_bostezar(i, n=48):
    """Se le cierran los ojos de sueño y cabecea."""
    d = window(i, 2, 14, 12, 14)
    return Act('frente').blink(d * 0.95).tilt(2.5 * d * np.sin(i * 0.3), dy=13 * d).breathe(np.sin(np.pi * i / n), 9, FRONT_AT).on(photo('frente'))


def c_estirarse(i, n=66):
    """Se para en dos patas a mirar."""
    t = ease(i / 15) if i < 15 else ease((n - 1 - i) / 15) if i > n - 16 else 1.0
    im = go('perfil', 'parado', t)
    if t < 1:
        return im
    k, m = i - 15, n - 31
    e = min(1, k / 5, (m - k) / 5)
    return Act('parado').nose(e * np.sin(k * 1.9), 4).nod(e * 3.5 * np.sin(k * 0.24)).blink(blinks(k, [14])).on(im)


def c_sacudirse(i, n=30):
    e = np.sin(np.pi * i / (n - 1)) ** 0.7
    s = np.sin(i * 2 * np.pi * 7.5 / FPS) * e
    a = Act('perfil')
    a.y = a.y + s * 7 * np.sin((a.x - CX) / 210) * sm(GROUND - 60, GROUND - 260, a.y)
    a.x = a.x + s * 6 * sm(GROUND - 40, GROUND - 330, a.y)
    ex, ey = mark('perfil', 'ear')
    g = np.exp(-(((a.x - ex) / 60) ** 2 + ((a.y - ey) / 50) ** 2))
    a.y = a.y - g * 12 * np.sin(i * 2 * np.pi * 7.5 / FPS + 1) * e
    return a.nod(2.2 * s).blink(min(1, e * 1.4) * 0.9).on(photo('perfil'))


TURN = [('perfil', 0.0), ('tres', 0.36), ('casi', 0.68), ('frente', 1.0)]


def toward(u):
    """De perfil (0) a mirarte de frente (1), pasando por todas las fotos."""
    for (a, ta), (b, tb) in zip(TURN, TURN[1:]):
        if u <= tb:
            return go(a, b, (u - ta) / (tb - ta))
    return photo('frente')


def c_girar(i, n=43):
    mid = n // 2
    u = i / mid if i <= mid else (n - 1 - i) / (n - 1 - mid)
    # Parte y termina suave, sin detenerse de frente.
    im = toward(float(np.clip(1.12 * u - 0.12 * np.cos(np.pi * u / 2) ** 2 * u, 0, 1)) if u < 1 else 1.0)
    # La primera mitad viene mirando para el otro lado.
    return cv2.warpAffine(im, np.float32([[-1, 0, 2 * CX], [0, 1, 0]]), (W, H)) if i < mid else im


def c_mirar(i, n=45):
    d = window(i, 0, 17, 10, 17)
    im = toward(0.68 * d)
    return Act('casi').blink(blinks(i, [19])).on(im) if d == 1 else im


def c_mirarSentado(i, n=45):
    return tween(settled(), photo('tres'), window(i, 0, 15, 14, 15), 'sentado-tres', {k: ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for k, a in points('perfil').items() for b in [points('echado')[k]]}, points('tres'))


def c_mirarEchado(i, n=45):
    d = window(i, 0, 14, 16, 14)
    return Act('echado').nod(-9 * d, dy=-6 * d).nose(np.sin(i * 1.9) * d).blink(blinks(i, [19, 27])).on(photo('echado'))


CLIPS = {k[2:]: v for k, v in list(globals().items()) if k.startswith('c_')}
LOOPS = {'quieto', 'caminar', 'correr', 'olfatear', 'sentado', 'echado', 'dormir', 'feliz', 'ladrar', 'colgando', 'frente'}
ORDER = ['quieto', 'caminar', 'correr', 'sentarse', 'sentado', 'levantarse', 'echado', 'dormir', 'olfatear', 'comer', 'feliz', 'ladrar', 'colgando', 'frente', 'bostezar', 'estirarse', 'sacudirse',
         'echarse', 'pararse', 'girar', 'arrancar', 'frenar', 'atrapar', 'mirarSentado', 'mirarEchado', 'mirar', 'ladear']


def frames(name):
    return CLIPS[name].__defaults__[0]


def speeds(name):
    n = frames(name)
    if name == 'caminar':
        return [ground(STRIDE, DUTY, WALK_N)] * n
    if name == 'correr':
        return [ground(RUN_STRIDE, RUN_DUTY, RUN_N)] * n
    if name == 'olfatear':
        return [ground(SNIFF_STRIDE, SNIFF_DUTY, SNIFF_N)] * n
    if name == 'frenar':
        return [ground(STRIDE, DUTY, WALK_N) * brake_phase(i)[1] for i in range(n)]
    if name == 'arrancar':
        return [ground(STRIDE, DUTY, WALK_N) * ease((i + 1) / 9) for i in range(n)]
    return None


def small(im):
    return cv2.resize(im, (round(W * K), round(H * K)), interpolation=cv2.INTER_AREA)


def build(name):
    cv2.setNumThreads(1)
    rgb, al = [], []
    for i in range(frames(name)):
        im = small(CLIPS[name](i))
        a = np.where(im[..., 3] < 0.02, 0, im[..., 3]).astype(np.float32)
        c = im[..., :3] / np.maximum(im[..., 3:], 1 / 255)
        # Afuera, el color del pelo más cercano: sin filo oscuro al achicarse.
        m = (a > 0.5).astype(np.float32)
        near = cv2.GaussianBlur(c * m[..., None], (0, 0), 5) / np.maximum(cv2.GaussianBlur(m, (0, 0), 5), 1e-3)[..., None]
        w = np.clip((0.35 - a) / 0.35, 0, 1)[..., None]
        rgb.append(((c * (1 - w) + near * w) * 255).clip(0, 255).astype(np.uint8))
        al.append(a)
    rgb, al = np.stack(rgb), np.stack(al)
    process.OUT_DIR = OUT
    return name, process.export(name, {'crf': 27, 'zoom': ZOOM.get(name, 1)}, FPS, rgb, al, speeds(name), GROUND * K, CX * K, name in LOOPS)


def only_videos(done):
    """Otro pelaje: siluetas, medidas y transiciones son las del tricolor. Se comprueba y se dejan solo los videos."""
    with open(os.path.join(ROOT, 'assets', 'cuy', 'manifest.json')) as fh:
        base = json.load(fh)['clips']
    for name, clip in done.items():
        if json.loads(json.dumps(clip)) != base[name]:
            raise SystemExit(f'{COLOR}/{name} no mide lo mismo que el tricolor: vuelve a generar los dos')
        for ext in ('webp', 'mask.json'):
            os.remove(os.path.join(OUT, f'{name}.{ext}'))


def main():
    os.makedirs(OUT, exist_ok=True)
    only = [a for a in sys.argv[1:] if a in CLIPS] or ORDER
    with Pool(min(4, len(only))) as pool:
        # Primero los recortes, una vez cada uno.
        pool.map(cut, NAMES.values())
        done = dict(pool.imap_unordered(build, sorted(only, key=lambda n: -frames(n)), chunksize=1))
    if COLOR:
        return only_videos(done)
    path = os.path.join(OUT, 'manifest.json')
    clips = {}
    if os.path.exists(path):
        with open(path) as fh:
            clips = json.load(fh)['clips']
    clips.update(done)
    with open(path, 'w') as fh:
        json.dump({'clips': {n: clips[n] for n in ORDER if n in clips}, 'dogLengthPx': 705, 'workWidth': 960}, fh, indent=2)


if __name__ == '__main__':
    main()
