"""Su rincón y su comida: camas, plato, juguetes, pelota, premios y teclados."""
import sys

from lib import *

A = np.linspace(0, tau, 240, endpoint=False)


def oval(a, w, d, p=3.4):
    """Contorno de la cama: óvalo tirando a rectángulo."""
    c, s = np.cos(a), np.sin(a)
    return np.stack([w * np.sign(c) * abs(c) ** (2 / p), d * np.sign(s) * abs(s) ** (2 / p)], 1)


def ground_shadow():
    """La sombra de apoyo la pone la app; aquí solo el rebote de luz del piso."""
    li = bpy.data.lights.new('piso', 'AREA')
    li.size, li.energy = 20, 160
    o = bpy.data.objects.new('piso', li)
    o.location = (0, -6, -9)
    o.rotation_euler = (math.radians(180 - 25), 0, 0)
    bpy.context.scene.collection.objects.link(o)


def bed(kind):
    # Medidas del dibujo de la app: 210 de ancho. Escala 1/6 para la luz.
    k = 1 / 6
    look = {
        'classic': dict(shell=mat('#8f6f4d', rough=0.9, sheen=0.2, bump=('rib', 1, 1.0), vary=0.12), cushion='#fff3dc', plush=2.6),
        'blue': dict(shell=mat('#ffffff', rough=0.85, sheen=0.3, vcol=True, bump=('weave', 1, 0.55), vary=0.1), cushion='#eef2fb', plush=2.2),
        'cloud': dict(shell=mat('#d5dbe8', rough=0.8, sheen=0.3, sss=0.4), cushion='#d9d6ee', plush=2.4),
        'royal': dict(shell=mat('#6a0f2a', rough=0.62, sheen=1, sheen_rough=0.25, bump=('noise', 9, 0.12), vary=0.16), cushion='#f2cf7c', plush=0),
    }[kind]
    W, D, R = (92, 44, 12.5) if kind != 'cloud' else (89, 41, 11)
    bpy.context.scene.cycles.samples = 40
    m = 90
    b = np.linspace(0, tau, m, endpoint=False)
    out = oval(A, W, D)
    # Respaldo más alto atrás, borde bajo adelante (por donde entra).
    back = np.clip(out[:, 1] / D * 0.5 + 0.5, 0, 1)
    high = 0.86 + 0.6 * back ** 1.5
    path = np.stack([out[:, 0], out[:, 1], R * high], 1)
    prof = np.stack([R * np.cos(b), R * np.sin(b)], 1)
    P = sweep(path, prof, up=(0, 0, 1), closed=True, scale=np.stack([np.full_like(high, 0.98), high], 1))
    N = normals(np.concatenate([P[-1:], P, P[:1]]))[1:-1]
    c = P - path[:, None]
    N *= np.sign((N * c).sum(-1, keepdims=True))
    f = noise(P, 0.045, 3) * 2.6 + noise(P, 0.12, 8) * 1.1
    # Costuras cada tanto: la tela se hunde y se frunce alrededor.
    seams = 14 if kind != 'cloud' else 17
    ph = (np.arange(240) / 240 * seams + 0.5) % 1
    dist = np.minimum(ph, 1 - ph)[:, None]
    if kind == 'cloud':
        f += (np.sqrt(np.clip(dist * 2, 0, 1)) - 0.72) * 10
    elif kind == 'royal':
        f += -3.0 * np.exp(-(dist / 0.05) ** 2) + 0.9 * np.cos(b * 9)[None] * np.exp(-(dist / 0.14) ** 2)
    else:
        f += -1.4 * np.exp(-(dist / 0.035) ** 2) + 0.45 * np.cos(b * 11 + 1)[None] * np.exp(-(dist / 0.12) ** 2)
    P = P + N * f[..., None]
    P[..., 2] = np.maximum(P[..., 2], 0.3 + 0.25 * noise(P * [1, 1, 0], 0.1))
    col = None
    if kind == 'blue':
        navy, pale = np.array(srgb('#2a3b5c')), np.array(srgb('#d6def0'))
        col = np.broadcast_to(navy, P.shape).copy()
    # Dos mitades: la de adelante tapa a la mascota cuando está adentro.
    front = np.arange(120, 241) % 240
    rear = np.arange(0, 121)
    parts = {}
    uv = {'classic': (44, 1), 'blue': (110, 420), 'cloud': (1, 1), 'royal': (20, 80)}[kind]
    for name, idx in (('front', front), ('rear', rear)):
        o = grid(P[idx] * k, look['shell'], close_v=True, col=None if col is None else col[idx], uv=(uv[0], uv[1]))
        parts[name] = [o]
    if kind == 'cloud':
        fur = mat('#eceff6', rough=0.75, emit=0.03)
        for name, idx in (('front', front), ('rear', rear)):
            p, n = scatter(P[idx], 30000)
            cc = path[np.argmin(((p[:, None] - path[None, ::4]) ** 2).sum(-1), 1) * 4]
            n *= np.sign(((p - cc) * n).sum(1, keepdims=True))
            parts[name].append(hair(p * k, n, fur, length=3.6 * k, radius=0.3 * k, droop=0.35, messy=0.55, curl=0.22, seg=5))
    if kind == 'royal':
        gold = mat('#e2ab48', rough=0.32, metal=0.85, bump=('noise', 30, 0.2))
        for ang, name in ((1.9, 'x'),):
            # Cordón dorado por el canto de arriba y por abajo.
            for up_a in (math.pi * 0.36, -math.pi * 0.30):
                j = int((up_a % tau) / tau * m)
                line = P[:, j] + N[:, j] * 0.9
                for nm, idx in (('front', front), ('rear', rear)):
                    L = line[idx]
                    fine = spline(L, len(L) * 6)
                    s = 1 + 0.25 * abs(np.sin(np.arange(len(fine)) * 0.62))
                    parts[nm].append(grid(sweep(fine * k, rrect(2.0 * k, 2.0 * k, 1, 12), up=(0, 0, 1), scale=s), gold, close_v=True))
        # Escudo: una corona chica de metal, al centro del borde.
        pts = np.array([(-7, 0), (-8.6, 7.4), (-3.8, 4), (0, 10), (3.8, 4), (8.6, 7.4), (7, 0)], float)
        e = np.concatenate([np.linspace(pts[i], pts[(i + 1) % 7], 14, endpoint=False) for i in range(7)])
        mid = np.array([0, 3.0])
        rings = []
        for q, dy in ((1.0, 0), (1.0, -1.5), (0.86, -2.6), (0.0, -3.0)):
            r = mid + (e - mid) * q
            rings.append(np.stack([r[:, 0], np.full(len(r), -D - R * 0.94 + dy), r[:, 1] + 8], 1))
        parts['front'].append(grid(np.array(rings) * k, mat('#f0bd55', rough=0.24, metal=1), close_v=True))
        for x, z in ((-8.6, 8), (0, 10.7), (8.6, 8)):
            parts['front'].append(grid(ball(np.array((x, -D - R * 0.94 - 1.4, z + 8)) * k, 1.35 * k, 16), mat('#f7efe2', rough=0.15, coat=0.6), close_v=True))
    if kind == 'blue':
        # Estrellas bordadas y ribete claro.
        thread = mat('#f3e2ae', rough=0.6, sheen=0.4, bump=('noise', 60, 0.6))
        for x, r in ((-52, 4.2), (0, 5.6), (52, 4.2)):
            i = int(np.argmin(((P[..., 0] - x) ** 2 + (P[..., 1] + D + R) ** 2 * 0.5 + (P[..., 2] - 11) ** 2).reshape(-1)))
            q = P.reshape(-1, 3)[i]
            t = np.linspace(0, tau, 60, endpoint=False)
            w = abs(((t - math.pi / 2) * 5 / tau) % 1 - 0.5) * 2
            sr = r * 0.45 / (1 - 0.55 * w ** 0.9)
            st = [np.stack([q[0] + sr * u * np.cos(t), q[1] - v + 0 * t - 0, q[2] + sr * u * np.sin(t)], 1) for u, v in ((1.06, -0.6), (1, 0.7), (0.6, 1.0), (0, 1.1))]
            parts['front'].append(grid(np.array(st) * k, thread, close_v=True))
        j = int((math.pi * 0.42) / tau * m)
        for nm, idx in (('front', front), ('rear', rear)):
            L = spline((P[:, j] + N[:, j] * 0.5)[idx], len(idx) * 3)
            parts[nm].append(grid(sweep(L * k, rrect(1.7 * k, 1.7 * k, 1, 12), up=(0, 0, 1)), mat('#e6ecf7', rough=0.7, sheen=0.3), close_v=True))
    # Cojín: más alto al centro, marcado donde se acuesta.
    n = 60
    q = np.linspace(0, 1, n)[:, None]
    base = oval(A, W - 6, D - 5)
    X, Y = base[:, 0] * q, base[:, 1] * q
    Z = 12.5 + 3.2 * (1 - q ** 4) - 2.0 * np.exp(-((X / 55) ** 2 + ((Y + 3) / 20) ** 2))
    C = np.stack([X, Y, Z + 0 * X], -1)
    C[..., 2] += noise(C, 0.05, 6) * 1.5 + noise(C, 0.13, 2) * 0.7
    if kind == 'royal':
        # Capitoné de raso con botones.
        g = 19.0
        rows = []
        for iy in range(-3, 4):
            for ix in range(-6, 7):
                rows.append(((ix + 0.5 * (iy % 2)) * g, iy * g * 0.62))
        T = np.array(rows)
        d = np.sqrt(((C[..., None, 0] - T[:, 0]) ** 2 + ((C[..., None, 1] - T[:, 1]) * 1.3) ** 2))
        C[..., 2] += 2.6 * np.clip(d.min(-1) / 9, 0, 1) ** 0.6 - 1.4
        satin = mat(look['cushion'], rough=0.36, sheen=0.5, aniso=0.3, bump=('noise', 6, 0.12), vary=0.05)
        grid(C * k, satin, close_v=True)
    else:
        plush = mat(look['cushion'], rough=0.8, sheen=0.2, emit=0.07)
        grid(C * k, plush, close_v=True)
        p, nn = scatter(C, 45000)
        nn *= np.sign(nn[:, 2:3])
        hair(p * k, nn, plush, length=look['plush'] * k, radius=0.24 * k, messy=0.7, curl=0.55, droop=0.2, seg=5)
    ground_shadow()
    shoot(f'cama-{kind}', (-108 * k, 108 * k, -17.6 * k, 53 * k), 800 / (216 * k), elev=17, part=parts['front'], part_name=f'cama-{kind}-borde')


def steel():
    return mat('#d3d6da', rough=0.2, metal=1, aniso=0.55, bump=('noise', 5, 0.015))


def bowl():
    s = steel()
    o = [(13.4, 0.5), (14.6, 1.0), (15.0, 2.2), (14.2, 6), (13.0, 9.4), (12.7, 10.2), (12.9, 10.8), (12.6, 11.2)]
    i = [(12.6, 11.2), (12.2, 11.0), (11.6, 9.6), (10.6, 6.4), (9.0, 4.4), (5, 3.6), (0.02, 3.5)]
    outer = lathe(spline(o, 60), 160)
    inner = lathe(spline(i, 50), 160)
    outer[..., 2] *= 0.74
    inner[..., 2] *= 0.74
    f = grid(outer, s, close_v=True)
    rubber = grid(lathe([(12.6, 0.1), (14.2, 0.05), (14.9, 0.4), (14.7, 1.1), (14.0, 1.2)], 160), mat('#23262b', rough=0.7), close_v=True)
    grid(inner, s, close_v=True)
    # Huesito grabado al frente.
    ground_shadow()
    shoot('plato', (-16, 16, -5.9, 13.4), 14, elev=22, part=[f, rubber], part_name='plato-frente')


def food(kind):
    """El montón de comida, para poner entre el fondo y el frente del plato."""
    n = 230 if kind == 'dog' else 150
    a = rng.uniform(0, tau, n)
    r = 9.9 * np.sqrt(rng.uniform(0, 1, n))
    z = 6.2 + 3.0 * (1 - (r / 10.6) ** 2) + rng.uniform(-0.6, 0.5, n)
    if kind == 'dog':
        ms = [mat(c, rough=0.8, bump=('noise', 22, 0.9), vary=0.25) for c in ('#8a5127', '#6d3c1a', '#a4682f', '#7c2f1c')]
        for i in range(n):
            t = np.linspace(-1, 1, 14)
            pr = np.stack([1.45 * np.clip(1 - abs(t) ** 3, 0, 1) ** 0.5 + 0.001, t * 0.75], 1)
            P = lathe(pr, 24)
            P *= 1 + 0.09 * noise(P, 1.1, i)[..., None]
            o = grid(P, ms[i % 4], close_v=True)
            o.location = np.array((r[i] * math.cos(a[i]), r[i] * math.sin(a[i]), z[i])) * U
            o.rotation_euler = tuple(rng.uniform(-0.9, 0.9, 3))
        grid(ball((0, 0, 4.8), (10.6, 10.6, 3.2), 30), ms[1], close_v=True)
    else:
        leaf = [mat(c, rough=0.45, sss=0.3, vary=0.2, bump=('noise', 14, 0.5)) for c in ('#7dba3a', '#5b9a28', '#a4d160')]
        car = mat('#e8761a', rough=0.45, sss=0.3, vary=0.12, bump=('noise', 18, 0.3))
        pep = mat('#c81f1a', rough=0.16, coat=0.6)
        for i in range(n):
            if i % 3 == 0:
                P = lathe([(0.02, -0.45), (1.7, -0.4), (1.8, 0), (1.7, 0.4), (0.02, 0.45)], 24)
                o = grid(P, car, close_v=True)
            elif i % 7 == 1:
                t = np.linspace(-1, 1, 24)
                o = grid(sweep(np.stack([2.4 * np.sin(t * 1.3), 0 * t, 1.6 * np.cos(t * 1.3)], 1), rrect(0.5, 1.5, 0.8), up=(0, 1, 0)), pep, close_v=True)
            else:
                u, v = np.meshgrid(np.linspace(-1, 1, 20), np.linspace(0, 1, 24))
                w = 2.6 * np.sin(np.clip(v * 0.95 + 0.05, 0, 1) * math.pi) ** 0.6
                o = grid(np.stack([u * w, v * 5 - 2.5, 0.7 * np.sin(u * 5 + v * 7) * abs(u) + 0.6 * u * u], -1), leaf[i % 3])
            o.location = np.array((r[i] * math.cos(a[i]), r[i] * math.sin(a[i]), z[i])) * U
            o.rotation_euler = tuple(rng.uniform(-0.8, 0.8, 3))
        grid(ball((0, 0, 4.8), (10.6, 10.6, 3.0), 30), leaf[1], close_v=True)
    shoot(f'comida-{kind}', (-16, 16, -5.9, 13.4), 14, elev=22)


def bone_shape(L, r, knob, seed=1, rough=0.0):
    """Hueso: suma de esferas y un cilindro, con uniones suaves (como si fuera moldeado)."""
    import itertools
    n = 110
    x, y, z = np.meshgrid(np.linspace(-L - knob * 1.6, L + knob * 1.6, n * 2), np.linspace(-knob * 1.4, knob * 1.4, 44), np.linspace(-knob * 2.3, knob * 2.3, 76), indexing='ij')
    ds = [np.sqrt(np.clip(abs(x) - L, 0, None) ** 2 + y ** 2 + z ** 2) - r]
    for sx, sz in itertools.product((-1, 1), (-1, 1)):
        ds.append(np.sqrt((x - sx * L) ** 2 + (y * 1.05) ** 2 + (z - sz * knob * 0.78) ** 2) - knob)
    k = 1.1 * knob
    d = -np.log(sum(np.exp(-q * 6 / k) for q in ds)) * k / 6
    return x, y, z, d


def iso(x, y, z, d, material):
    """Superficie de nivel 0 de un volumen, con el remallado de Blender (puntos por marching tetraedros)."""
    from skimage.measure import marching_cubes
    v, f, _, _ = marching_cubes(d, 0, spacing=(x[1, 0, 0] - x[0, 0, 0], y[0, 1, 0] - y[0, 0, 0], z[0, 0, 1] - z[0, 0, 0]))
    v += [x[0, 0, 0], y[0, 0, 0], z[0, 0, 0]]
    me = bpy.data.meshes.new('iso')
    me.from_pydata((v * U).tolist(), [], f.tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(material)
    o = bpy.data.objects.new('iso', me)
    bpy.context.scene.collection.objects.link(o)
    return o


def toy_dog():
    x, y, z, d = bone_shape(10.5, 3.0, 3.7)
    # Puntitos de goma en relieve por el cuerpo.
    for i in range(-3, 4):
        for th in np.linspace(0, tau, 10, endpoint=False) + (i % 2) * 0.31:
            q = np.sqrt((x - i * 1.75) ** 2 + (y - 3.1 * math.cos(th)) ** 2 + (z - 3.1 * math.sin(th)) ** 2) - 0.62
            d = np.minimum(d, q)
    o = iso(x, y, z, d, mat('#c8201c', rough=0.34, coat=0.25, sss=0.18, vary=0.06, bump=('noise', 40, 0.08)))
    o.rotation_euler = (math.radians(16), math.radians(-5), math.radians(14))
    ground_shadow()
    shoot('juguete-dog', (-19, 19, -11, 11), 12, elev=12)


def hay_ball():
    R = 11.0
    base = mat('#8c6b2c', rough=0.95, vary=0.3)
    ms = [mat(c, rough=0.75, sheen=0.2, vary=0.15) for c in ('#d9bd72', '#c0a052', '#ead594', '#a98a43')]
    grid(ball((0, 0, 0), R * 0.86, 40), base, close_v=True)
    # Pajitas largas enrolladas en todas direcciones.
    for c in range(4):
        k = 1500
        ax = rng.normal(0, 1, (k, 3))
        ax /= np.linalg.norm(ax, axis=1, keepdims=True)
        u = np.cross(ax, rng.normal(0, 1, (k, 3)))
        u /= np.linalg.norm(u, axis=1, keepdims=True)
        v = np.cross(ax, u)
        t0 = rng.uniform(0, tau, (k, 1))
        t = t0 + np.linspace(0, 1, 9)[None] * rng.uniform(0.6, 1.5, (k, 1))
        off = rng.uniform(-0.75, 0.75, (k, 1, 1))
        rad = R * rng.uniform(0.9, 1.0, (k, 1, 1)) + (abs(np.linspace(-1, 1, 9)) ** 6)[None, :, None] * rng.uniform(0, 1.6, (k, 1, 1))
        d = u[:, None] * np.cos(t)[..., None] + v[:, None] * np.sin(t)[..., None] + ax[:, None] * off
        d /= np.linalg.norm(d, axis=-1, keepdims=True)
        P = d * rad
        h = bpy.data.hair_curves.new('paja')
        h.add_curves([9] * k)
        h.attributes['position'].data.foreach_set('vector', (P * U).astype(np.float32).reshape(-1))
        ra = h.attributes.get('radius') or h.attributes.new('radius', 'FLOAT', 'POINT')
        ra.data.foreach_set('value', np.repeat(rng.uniform(0.09, 0.2, k), 9).astype(np.float32) * U)
        h.materials.append(ms[c])
        bpy.context.scene.collection.objects.link(bpy.data.objects.new('paja', h))
    ground_shadow()
    shoot('juguete-cuy', (-13, 13, -13, 13), 12, elev=10)


def tennis():
    R = 11.0
    felt = mat('#c6dc2a', rough=0.95, sheen=0.7, vary=0.08, bump=('noise', 30, 0.8))
    P = ball((0, 0, 0), R * 0.985, 80)
    grid(P, felt, close_v=True)
    # Costura: la curva clásica de la pelota de tenis.
    t = np.linspace(0, tau, 500, endpoint=False)
    a, b = 0.75, 0.25
    c = np.stack([a * np.cos(t) + b * np.cos(3 * t), a * np.sin(t) - b * np.sin(3 * t), 2 * math.sqrt(a * b) * np.sin(2 * t)], 1)
    from mathutils import Euler
    M = np.array(Euler((0.7, 0.35, 0.5)).to_matrix())
    c = c / np.linalg.norm(c, axis=1, keepdims=True) @ M.T
    grid(sweep(c * R * 0.975, rrect(1.15, 0.7, 0.7), up=c, closed=True), mat('#f4f4ec', rough=0.7), close_u=True, close_v=True)
    v = rng.normal(0, 1, (60000, 3))
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    far = np.concatenate([((q[:, None] - c[None, ::5]) ** 2).sum(-1).min(1) for q in np.array_split(v, 20)]) > 0.0052
    hair(v[far] * R * 0.97, v[far], felt, length=0.62, radius=0.03, messy=0.9, curl=0.5, droop=0.05)
    shoot('pelota', (-11.7, 11.7, -11.7, 11.7), 12, elev=4)


def cookie():
    m = mat('#ffffff', rough=0.85, vcol=True, bump=('noise', 26, 0.8), sss=0.1)
    t = np.linspace(0, 1, 90)
    r = np.concatenate([np.linspace(0.02, 9.4, 60), 9.4 + 1.1 * np.sin(np.linspace(0.05, math.pi / 2, 30))])
    top = np.concatenate([np.full(60, 1.6), 1.6 * np.cos(np.linspace(0.05, math.pi / 2, 30))])
    a = np.linspace(0, tau, 200, endpoint=False)
    X, Y = r[:, None] * np.cos(a), r[:, None] * np.sin(a)
    wob = 1 + 0.02 * np.sin(a * 18)[None] * (r[:, None] / 10.5) ** 6
    for sgn in (1, -1):
        P = np.stack([X * wob, Y * wob, sgn * top[:, None] + 0 * X], -1)
        h = noise(P, 0.5, 2) * 0.35 + noise(P, 1.6, 4) * 0.12
        # Huesito estampado.
        q = np.minimum.reduce([np.hypot(np.clip(abs(X) - 3.3, 0, None), Y) - 1.0] + [np.hypot(X - sx * 3.6, Y - sy * 1.15) - 1.35 for sx in (-1, 1) for sy in (-1, 1)])
        h -= 0.85 / (1 + np.exp(q * 9))
        P[..., 2] += sgn * h * np.clip((10.4 - r) / 1.2, 0, 1)[:, None]
        k = np.clip(0.55 + noise(P, 0.35, 7) * 0.9 - (r[:, None] / 10.5) ** 5 * 0.8 - 0.6 / (1 + np.exp(q * 9)), 0, 1)[..., None]
        grid(P, m, close_v=True, col=np.array(srgb('#8a4e1f')) * (1 - k) + np.array(srgb('#d99a52')) * k)
    turn = group()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.parent = turn
    turn.rotation_euler = (math.radians(26), 0, 0.15)
    shoot('galleta', (-11.5, 11.5, -8.5, 8.5), 14, elev=16)


def raw_bone():
    x, y, z, d = bone_shape(11, 2.7, 3.6)
    p = np.stack([x, y, z], -1)[::4, ::4, ::4]
    o = iso(x, y, z, d, mat('#ffffff', rough=0.55, sss=0.3, vcol=True, bump=('noise', 13, 0.4)))
    v = np.array([q.co for q in o.data.vertices]) / U
    n = noise(v * [0.6, 1, 1], 0.35, 5)[:, None] * 0.7 + 0.55 + np.clip(-abs(abs(v[:, :1]) - 11) + 2, 0, 1) * -0.1
    c = np.array(srgb('#b98d52')) * (1 - np.clip(n, 0, 1)) + np.array(srgb('#f4e3c0')) * np.clip(n, 0, 1)
    at = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1))], 1).astype(np.float32).reshape(-1))
    o.rotation_euler = (math.radians(20), math.radians(-7), math.radians(-10))
    shoot('hueso', (-17.5, 17.5, -8.5, 8.5), 12, elev=10)


def sausage():
    skin = mat('#ffffff', rough=0.2, coat=0.55, sss=0.25, vcol=True, bump=('noise', 9, 0.12))
    t = np.linspace(-1, 1, 200)
    path = np.stack([15 * t, 0 * t, 2.2 * t ** 2 - 1], 1)
    r = 4.3 * np.clip(1 - abs(t) ** 9, 0, 1) ** 0.5 + 0.5
    a = np.linspace(0, tau, 80, endpoint=False)
    P = sweep(path, np.stack([np.cos(a), np.sin(a)], 1), scale=r)
    P += normals(P) * (noise(P, 0.4, 3) * 0.25)[..., None]
    k = np.clip(0.5 + noise(P * [0.5, 1, 1], 0.4, 1) * 1.1, 0, 1)[..., None]
    # Marcas de parrilla.
    g = np.clip(np.cos((P[..., 0] + P[..., 2] * 0.6) * 1.05) * 4 - 3.1, 0, 1)[..., None] * np.clip(P[..., 2:3] - 0.4, 0, 1)
    c = np.array(srgb('#8e2f16')) * (1 - k) + np.array(srgb('#c9552b')) * k
    grid(P, skin, close_v=True, col=c * (1 - 0.8 * g))
    knot = mat('#6d2410', rough=0.4)
    for s in (-1, 1):
        q = np.array([15.2 * s, 0, 1.3])
        for th in np.linspace(-0.6, 0.6, 5):
            grid(sweep(spline([q, q + [s * 1.2, 0.2 * th, 0.4 + th], q + [s * 2.2, 0.5 * th, 0.6 + th * 2.4]], 12), rrect(0.6, 0.6, 1), up=(0, 1, 0.1), scale=np.linspace(1.4, 0.5, 12)), knot, close_v=True)
    shoot('salchicha', (-19, 19, -7, 7), 12, elev=12)


def carrot():
    skin = mat('#ffffff', rough=0.42, sss=0.25, vcol=True, bump=('noise', 16, 0.2))
    t = np.linspace(0, 1, 260)
    r = 4.9 * np.clip(t * 16, 0, 1) ** 0.5 * (1 - 0.82 * t ** 1.25) * np.clip((1 - t) * 14, 0, 1) ** 0.5
    path = np.stack([-9 + 27 * t, 0 * t, -0.6 * np.sin(t * 3)], 1)
    a = np.linspace(0, tau, 90, endpoint=False)
    P = sweep(path, np.stack([np.cos(a), np.sin(a)], 1), scale=r)
    ring = np.zeros((260, 90))
    for i in range(34):
        c, th, w = rng.uniform(0.03, 0.95), rng.uniform(0, tau), rng.uniform(0.3, 1.2)
        ring += np.exp(-((t[:, None] - c) / 0.0035) ** 2) * np.clip(1 - (abs((a[None] - th + math.pi) % tau - math.pi) / w) ** 4, 0, 1)
    P -= normals(P) * (np.clip(ring, 0, 1) * 0.22 - noise(P, 0.3, 2) * 0.3)[..., None] * -1 * -1
    k = np.clip(ring, 0, 1)[..., None] * 0.55
    c = np.array(srgb('#ea7414')) * (1 - k) + np.array(srgb('#8f3f08')) * k
    grid(P, skin, close_v=True, col=c)
    green = [mat(q, rough=0.5, sss=0.25, vary=0.2) for q in ('#4f8f2c', '#6fae3e', '#3b7522')]
    for i in range(11):
        th = rng.uniform(-0.7, 0.7)
        L = rng.uniform(7, 12)
        d = np.array([-math.cos(th), rng.uniform(-0.4, 0.4), math.sin(th) + 0.25])
        st = spline([(-8.8, 0, 0), np.array([-8.8, 0, 0]) + d * L * 0.5 + [0, 0, 0.8], np.array([-8.8, 0, 0]) + d * L + [0, 0, -0.6]], 20)
        grid(sweep(st, rrect(0.7, 0.7, 1, 10), scale=np.linspace(1, 0.4, 20)), green[i % 3], close_v=True)
        k = 60
        q = st[rng.integers(8, 20, k)]
        hair(q, d + rng.normal(0, 0.8, (k, 3)), green[(i + 1) % 3], length=2.2, radius=0.2, messy=0.4)
    shoot('zanahoria', (-22, 19, -8, 9), 11, elev=10)


def lettuce():
    m = mat('#ffffff', rough=0.38, sss=0.35, vcol=True, bump=('noise', 10, 0.35), spec=0.4)
    u, v = np.meshgrid(np.linspace(-1, 1, 200), np.linspace(0, 1, 200))
    for j, (sx, dy, rot, seed) in enumerate(((1, 1.6, 0.12, 0), (0.94, 0, -0.05, 7))):
        w = 8.2 * np.sin(np.clip(v * 0.86 + 0.14, 0, 1) * math.pi) ** 0.55 * (0.35 + 0.65 * np.clip(v * 2.4, 0, 1))
        edge = abs(u) ** 3 + np.clip(v - 0.72, 0, 1) * 2.2
        X = -16 + 32 * v * sx
        Z = u * w
        ruf = np.sin(v * 30 + np.sign(u) * 2 + seed) * 1.3 * edge + np.sin(v * 53 + u * 6 + seed) * 0.6 * edge
        Y = 0.28 * w * u ** 2 * -1.2 + ruf + dy
        P = np.stack([X, Y, Z + 0.8 * np.sin(v * 24 + u * 9 + seed) * edge * 0.8 + 1.6 * np.sin(v * 3)], -1)
        # Nervios.
        vein = np.exp(-(u * w / (0.75 - 0.5 * v)) ** 2)
        side = np.exp(-(((v * 9 - abs(u) * 2.6 + 0.3) % 1 - 0.5) / 0.09) ** 2) * (1 - abs(u)) * 0.7
        ve = np.clip(vein + side, 0, 1)
        P[..., 1] -= ve * 0.5
        P[..., 1] += noise(P, 0.4, seed) * 1.0 * (1 - vein)
        k = np.clip(edge * 0.9 + v * 0.45 + noise(P, 0.25, 3) * 0.4, 0, 1)[..., None]
        c = np.array(srgb('#b9d873')) * (1 - k) + np.array(srgb('#4c8f22')) * k
        c = c * (1 - 0.75 * ve[..., None]) + np.array(srgb('#edf5d2')) * 0.75 * ve[..., None]
        o = grid(P, m, col=c)
        o.rotation_euler = (math.radians(-28), rot, 0)
    shoot('lechuga', (-18.5, 18.5, -10.5, 10.5), 12, elev=12)


def pepper():
    skin = mat('#b8140f', rough=0.13, coat=0.7, sss=0.1, vary=0.12, bump=('noise', 4, 0.05))
    t = np.linspace(0, math.pi, 120)[:, None]
    a = np.linspace(0, tau, 200, endpoint=False)[None]
    lob = 1 + 0.24 * abs(np.cos(a * 2 + 0.5)) ** 0.6 - 0.14
    R = 9.4 * np.sin(t) ** 0.55 * lob * (1 - 0.13 * (1 - np.cos(t)) / 2 * 1.6)
    Z = 11.4 * np.cos(t) * (1 + 0.0 * a) - 3.4 * np.exp(-(R / 3.6) ** 2) * np.sign(np.cos(t)) + 0.9 * np.cos(a * 4 + 1) * np.sin(t) ** 2 * (np.cos(t) < 0) * -np.cos(t)
    P = np.stack([R * np.cos(a), R * np.sin(a), Z], -1)
    P += normals(P) * (noise(P, 0.14, 4) * 0.7)[..., None]
    grid(P, skin, close_v=True)
    stem = mat('#4f8a2a', rough=0.5, sss=0.2, vary=0.25, bump=('noise', 12, 0.4))
    st = spline([(0, 0, 6), (0.1, 0, 8.6), (0.9, 0, 11), (2.6, 0, 13)], 40)
    grid(sweep(st, rrect(2.5, 2.5, 0.9, 20), scale=np.interp(np.linspace(0, 1, 40), [0, 0.2, 0.5, 1], [2.3, 1.1, 0.85, 1.15])), stem, close_v=True)
    grid(ball(st[-1], (1.4, 1.4, 0.35), 12), mat('#8fb765', rough=0.7), close_v=True)
    g = group()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.parent = g
    g.rotation_euler = (math.radians(8), math.radians(9), 0.5)
    shoot('pimenton', (-13, 13, -14, 17), 13, elev=12)


# ------------------------------------------------------------------ teclados

KEYS = {
    'pastel': dict(keys=['#fbe6ee', '#eeb0c8', '#c0b1ea', '#fbe6ee', '#aac3ee', '#f3c4d6'], body='#e8a9c0', ink='#a0647c', rough=0.42),
    'white': dict(keys=['#f6f6f4', '#f6f6f4', '#eceef0', '#f6f6f4', '#d3d9e0', '#f6f6f4'], body='#c9ccd1', ink='#6d747d', rough=0.4, metal=0.85),
    'black': dict(keys=['#26282c', '#26282c', '#212327', '#26282c', '#3a3e45', '#26282c'], body='#141518', ink='#c3c8cf', rough=0.45),
    'rgb': dict(keys=['#17181b'], body='#0e0f11', ink='#e8ecf2', rough=0.42),
    'retro': dict(keys=['#e9dfc2', '#e9dfc2', '#b8aa88', '#e9dfc2', '#cfc09a', '#b4532f'], body='#bcab84', ink='#5b4a30', rough=0.62),
}
ROWS, COLS = 4, 11
# Mismas medidas que `PHOTO_DESK` (perro): así las teclas calzan con las patas.
WB, WF, DEPTH, THICK = 262, 308, 80, 12
ELEV = 47


def keyboard(kind):
    t = KEYS[kind]
    k = 1 / 10
    e = math.radians(ELEV)
    deep = DEPTH / math.sin(e)
    hi = 1 / math.cos(e)  # un alto h se ve h*cos(e)

    def at(u, v, z=0.0, inset=True):
        m = 0.035
        uu, vv = (m + u * (1 - 2 * m), 0.07 + v * 0.85) if inset else (u, v)
        return np.stack([(uu - 0.5) * (WB + (WF - WB) * vv), (0.5 - vv) * deep, z + 0 * uu], -1) * k
    keys = []
    for r in range(ROWS):
        widths = [1.4, 1.2, 1.2, 4.4, 1.4, 1.4] if r == ROWS - 1 else [1] * COLS
        u = 0
        for i, w in enumerate(widths):
            keys.append((u / COLS, r / ROWS, w / COLS, (i * 5 + r * 7 + ((i * r) % 3)) % 6, r, i))
            u += w
    a = np.linspace(0, tau, 64, endpoint=False)
    sq = lambda p: np.stack([np.sign(np.cos(a)) * abs(np.cos(a)) ** (2 / p), np.sign(np.sin(a)) * abs(np.sin(a)) ** (2 / p)], 1)
    body = mat(t['body'], rough=0.38 if not t.get('metal') else 0.3, metal=t.get('metal', 0), vary=0.04, bump=('noise', 40, 0.06))
    s = sq(9)
    # Cuerpo con canto redondeado y bandeja hundida.
    rings = []
    for q, z in ((0.985, -THICK * hi), (1.0, -THICK * hi + 2), (1.0, -2.2), (0.994, -0.6), (0.985, 0), (0.955, 0), (0.95, -1.0), (0.95, -5), (0, -5)):
        qy = 1 - (1 - q) * (WF / deep) * 0.55 if q else 0
        rings.append(at(0.5 + s[:, 0] * q / 2, 0.5 + s[:, 1] * qy / 2, z * k / k, inset=False))
    grid(np.array(rings), body, close_v=True)
    caps = [mat(c, rough=t['rough'], coat=0.08, sss=0.06, bump=('noise', 60, 0.08)) for c in t['keys']]
    ink = mat(t['ink'], rough=0.5)
    glow = mat('#ffffff', emit=4.0)
    legends = ['1234567890-', 'QWERTYUIOP´', 'ASDFGHJKLÑ⏎'.replace('⏎', ''), '']
    tall = DEPTH * 0.085 * hi

    def build(up):
        made = []
        for (u, v, w, tint, r, i) in keys:
            gu, gv = 0.1 / COLS, 0.13 / ROWS
            cu, cv = u + w / 2, v + 0.5 / ROWS
            hu, hv = w / 2 - gu, 0.5 / ROWS - gv
            z = tall * up
            asp = max(1.0, w * COLS)
            pu = lambda q: sq(6 + 5 * (asp - 1))
            R = []
            ins = 0.012 * DEPTH / WB
            for q, zz, bz in ((1.0, z - tall * 0.95, 0), (1.0, z - tall * 0.5, 0), (0.93, z - 0.5, 0), (0.88, z, 0), (0.8, z - 0.15, 0), (0.45, z - 0.5, 0), (0, z - 0.6, 0)):
                c = pu(q)
                qu = 1 - (1 - q) * (0.5 / ROWS) / hu * 0.42 if q > 0.7 else q
                qv = q
                sh = -0.10 * (1 - min(1, abs(zz - (z - tall)) / tall)) * 0
                R.append(at(cu + c[:, 0] * hu * qu, cv + sh + c[:, 1] * hv * qv, zz))
            made.append(grid(np.array(R), caps[tint % len(caps)], close_v=True))
            ch = legends[r][i:i + 1]
            if ch:
                cur = bpy.data.curves.new('l', 'FONT')
                cur.body, cur.size, cur.align_x, cur.align_y = ch, 9.5 * k * U, 'CENTER', 'CENTER'
                cur.extrude = 0.02 * k * U
                cur.materials.append(glow if kind == 'rgb' else ink)
                o = bpy.data.objects.new('l', cur)
                p = at(np.array(cu - hu * 0.3), np.array(cv - hv * 0.12), z - 0.3) * U
                o.location = p
                bpy.context.scene.collection.objects.link(o)
                made.append(o)
        return made
    ground_shadow()
    # Encuadre: x igual al plan; y = 0 en el centro del teclado.
    bx = 330 / 2 * k
    box = (-bx, bx, -62 * k, 56 * k)
    ppu = 660 / 330 / k
    up = build(1)
    shoot(f'teclado-{kind}', box, ppu, elev=ELEV)
    for o in up:
        bpy.data.objects.remove(o)
    down = build(0.2)
    shoot(f'teclado-{kind}-abajo', box, ppu, elev=ELEV)
    if kind == 'rgb':
        # Solo la luz entre las teclas: la app la tiñe con el arcoíris.
        for o in down:
            bpy.data.objects.remove(o)
        build(1)
        sc = bpy.context.scene
        p = at(0.5 + s[:, 0] * 0.472, 0.5 + s[:, 1] * 0.44, -4.6, inset=False)
        grid(np.array([p, p.mean(0, keepdims=True) * np.ones_like(p)]), mat('#ffffff', emit=6), close_v=True)
        for o in sc.objects:
            if o.type == 'LIGHT':
                o.hide_render = True
        sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0
        sc.view_settings.view_transform = 'Standard'
        sc.view_settings.look = 'None'
        sc.view_settings.exposure = 0
        import cv2
        im = shoot('tmp-luz', box, ppu, elev=ELEV)
        lum = np.clip(cv2.cvtColor(im[..., :3], cv2.COLOR_BGR2GRAY), 0, 1) * im[..., 3]
        save('teclado-luz', np.dstack([np.ones((*lum.shape, 3), np.float32), lum]), (-box[0] * ppu, box[3] * ppu), ppu)
        os.remove(f'{OUT}/tmp-luz.webp')
        os.remove('/tmp/props-meta/tmp-luz.json')


JOBS = {
    **{f'cama-{b}': (lambda b=b: bed(b)) for b in ('classic', 'blue', 'cloud', 'royal')},
    'plato': bowl, 'comida-dog': lambda: food('dog'), 'comida-cuy': lambda: food('cuy'),
    'juguete-dog': toy_dog, 'juguete-cuy': hay_ball, 'pelota': tennis,
    'galleta': cookie, 'hueso': raw_bone, 'salchicha': sausage, 'zanahoria': carrot, 'lechuga': lettuce, 'pimenton': pepper,
    **{f'teclado-{n}': (lambda n=n: keyboard(n)) for n in KEYS},
}

if __name__ == '__main__':
    for name in sys.argv[1:] or JOBS:
        reset()
        JOBS[name]()
