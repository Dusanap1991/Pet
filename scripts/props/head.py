"""Accesorios de la cabeza: lentes, audífonos, gorros, moño, flor y corona."""
import sys

from lib import *


def glasses():
    g = 20  # distancia entre los ojos
    r = 7.5
    a = np.linspace(0, tau, 160, endpoint=False)
    # Carey oscuro: vetas de color miel.
    shell = mat('#1c100a', rough=0.16, coat=0.8, vcol=True)
    amber, dark = np.array(srgb('#6e3a14')), np.array(srgb('#120a07'))

    def tort(P):
        n = np.clip(noise(P * [1, 1, 1.4], 0.42, 3) * 1.9 + 0.12, 0, 1)[..., None]
        return dark * (1 - n) + amber * n
    for s in (-1, 1):
        path = np.stack([s * g / 2 + r * 1.04 * np.cos(a), np.full_like(a, -0.4) + 0.012 * (r * np.cos(a)) ** 2 * 0.3, r * 0.98 * np.sin(a) + 0.35 * np.sin(a) ** 2], 1)
        P = sweep(path, rrect(1.75, 1.7, 0.75), closed=True)
        grid(P, shell, close_u=True, close_v=True, col=tort(P))
        q = np.linspace(0, 1, 24)
        L = np.stack([s * g / 2 + np.outer(q, np.cos(a)) * r * 1.03, -0.5 + 0.016 * (np.outer(q, np.ones_like(a)) * r) ** 2, np.outer(q, np.sin(a)) * r * 0.98 + 0.3], -1)
        grid(L, lens_mat(), close_v=True)
        # Esquina con su remache y patilla hacia atrás.
        x = s * (g / 2 + r)
        P = sweep(spline([(x - s * 0.5, -0.4, 2.8), (x + s * 1.4, -0.3, 3.1), (x + s * 2.4, 0.8, 3.1), (x + s * 3.0, 6, 2.9), (x + s * 3.2, 14, 2.4)], 60), rrect(1.0, 2.5, 0.6), up=(0, 0, 1))
        grid(P, shell, close_v=True, col=tort(P))
        grid(ball((x + s * 0.7, -1.35, 3.1), (0.42, 0.18, 0.42), 14), mat('#d8c9a8', rough=0.25, metal=1), close_v=True)
        grid(ball((s * 3.0, 0.7, -1.6), (0.55, 0.7, 1.5), 14), mat('#e9e0d2', rough=0.2, sss=0.3), close_v=True)
    P = sweep(spline([(-g / 2 + r * 0.93, -0.5, 2.2), (-1.4, -0.95, 3.4), (1.4, -0.95, 3.4), (g / 2 - r * 0.93, -0.5, 2.2)], 50), rrect(1.55, 1.5, 0.75))
    grid(P, shell, close_v=True, col=tort(P))
    shoot('lentes', (-24, 24, -11, 12), 11, elev=5, fade=(19, 23.5))


def headphones(sp):
    half, top, ear = {'dog': (19.4, 11.6, -1.5), 'cuy': (17.6, 18.6, 6)}[sp]
    leather = mat('#26272b', rough=0.55, bump=('noise', 26, 0.35), vary=0.12)
    plastic = mat('#2f3238', rough=0.32, coat=0.25, vary=0.05)
    steel = mat('#c9ccd2', rough=0.22, metal=1)
    accent = mat('#b9bdc6', rough=0.28, metal=1, aniso=0.6)
    a = np.linspace(math.pi * 0.985, math.pi * 0.015, 120)
    k = top - ear
    arc = np.stack([half * 1.02 * np.sign(np.cos(a)) * abs(np.cos(a)) ** 0.82, np.zeros_like(a), ear + 2.5 + (k - 1.4) * np.sin(a) ** 0.86], 1)
    grid(sweep(arc, rrect(0.8, 4.6, 0.6)), plastic, close_v=True)
    # Almohadilla de arriba, abombada entre costuras.
    i = slice(26, 94)
    t = np.linspace(0, 1, 68)
    puff = 0.86 + 0.14 * abs(np.sin(t * math.pi * 7)) ** 0.5
    puff = puff * np.clip(np.sin(t * math.pi) * 5, 0, 1) ** 0.5
    pad = arc[i] - [0, 0, 0.55]
    grid(sweep(pad, rrect(2.3, 5.4, 0.9), scale=np.stack([puff, 0.8 + 0.2 * puff], 1)), leather, close_v=True)
    for s in (-1, 1):
        e = group()
        # La copa, de lado: cojín contra la oreja, aro metálico y tapa.
        def turn(P):
            P = np.asarray(P)
            return np.stack([P[..., 2] * s, P[..., 0], P[..., 1]], -1)
        prof = [(3.2, -1.9), (4.4, -2.15), (5.6, -1.8), (6.2, -0.8), (6.0, 0.25), (5.4, 0.6)]
        P = turn(lathe(spline(prof, 40)))
        grid(P * [1, 0.86, 1.12], leather, close_v=True, parent=e)
        P = turn(lathe(spline([(5.5, 0.35), (6.05, 0.7), (6.1, 1.3), (5.7, 1.75)], 24)))
        grid(P * [1, 0.86, 1.12], accent, close_v=True, parent=e)
        P = turn(lathe(spline([(5.75, 1.6), (5.5, 2.6), (4.4, 3.35), (2.4, 3.6), (0.02, 3.65)], 40)))
        grid(P * [1, 0.86, 1.12], plastic, close_v=True, parent=e)
        P = turn(lathe([(2.0, 3.62), (1.9, 3.85), (0.02, 3.9)]))
        grid(P * [1, 0.86, 1.12], accent, close_v=True, parent=e)
        e.location = (s * (half - 0.2) * U, 0, ear * U)
        e.rotation_euler = (0, math.radians(-7 * s), math.radians(24 * s))
        # Horquilla metálica que baja de la banda.
        grid(sweep(spline([(s * (half + 0.25), 0, ear + 4.2), (s * (half + 1.7), 0, ear + 4.6), (s * (half + 2.7), 0, ear + 2.6), (s * (half + 2.6), 0, ear - 0.5)], 40), rrect(0.6, 2.4, 0.7)), steel, close_v=True)
    shoot(f'audifonos-{sp}', (-27, 27, -14, 25), 10, elev=6)


def cone_hat(mat_cloth, stripes=None, spine=None, radii=None, wrinkle=0.7, seed=0):
    """Gorro que cae hacia atrás (izquierda)."""
    n, m = 150, 180
    path = spline(spine, n)
    r = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(radii)), radii)
    r = np.convolve(np.pad(r, 8, 'edge'), np.ones(17) / 17, 'valid')
    a = np.linspace(0, tau, m, endpoint=False)
    P = sweep(path, np.stack([np.cos(a), np.sin(a)], 1), scale=r)
    N = normals(P)
    v = np.linspace(0, 1, n)[:, None]
    # Pliegues: donde se dobla, y arrugas largas de la tela.
    bend = np.exp(-((v - 0.42) / 0.16) ** 2)
    f = noise(P, 0.16, seed) * 1.5 + noise(P * [1, 1, 2.2], 0.36, seed + 9) * 0.7
    f = f + bend * np.sin(v * 58 + noise(P, 0.12, seed + 4) * 5) * 0.55 * np.clip(np.cos(a)[None] * 0.5 + 0.6, 0, 1)
    P = P + N * (f * wrinkle * np.clip(v * 7, 0, 1) * np.clip(r[:, None] / 7, 0.25, 1))[..., None]
    col = None
    if stripes:
        c = [np.array(srgb(h)) for h in stripes]
        w = np.clip(np.sin(a * 13 + 0.5)[None] * 4 - 0.6, 0, 1)[..., None]
        col = np.broadcast_to(c[0] * (1 - w) + c[1] * w, (n, m, 3))
    return P, grid(P, mat_cloth, close_v=True, col=col, uv=(60, 60))


SPINE = [(0.4, 0, -1), (0.5, 0, 5), (-0.6, 0, 10.4), (-4.4, 0, 14.6), (-10, 0, 15.4), (-15, 0, 11.6), (-17.2, 0, 5), (-17.4, 0, -0.5)]
RADII = [11.6, 10.4, 8.2, 5.6, 3.9, 2.9, 2.1, 1.3]


def turned(side, front=52):
    """Todo lo de la escena (menos luces) gira para verse de frente."""
    g = group()
    for o in list(bpy.context.scene.objects):
        if o.type in ('MESH', 'CURVES') and o.parent is None:
            o.parent = g
    if not side:
        g.rotation_euler = (0, 0, math.radians(front))
    return g


def nightcap(side):
    P, _ = cone_hat(mat(rough=0.85, sheen=0.35, vcol=True, bump=('weave', 1, 0.35), vary=0.07), ['#34496f', '#d2ccc0'], SPINE, RADII, seed=2)
    # Vuelta de polar.
    a = np.linspace(-0.5 * math.pi, 1.5 * math.pi, 40, endpoint=False)
    path = np.stack([12.1 * np.cos(np.linspace(0, tau, 200, endpoint=False)), 11.6 * np.sin(np.linspace(0, tau, 200, endpoint=False)), np.zeros(200)], 1)
    cuff = sweep(path, np.stack([1.45 * np.cos(a), 2.5 * np.sin(a)], 1), up=(0, 0, 1), closed=True)
    cuff += normals(np.concatenate([cuff]), True) * (noise(cuff, 0.3, 5) * 0.55)[..., None]
    fleece = mat('#fff8ec', rough=0.8, sheen=0.3, emit=0.1)
    grid(cuff, fleece, close_u=True, close_v=True)
    p, n = scatter(np.concatenate([cuff, cuff[:1]]), 26000)
    c0 = np.array([0, 0, 0])
    n = np.where(((p - c0) * [1, 1, 0] * n).sum(1, keepdims=True) + n[:, 2:3] * 0 < -99, -n, n)
    out = p - path[np.argmin(((p[:, None, :2] - path[None, ::4, :2]) ** 2).sum(-1), 1) * 4]
    hair(p, out / (np.linalg.norm(out, axis=1, keepdims=True) + 1e-9), fleece, length=0.85, radius=0.05, messy=0.6, curl=0.3)
    fluff((-17.5, 0, -2.4), 2.9, 9000, fleece, length=1.7)
    turned(side)
    shoot(f'dormir-{"lado" if side else "frente"}', (-24, 18, -8, 23), 10, elev=7)


def santa(side):
    P, _ = cone_hat(mat('#8c0b15', rough=0.85, sheen=0.25, bump=('noise', 40, 0.25), vary=0.12), None, SPINE, RADII, seed=11)
    grid_path = np.linspace(0, tau, 200, endpoint=False)
    path = np.stack([12.2 * np.cos(grid_path), 11.7 * np.sin(grid_path), np.full(200, 0.2)], 1)
    a = np.linspace(0, tau, 40, endpoint=False)
    cuff = sweep(path, np.stack([1.5 * np.cos(a), 2.5 * np.sin(a)], 1), up=(0, 0, 1), closed=True)
    white = mat('#fffdf8', rough=0.8, sheen=0.3, emit=0.1)
    grid(cuff, white, close_u=True, close_v=True)
    p, n = scatter(np.concatenate([cuff, cuff[:1]]), 30000)
    out = p - path[np.argmin(((p[:, None, :2] - path[None, ::4, :2]) ** 2).sum(-1), 1) * 4]
    hair(p, out / (np.linalg.norm(out, axis=1, keepdims=True) + 1e-9), white, length=1.9, radius=0.05, messy=0.5, droop=0.25, curl=0.22)
    fluff((-17.5, 0, -2.6), 3.1, 11000, white, length=2.2)
    turned(side)
    shoot(f'navidad-{"lado" if side else "frente"}', (-24, 18, -8, 23), 10, elev=7)


def witch(side):
    felt = mat('#1d1626', rough=0.9, sheen=0.55, bump=('noise', 34, 0.5), vary=0.25)
    n, m = 150, 180
    path = spline([(0.4, 0, -0.5), (0.5, 0, 6), (0, 0, 12), (-2, 0, 17.5), (-6, 0, 21), (-9.6, 0, 20.4)], n)
    r = np.interp(np.linspace(0, 1, n), [0, 0.2, 0.45, 0.7, 0.88, 1], [10.6, 8.6, 5.8, 3.4, 1.9, 0.5])
    a = np.linspace(0, tau, m, endpoint=False)
    P = sweep(path, np.stack([np.cos(a), np.sin(a)], 1), scale=r)
    v = np.linspace(0, 1, n)[:, None]
    f = noise(P, 0.2, 4) * 1.1 + np.sin(v * 46 + noise(P, 0.16, 2) * 6) * 0.45 * np.exp(-((v - 0.6) / 0.22) ** 2)
    P = P + normals(P) * (f * np.clip((v - 0.17) * 6, 0, 1) * np.clip(r[:, None] / 5, 0.2, 1))[..., None]
    grid(P, felt, close_v=True)
    q = np.linspace(0, 1, 50)[:, None]
    R = 10.2 + q * 8.6
    wave = (np.sin(a * 2 + 0.6) * 1.1 + np.sin(a * 3 + 2) * 0.7)[None] * q ** 1.6
    for dz, c in ((0, 1), (-0.45, 1)):
        B = np.stack([R * np.cos(a), R * np.sin(a) * 0.96, wave + q * 0.8 + dz + 0 * a], -1)
        grid(B, felt, close_v=True)
    edge = np.stack([18.8 * np.cos(a), 18.8 * np.sin(a) * 0.96, wave[-1] + 0.58], 1)
    grid(sweep(edge, rrect(0.8, 0.8, 1), up=(0, 0, 1), closed=True), felt, close_u=True, close_v=True)
    # Cinta de raso y hebilla.
    z = np.linspace(0.2, 3.9, 20)[:, None]
    rad = 11.15 - z * 0.42 + 0.12 * np.sin(z * 3)
    grid(np.stack([rad * np.cos(a) + 0.4, rad * np.sin(a), z + 0 * a], -1), mat('#c2601a', rough=0.35, sheen=0.3, aniso=0.5, bump=('noise', 12, 0.12)), close_v=True)
    gold = mat('#e2ac45', rough=0.24, metal=1, bump=('noise', 20, 0.06))
    for yaw in ((-60 if side else -52 - 90),):
        fr = np.array([(-2.4, 0.3), (2.4, 0.3), (2.4, 4.1), (-2.4, 4.1)], float)
        L = np.concatenate([np.linspace(fr[i], fr[(i + 1) % 4], 24, endpoint=False) for i in range(4)])
        th = math.radians(yaw) + L[:, 0] / 10
        ring = np.stack([11.3 * np.cos(th) + 0.4 - (L[:, 1] - 2) * 0.4 * np.cos(th), 11.3 * np.sin(th) - (L[:, 1] - 2) * 0.4 * np.sin(th), L[:, 1]], 1)
        grid(sweep(ring, rrect(0.85, 0.85, 0.8), up=(math.cos(th.mean()), math.sin(th.mean()), 0.2), closed=True), gold, close_u=True, close_v=True)
    turned(side)
    shoot(f'bruja-{"lado" if side else "frente"}', (-22, 22, -8, 26), 9, elev=8)


def bow():
    satin = mat('#b3144a', rough=0.33, sheen=0.35, aniso=0.45, coat=0.05, bump=('noise', 9, 0.07), vary=0.06)
    s = np.linspace(0, 1, 120)[:, None]
    w = np.linspace(-1, 1, 70)[None]
    for side in (-1, 1):
        x = 11.2 * np.sin(math.pi * s) ** 0.85 * (1 - 0.05 * w ** 2)
        far = np.clip(x / 11.2, 0, 1)
        y = -2.9 * np.sin(tau * s) * (1 - 0.25 * w ** 2) * far ** 0.4 - 0.4
        hw = 1.6 + 4.6 * far ** 0.8
        z = w * hw + 0.7 * far + 0.5 * np.sin(math.pi * s) * w * 0
        fold = np.cos(w * 7.5 + side) * 0.75 * np.exp(-(x / 5.2) ** 2) + np.cos(w * 4 + s * 3) * 0.28 * far
        P = np.stack([side * x, y + fold * np.sign(np.cos(math.pi * s)) * -1, z], -1)
        P[..., 2] += noise(P, 0.18, side) * 0.7 * far
        grid(P, satin, uv=(40, 90))
        # Cola de la cinta, cortada en V.
        t = np.linspace(0, 1, 80)[:, None]
        q = np.linspace(-1, 1, 40)[None]
        ln = 10.5 - 2.2 * (1 - abs(q))
        cx = side * (0.8 + 6.4 * t ** 0.9)
        cz = -t * ln
        hw = 1.3 + 1.5 * t
        T = np.stack([cx + q * hw * 0.92, 0.6 - 1.5 * np.sin(t * 5 + side) * t + np.cos(q * 5) * 0.35 * (1 - t), cz + q * hw * 0.42 * side], -1)
        grid(T, satin, uv=(20, 60))
    a = np.linspace(0, tau, 90, endpoint=False)
    z = np.linspace(-1, 1, 50)[:, None]
    rr = 1 + 0.16 * z ** 2
    fold = 0.08 * np.cos(z * 7) + 0.05 * np.cos(a * 5)
    grid(np.stack([(2.35 * rr + fold) * np.cos(a), (2.2 * rr + fold) * np.sin(a) - 0.5, z * 2.9 + 0 * a], -1), satin, close_v=True, uv=(20, 20))
    g = turned(True)
    g.rotation_euler = (0, math.radians(-9), 0)
    shoot('mono', (-14, 14, -13, 9), 14, elev=3)


def flower():
    pet = mat('#f6f3ee', rough=0.55, sss=0.35, vcol=True, bump=('rib', 9, 0.18), sheen=0.15)
    w = np.linspace(-1, 1, 24)[None]
    t = np.linspace(0, 1, 50)[:, None]
    base, tip = np.array(srgb('#d9d59a')), np.array(srgb('#fffdfa'))
    for ring, (count, L, lift, off) in enumerate([(16, 9.6, 0.5, 0), (15, 8.6, 1.5, 0.21), (12, 6.8, 2.6, 0.1)]):
        for i in range(count):
            th = tau * i / count + off + rng.normal(0, 0.05)
            ln = L * rng.uniform(0.93, 1.05)
            hw = 1.5 * np.sin(np.clip(t * 0.93 + 0.07, 0, 1) * math.pi) ** 0.55 * rng.uniform(0.9, 1.08)
            rad = 1.6 + t * ln
            up = lift + 1.9 * np.sin(t * 2.2 + rng.uniform(-0.2, 0.2)) - 1.5 * t ** 2.5 * rng.uniform(0.6, 1.5) + 0.42 * w ** 2 * hw + 0.07 * np.cos(w * 9)
            X = rad
            Y = w * hw
            cs, sn = math.cos(th), math.sin(th)
            P = np.stack([X * cs - Y * sn, -(up + 0 * w), X * sn + Y * cs], -1)
            k = np.clip(t * 4, 0, 1)[..., None]
            grid(P, pet, col=np.broadcast_to(base * (1 - k) + tip * k, (50, 24, 3)), uv=(1, 1))
    core = mat('#d08a12', rough=0.7, sss=0.2)
    grid(ball((0, -2.0, 0), (3.1, 1.9, 3.1), 30), core, close_v=True)
    n = 420
    i = np.arange(n)
    r = np.sqrt((i + 0.5) / n)
    th = i * 2.399963
    d = np.stack([r * np.cos(th) * 3.0, -2.0 - 1.85 * np.sqrt(1 - r ** 2 * 0.96), r * np.sin(th) * 3.0], 1)
    N = np.stack([d[:, 0] / 3, -np.sqrt(np.clip(1 - r ** 2, 0.05, 1)), d[:, 2] / 3], 1)
    y1, y2 = mat('#f2b81e', rough=0.6, sss=0.2), mat('#b3650c', rough=0.7)
    for j in range(n):
        s = 0.21 if r[j] < 0.45 else 0.27
        grid(ball(d[j] + N[j] * 0.12, s, 7), y2 if r[j] < 0.4 and j % 2 else y1, close_v=True)
    g = turned(True)
    g.rotation_euler = (math.radians(10), 0, math.radians(-8))
    shoot('flor', (-13, 13, -13, 13), 12, elev=3)


def cap(side):
    cloth = mat('#23324c', rough=0.88, sheen=0.15, bump=('weave', 1, 0.5), vary=0.12)
    dark = mat('#1a2740', rough=0.88, sheen=0.25, bump=('weave', 1, 0.5), vary=0.1)
    thread = mat('#c9d3e2', rough=0.7)
    a = np.linspace(0, tau, 240, endpoint=False)
    t = np.linspace(0, math.pi / 2, 90)[:, None]
    # Copa de seis paneles, con el frente más alto.
    front = np.clip(np.cos(a), 0, 1)[None]
    rx = 11.9 * np.cos(t) ** 0.8
    h = 11.4 + 1.1 * front * np.sin(t * 2)
    seam = np.min(abs(((a[:, None] - np.arange(6) * tau / 6 - tau / 12 + math.pi) % tau) - math.pi), 1)[None]
    groove = -0.28 * np.exp(-(seam * np.maximum(rx, 1.5) / 0.32) ** 2)
    rr = rx + groove + noise(np.stack([rx * np.cos(a), rx * np.sin(a), h * np.sin(t) + 0 * a], -1), 0.17, 3) * 0.55 * np.sin(t * 2)
    P = np.stack([rr * np.cos(a) * 1.0, rr * np.sin(a) * 0.95, h * np.sin(t) ** 0.94 + 0 * a], -1)
    grid(P, cloth, close_v=True, uv=(150, 60))
    # Costuras dobles.
    for k in range(6):
        base = tau * k / 6 + tau / 12
        for o in (-1, 1):
            for q in np.linspace(0.05, 1.42, 34):
                R = 11.9 * math.cos(q) ** 0.8
                th = base + o * 0.55 / max(R, 1.2)
                f = max(0, math.cos(th))
                z = (11.4 + 1.1 * f * math.sin(2 * q)) * math.sin(q) ** 0.94
                q2 = q + 0.022
                R2 = 11.9 * math.cos(q2) ** 0.8
                z2 = (11.4 + 1.1 * f * math.sin(2 * q2)) * math.sin(q2) ** 0.94
                p1 = np.array([(R + 0.08) * math.cos(th), (R + 0.08) * math.sin(th) * 0.95, z])
                p2 = np.array([(R2 + 0.08) * math.cos(th), (R2 + 0.08) * math.sin(th) * 0.95, z2])
                grid(sweep(np.linspace(p1, p2, 4), rrect(0.16, 0.16, 1, 8), up=(0.3, 0.2, 1)), thread, close_v=True)
    grid(ball((0, 0, 11.5), (1.35, 1.35, 0.75), 20), dark, close_v=True)
    # Visera curva con pespuntes.
    b = np.linspace(-1.12, 1.12, 120)[None]
    q = np.linspace(0, 1, 50)[:, None]

    def visor(q, b, dz=0):
        L = 10.2 * np.clip(np.cos(b * math.pi / 2 / 1.125), 0, 1) ** 0.7
        R = 11.4 + q * L
        X = 11.4 * np.cos(b) + q * L * np.cos(b * 0.55)
        Y = 11.4 * np.sin(b) * 0.95 + q * L * np.sin(b * 0.55) * 0.75
        f = q * L / 10.2
        Z = 0.6 - f * 1.5 - 0.017 * Y ** 2 * f ** 0.8 + dz
        return np.stack([X, Y, Z], -1)
    grid(visor(q, b, 0.35), cloth, uv=(110, 40))
    grid(visor(q, b, -0.35), dark, uv=(110, 40))
    e = visor(np.array([[1.0]]), b)[0]
    grid(sweep(e, rrect(0.75, 0.75, 1), up=(0, 0, 1)), cloth, close_v=True)
    for k in np.linspace(0.18, 0.92, 6):
        ln = visor(np.array([[k]]), np.linspace(-1.0, 1.0, 150)[None], 0.4)[0]
        for i in range(0, 148, 3):
            grid(sweep(ln[i:i + 3], rrect(0.13, 0.13, 1, 8), up=(0, 0, 1)), thread, close_v=True)
    turned(side, 68 - 90)
    if not side:
        bpy.context.scene.objects['grupo'].rotation_euler = (0, 0, math.radians(-68))
    shoot(f'gorra-{"lado" if side else "frente"}', (-16, 26, -9, 16), 10, elev=9)


def crown(side):
    gold = mat('#f0b544', rough=0.19, metal=1, bump=('noise', 16, 0.05))
    a = np.linspace(0, tau, 480, endpoint=False)
    k = 8
    ph = (a * k / tau) % 1
    peak = 4.6 + 6.2 * (1 - np.abs(ph * 2 - 1)) ** 1.5
    z = np.linspace(0, 1, 60)[:, None]
    flare = 9.6 + 1.7 * (z * peak / 10.8) ** 1.5
    rel = 0
    outer = np.stack([(flare + rel) * np.cos(a), (flare + rel) * np.sin(a), z * peak], -1)
    inner = np.stack([(flare - 0.7) * np.cos(a), (flare - 0.7) * np.sin(a), z * peak], -1)
    grid(np.concatenate([outer, inner[::-1]]), gold, close_u=True, close_v=True)
    circle = lambda r, zz: np.stack([r * np.cos(a), r * np.sin(a), np.full_like(a, zz)], 1)
    for r, zz, w in ((9.85, 0.1, 0.95), (10.02, 3.9, 0.5)):
        # Cordón retorcido.
        s = 1 + 0.22 * abs(np.sin(a * 40))
        grid(sweep(circle(r, zz), rrect(w, w, 1), up=(0, 0, 1), closed=True, scale=s), gold, close_u=True, close_v=True)
    pearl = mat('#f7efe2', rough=0.16, coat=0.6, sss=0.3, sheen=0.1)
    ruby = mat('#c3062a', rough=0.05, coat=1, trans=0.35, spec=0.8)
    saph = mat('#0c46b8', rough=0.05, coat=1, trans=0.35, spec=0.8)
    for i in range(k):
        th = tau * (i + 0.5) / k
        grid(ball((11.3 * math.cos(th), 11.3 * math.sin(th), 11.3), 0.95, 20), pearl, close_v=True)
        for j, off in enumerate((0, 0.5)):
            tt = tau * (i + off) / k + tau / k / 2
            c = np.array([10.05 * math.cos(tt), 10.05 * math.sin(tt), 2.0])
            size = 1.25 if off == 0 else 0.62
            o = grid(ball((0, 0, 0), (0.62, size * 0.86, size), 24), (ruby if i % 2 else saph) if off == 0 else pearl, close_v=True)
            o.location, o.rotation_euler = c * U, (0, 0, tt)
            if off == 0:
                y = np.linspace(0, tau, 60, endpoint=False)
                o = grid(sweep(np.stack([np.zeros(60), 1.18 * np.cos(y), 1.36 * np.sin(y)], 1), rrect(0.36, 0.5, 1), up=(1, 0, 0), closed=True), gold, close_u=True, close_v=True)
                o.location, o.rotation_euler = c * U, (0, 0, tt)
    turned(side, 22.5)
    shoot(f'corona-{"lado" if side else "frente"}', (-14, 14, -4, 15), 13, elev=9)


JOBS = {
    'lentes': glasses, 'audifonos-dog': lambda: headphones('dog'), 'audifonos-cuy': lambda: headphones('cuy'), 'mono': bow, 'flor': flower,
    **{f'{n}-{"lado" if s else "frente"}': (lambda f=f, s=s: f(s)) for n, f in (('dormir', nightcap), ('navidad', santa), ('bruja', witch), ('gorra', cap), ('corona', crown)) for s in (True, False)},
}

if __name__ == '__main__':
    for name in sys.argv[1:] or JOBS:
        reset()
        JOBS[name]()
