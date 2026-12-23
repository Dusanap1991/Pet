"""La caza y los efectos: pato y pimentones que vuelan (tiras de cuadros), plumas, hojas, corazón, gota y miga.

    python scripts/props/hunt.py pato          # una imagen o una tira completa (4 cuadros a la vez)
    python scripts/props/hunt.py pato:3        # solo un cuadro, para mirar
"""
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

from lib import *

FRAMES = 12
X, Y, Z = np.eye(3)
hexes = lambda *h: [np.array(srgb(c)) for c in h]
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)
ease = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))


# ------------------------------------------------------------------- plumas

def feather(base, d, n, length, width, paint, bend=0.12, seed=0, point=0.55, vane=0.5):
    """Una pluma: nace en `base`, va hacia `d` y su cara mira a `n`. `paint(s, u)` da el color."""
    s = np.linspace(0, 1, 22)[:, None]
    u = np.linspace(-1, 1, 11)[None]
    d = unit(np.asarray(d, float))
    n = unit(n - d * (n @ d))
    side = np.cross(d, n)
    w = width * np.clip(s / 0.16, 0.12, 1) ** 0.6 * np.sqrt(np.clip(1 - np.clip((s - point) / (1 - point), 0, 1) ** 2.3, 0, 1))
    r = np.random.default_rng(seed)
    # Canto delantero angosto, como las plumas de vuelo.
    off = np.where(u < 0, u * (1 - vane) * 2, u * vane * 2) * w * 0.5
    lift = -bend * length * s ** 2 - 0.10 * width * u ** 2 + 0.05 * np.exp(-(u / 0.13) ** 2) * (1 - s)
    P = base + d * (length * s)[..., None] + side * off[..., None] + n * lift[..., None]
    P = P + side * (r.uniform(-0.02, 0.02) * length * s ** 2)[..., None]
    c = paint(s, u)
    barb = 1 + 0.10 * np.sin((s * length * 9 - abs(u) * 5)) + r.uniform(-0.07, 0.07)
    shaft = np.exp(-(u / 0.10) ** 2)[..., None] * 0.35
    c = c * barb[..., None] * (1 - shaft) + c * 0.45 * shaft
    return P, np.broadcast_to(c, P.shape)


class Plumage:
    """Junta muchas plumas en una sola malla."""

    def __init__(self, material):
        self.P, self.C, self.m = [], [], material

    def add(self, *a, **k):
        p, c = feather(*a, **k)
        self.P.append(p)
        self.C.append(c)

    def build(self):
        v, f, c, at = [], [], [], 0
        for p, col in zip(self.P, self.C):
            a, b = p.shape[:2]
            i = np.arange(a * b).reshape(a, b) + at
            f.append(np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4))
            v.append(p.reshape(-1, 3))
            c.append(col.reshape(-1, 3))
            at += a * b
        me = bpy.data.meshes.new('plumas')
        me.from_pydata((np.concatenate(v) * U).tolist(), [], np.concatenate(f).tolist())
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        col = np.ones((at, 4), np.float32)
        col[:, :3] = np.concatenate(c)
        me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', col.reshape(-1))
        me.materials.append(self.m)
        me.update()
        o = bpy.data.objects.new('plumas', me)
        bpy.context.scene.collection.objects.link(o)
        return o


def plain(base, edge=None, tip=None, tip_at=0.86):
    b = np.array(srgb(base))
    e = np.array(srgb(edge)) if edge else b
    t = np.array(srgb(tip)) if tip else None

    def paint(s, u):
        k = (abs(u) ** 5 * 0.8)[..., None] * np.ones_like(s)[..., None]
        c = b * (1 - k) + e * k
        if t is not None:
            q = ease(tip_at - 0.03, tip_at + 0.03, s + 0 * u)[..., None]
            c = c * (1 - q) + t * q
        return c
    return paint


def speculum(s, u):
    """El espejo azul de las secundarias, con sus franjas negra y blanca."""
    grey, blue, black, white = hexes('#75695f', '#1c43a8', '#0d0f14', '#f3f1ec')
    s = s + 0 * u
    c = np.broadcast_to(grey, (*s.shape, 3)).copy()
    for at, col in ((0.26, white), (0.36, black), (0.44, blue), (0.82, black), (0.9, white)):
        q = ease(at - 0.02, at + 0.02, s)[..., None]
        c = c * (1 - q) + col * q
    return c


# --------------------------------------------------------------------- pato

FLY = [  # (x, z, medio ancho, medio alto), de la cola al pico
    (-11.6, 0.9, 0.5, 0.25), (-10, 0.6, 1.45, 0.95), (-7.6, 0.15, 2.35, 1.95), (-4, -0.25, 3.1, 2.85), (0, -0.5, 3.45, 3.25),
    (3.4, -0.35, 3.25, 3.15), (5.9, 0.25, 2.5, 2.5), (7.7, 1.0, 1.72, 1.78), (9.2, 1.65, 1.32, 1.36), (10.5, 2.15, 1.3, 1.38),
    (11.7, 2.5, 1.5, 1.66), (12.9, 2.55, 1.5, 1.62), (13.9, 2.3, 1.16, 1.2), (14.6, 2.05, 0.8, 0.72), (14.9, 1.98, 0.4, 0.4)]
SIT = [
    (-11.2, 0.6, 0.5, 0.25), (-9.8, 0.3, 1.5, 1.0), (-7.6, -0.2, 2.5, 2.1), (-4, -0.6, 3.3, 3.0), (0, -0.7, 3.65, 3.35),
    (3.4, -0.3, 3.45, 3.35), (5.9, 0.7, 2.75, 2.75), (7.3, 2.4, 2.0, 1.95), (7.9, 4.3, 1.5, 1.5), (8.1, 6.0, 1.34, 1.36),
    (8.7, 7.5, 1.5, 1.55), (9.8, 8.3, 1.52, 1.6), (11.0, 8.2, 1.2, 1.2), (11.8, 7.9, 0.82, 0.74), (12.1, 7.8, 0.4, 0.4)]
RING = 9.0  # dónde va el collar blanco (en largo, desde la cola, parámetro de FLY)


def duck_body(shape):
    """Cuerpo, cuello y cabeza. Devuelve la función que ubica un punto del cuerpo."""
    S = spline(np.array(shape, float), 420)
    c = np.stack([S[:, 0], 0 * S[:, 0], S[:, 1]], 1)
    t, nn, bb = frames(c, up=(0, 1, 0))
    nn *= np.sign(nn[:, 2:3] + 1e-6)
    a = np.linspace(0, tau, 220, endpoint=False)
    # El vientre es un poco más plano que el lomo.
    P = c[:, None] + bb[:, None] * (S[:, 2:3] * np.cos(a))[..., None] + nn[:, None] * (S[:, 3:4] * np.sin(a) * np.where(np.sin(a) < 0, 0.94, 1))[..., None]
    q = np.linspace(0, len(shape) - 1, len(S))[:, None] + 0 * a      # avance por los puntos de control
    up = np.broadcast_to(np.sin(a), q.shape)
    fine = noise(P, 0.9, 3)
    N = normals(P)
    N *= np.sign((N * (P - c[:, None])).sum(-1, keepdims=True))
    # Plumitas en tejas: cada una con su borde.
    row = q * 3.1 + 0.35 * fine
    col = a / tau * 34 + (np.floor(row) % 2) * 0.5
    fr, fc = row % 1, (col % 1 - 0.5) * 2
    scale = np.clip(1 - np.sqrt((1 - fr) ** 2 * 0.9 + fc ** 2 * 0.55), 0, 1)
    P = P + N * ((scale - 0.35) * 0.09 * ease(12, 7, q) + noise(P, 0.35, 9) * 0.12)[..., None]
    grey, back, belly, breast, black, white, green, violet = hexes('#a9a49c', '#6a5c50', '#cfcac2', '#4a2012', '#0c0e10', '#f4f2ee', '#063f27', '#1a2a63')
    lines = 0.5 + 0.5 * np.sin(P[..., 0] * 17 + noise(P, 1.2, 5) * 7)     # vermiculado fino
    k = ease(0.05, 0.8, up + fine * 0.3)[..., None]
    C = grey * (1 - k) + back * k
    k = ease(-0.35, -0.95, up)[..., None]
    C = C * (1 - k) + belly * k
    C = C * (0.86 + 0.24 * lines)[..., None]

    def over(C, col, w):
        return C * (1 - w[..., None]) + col * w[..., None]
    C = over(C, black, ease(2.35, 1.85, q + fine * 0.35 - 0.25 * up))
    C = over(C, white, ease(1.0, 0.5, q) * ease(0.2, -0.1, up) * 0.8)
    C = over(C, breast, ease(5.25, 5.75, q + fine * 0.45 - 0.2 * up))
    C = C * (0.84 + 0.24 * scale)[..., None]
    cut = 7.85
    ring = ease(cut - 0.42, cut - 0.30, q + fine * 0.07)
    C = over(C, white * 0.95, ring)
    i = int(np.argmin(abs(q[:, 0] - (cut + 0.05)))) + 1
    grid(P[:i + 1], mat('#ffffff', rough=0.62, sheen=0.35, vcol=True, bump=('noise', 14, 0.25)), close_v=True, col=C[:i + 1])
    # Cabeza verde tornasol: violeta donde le pega la luz rasante.
    h = P[i:]
    k = np.clip(0.5 - 0.65 * N[i:, :, 2] + noise(h, 0.5, 2) * 0.5, 0, 1)[..., None] * 0.55
    H = (green * (1 - k) + violet * k) * (0.85 + 0.3 * scale[i:])[..., None]
    grid(h, mat('#ffffff', rough=0.3, metal=0.55, sheen=0.5, coat=0.25, vcol=True, bump=('noise', 26, 0.35)), close_v=True, col=H)
    return P, N, q[:, 0], S


def duck_face(S, tilt):
    """Pico, ojos y narinas; `tilt`: inclinación de la cabeza."""
    head = np.array([S[-1, 0] - 2.6, 0, S[-1, 1] + 0.35])
    c, s = math.cos(tilt), math.sin(tilt)
    turn = lambda P: head + (np.asarray(P, float) @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]]))
    B = spline([(1.7, 0.02, 0.80, 0.78), (2.5, -0.14, 0.78, 0.60), (3.5, -0.42, 0.80, 0.37), (4.6, -0.62, 0.92, 0.24), (5.3, -0.66, 0.84, 0.2), (5.75, -0.68, 0.3, 0.1)], 90)
    a = np.linspace(0, tau, 80, endpoint=False)
    P = np.stack([B[:, :1] + 0 * a, B[:, 2:3] * np.cos(a), B[:, 1:2] + B[:, 3:4] * np.sin(a)], -1)
    line = np.exp(-((np.sin(a) + 0.25) / 0.09) ** 2) * (abs(np.cos(a)) > 0.3)
    P[..., 1] *= 1 - 0.05 * line
    yellow, dark, olive = hexes('#d9a514', '#3a2c08', '#a08a1c')
    k = (ease(0.2, 0.95, np.sin(a)) * ease(4.4, 1.8, B[:, :1]))[..., None] * 0.55
    C = yellow * (1 - k) + olive * k
    k = (line * 0.7 + ease(5.2, 5.6, B[:, :1]) * ease(0.1, 0.6, np.sin(a)) * 0.8)[..., None].clip(0, 1)
    C = C * (1 - k) + dark * k
    grid(turn(P), mat('#ffffff', rough=0.33, coat=0.25, sss=0.12, vcol=True), close_v=True, col=C)
    for y in (-1, 1):
        grid(turn(ball((0.62, y * 1.27, 0.5), (0.40, 0.30, 0.40), 24)), mat('#120a06', rough=0.04, coat=1), close_v=True)
        grid(turn(ball((2.75, y * 0.52, 0.12), (0.26, 0.1, 0.09), 10)), mat('#2a1d05', rough=0.7), close_v=True)


def tail(vane, z=0.75, x=-9.6):
    for i, a in enumerate(np.linspace(-0.55, 0.55, 9)):
        d = np.array([-math.cos(a), math.sin(a), 0.10 - 0.1 * abs(a)])
        vane.add(np.array([x, a * 1.6, z - 0.5 * a * a]), d, Z, 4.6 - abs(a) * 1.6, 1.5, plain('#d9d4cb' if abs(a) > 0.2 else '#8d8379', '#ffffff'), bend=0.03, seed=i)


def curls(black, z=1.5, x=-8.9):
    """Las dos plumas negras enruladas del macho."""
    for y in (-0.35, 0.35):
        t = np.linspace(0, 1, 40)
        a = t * 4.2
        L = np.stack([x - 2.5 * t - 0.75 * np.sin(a) * t, y + 0 * t, z + 0.2 + 1.5 * t - 0.95 * (1 - np.cos(a)) * t * -0.5], 1)
        grid(sweep(L, rrect(0.55, 0.12, 0.8, 12), scale=np.interp(t, [0, 0.6, 1], [1, 1, 0.3])), black, close_v=True)


def wing(top, under, side, t):
    """Un ala abierta en el instante `t` (0 a 1) del aleteo."""
    w = tau * t
    fold = max(0.0, -math.sin(w)) ** 1.3                       # la mano se recoge al subir
    p1 = math.radians(20 + 40 * math.cos(w))
    p2 = math.radians(12 + 58 * math.cos(w - 0.75))
    e1 = np.array([0, side * math.cos(p1), math.sin(p1)])
    e2 = np.array([0, side * math.cos(p2), math.sin(p2)])
    twist = 0.22 * math.sin(w)                                 # el canto delantero baja al bajar
    chord = lambda e, k=1: unit(-X * math.cos(twist * k) + np.cross(e, X) * side * math.sin(twist * k) * 1.0)
    S0 = np.array([4.0, side * 1.9, 1.35])
    W = S0 + e1 * 7.6 * (1 - 0.12 * fold) + X * (1.5 - 0.6 * fold)
    sw = math.radians(6 + 40 * fold)
    c1, c2 = chord(e1), chord(e2, 1.4)
    hand, hc = math.cos(sw) * e2 + math.sin(sw) * c2, math.cos(sw) * c2 - math.sin(sw) * e2
    n1, n2 = unit(np.cross(c1, e1) * side), unit(np.cross(hc, hand) * side)
    n1, n2 = n1 * np.sign(n1[2] + 1e-6), n2 * np.sign(n2 @ n1)
    H = W + hand * 3.7
    dark, mid = '#4b4139', '#71665b'
    # Primarias: se abren como dedos.
    for i in range(10):
        f = i / 9
        a = math.radians(12 + 70 * f ** 0.9 - 14 * fold * f)
        d = math.cos(a) * hc + math.sin(a) * hand
        L = np.interp(f, [0, 0.5, 0.85, 1], [6.1, 8.4, 9.2, 8.6])
        b = W + hand * 3.6 * f + hc * 0.3 - n2 * 0.05 * i
        top.add(b, d, n2, L, 1.65, plain(dark, '#8b8076', '#352d27', 0.8), bend=-0.10 * math.sin(w) + 0.02, seed=i, point=0.45, vane=0.66)
        under.add(b - n2 * 0.09, d, n2, L * 0.985, 1.58, plain('#a9a29a', '#c9c3bb', '#8a827a', 0.85), bend=-0.10 * math.sin(w) + 0.02, seed=i, point=0.45, vane=0.66)
    # Secundarias, con el espejo azul; las de más adentro son grises.
    for j in range(12):
        f = j / 11
        b = S0 + (W - S0) * f + c1 * 0.8 - n1 * 0.03 * j
        d = c1 + e1 * (0.02 + 0.16 * f)
        L = np.interp(f, [0, 0.4, 1], [5.6, 6.2, 5.9])
        top.add(b, d, n1, L, 1.35, speculum if f > 0.22 else plain('#7a6e63', '#a79c90'), bend=0.05, seed=20 + j, point=0.7)
        under.add(b - n1 * 0.09, d, n1, L * 0.98, 1.3, plain('#bdb7af', '#dad5ce'), bend=0.05, seed=20 + j, point=0.7)
    # Cobertoras: tres filas, de grandes a chicas.
    for row, (L, wd, off, col, edge, cnt) in enumerate(((3.1, 1.25, 0.35, '#7b7065', '#a0958a', 15), (2.3, 1.1, 0.0, '#80756a', '#a89e93', 18), (1.6, 0.95, -0.35, '#8a7f74', '#a99f95', 20))):
        lift = 0.12 + row * 0.10
        for i in range(cnt):
            f = i / (cnt - 1)
            f2 = f * 1.42
            if f2 <= 1:
                b, d, n = S0 + (W - S0) * f2 + c1 * off, c1 + e1 * 0.1 * f2, n1
            else:
                g = (f2 - 1) / 0.42
                b, d, n = W + hand * 3.7 * g + hc * off * (1 - g * 0.6), hc + hand * (0.15 + 0.9 * g), n2
            top.add(b + n * lift, d, n, L * (1.1 if f2 > 1 else 1), wd, plain(col, edge), bend=0.10, seed=60 + row * 30 + i, point=0.6)
            under.add(b - n * (lift + 0.08), d, -n, L * 1.1, wd, plain('#ece8e2', '#ffffff'), bend=0.06, seed=200 + row * 30 + i, point=0.6)
    # El brazo: da grosor al canto delantero.
    arm = spline([S0 - e1 * 1.4 - X * 0.6, S0, (S0 + W) / 2 + X * 0.5, W, W + hand * 2.6, H + hand * 0.6], 60)
    P = sweep(arm, rrect(1.5, 0.95, 1, 24), up=tuple(X), scale=np.interp(np.linspace(0, 1, 60), [0, 0.2, 0.7, 1], [1.5, 1.15, 0.7, 0.25]))
    c = np.array(srgb('#83786d')) * (0.9 + 0.25 * noise(P, 1.2, 4))[..., None]
    grid(P, mat('#ffffff', rough=0.7, sheen=0.3, vcol=True, bump=('noise', 20, 0.5)), close_v=True, col=c)


def plumes():
    m = lambda: Plumage(mat('#ffffff', rough=0.55, sheen=0.25, vcol=True, spec=0.35))
    return m(), m()


def duck_fly(i=0):
    top, under = plumes()
    t = i / FRAMES
    duck_body(FLY)
    duck_face(spline(np.array(FLY, float), 420), math.radians(4))
    tail(top)
    curls(mat('#0b0d10', rough=0.4, sheen=0.3))
    for side in (-1, 1):
        wing(top, under, side, t)
    top.build()
    under.build()
    # El cuerpo sube y baja al revés que las alas.
    lift = -0.55 * math.cos(tau * t - 0.4) * U
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH':
            o.location.z += lift
    return (-15.5, 19, -15, 21), 9, 13


def duck_sit(i=0):
    """Sentado, con las alas plegadas: el que encuentra el perro."""
    top, under = plumes()
    P, N, q, S = duck_body(SIT)
    duck_face(S, math.radians(-2))
    tail(top, 0.55, -9.3)
    curls(mat('#0b0d10', rough=0.4, sheen=0.3), 1.3, -8.7)
    m = P.shape[1]

    def on(x, ang, out=0.0):
        """Un punto sobre el costado: `ang` 0 = al lado, 90 = lomo."""
        r = int(np.argmin(abs(S[:, 0][:260] - x)))
        k = int(ang / 360 * m) % m
        return P[r, k] + N[r, k] * out, N[r, k]
    for side in (-1, 1):
        A = lambda g: g if side > 0 else 180 - g
        # Primarias cruzadas sobre la cola.
        for j in range(6):
            b, n = on(-3.5 - j * 0.35, A(48 + j * 3), 0.12)
            top.add(b, np.array([-1, -side * 0.16, 0.16]), n, 7.6 - j * 0.3, 1.3, plain('#4b4139', '#8b8076'), bend=0.02, seed=j)
        # Espejo azul que asoma abajo.
        for j in range(7):
            b, n = on(1.4 - j * 0.75, A(20 + j * 1.5), 0.14 + j * 0.02)
            top.add(b, np.array([-1, 0, -0.02 + 0.03 * j]), n, 4.9, 1.35, speculum, bend=0.04, seed=10 + j, point=0.7)
        # Cobertoras y escapulares, en tejas.
        for row, (x0, a0, L, w, col, edge) in enumerate(((2.6, 30, 3.8, 1.5, '#7b7065', '#a89e93'), (3.5, 43, 3.9, 1.55, '#877c71', '#b1a79c'), (4.1, 57, 4.2, 1.6, '#97908a', '#bdb6ad'), (4.0, 72, 4.4, 1.6, '#7a6a5c', '#a3978b'))):
            for j in range(9):
                b, n = on(x0 - j * 0.95, A(a0 + 1.2 * j), 0.22 + row * 0.07)
                top.add(b, np.array([-1, 0, 0.03 * j - 0.06]), n, L, w, plain(col, edge), bend=0.12, seed=40 + row * 10 + j, point=0.55)
        # Flanco claro que tapa el borde del ala.
        for row in range(3):
            for j in range(9):
                b, n = on(5.0 - j * 0.9, A(-4 + row * 8), 0.12 + 0.08 * row)
                top.add(b, np.array([-1, 0, 0.12]), n, 2.7, 1.6, plain('#aaa59d', '#c9c4bc'), bend=0.1, seed=90 + row * 10 + j, point=0.5)
    top.build()
    return (-15.5, 16, -4.6, 11), 10, 9


def quill(i=0):
    """Una pluma suelta, y una hoja."""
    v, _ = plumes()
    v.add(np.array([-5.5, 0, 0.6]), np.array([1.0, 0, -0.05]), np.array([0, -1, 0.35]), 11, 3.2, plain('#efece6', '#ffffff', '#8d8379', 0.7), bend=0.1, point=0.35, seed=3)
    v.build()
    grid(sweep(spline([(-7.4, 0, 0.6), (-5.5, 0, 0.62), (0, -0.05, 0.35)], 30), rrect(0.3, 0.3, 1, 10), scale=np.linspace(1, 0.4, 30)), mat('#efe6d3', rough=0.4), close_v=True)
    return (-8.5, 7, -4, 4), 10, 4


# --------------------------------------------------------------- pimentones

SKIN = {'rojo': ('#a90d0a', '#e0381c'), 'amarillo': ('#e79a02', '#ffc61a'), 'verde': ('#2f6b12', '#6da52a')}


def leaf_mesh(L=12.5, W=6.2, curl=1.0, seed=0):
    """Hoja de pimentón: ovalada, con punta, nervios y ondulada. Nace en el origen hacia +x, cara a +z."""
    u, v = np.meshgrid(np.linspace(-1, 1, 90), np.linspace(0, 1, 130))
    w = W * 0.5 * np.sin(np.clip(v, 0, 1) ** 0.72 * math.pi) ** 0.8 * (1 - 0.25 * v) * 1.25
    side = (v * 7.5 - abs(u) * 1.5 + 0.2) % 1 - 0.5
    ribs = np.exp(-(side / 0.075) ** 2) * (1 - abs(u) ** 3)
    mid = np.exp(-(u * w / 0.16) ** 2)
    z = 0.55 * np.cos(side * tau) * -0.45 * (1 - mid) * np.sqrt(np.clip(w / 3, 0, 1)) + 0.28 * abs(u) * w - 0.2 * mid
    z = z + curl * (0.35 * np.sin(v * 13 + np.sign(u) * 1.5 + seed) * abs(u) ** 2.5 - 1.5 * v ** 2)
    P = np.stack([v * L, u * w, z], -1)
    dark, light, vein = hexes('#2c5f12', '#5c9a26', '#b4cf74')
    k = np.clip(0.45 + 0.5 * noise(P, 0.35, seed) + 0.3 * np.cos(side * tau), 0, 1)[..., None]
    c = dark * (1 - k) + light * k
    k = np.clip(mid + ribs * 0.75, 0, 1)[..., None] * 0.75
    return P, c * (1 - k) + vein * k


def pepper(color, wings, i=0):
    a_, b_ = SKIN[color]
    t = np.linspace(0, math.pi, 150)[:, None]
    a = np.linspace(0, tau, 240, endpoint=False)[None]
    lob = 1 + 0.24 * abs(np.cos(a * 2 + 0.5)) ** 0.6 - 0.14
    R = 9.0 * np.sin(t) ** 0.55 * lob * (1 - 0.21 * (1 - np.cos(t)) / 2)
    Z_ = 11.0 * np.cos(t) - 3.4 * np.exp(-(R / 3.6) ** 2) * np.sign(np.cos(t)) + 0.9 * np.cos(a * 4 + 1) * np.sin(t) ** 2 * np.clip(-np.cos(t), 0, 1)
    P = np.stack([R * np.cos(a), R * np.sin(a), Z_], -1)
    P += normals(P) * (noise(P, 0.14, 4) * 0.7)[..., None]
    k = np.clip(0.45 + noise(P, 0.12, 8) * 0.9 + 0.25 * np.cos(t), 0, 1)[..., None]
    A, B = hexes(a_, b_)
    C = A * (1 - k) + B * k
    if color != 'verde':   # un resto de verde cerca del tallo
        q = (np.exp(-(R / 4.2) ** 2) * (np.cos(t) > 0) * 0.55)[..., None]
        C = C * (1 - q) + np.array(srgb('#5d8a1e')) * q
    grid(P, mat('#ffffff', rough=0.13, coat=0.7, sss=0.1, vcol=True, bump=('noise', 4, 0.05)), close_v=True, col=C)
    stem = mat('#4f8a2a', rough=0.5, sss=0.2, vary=0.25, bump=('noise', 12, 0.4))
    st = spline([(0, 0, 5.6), (0.1, 0, 8.4), (0.9, 0, 10.8), (2.4, 0, 12.8)], 40)
    grid(sweep(st, rrect(2.5, 2.5, 0.9, 20), scale=np.interp(np.linspace(0, 1, 40), [0, 0.2, 0.5, 1], [2.5, 1.1, 0.85, 1.15])), stem, close_v=True)
    grid(ball(st[-1], (1.4, 1.4, 0.35), 12), mat('#8fb765', rough=0.7), close_v=True)
    g = group()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.parent = g
    g.rotation_euler = (math.radians(8), math.radians(9), 0.5)
    if not wings:
        return (-13, 13, -14, 17), 13, 12
    w = tau * i / FRAMES
    flap = 40 + 34 * math.cos(w)
    leaf = mat('#ffffff', rough=0.34, sss=0.25, vcol=True, spec=0.5, bump=('noise', 16, 0.25))
    for side in (-1, 1):
        # Más curvada mientras baja: el aire la dobla.
        L, c = leaf_mesh(16.5, 9.4, curl=0.6 + 1.1 * math.sin(w - 0.5), seed=side)
        o = grid(L, leaf, col=c, parent=None)
        out = np.array([-0.95 if side < 0 else 0.55, side * math.cos(math.radians(flap)) * 0.75, math.sin(math.radians(flap)) * 0.95])
        e = unit(out)
        s = unit(np.cross(Z if abs(e[2]) < 0.9 else -X, e))
        n = np.cross(e, s)
        from mathutils import Matrix
        M = np.eye(4)
        M[:3, 0], M[:3, 1], M[:3, 2] = e, s, n
        M[:3, 3] = np.array([-0.9 * -side if side > 0 else -0.9, side * 0.9, 9.6]) * U
        o.matrix_world = Matrix(M.tolist())
    lift = -0.7 * math.cos(w - 0.4) * U
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o.parent is None:
            o.location.z += lift
    g.location.z += lift
    return (-18, 15, -14.5, 26), 9, 14


def leaf(i=0):
    P, c = leaf_mesh(13, 6.4, curl=0.7)
    P = P - np.array([6.5, 0, 0])
    o = grid(P, mat('#ffffff', rough=0.34, sss=0.25, vcol=True, spec=0.5, bump=('noise', 16, 0.25)), col=c)
    o.rotation_euler = (math.radians(68), 0.12, 0)
    return (-8, 8, -5, 5), 10, 6


# ------------------------------------------------------------------ efectos

def heart(i=0):
    """Corazón inflado y brillante, como de vidrio rojo."""
    from skimage.measure import marching_cubes
    r = np.linspace(-1.5, 1.5, 150)
    x, y, z = np.meshgrid(r, r, r, indexing='ij')
    y2 = (y * 1.62) ** 2
    f = (x * x + 9 / 4 * (y * 0.92) ** 2 + z * z - 1) ** 3 - x * x * z ** 3 - 9 / 80 * y2 * z ** 3 * 0.4
    v, fc, _, _ = marching_cubes(-f, 0)
    v = (v / 149 * 3 - 1.5) * 7
    me = bpy.data.meshes.new('c')
    me.from_pydata((v * U).tolist(), [], fc[:, ::-1].tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat('#c80a24', rough=0.16, coat=0.9, sss=0.25, spec=0.6))
    me.update()
    o = bpy.data.objects.new('c', me)
    bpy.context.scene.collection.objects.link(o)
    sm = o.modifiers.new('s', 'SMOOTH')
    sm.iterations = 6
    o.rotation_euler = (math.radians(4), 0, math.radians(16))
    return (-9, 9, -8.5, 9.5), 10, 4


def water_drop(i=0):
    """Gota de agua: transparente, con el borde más oscuro y sus brillos."""
    from rest import clear
    s = bpy.context.scene
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.view_settings.exposure = -0.1
    t = np.linspace(0, math.pi, 120)
    R = 5.4 * np.sin(t) * np.sin(t / 2) ** 1.55 * 1.22
    P = lathe(np.stack([np.maximum(R, 0.01), 7.6 * np.cos(t) + 0.8], 1), 160)
    m = clear((0.80, 0.93, 0.99), '#7cc4e8', 0.16, ior=1.6, strength=1.5)
    nt = m.node_tree
    # Hacia el borde se ve más azul: así se distingue también sobre fondo claro.
    last = [n for n in nt.nodes if n.type == 'MIX_SHADER'][-1]
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs[0].default_value = 0.35
    pw = nt.nodes.new('ShaderNodeMapRange')
    pw.inputs[1].default_value, pw.inputs[2].default_value = 0.1, 1.0
    pw.inputs[3].default_value, pw.inputs[4].default_value = 0.12, 0.9
    nt.links.new(lw.outputs['Facing'], pw.inputs[0])
    nt.links.new(pw.outputs[0], last.inputs[0])
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs[0].default_value = (*srgb('#5fb4e2'), 1)
    nt.links.new(em.outputs[0], last.inputs[2])
    grid(P, m, close_v=True)
    # Luz que se junta abajo, al otro lado de donde entra.
    a = np.linspace(-0.5, 1.15, 40)
    grid(sweep(np.stack([4.1 * np.sin(a), 0 * a - 3, -2.2 - 3.0 * np.cos(a)], 1), rrect(0.9, 0.2, 1, 12), scale=np.sin(np.linspace(0.05, 3.09, 40))), mat('#ffffff', rough=1, emit=0.8), close_v=True)
    return (-7, 7, -8.5, 10), 12, 3


def crumb(i=0):
    v = ball((0, 0, 0), (4.2, 3.6, 3.4), 60)
    v = v + normals(v) * (noise(v, 0.3, 4) * 1.6 + noise(v, 0.9, 1) * 0.5)[..., None]
    grid(v, mat('#b9803f', rough=0.9, vary=0.3, bump=('noise', 14, 0.8)), close_v=True)
    return (-7, 7, -6.5, 6.5), 8, 15


STRIPS = {'pato-vuela': duck_fly, **{f'pimenton-{c}-vuela': (lambda i, c=c: pepper(c, True, i)) for c in SKIN}}
JOBS = {
    'pato': duck_sit, 'pluma': quill, 'hoja': leaf, 'corazon': heart, 'gota': water_drop, 'miga': crumb,
    'pimenton-amarillo': lambda: pepper('amarillo', False), 'pimenton-verde': lambda: pepper('verde', False),
}
SAMPLES = {'corazon': 96, 'gota': 96}


def one(name, i, samples=48):
    """Un cuadro de una tira, en /tmp."""
    reset(samples)
    box, ppu, elev = STRIPS[name](i)
    im = shoot(name, box, ppu, elev=elev, keep=False)
    np.save(f'/tmp/{name}-{i}.npy', im.astype(np.float16))
    return box, ppu


def strip(name):
    """Todos los cuadros lado a lado."""
    with ThreadPoolExecutor(4) as pool:
        done = list(pool.map(lambda i: subprocess.run([sys.executable, __file__, f'{name}:{i}'], capture_output=True, text=True), range(FRAMES)))
    for d in done:
        if d.returncode:
            raise SystemExit(d.stderr[-1500:])
    ims = [np.load(f'/tmp/{name}-{i}.npy').astype(np.float32) for i in range(FRAMES)]
    for i in range(FRAMES):
        os.remove(f'/tmp/{name}-{i}.npy')
    box, ppu = (json.loads(done[0].stdout.strip().splitlines()[-1]))
    save(name, np.concatenate(ims, 1), (-box[0] * ppu, box[3] * ppu), ppu, 88)


if __name__ == '__main__':
    for name in sys.argv[1:] or [*STRIPS, *JOBS]:
        if ':' in name:
            n, i = name.split(':')
            print(json.dumps(one(n, int(i))))
        elif name in STRIPS:
            strip(name)
        else:
            reset(SAMPLES.get(name, 72))
            box, ppu, elev = JOBS[name]()
            shoot(name, box, ppu, elev=elev)
