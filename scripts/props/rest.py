"""Para descansar y tomar agua: manta, mini sofá, celular y plato de agua."""
import sys

from lib import *
from things import ground_shadow

K = 1 / 6  # las cosas grandes se modelan a escala, para la luz

# Lomo de cada mascota echada o durmiendo (x, alto), medido en sus videos.
BACK = {
    'dog': [(-94, 0), (-93.6, 8), (-92, 17), (-88, 25.5), (-84, 30), (-80, 34.5), (-76, 38.6), (-72, 41), (-64, 44.2), (-56, 46.8), (-48, 48.4), (-40, 49.7), (-32, 50.6), (-24, 50.6), (-16, 49.8), (-8, 50.2), (0, 51.2), (6, 52.4)],
    'cuy': [(-74, 0), (-73.6, 10), (-72, 22), (-68, 32.5), (-64, 40.5), (-60, 45.6), (-56, 50), (-52, 53.2), (-48, 55), (-40, 57.6), (-32, 58.8), (-24, 58.8), (-16, 58.6), (-8, 57.8), (0, 57.2), (6, 57.6)],
}


def units(name, k):
    """Deja la medida en píxeles por unidad del dibujo."""
    f = f'/tmp/props-meta/{name}.json'
    m = json.load(open(f))
    m['u'] = m['u'] * k
    json.dump(m, open(f, 'w'))


def blanket(sp):
    bpy.context.scene.cycles.samples = 64
    B = spline(BACK[sp], 900)
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(B, axis=0), axis=1))])
    n, m = 340, 260
    s = np.linspace(0, arc[-1], n)
    X, H = np.interp(s, arc, B[:, 0]), np.interp(s, arc, B[:, 1]) + 1.0
    L = arc[-1]
    depth = 17.0 if sp == 'dog' else 21.0
    # Se cierra redondeada en la cola.
    end = np.clip((X - X[0]) / 26, 0, 1)
    D = depth * np.sqrt(1 - (1 - end) ** 2) + 1.5
    v = np.linspace(0, 1, m)
    P = np.zeros((n, m, 3))
    b_len = np.zeros((n, m))
    for i in range(n):
        h, d = H[i], D[i]
        a = np.linspace(-0.55, 1.16, 200)
        y = -d * np.sin(a)
        z = h * (1 - 0.86 * (1 - np.cos(a)))
        # Desde el costado cae casi recta hasta el suelo.
        y1, z1 = y[-1], z[-1]
        t = np.linspace(0, 1, 90)[1:]
        y = np.concatenate([y, y1 - 3.2 * t ** 1.4])
        z = np.concatenate([z, z1 * (1 - t) + 0.5 * t])
        q = np.stack([y, z], 1)
        l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        P[i, :, 1] = np.interp(v * l[-1], l, y)
        P[i, :, 2] = np.interp(v * l[-1], l, z)
        b_len[i] = v * l[-1]
    P[..., 0] = X[:, None]
    # El borde del lado de la cabeza va sesgado y con vuelo.
    head = np.clip((s - L * 0.55) / (L * 0.45), 0, 1)[:, None] ** 2
    down = np.clip((v - 0.35) / 0.65, 0, 1)[None]
    P[..., 0] += head * (3.5 * np.sin(v * 5.0)[None] - 9 * down)
    # Pliegues que caen: nacen arriba y crecen hacia el suelo.
    ph = s[:, None]
    wave = lambda t: 1.6 * (np.abs(np.sin(t / 2)) ** 1.5 - 0.5)  # valle angosto, lomo redondo
    fold = wave(ph * 0.34 + 0.9 * np.sin(ph * 0.11) + down * 0.5) + 0.55 * wave(ph * 0.61 + 1.3 - down * 0.8)
    P[..., 1] -= fold * down ** 1.1 * 4.2
    P[..., 2] += np.clip(down, 0, 1) ** 6 * (0.9 + 0.8 * np.sin(ph * 0.41 + 2))
    soft = noise(P * [1, 1, 1], 0.05, 4) * 1.9 + noise(P * [1, 1, 0.4], 0.12, 9) * 1.0
    N = normals(P, close_v=False)
    N *= np.sign(N[..., 2:3] * 0.6 - N[..., 1:2] + 1e-6)
    P += N * np.maximum(soft, -0.5)[..., None]
    # Tartán: crema, verde azulado y una línea terracota.
    cream, teal, rust = (np.array(srgb(c)) for c in ('#dcc59c', '#1d5563', '#a8391c'))
    def band(t, period, at, w):
        d = abs((t / period - at + 0.5) % 1 - 0.5) * period
        return np.clip((w / 2 - d) / 0.35 + 0.5, 0, 1)
    A = np.broadcast_to(s[:, None], (n, m))
    per = 23.0
    col = np.broadcast_to(cream, (n, m, 3)).copy()
    for t in (A, b_len):
        for at, w, c, k in ((0.25, 7.6, teal, 0.72), (0.25, 1.1, cream, 0.6), (0.75, 1.5, rust, 0.85), (0.86, 0.7, teal, 0.6)):
            w = band(t, per, at, w)[..., None] * k
            col = col * (1 - w) + col * c / cream.mean() * w * 0.55 + c * w * 0.45
    cloth = mat('#ffffff', rough=0.92, sheen=0.12, sheen_rough=0.5, vcol=True, bump=('weave', 1, 0.45), vary=0.07)
    grid(P * K, cloth, col=np.clip(col, 0, 1), uv=(b_len.max() * 1.1, L * 1.1))
    # Ribete tejido y flecos, por el lado de la cabeza y abajo.
    edge = P[-1]
    grid(sweep(edge * K, rrect(2.0 * K, 1.7 * K, 1, 14), up=(1, 0, 0)), mat('#cfb588', rough=0.95, sheen=0.1, bump=('noise', 40, 0.8)), close_v=True)
    yarn = mat('#d8c196', rough=0.95)
    i = np.linspace(2, n - 1, 3400).astype(int)
    p = P[i, -1] + np.stack([rng.normal(0, 0.12, len(i)), rng.normal(0, 0.12, len(i)), 0.5 + 0 * i], 1)
    clump = np.round(s[i] / 1.5) * 1.5 - s[i]
    p[:, 0] += clump * 0.75
    hair(p * K, np.tile([0, -0.55, -0.6], (len(i), 1)), yarn, length=2.3 * K, radius=0.13 * K, droop=0.5, messy=0.12, seg=5)
    ground_shadow()
    x0, x1 = (-101, 16) if sp == 'dog' else (-81, 14)
    shoot(f'manta-{sp}', (x0 * K, x1 * K, -9 * K, 66 * K), 10 / K, elev=9, webp=90)
    units(f'manta-{sp}', K)


def cushion(cx, cy, z, w, d, h, puff, seed):
    """Cojín inflado con las esquinas redondeadas."""
    a = np.linspace(0, tau, 160, endpoint=False)
    p = 2 / 6.0
    e = np.stack([np.sign(np.cos(a)) * abs(np.cos(a)) ** p, np.sign(np.sin(a)) * abs(np.sin(a)) ** p], 1)
    rows = []
    for t in np.linspace(-math.pi / 2, math.pi / 2, 64):
        r = abs(math.cos(t)) ** 0.28
        zz = math.sin(t)
        q = e * r
        lift = (1 - abs(q[:, 0]) ** 2.6) * (1 - abs(q[:, 1]) ** 2.6)
        rows.append(np.stack([cx + q[:, 0] * w / 2, cy + q[:, 1] * d / 2, z + h / 2 + zz * (h / 2 * 0.8 + puff * lift * (1 if zz > 0 else 0.1))], 1))
    P = np.array(rows)
    P[..., 2] += noise(P, 0.05, seed) * 1.3 + noise(P, 0.12, seed + 3) * 0.5
    return P


def block(cx, cy, z0, z1, w, d, r, top=None):
    """Bloque tapizado, con el canto de arriba redondo."""
    a = np.linspace(0, tau, 160, endpoint=False)
    p = 2 / 7.0
    e = np.stack([np.sign(np.cos(a)) * abs(np.cos(a)) ** p, np.sign(np.sin(a)) * abs(np.sin(a)) ** p], 1)
    rows = [np.stack([cx + e[:, 0] * w / 2, cy + e[:, 1] * d / 2, np.full(160, z)], 1) for z in np.linspace(z0, z1 - r, 26)]
    for t in np.linspace(0, math.pi / 2, 22)[1:]:
        k = r * (1 - math.cos(t))
        rows.append(np.stack([cx + e[:, 0] * (w / 2 - k), cy + e[:, 1] * (d / 2 - k), np.full(160, z1 - r + r * math.sin(t))], 1))
    rows.append(np.stack([cx + e[:, 0] * 0.01, cy + e[:, 1] * 0.01, np.full(160, z1)], 1))
    P = np.array(rows)
    if top is not None:
        P[..., 2] += top(P[..., 0]) * np.clip((P[..., 2] - z0) / (z1 - z0), 0, 1) ** 2
    return P + noise(P, 0.06, z1)[..., None] * 0.7


def sofa():
    bpy.context.scene.cycles.samples = 72
    velvet = mat('#c98a2b', rough=0.7, sheen=1, sheen_rough=0.3, bump=('noise', 14, 0.12), vary=0.12)
    seat_m = mat('#d29635', rough=0.7, sheen=1, sheen_rough=0.3, bump=('noise', 14, 0.12), vary=0.12)
    wood = mat('#6b4326', rough=0.4, coat=0.4, bump=('noise', 8, 0.2), vary=0.2)
    front = []
    g = lambda P, m, f=False: (front.append(grid(P * K, m, close_v=True)) if f else grid(P * K, m, close_v=True))
    # Respaldo, con capitoné.
    B = block(0, 30, 8, 72, 196, 20, 9, top=lambda x: 5 * np.cos(np.clip(x / 100, -1, 1) * math.pi / 2))
    face = np.clip(-(B[..., 1] - 30) / 10, 0, 1)
    bx = np.array([(ix * 24 + 12 * (iz % 2), 40 + iz * 13) for iz in range(3) for ix in range(-4, 5)], float)
    bx = bx[abs(bx[:, 0]) < 92]
    d = np.sqrt((B[..., None, 0] - bx[:, 0]) ** 2 + (B[..., None, 2] - bx[:, 1]) ** 2).min(-1)
    B[..., 1] += face * (3.4 * np.exp(-(d / 4.2) ** 2) - 2.2 * np.clip(d / 11, 0, 1))
    g(B, velvet)
    for x, z in bx:
        g(ball((x, 18.6 + 2.4, z), (1.7, 1.2, 1.7), 14), velvet)
    # Base, asiento y brazos: el frente tapa las patas de la mascota.
    g(block(0, 0, 6, 17, 200, 52, 3), velvet, True)
    g(cushion(0, -2, 15.5, 176, 46, 12, 2.2, 5), seat_m)
    for sx in (-1, 1):
        A = block(sx * 98, 0, 6, 44, 21, 58, 10)
        g(A, velvet, True)
        for y in (-22, 22):
            leg = lathe([(1.7, 0), (2.0, 1), (2.9, 7), (2.9, 8)], 30) + np.array([sx * 94, y, 0])
            g(leg, wood, True)
    ground_shadow()
    w = 116
    shoot('cama-sofa', (-w * K, w * K, -7.7 * K, 84.3 * K), 900 / (2 * w * K), elev=15, part=front, part_name='cama-sofa-borde')
    for n in ('cama-sofa', 'cama-sofa-borde'):
        units(n, K)


def phone(wide):
    """Celular visto por atrás, apoyado en las patas (la mascota mira la pantalla)."""
    W, H, T = 25.0, 48.0, 2.2
    a = np.linspace(0, tau, 200, endpoint=False)
    p = 2 / 7.5
    e = np.stack([np.sign(np.cos(a)) * abs(np.cos(a)) ** p * W / 2, np.sign(np.sin(a)) * abs(np.sin(a)) ** p * H / 2], 1)
    root = group()
    def shell(r0, prof, m):
        rows = [np.stack([e[:, 0] * (0 if q is None else 1 - q / (W / 2)), np.full(200, y), e[:, 1] * (0 if q is None else 1 - q / (H / 2))], 1) for q, y in prof]
        return grid(np.array(rows), m, close_v=True, parent=root)
    case = mat('#5aa7a0', rough=0.42, spec=0.4, bump=('noise', 60, 0.05))
    shell(0, [(0.9, T / 2), (0.25, T / 2 - 0.1), (0, 0.3), (0, -0.5), (0.35, -T / 2 + 0.1), (1.1, -T / 2 - 0.05), (6, -T / 2 - 0.12), (None, -T / 2 - 0.12)], case)
    shell(0, [(1.2, T / 2 + 0.02), (1.3, T / 2 + 0.15), (None, T / 2 + 0.15)], mat('#cfe6ff', emit=3))
    # Cámaras.
    cz, cx = H / 2 - 7.2, -W / 2 + 7.2
    q = np.stack([np.sign(np.cos(a)) * abs(np.cos(a)) ** 0.45, np.sign(np.sin(a)) * abs(np.sin(a)) ** 0.45], 1)
    rows = [np.stack([cx + q[:, 0] * r, np.full(200, y), cz + q[:, 1] * r], 1) for r, y in ((5.2, -T / 2), (5.2, -T / 2 - 0.7), (4.9, -T / 2 - 0.95), (0.01, -T / 2 - 0.95))]
    grid(np.array(rows), mat('#3f817b', rough=0.25, coat=0.6), close_v=True, parent=root)
    for x, z in ((-2.1, 2.1), (-2.1, -2.1), (2.2, 0)):
        for r, y, m in ((1.75, -1.25, mat('#c9ced3', rough=0.2, metal=1)), (1.35, -1.45, mat('#0a0d14', rough=0.05, coat=1))):
            c = lathe([(r, 0), (r, 0.6), (0.01, 0.62)], 40)
            o = grid(np.stack([c[..., 0] + cx + x, -T / 2 - 0.3 + y * 0.6 - 0.0 * c[..., 1] - c[..., 2] * 0.5, c[..., 1] + cz + z], -1), m, close_v=True, parent=root)
    # Huellita en relieve.
    cream = mat('#fff3df', rough=0.5)
    for x, z, rx, rz in ((0, -5.2, 3.9, 3.1), (-4.6, -0.8, 1.45, 1.9), (-1.6, 1.3, 1.5, 2.0), (1.6, 1.3, 1.5, 2.0), (4.6, -0.8, 1.45, 1.9)):
        grid(ball((x, -T / 2 - 0.1, z), (rx, 0.45, rz), 30), cream, close_v=True, parent=root)
    if wide:
        root.rotation_euler = (math.radians(-10), math.radians(90), 0)
        root.location = (0, 0, (W / 2 + 0.4) * U)
        root.rotation_mode = 'YXZ'
    else:
        root.rotation_euler = (math.radians(-9), math.radians(-3), 0)
        root.location = (0, 0, (H / 2 + 0.4) * U)
    ground_shadow()
    name = 'celular-cuy' if wide else 'celular-dog'
    shoot(name, (-29, 29, -4, 30) if wide else (-19, 19, -4, 54), 12, elev=7)


def water():
    """Plato de loza con agua."""
    glaze = mat('#f3ede1', rough=0.16, coat=0.7, sss=0.05, vary=0.03)
    blue = mat('#2f7f96', rough=0.14, coat=0.8, vary=0.12)
    o = [(12.2, 0.2), (13.8, 0.7), (14.9, 3.2), (15.4, 6.2), (15.3, 7.9), (14.9, 8.5), (14.3, 8.4)]
    i = [(14.3, 8.4), (13.9, 7.6), (13.2, 4.6), (11.2, 2.4), (6, 1.8), (0.02, 1.7)]
    prof = spline(o, 80)
    grid(lathe(prof[:52], 180), glaze, close_v=True)
    grid(lathe(prof[51:], 180), blue, close_v=True)
    grid(lathe(spline(i, 60), 180), mat('#2f9fb8', rough=0.25, coat=0.5), close_v=True)
    # Ondas pintadas a mano en el costado.
    a = np.linspace(0, tau, 900, endpoint=False)
    z = 3.4 + 0.65 * np.sin(a * 22)
    r = np.interp(z, prof[:52, 1], prof[:52, 0]) + 0.02
    grid(sweep(np.stack([r * np.cos(a), r * np.sin(a), z], 1), rrect(0.75, 0.14, 1, 10), up=(0, 0, 1), closed=True), blue, close_u=True, close_v=True)
    # Agua: lisa, con un rizo apenas.
    q = np.linspace(0, 1, 90)[:, None]
    t = np.linspace(0, tau, 200, endpoint=False)
    R = 13.75
    X, Y = R * q * np.cos(t), R * q * np.sin(t)
    Z = 7.05 + 0.10 * np.sin(q * 26) * (1 - q) + 0.09 * noise(np.stack([X, Y * 1.6, 0 * X], -1), 0.4, 2)
    w = mat('#58bfd6', rough=0.03, trans=0.7, spec=0.8)
    w.node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value = 1.33
    grid(np.stack([X, Y, Z], -1), w, close_v=True)
    ground_shadow()
    shoot('agua', (-17, 17, -6.2, 15), 14, elev=22)


def clear(tint, body=None, alpha=0.0, ior=1.45, strength=1.0):
    """Plástico o agua transparente: tiñe lo que se ve detrás, brilla y tiene un poco de color propio."""
    m = lens_mat(tint, strength)
    nt = m.node_tree
    next(n for n in nt.nodes if n.type == 'FRESNEL').inputs[0].default_value = ior
    if body:
        mix = next(n for n in nt.nodes if n.type == 'MIX_SHADER')
        d = nt.nodes.new('ShaderNodeBsdfDiffuse')
        d.inputs[0].default_value = (*srgb(body), 1)
        m2 = nt.nodes.new('ShaderNodeMixShader')
        m2.inputs[0].default_value = alpha
        nt.links.new(mix.outputs[0], m2.inputs[1])
        nt.links.new(d.outputs[0], m2.inputs[2])
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        nt.links.new(m2.outputs[0], out.inputs[0])
    return m


def bottle():
    """Bebedero de cuy: cuelga del costado de la pantalla. El origen es la punta de donde toma."""
    yellow = mat('#ffb000', rough=0.32, coat=0.25)
    steel = mat('#d3d6d9', rough=0.16, metal=1.0)
    X = 27.0
    at = lambda P, x=X: P + np.array([x, 0, 0])
    # Base: un vaso con el borde redondeado, y el cuello por donde entra el tubito.
    base = [(0.02, 11.6), (9.6, 11.6), (11.4, 12.1), (12.3, 13.6), (12.7, 17), (12.8, 24.2), (12.5, 25), (11.9, 25.2), (11.5, 24.6)]
    grid(at(lathe(np.concatenate([base[:1], spline(base[1:], 70)]), 160)), yellow, close_v=True)
    grid(at(lathe([(12.82, 21.6), (13.15, 22), (13.15, 22.9), (12.82, 23.3)], 160)), yellow, close_v=True)
    # Tubo transparente, con el agua adentro.
    r = 11.6
    tube = [(r, 24), (r, 40), (r, 60), (r, 80), (r, 90)]
    grid(at(lathe(spline(tube, 60), 200)), clear((0.94, 0.97, 0.98), '#e9f2f6', 0.07), close_v=True)
    for z in (27.4, 84.5):
        a = np.linspace(0, tau, 200, endpoint=False)
        grid(at(sweep(np.stack([r * np.cos(a), r * np.sin(a), np.full_like(a, z)], 1), rrect(0.45, 0.7, 1, 10), up=(0, 0, 1), closed=True)), clear((0.9, 0.95, 0.97), '#dfeaf0', 0.2), close_u=True, close_v=True)
    bpy.context.scene.view_settings.view_transform = 'Standard'
    bpy.context.scene.view_settings.look = 'None'
    bpy.context.scene.view_settings.exposure = -0.35
    top = 71.0
    wr = r - 0.7
    water = clear((0.84, 0.95, 0.99), '#a9e0f4', 0.12, ior=1.33)
    grid(at(lathe([(0.02, 24.6), (wr, 24.6), (wr, 45), (wr, top - 0.3), (wr + 0.25, top)], 180)), water, close_v=True)
    grid(at(lathe([(wr + 0.25, top), (wr - 0.6, top - 0.35), (0.02, top - 0.4)], 180)), clear((0.8, 0.94, 0.98), '#c9eef8', 0.45, ior=1.33), close_v=True)
    # Tapa con cúpula.
    cap = [(11.9, 87.4), (12.7, 87.2), (13.2, 88), (13.2, 94.4), (12.9, 95.6), (12.3, 96.4), (11.4, 99.4), (9.2, 102.6), (5.6, 105), (0.02, 105.9)]
    grid(at(lathe(spline(cap, 120), 160)), yellow, close_v=True)
    # Gancho: dos brazos que se toman del borde de la pantalla.
    for y in (-4.6, 4.6):
        arm = spline([(X + 11.5, y, 92.6), (X + 18, y, 92.6), (X + 21.2, y, 92.2), (X + 22, y, 90.4), (X + 22, y, 82.5)], 50)
        grid(sweep(arm, rrect(2.2, 2.6, 0.5, 24)), yellow, close_v=True)
        grid(ball((X + 22, y, 82.4), (1.15, 1.35, 1.1), 16), yellow, close_v=True)
    grid(sweep([(X + 13.8, -6.4, 92.6), (X + 13.8, 0, 92.6), (X + 13.8, 6.4, 92.6)], rrect(2.4, 5.6, 0.5, 24), up=(0, 0, 1)), yellow, close_v=True)
    # Punta de acero con su bolita.
    a, b = np.array([1.5, -4.0, 1.4]), np.array([18.0, -4.0, 16.4])
    d = (b - a) / np.linalg.norm(b - a)
    grid(sweep(np.linspace(a, b, 40), rrect(6.0, 6.0, 1, 48), scale=[1.0 if i > 5 else (0.72, 0.84, 0.92, 0.97, 0.99, 1)[i] for i in range(40)]), steel, close_v=True)
    grid(ball(a - d * -0.6, 2.05, 24), mat('#eef0f2', rough=0.06, metal=1.0), close_v=True)
    grid(sweep(np.linspace(a + d * 14.5, a + d * 21, 20), rrect(8.6, 8.6, 1, 48), scale=np.interp(np.arange(20), [0, 2, 19], [0.9, 1, 1])), yellow, close_v=True)
    shoot('bebedero', (-5, 53, -5, 110), 9, elev=4)


JOBS = {
    'manta-dog': lambda: blanket('dog'), 'manta-cuy': lambda: blanket('cuy'), 'cama-sofa': sofa,
    'celular-dog': lambda: phone(False), 'celular-cuy': lambda: phone(True), 'agua': water, 'bebedero': bottle,
}

if __name__ == '__main__':
    for name in sys.argv[1:] or JOBS:
        reset()
        JOBS[name]()
