"""El cuy en 3D: cuerpo, cabeza, patas, orejas, ojos y pelaje, todo calculado.

Medidas en "unidades del dibujo" (las mismas de la app). X = hacia adelante, Y = hacia el
lado que se aleja de la cámara, Z = arriba; el origen es su punto de apoyo en el suelo.
`Cuy.pose(p)` devuelve mallas y pelos listos para dibujar; no usa Blender (eso es render.py).
"""
import numpy as np
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

RNG = np.random.default_rng(7)


# ---------- utilidades ----------
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def rot(axis, deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis], float)


def noise(p, scale, seed=0):
    """Ruido suave en 3D, de -1 a 1 (suma de ondas en direcciones al azar)."""
    r = np.random.default_rng(100 + seed)
    k = r.normal(size=(14, 3)) / scale
    ph = r.uniform(0, 6.28, 14)
    return np.sin(p @ k.T + ph).sum(1) / 5.2


def ellipsoid(p, c, r):
    q = (p - np.array(c)) / np.array(r)
    k = np.linalg.norm(q, axis=-1)
    return (k - 1) * np.min(r) * (0.4 + 0.6 * np.minimum(1, k))


def capsule(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - (a + t[..., None] * (b - a)), axis=-1) - (ra + (rb - ra) * t)


def union(ds, k):
    ds = np.stack(ds)
    m = ds.min(0)
    return m - k * np.log(np.exp(-(ds - m) / k).sum(0))


def surface(f, lo, hi, step):
    axes = [np.arange(a, b + step, step) for a, b in zip(lo, hi)]
    g = np.stack(np.meshgrid(*axes, indexing='ij'), -1)
    v, t, _, _ = marching_cubes(f(g), 0, spacing=(step,) * 3)
    return v + np.array(lo), t.copy()


def normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for i in range(3):
        np.add.at(n, t[:, i], fn)
    return unit(n)


# ---------- anatomía ----------
NECK = np.array([26.0, 0, 30])
EYE = np.array([51.5, 14.0, 42.5])
EYE_R = 4.7
EAR = np.array([36.5, 12.5, 50.5])


def body_sdf(p):
    trunk = union([
        ellipsoid(p, (-31, 0, 26), (29, 24, 22.5)),
        ellipsoid(p, (-8, 0, 24.5), (33, 25, 20.5)),
        ellipsoid(p, (15, 0, 26.5), (23, 21.5, 20.5)),
        ellipsoid(p, (30, 0, 33), (17, 17, 17)),
    ], 3)
    y = np.abs(p[..., 1])
    q = np.stack([p[..., 0], y, p[..., 2]], -1)
    head = union([
        ellipsoid(p, (41, 0, 39), (18, 15.5, 15.5)),
        ellipsoid(p, (52, 0, 39), (15, 12.5, 12.5)),
        ellipsoid(q, (43, 8, 30.5), (14, 9.5, 11)),
        ellipsoid(p, (60, 0, 35), (11, 10, 10)),
        ellipsoid(q, (63, 3.8, 31), (7, 5.4, 6)),
    ], 1.6)
    return union([trunk, head], 2.5)


def jaw_sdf(p):
    return union([ellipsoid(p, (56, 0, 26.0), (8.5, 6.0, 4.0)), ellipsoid(p, (47, 0, 25), (10, 8, 5))], 1.5)


def foot_sdf(front):
    toes = [-3.0, -1.0, 1.0, 3.0] if front else [-2.8, 0, 2.8]
    long = 8.5 if front else 13.5

    def f(p):
        parts = [capsule(p, (-long * 0.55, 0, 2.3), (long * 0.25, 0, 1.9), 2.6, 3.0)]
        for t in toes:
            reach = 1 - 0.12 * abs(t) / 3
            parts.append(capsule(p, (long * 0.2, t * 0.8, 1.8), (long * 0.72 * reach, t * 1.25, 1.2), 1.35, 1.05))
        return union(parts, 0.5)
    return f, toes, long


def ear_mesh():
    """Pétalo delgado y ahuecado, con el borde un poco ondulado; crece hacia +Z desde el origen."""
    nu, nv = 26, 22
    u = np.linspace(-1, 1, nu)
    v = np.linspace(0, 1, nv)
    uu, vv = np.meshgrid(u, v, indexing='ij')
    width = 8.6 * np.sqrt(np.clip(np.sin(np.pi * (0.13 + 0.87 * vv) ** 0.8), 0, 1)) * (1 - 0.1 * vv)
    x = uu * width
    z = vv * 14.5 - 1.6 * (uu ** 2) * vv
    y = -2.9 * (1 - uu ** 2) * np.sin(np.pi * np.minimum(1, vv * 1.05)) ** 0.7 + 1.6 * vv ** 2 + 0.7 * np.sin(5 * uu + 1) * vv ** 3
    p = np.stack([x, y, z], -1).reshape(-1, 3)
    q = np.arange(nu * nv).reshape(nu, nv)
    a, b, c, d = q[:-1, :-1].ravel(), q[1:, :-1].ravel(), q[1:, 1:].ravel(), q[:-1, 1:].ravel()
    return p, np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])


def sphere(r, n=28):
    u, v = np.meshgrid(np.linspace(0, 2 * np.pi, n), np.linspace(0, np.pi, n // 2 + 1), indexing='ij')
    p = np.stack([np.cos(u) * np.sin(v), np.sin(u) * np.sin(v), np.cos(v)], -1).reshape(-1, 3) * r
    q = np.arange(p.shape[0]).reshape(n, n // 2 + 1)
    a, b, c, d = q[:-1, :-1].ravel(), q[1:, :-1].ravel(), q[1:, 1:].ravel(), q[:-1, 1:].ravel()
    return p, np.concatenate([np.stack([a, d, c], 1), np.stack([a, c, b], 1)])


# ---------- manchas ----------
def patches(p):
    """Zona de color de cada punto: 0 = A (grupa, mejillas), 1 = B (banda, hocico), 2 = C (hombros)."""
    w = noise(p, 13, 1) * 5 + noise(p, 5, 2) * 1.6
    x, y, z = p[:, 0] + w, np.abs(p[:, 1]), p[:, 2]
    out = np.full(len(p), 0)
    out[x > -24] = 1
    out[(x > 4) & (z + w * 0.4 > 7)] = 2
    out[p[:, 0] + w * 0.35 + (z - 36) * 0.35 > 33] = 0
    head = p[:, 0] > 36
    blaze = y < 3.6 + 0.08 * np.maximum(0, p[:, 0] - 40) + w * 0.12
    snout = p[:, 0] + w * 0.3 + (36 - z) * 0.35 > 60
    chin = (z + w * 0.3 < 29) & (p[:, 0] > 34)
    out[head & (blaze | snout | chin)] = 1
    return out


# ---------- pelaje ----------
SEG = 7


class Fur:
    """Pelos sobre una malla: se peinan una vez en reposo y después siguen a la piel."""

    def __init__(self, v, t, count, length, comb, lift, width, patch, clump=0.55, wild=0.16, keep=None, clump_size=3.2, seed=0):
        r = np.random.default_rng(seed + 11)
        a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        mid = (a + b + c) / 3
        dens = area / np.maximum(length(mid), 1.6) ** 0.8
        tri = r.choice(len(t), count, p=dens / dens.sum())
        s, q = np.sqrt(r.random(count)), r.random(count)
        bary = np.stack([1 - s, s * (1 - q), s * q], 1)
        root = (v[t[tri]] * bary[..., None]).sum(1)
        if keep is not None:
            ok = keep(root)
            tri, bary, root = tri[ok], bary[ok], root[ok]
        n = len(root)
        nv = normals(v, t)
        nr = unit((nv[t[tri]] * bary[..., None]).sum(1))
        L = length(root) * r.normal(1, 0.13, n).clip(0.6, 1.4)
        d = comb(root)
        # Remolinos: el pelo no va todo exactamente para el mismo lado.
        d = d + np.stack([noise(root, 14, 5), noise(root, 14, 6), noise(root, 14, 7)], 1) * 0.28
        d = d + r.normal(0, wild, (n, 3))
        d = unit(d - (d * nr).sum(1, keepdims=True) * nr)
        up = np.radians(lift(root) + r.normal(0, 5, n)).clip(0.05, 1.4)
        s = np.linspace(0, 1, SEG)
        # Sale parado y se va acostando hacia la punta.
        ang = up[:, None] * (1.5 - 1.05 * s[None])
        step = L[:, None] / (SEG - 1)
        along = np.concatenate([np.zeros((n, 1)), np.cumsum(np.cos(ang[:, :-1]) * step, 1)], 1)
        out = np.concatenate([np.zeros((n, 1)), np.cumsum(np.sin(ang[:, :-1]) * step, 1)], 1)
        side = np.cross(nr, d)
        bend = r.normal(0, 0.07, n) * L
        pts = root[:, None] + d[:, None] * along[..., None] + nr[:, None] * out[..., None] + side[:, None] * (bend[:, None] * s ** 2)[..., None]
        # Mechones: las puntas de pelos vecinos se juntan.
        if clump > 0:
            guides = r.choice(n, max(8, int(area.sum() / clump_size ** 2)), replace=False)
            _, g = cKDTree(root[guides]).query(root)
            g = guides[g]
            pull = clump * r.uniform(0.35, 1, n)[:, None] * s ** 1.6
            goal = pts[g] + (root - root[g])[:, None] * 0.25
            goal = goal - (goal[:, :1] - pts[:, :1]) * (1 - s ** 1.0)[None, :, None]
            pts = pts + (goal - pts) * pull[..., None]
        self.tri, self.bary, self.t = tri, bary, t
        f0 = self.frames(v)
        self.local = np.einsum('nij,nsj->nsi', f0[1].transpose(0, 2, 1), pts - f0[0][:, None])
        self.patch = patch(root + r.normal(0, 0.9, (n, 3)))
        self.rand = r.random(n)
        w = width * r.uniform(0.75, 1.25, n) * np.clip(L / 7, 0.55, 1.0)
        self.width = w[:, None] * np.array([0.8, 1, 1, 0.92, 0.75, 0.5, 0.12])
        self.rest = root

    def frames(self, v):
        p = v[self.t[self.tri]]
        o = (p * self.bary[..., None]).sum(1)
        e = unit(p[:, 1] - p[:, 0])
        n = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        return o, np.stack([e, np.cross(n, e), n], -1)

    def grow(self, v, drag=None):
        o, f = self.frames(v)
        pts = o[:, None] + np.einsum('nij,nsj->nsi', f, self.local)
        if drag is not None:
            pts = pts + np.asarray(drag)[None, None] * (np.linspace(0, 1, SEG)[None, :, None] ** 2) * np.minimum(1, np.linalg.norm(self.local[:, -1], axis=1) / 10)[:, None, None]
        # Nada atraviesa el suelo.
        pts[..., 2] = np.maximum(pts[..., 2], 0.25)
        return pts, f[..., 2]


def body_len(p):
    x, y, z = p[:, 0], np.abs(p[:, 1]), p[:, 2]
    trunk = 12.5 + 2.5 * smooth(-30, -60, x)
    trunk = trunk - 3.5 * smooth(16, 4, z)
    face = 5.4 - 3.9 * smooth(44, 68, x)
    cheek = 7.2 * smooth(40, 30, z) * smooth(54, 36, x)
    face = np.maximum(face, cheek)
    L = trunk + (face - trunk) * smooth(22, 40, x + (z - 36) * 0.4)
    eye = np.linalg.norm(np.stack([x, y, z], 1) - EYE, axis=1)
    L = L * (0.35 + 0.65 * smooth(EYE_R + 0.5, EYE_R + 6, eye))
    return np.maximum(L, 1.1)


def body_comb(p):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    d = np.zeros_like(p)
    d[:, 0] = -1
    # En los costados cae; en la grupa cae más.
    d[:, 2] = -0.35 - 0.9 * smooth(-28, -58, x) - 0.35 * smooth(45, 20, z)
    d[:, 1] = np.sign(y) * 0.12
    h = smooth(30, 46, x)
    away = unit(p - np.array([76.0, 0, 38]))
    away[:, 2] -= 0.12
    d = unit(d) * (1 - h[:, None]) + away * h[:, None]
    return unit(d)


def body_lift(p):
    return 27 - 11 * smooth(30, 56, p[:, 0]) + 7 * smooth(-40, -60, p[:, 0])


class Cuy:
    def __init__(self, hairs=120_000):
        self.v, self.t = surface(body_sdf, (-70, -32, -4), (80, 32, 64), 1.5)
        x, y, z = self.v.T
        # Pesos: cadera, pecho (el resto de la columna se reparte) y cabeza.
        self.w_head = smooth(20, 41, x + (z - 34) * 0.25)
        self.w_chest = smooth(-30, 22, x)
        eye = lambda p: np.linalg.norm(np.stack([p[:, 0], np.abs(p[:, 1]), p[:, 2]], 1) - EYE, axis=1) > EYE_R + 0.35
        tip = self.v[:, 0].max()
        nostril = lambda p: ~((p[:, 0] > tip - 4) & (np.abs(p[:, 1]) < 3.2) & (p[:, 2] > 34.6) & (p[:, 2] < 39.6))
        self.fur = Fur(self.v, self.t, hairs, body_len, body_comb, body_lift, 0.3, patches, keep=lambda p: eye(p) & nostril(p))
        self.skin_patch = patches(self.v)
        self.jv, self.jt = surface(jaw_sdf, (32, -12, 16), (70, 12, 34), 1.0)
        self.jaw_fur = Fur(self.jv, self.jt, hairs // 28, lambda p: 3.4 - 1.6 * smooth(54, 64, p[:, 0]), lambda p: np.tile([-1.0, 0, -0.25], (len(p), 1)), lambda p: np.full(len(p), 18.0), 0.26, lambda p: np.full(len(p), 1), seed=3)
        self.feet = []
        for front in (True, False):
            f, toes, long = foot_sdf(front)
            v, t = surface(f, (-12, -7, -1), (14, 7, 7), 0.5)
            fur = Fur(v, t, hairs // 60, lambda p, L=long: 2.6 - 1.7 * smooth(-L * 0.4, L * 0.35, p[:, 0]), lambda p: np.tile([1.0, 0, -0.3], (len(p), 1)), lambda p: np.full(len(p), 16.0), 0.2,
                      lambda p, front=front: np.full(len(p), 2 if front else 0), keep=lambda p: (p[:, 2] > 1.6), clump=0.3, seed=5)
            claws = [((long * 0.70 * (1 - 0.12 * abs(k) / 3)), k * 1.25, 1.3) for k in toes]
            self.feet.append((v, t, fur, claws, long))
        # Patas (la parte peluda, entre el cuerpo y el pie): un huso que se orienta en cada pose.
        self.legs = []
        for front in (True, False):
            v, t = surface(lambda p: capsule(p, (0, 0, 0), (0, 0, 1 * 14), 5.0 if front else 6.5, 9.0 if front else 13), (-15, -15, -8), (15, 15, 30), 1.0)
            fur = Fur(v, t, hairs // 36, lambda p: 3.2 + 2.6 * smooth(2, 14, p[:, 2]), lambda p: np.tile([-0.25, 0, -1.0], (len(p), 1)), lambda p: np.full(len(p), 16.0), 0.28,
                      lambda p, front=front: np.full(len(p), 2 if front else 0), seed=8)
            self.legs.append((v, t, fur))
        self.ev, self.et = ear_mesh()
        self.ear_fur = Fur(self.ev, self.et[:, ::-1], hairs // 90, lambda p: 1.5 + 2.2 * smooth(6, 0, p[:, 2]), lambda p: np.tile([0, 0.1, 1.0], (len(p), 1)), lambda p: np.full(len(p), 14.0), 0.16, lambda p: np.full(len(p), 0), clump=0.2, seed=9)
        self.ear_in = Fur(self.ev, self.et, hairs // 200, lambda p: 1.3 + 1.6 * smooth(5, 0, p[:, 2]), lambda p: np.tile([0, 0, 1.0], (len(p), 1)), lambda p: np.full(len(p), 16.0), 0.13, lambda p: np.full(len(p), 0), clump=0.1, seed=10)
        self.sv, self.st = sphere(1.0)
        half = self.sv[self.st].mean(1)[:, 2] > -0.02
        self.lt = self.st[half]
        self.lid_fur = Fur(self.sv, self.lt, hairs // 170, lambda p: np.full(len(p), 0.55), lambda p: np.tile([-1.0, 0, -0.4], (len(p), 1)), lambda p: np.full(len(p), 14.0), 0.18, lambda p: np.full(len(p), 0), clump=0.3, seed=12)
        # Hasta dónde llega de verdad el hocico, para apoyar la nariz y la boca.
        near = (np.abs(self.v[:, 1]) < 1.6)
        self.front = lambda z: float(self.v[near & (np.abs(self.v[:, 2] - z) < 1.6)][:, 0].max())
        self.nose_x, self.mouth_x = self.front(37), self.front(31)
        self.whiskers = self._whiskers()

    def _whiskers(self):
        r = np.random.default_rng(3)
        out = []
        for side in (-1, 1):
            for i in range(17):
                want = np.array([self.nose_x - 3.5 - r.uniform(0, 6), side * 9.5, 33 + r.uniform(-2.8, 3.2)])
                root = self.v[np.argmin(((self.v - want) ** 2).sum(1))]
                L = r.uniform(17, 31)
                d = unit(np.array([r.uniform(-0.65, 0.25), side * 1.0, r.uniform(-0.35, 0.35)]))
                s = np.linspace(0, 1, SEG)
                pts = root + d * (s * L)[:, None] + np.array([-0.25, 0, -0.28]) * (L * s ** 2)[:, None]
                out.append(pts)
        return np.stack(out)

    # ---------- pose ----------
    DEFAULT = dict(
        yaw=0.0,           # giro de todo el cuerpo (0 = de perfil hacia la derecha, -90 = de frente)
        x=0.0, z=0.0,      # desplazamiento del cuerpo (z: saltar o agacharse)
        pitch=0.0,         # inclinación de todo el cuerpo (positivo = levanta el pecho)
        roll=0.0,
        rear=0.0,          # pararse en dos patas: grados que sube el pecho sobre la cadera
        bend=0.0,          # dobla el cuerpo hacia el lado (grados)
        arch=0.0,          # lomo: + encorvado, - estirado
        flat=0.0,          # echado: el cuerpo se aplasta contra el suelo (0..1)
        long=0.0,          # se estira a lo largo (0..1)
        breath=0.0,        # 0..1
        head_pitch=0.0, head_yaw=0.0, head_roll=0.0, head_x=0.0, head_z=0.0,
        jaw=0.0, nose=0.0, blink=0.0, ear=0.0,
        feet=None,         # {'fl','fr','rl','rr'}: (dx, dz, giro)
        tuck=0.0,          # patas recogidas bajo el cuerpo
        dangle=0.0,        # colgando: las patas cuelgan
        drag=(0, 0, 0),    # inercia del pelo
    )

    def pose(self, **kw):
        p = {**self.DEFAULT, **kw}
        feet = {'fl': (0, 0, 0), 'fr': (0, 0, 0), 'rl': (0, 0, 0), 'rr': (0, 0, 0), **(p['feet'] or {})}
        meshes, furs = [], []
        hip = np.array([-34.0, 0, 20])

        def trunk(v, chest, inside=None):
            """Deforma puntos del tronco. `chest`: 0 cadera … 1 pecho."""
            v = v.copy()
            b = 1 + 0.035 * p['breath'] * np.exp(-((v[:, 0] + 2) / 26) ** 2)
            v[:, 1] *= b
            v[:, 2] = 26 + (v[:, 2] - 26) * b
            if p['flat']:
                f = p['flat']
                low = smooth(40, 0, v[:, 2])
                v[:, 1] *= 1 + 0.13 * f * low
                v[:, 2] = v[:, 2] * (1 - 0.13 * f)
            if p['long']:
                v[:, 0] = v[:, 0] * (1 + 0.13 * p['long'])
                v[:, 2] = 26 + (v[:, 2] - 26) * (1 - 0.07 * p['long'])
                v[:, 1] *= 1 - 0.06 * p['long']
            if p['arch']:
                v[:, 2] += p['arch'] * np.exp(-((v[:, 0] + 8) / 26) ** 2) * smooth(4, 40, v[:, 2])
            # Curva la columna: cada tramo gira un poco más que el anterior.
            for axis, deg, piv in (('z', p['bend'], np.array([-20.0, 0, 0])), ('y', -p['rear'], hip)):
                if deg:
                    a = np.radians(deg * chest)
                    c, s = np.cos(a), np.sin(a)
                    q = v - piv
                    if axis == 'z':
                        v = piv + np.stack([q[:, 0] * c - q[:, 1] * s, q[:, 0] * s + q[:, 1] * c, q[:, 2]], 1)
                    else:
                        v = piv + np.stack([q[:, 0] * c + q[:, 2] * s, q[:, 1], -q[:, 0] * s + q[:, 2] * c], 1)
            return v

        # Cabeza: gira en el cuello (se mueve con el pecho, y compensa cuando se para en dos patas).
        Rh = rot('z', p['head_yaw']) @ rot('y', -p['head_pitch']) @ rot('x', p['head_roll'])
        neck1 = trunk(NECK[None], np.array([1.0]))[0]
        Rt = rot('z', p['bend']) @ rot('y', -p['rear'])
        off = np.array([p['head_x'], 0, p['head_z']])

        def head(v):
            return neck1 + (v - NECK) @ (Rt @ Rh).T + off

        whole = rot('z', p['yaw']) @ rot('y', -p['pitch']) @ rot('x', p['roll'])

        def world(v):
            v = v.copy()
            s = v.shape
            return (v.reshape(-1, 3) @ whole.T + np.array([p['x'], 0, p['z']])).reshape(s)

        # Cuerpo + cabeza. El hocico se mueve al olfatear.
        base = trunk(self.v, self.w_chest * (1 - self.w_head) + self.w_head)
        hv = self.v.copy()
        snout = smooth(60, 71, hv[:, 0])
        hv[:, 2] += p['nose'] * 0.9 * snout
        hv[:, 0] += p['nose'] * 0.35 * snout
        hv = head(hv)
        w = self.w_head[:, None]
        # Mezcla suave en el cuello, sin que se hunda al girar mucho.
        body = world(base * (1 - w) + hv * w)
        meshes.append(('skin', body, self.t, self.skin_patch))
        furs.append((self.fur, body, p['drag']))

        nose_shift = np.array([p['nose'] * 0.35, 0, p['nose'] * 0.9])
        jawR = rot('y', p['jaw'] * 30)
        hinge = np.array([45.0, 0, 28])
        jv = hinge + (self.jv - hinge) @ jawR.T + np.array([0, 0, -p['jaw'] * 1.2])
        jw = world(head(jv))
        meshes.append(('skin', jw, self.jt, np.full(len(self.jv), 1)))
        furs.append((self.jaw_fur, jw, None))
        # Interior de la boca, dientes y lengua (solo se ven al abrirla).
        if p['jaw'] > 0.04:
            j = p['jaw']
            meshes.append(('mouth', world(head(self.sv * np.array([7.5, 4.0, 1.2 + 3.6 * j]) + np.array([self.mouth_x - 9, 0, 27.6 - 1.8 * j]))), self.st, None))
            meshes.append(('tongue', world(head(self.sv * np.array([5.5, 2.4, 1.0]) + np.array([self.mouth_x - 9.5, 0, 25.6 - 4.2 * j]))), self.st, None))
            for s in (-1, 1):
                meshes.append(('tooth', world(head(self.sv * np.array([0.7, 0.95, 2.4]) + np.array([self.mouth_x - 2.6, s * 0.95, 27.6]))), self.st, None))

        # Nariz: piel rosada con dos ventanas en coma.
        nx = self.nose_x
        nose = self.sv * np.array([2.0, 3.1, 2.0]) + np.array([nx - 1.0, 0, 37.0]) + nose_shift
        meshes.append(('nose', world(head(nose)), self.st, None))
        for s in (-1, 1):
            n = (self.sv * np.array([0.8, 1.05, 0.55])) @ rot('x', s * 32).T + np.array([nx + 0.75, s * 1.6, 36.8]) + nose_shift
            meshes.append(('dark', world(head(n)), self.st, None))
        # Surco bajo la nariz y línea de la boca.
        s = np.linspace(0, 1, SEG)
        lines = [np.stack([nx + 0.6 + (self.mouth_x - nx) * s ** 2, 0 * s, 35.4 - 4.6 * s], 1) + nose_shift]
        for side in (-1, 1):
            lines.append(np.stack([self.mouth_x + 0.7 - 8.0 * s ** 1.5, side * (0.2 + 7.6 * s ** 0.8), 30.8 - 1.4 * np.sin(np.pi * s * 0.9)], 1) + nose_shift * 0.6)
        strands = [('line', world(head(np.stack(lines))), np.tile(np.array([0.3, 0.42, 0.45, 0.42, 0.36, 0.28, 0.1]), (3, 1)))]
        wh = self.whiskers + nose_shift * 0.8
        strands.append(('whisker', world(head(wh)), np.tile(np.array([0.19, 0.17, 0.15, 0.13, 0.1, 0.07, 0.03]), (len(wh), 1))))

        # Ojos y párpados.
        for s in (-1, 1):
            c = EYE * np.array([1, s, 1]) - np.array([0, s * 1.0, 0])
            meshes.append(('eye', world(head(self.sv * EYE_R * np.array([1.04, 0.92, 0.96]) + c)), self.st, None))
            rim = self.sv * EYE_R * np.array([1.2, 0.55, 1.12]) + c - np.array([0, s * 1.15, 0])
            meshes.append(('rim', world(head(rim)), self.st, None))
            # Párpado: media esfera que baja girando sobre el ojo.
            a = -60 + 128 * p['blink']
            lid = (self.sv * (EYE_R * 1.09)) @ rot('x', -s * a).T * np.array([1.04, 0.95, 0.98]) + c
            lw = world(head(lid))
            meshes.append(('skin', lw, self.lt, np.zeros(len(lid), int)))
            furs.append((self.lid_fur, lw, None))

        # Orejas: caen hacia afuera y un poco hacia adelante.
        for s in (-1, 1):
            R = rot('z', s * -24) @ rot('x', -s * (58 - 16 * p['ear'])) @ rot('y', -16)
            e = self.ev * np.array([1, 1.0 if s == -1 else -1.0, 1])
            ew = world(head(e @ R.T + EAR * np.array([1, s, 1])))
            meshes.append(('ear', ew, self.et, None))
            tri = self.et if s == 1 else self.et[:, ::-1]
            furs.append((self.ear_fur, ew, None))
            furs.append((self.ear_in, ew, None))

        # Patas.
        spots = {'fl': (29, 12.0, True), 'fr': (29, -12.0, True), 'rl': (-22, 17.0, False), 'rr': (-22, -17.0, False)}
        for key, (fx, fy, front) in spots.items():
            dx, dz, turn = feet[key]
            fv, ft, ffur, claws, long = self.feet[0 if front else 1]
            lv, lt, lfur = self.legs[0 if front else 1]
            sy = 1 if fy > 0 else -1
            hip0 = np.array([22.0, 10.5 * sy, 17]) if front else np.array([-29.0, 13.0 * sy, 17])
            joint = trunk(hip0[None], np.array([0.92 if front else 0.0]))[0]
            foot = np.array([fx + dx, fy * (1 + 0.1 * p['flat']), dz])
            pitch = turn
            if p['tuck']:
                foot = foot + np.array([-3 if front else -2, 0, 0]) * p['tuck']
            if p['rear'] and front:
                # En dos patas las manos quedan recogidas contra el pecho.
                f = min(1, p['rear'] / 30)
                hang = joint + (Rt @ np.array([12.0, -2.0 * sy, -8]))
                foot = foot * (1 - f) + (hang + np.array([dx, 0, dz])) * f
                pitch = pitch - 55 * f
            if p['dangle']:
                d = p['dangle']
                hang = joint + (np.array([9.0, 1.5 * sy, -15]) if front else np.array([12.0, 2.0 * sy, -19])) + np.array([dx, 0, dz])
                foot = foot * (1 - d) + hang * d
                pitch = pitch * (1 - d) + (turn - 62) * d
            Rf = rot('z', sy * 7) @ rot('y', -pitch)
            sc = 1.0
            fw = world(fv * sc @ Rf.T + foot)
            meshes.append(('foot', fw, ft, None))
            furs.append((ffur, fw, None))
            cl = []
            for cx, cy, cz in claws:
                s_ = np.linspace(0, 1, SEG)
                q = np.stack([cx + 2.6 * s_, np.full(SEG, cy), cz - 0.9 * s_ ** 2], 1)
                cl.append(world(q @ Rf.T + foot))
            strands.append(('claw', np.stack(cl), np.tile(np.array([0.62, 0.6, 0.55, 0.48, 0.4, 0.28, 0.08]), (len(cl), 1))))
            ankle = foot + np.array([-long * 0.42, 0, 3.2]) @ Rf.T
            z = joint - ankle
            L = np.linalg.norm(z)
            z = z / L
            xax = unit(np.array([1.0, 0, 0]) - z[0] * z)
            M = np.stack([xax, np.cross(z, xax), z], -1)
            lw = world((lv * np.array([1, 1, L / 14])) @ M.T + ankle)
            meshes.append(('skin', lw, lt, np.full(len(lv), 2 if front else 0)))
            furs.append((lfur, lw, None))
        return meshes, furs, strands
