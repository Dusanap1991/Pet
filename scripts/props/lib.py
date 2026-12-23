"""Herramientas para modelar y renderizar los accesorios con Blender (Cycles).

Medidas en unidades del dibujo (las mismas del juego): x a la derecha, z hacia arriba, la cámara mira desde -y.
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import noise as mnoise

U = 0.1  # una unidad del dibujo, en Blender
OUT = os.path.join(os.path.dirname(__file__), '../../assets/props')
rng = np.random.default_rng(7)
tau = 2 * math.pi


def reset(samples=72):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.render.threads_mode = 'FIXED'
    s.render.threads = 1
    s.cycles.use_denoising = True
    s.cycles.film_transparent_glass = True
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '16'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.view_settings.exposure = 0.12
    studio()
    return s


def studio():
    """Luz de estudio suave, de arriba a la izquierda: la misma de las fotos de las mascotas."""
    s = bpy.context.scene
    w = bpy.data.worlds.new('w')
    s.world = w
    nt = w.node_tree
    if nt is None:
        w.use_nodes = True
        nt = w.node_tree
    bg = nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground')
    co = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    mp = nt.nodes.new('ShaderNodeMapRange')
    mp.inputs[1].default_value = -1
    nt.links.new(co.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs[2], mp.inputs[0])
    nt.links.new(mp.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.3, (0.34, 0.31, 0.28, 1)
    e[1].position, e[1].color = 0.95, (0.75, 0.8, 0.88, 1)
    m = e.new(0.52)
    m.color = (0.4, 0.41, 0.43, 1)
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.9
    out = nt.nodes.get('World Output') or nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs[0], out.inputs[0])

    def area(loc, size, power, color=(1, 1, 1)):
        li = bpy.data.lights.new('l', 'AREA')
        li.size, li.energy, li.color = size, power, color
        o = bpy.data.objects.new('l', li)
        o.location = loc
        d = -np.array(loc)
        from mathutils import Vector
        o.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler()
        s.collection.objects.link(o)
    area((-5, -7, 8), 4.5, 900, (1, 0.97, 0.93))
    area((7, -6, 3), 5, 230, (0.93, 0.96, 1))
    area((1, 6, 8), 4, 420)
    area((0.5, -10, 1.5), 7, 170)


# ------------------------------------------------------------------ mallas

def grid(P, mat, close_u=False, close_v=False, col=None, uv=None, parent=None, name='g'):
    """Superficie a partir de una grilla de puntos (filas, columnas, 3) en unidades del dibujo."""
    P = np.asarray(P, float) * U
    n, m = P.shape[:2]
    idx = np.arange(n * m).reshape(n, m)
    a = np.concatenate([idx, idx[:1]]) if close_u else idx
    a = np.concatenate([a, a[:, :1]], 1) if close_v else a
    f = np.stack([a[:-1, :-1], a[:-1, 1:], a[1:, 1:], a[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.reshape(-1, 3).tolist(), [], f.tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if col is not None:
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        c = np.ones((n * m, 4), np.float32)
        c[:, :3] = np.broadcast_to(np.asarray(col, np.float32), (n, m, 3)).reshape(-1, 3)
        at.data.foreach_set('color', c.reshape(-1))
    # UV: u a lo largo de las filas, v de las columnas (para tejidos)
    uvl = me.uv_layers.new(name='UV')
    uu, vv = np.meshgrid(np.linspace(0, 1, a.shape[1]), np.linspace(0, 1, a.shape[0]))
    sc = uv or (1, 1)
    UVs = np.stack([uu * sc[0], vv * sc[1]], -1)
    q = np.stack([UVs[:-1, :-1], UVs[:-1, 1:], UVs[1:, 1:], UVs[1:, :-1]], 2).reshape(-1, 2)
    uvl.data.foreach_set('uv', q.astype(np.float32).reshape(-1))
    me.materials.append(mat)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def frames(path, up=(0, 1, 0), closed=False):
    """Tangente y dos normales a lo largo de una curva (sin torcerse)."""
    path = np.asarray(path, float)
    t = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    up = np.broadcast_to(np.asarray(up, float), path.shape)
    b = up - (up * t).sum(1, keepdims=True) * t
    b /= np.linalg.norm(b, axis=1, keepdims=True) + 1e-9
    n = np.cross(b, t)
    return t, n, b


def sweep(path, profile, up=(0, 1, 0), closed=False, scale=None):
    """Extruye un perfil [(n, b)] a lo largo de una curva. Devuelve la grilla de puntos."""
    path = np.asarray(path, float)
    _, n, b = frames(path, up, closed)
    prof = np.asarray(profile, float)
    k = np.ones((len(path), 2)) if scale is None else np.asarray(scale, float).reshape(len(path), -1) * np.ones((1, 2))
    return path[:, None] + n[:, None] * (prof[None, :, :1] * k[:, None, :1]) + b[:, None] * (prof[None, :, 1:] * k[:, None, 1:])


def rrect(w, h, r=0.5, n=28):
    """Perfil de rectángulo redondeado (superelipse)."""
    a = np.linspace(0, tau, n, endpoint=False)
    p = 2 + 4 * (1 - r)
    c, s = np.cos(a), np.sin(a)
    return np.stack([w / 2 * np.sign(c) * abs(c) ** (2 / p), h / 2 * np.sign(s) * abs(s) ** (2 / p)], 1)


def lathe(profile, n=96):
    """Gira un perfil [(radio, z)] alrededor de z."""
    p = np.asarray(profile, float)
    a = np.linspace(0, tau, n, endpoint=False)
    return np.stack([p[:, :1] * np.cos(a), p[:, :1] * np.sin(a), np.broadcast_to(p[:, 1:], (len(p), n))], -1)


def ball(c, r, n=40):
    t = np.linspace(-math.pi / 2, math.pi / 2, n)
    r = np.broadcast_to(np.asarray(r, float), (3,))
    P = lathe(np.stack([np.cos(t), np.sin(t)], 1), n * 2)
    return P * r + np.asarray(c, float)


def spline(pts, n):
    """Curva suave que pasa por los puntos (Catmull-Rom)."""
    p = np.asarray(pts, float)
    p = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    out = []
    for t in np.linspace(0, len(p) - 3 - 1e-6, n):
        i = int(t)
        f = t - i
        a, b, c, d = p[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)


def noise(P, scale, seed=0.0):
    f = np.asarray(P, float).reshape(-1, 3) * scale + seed
    return np.array([mnoise.noise(tuple(v)) for v in f]).reshape(np.asarray(P).shape[:-1])


def normals(P, close_v=True):
    P = np.asarray(P, float)
    du = np.gradient(P, axis=0)
    dv = np.roll(P, -1, 1) - np.roll(P, 1, 1) if close_v else np.gradient(P, axis=1)
    n = np.cross(dv, du)
    return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)


# --------------------------------------------------------------------- pelo

def hair(P, N, mat, length=1.0, radius=0.05, droop=0.2, messy=0.35, seg=6, curl=0.0, parent=None):
    """Pelos que nacen en los puntos P con dirección N."""
    P, N = np.asarray(P, float), np.asarray(N, float)
    k = len(P)
    L = np.broadcast_to(np.asarray(length, float), (k,)) * rng.uniform(0.6, 1.15, k)
    d = N + rng.normal(0, messy, (k, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    side = rng.normal(0, 1, (k, 3))
    side -= (side * d).sum(1, keepdims=True) * d
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    side2 = np.cross(d, side)
    ph = rng.uniform(0, tau, k)
    t = np.linspace(0, 1, seg)
    pts = np.zeros((k, seg, 3))
    for j, s in enumerate(t):
        q = P + d * (L * s)[:, None]
        q[:, 2] -= droop * L * s * s
        if curl:
            q += (side * np.cos(ph + s * 9)[:, None] + side2 * np.sin(ph + s * 9)[:, None]) * (curl * L * s)[:, None]
        pts[:, j] = q
    h = bpy.data.hair_curves.new('h')
    h.add_curves([seg] * k)
    h.attributes['position'].data.foreach_set('vector', (pts * U).astype(np.float32).reshape(-1))
    ra = h.attributes.get('radius') or h.attributes.new('radius', 'FLOAT', 'POINT')
    ra.data.foreach_set('value', (np.tile(radius * (1 - 0.75 * t), k) * U).astype(np.float32))
    h.materials.append(mat)
    o = bpy.data.objects.new('h', h)
    bpy.context.scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def scatter(P, count, close_v=True):
    """Puntos al azar sobre una grilla, con sus normales."""
    P = np.asarray(P, float)
    N = normals(P, close_v)
    n, m = P.shape[:2]
    A = np.concatenate([P, P[:, :1]], 1) if close_v else P
    B = np.concatenate([N, N[:, :1]], 1) if close_v else N
    e1 = A[1:, :-1] - A[:-1, :-1]
    e2 = A[:-1, 1:] - A[:-1, :-1]
    area = np.linalg.norm(np.cross(e1, e2), axis=-1)
    i = rng.choice(area.size, count, p=(area / area.sum()).reshape(-1))
    r, c = np.unravel_index(i, area.shape)
    f, g = rng.uniform(0, 1, (2, count, 1))
    mix = lambda X: X[r, c] * (1 - f) * (1 - g) + X[r + 1, c] * f * (1 - g) + X[r, c + 1] * (1 - f) * g + X[r + 1, c + 1] * f * g
    q = mix(B)
    return mix(A), q / (np.linalg.norm(q, axis=1, keepdims=True) + 1e-9)


def fluff(center, r, count, mat, length=1.6, radius=0.055, parent=None, core=None):
    """Pompón."""
    v = rng.normal(0, 1, (count, 3))
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    c = np.asarray(center, float)
    grid(ball(c, r * 0.72, 24), core or mat, close_v=True, parent=parent)
    return hair(c + v * r * 0.6, v, mat, length=length, radius=radius, droop=0.12, messy=0.3, curl=0.12, parent=parent)


# --------------------------------------------------------------- materiales

def srgb(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


def mat(color='#ffffff', rough=0.5, metal=0.0, sheen=0.0, coat=0.0, bump=None, vcol=False, sss=0.0, spec=0.5, vary=0.0, aniso=0.0, trans=0.0, emit=0.0, sheen_rough=0.4):
    """`bump`: ('noise'|'weave'|'rib', escala, fuerza). `vary`: manchas suaves de color."""
    m = bpy.data.materials.new('m')
    if m.node_tree is None:
        m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    rgb = (*srgb(color), 1)
    p.inputs['Base Color'].default_value = rgb
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Sheen Weight'].default_value = sheen
    p.inputs['Sheen Roughness'].default_value = sheen_rough
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = 0.08
    p.inputs['Specular IOR Level'].default_value = spec
    p.inputs['Anisotropic'].default_value = aniso
    p.inputs['Transmission Weight'].default_value = trans
    if emit:
        p.inputs['Emission Color'].default_value = rgb
        p.inputs['Emission Strength'].default_value = emit
    if sss:
        p.inputs['Subsurface Weight'].default_value = sss
        p.inputs['Subsurface Radius'].default_value = (0.1, 0.05, 0.03)
        p.inputs['Subsurface Scale'].default_value = 0.6
    src = None
    if vcol:
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'Col'
        src = a.outputs['Color']
    co = nt.nodes.new('ShaderNodeTexCoord')
    if vary:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 3.5
        n.inputs['Detail'].default_value = 6
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs[1].default_value, mr.inputs[2].default_value = 0.3, 0.7
        mr.inputs[3].default_value, mr.inputs[4].default_value = 1 - vary, 1 + vary
        nt.links.new(n.outputs[0], mr.inputs[0])
        mx = nt.nodes.new('ShaderNodeVectorMath')
        mx.operation = 'SCALE'
        if src:
            nt.links.new(src, mx.inputs[0])
        else:
            mx.inputs[0].default_value = rgb[:3]
        nt.links.new(mr.outputs[0], mx.inputs['Scale'])
        src = mx.outputs[0]
    if src:
        nt.links.new(src, p.inputs['Base Color'])
    if bump:
        kind, sc, st = bump
        b = nt.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = st
        b.inputs['Distance'].default_value = 0.02
        if kind == 'noise':
            n = nt.nodes.new('ShaderNodeTexNoise')
            n.inputs['Scale'].default_value = sc
            n.inputs['Detail'].default_value = 8
            nt.links.new(co.outputs['Object'], n.inputs['Vector'])
            nt.links.new(n.outputs[0], b.inputs['Height'])
        else:
            sep = nt.nodes.new('ShaderNodeSeparateXYZ')
            nt.links.new(co.outputs['UV'], sep.inputs[0])

            def wave(sock, k):
                mu = nt.nodes.new('ShaderNodeMath')
                mu.operation = 'MULTIPLY'
                mu.inputs[1].default_value = k * tau
                nt.links.new(sock, mu.inputs[0])
                si = nt.nodes.new('ShaderNodeMath')
                si.operation = 'SINE'
                nt.links.new(mu.outputs[0], si.inputs[0])
                return si.outputs[0]
            if kind == 'rib':
                nt.links.new(wave(sep.outputs[0], sc), b.inputs['Height'])
            else:
                mu = nt.nodes.new('ShaderNodeMath')
                mu.operation = 'MULTIPLY'
                nt.links.new(wave(sep.outputs[0], sc), mu.inputs[0])
                nt.links.new(wave(sep.outputs[1], sc), mu.inputs[1])
                nt.links.new(mu.outputs[0], b.inputs['Height'])
        nt.links.new(b.outputs[0], p.inputs['Normal'])
    return m


def lens_mat(tint=(0.93, 0.97, 1.0), strength=1.0):
    """Vidrio fino: deja ver los ojos y refleja las luces."""
    m = bpy.data.materials.new('lens')
    if m.node_tree is None:
        m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    t = nt.nodes.new('ShaderNodeBsdfTransparent')
    t.inputs[0].default_value = (*tint, 1)
    g = nt.nodes.new('ShaderNodeBsdfGlossy')
    g.inputs['Roughness'].default_value = 0.03
    f = nt.nodes.new('ShaderNodeFresnel')
    f.inputs[0].default_value = 1.5
    mu = nt.nodes.new('ShaderNodeMath')
    mu.operation = 'MULTIPLY'
    mu.inputs[1].default_value = strength
    nt.links.new(f.outputs[0], mu.inputs[0])
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(mu.outputs[0], mix.inputs[0])
    nt.links.new(t.outputs[0], mix.inputs[1])
    nt.links.new(g.outputs[0], mix.inputs[2])
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m


def group():
    o = bpy.data.objects.new('grupo', None)
    bpy.context.scene.collection.objects.link(o)
    return o


# -------------------------------------------------------------------- render

def shoot(name, box, ppu, elev=4.0, webp=92, part=None, part_name=None, fade=None, keep=True):
    """Foto ortográfica (`keep`: la guarda). `box` = (x0, x1, z0, z1) en unidades; el origen es el punto de apoyo del accesorio."""
    import cv2
    s = bpy.context.scene
    x0, x1, z0, z1 = box
    s.render.resolution_x, s.render.resolution_y = round((x1 - x0) * ppu), round((z1 - z0) * ppu)
    cam = bpy.data.cameras.new('c')
    o = bpy.data.objects.new('c', cam)
    s.collection.objects.link(o)
    s.camera = o
    e = math.radians(elev)
    cam.type = 'ORTHO'
    cam.sensor_fit = 'HORIZONTAL'
    cam.ortho_scale = (x1 - x0) * U
    cx, cz, d = (x0 + x1) / 2 * U, (z0 + z1) / 2 * U, 60
    o.location = (cx, -d * math.cos(e) + cz * math.sin(e), d * math.sin(e) + cz * math.cos(e))
    o.rotation_euler = (math.pi / 2 - e, 0, 0)
    cam.clip_end = 1000
    im = frame()
    if fade:
        # Las patillas se pierden hacia los costados de la cabeza.
        x = abs((np.arange(im.shape[1]) + 0.5) / ppu + x0)
        im[..., 3] *= np.clip((fade[1] - x) / (fade[1] - fade[0]), 0, 1)
    if part:
        save(part_name, np.dstack([im[..., :3], im[..., 3] * part_mask(part)]), (-x0 * ppu, z1 * ppu), ppu, webp)
    if keep:
        save(name, im, (-x0 * ppu, z1 * ppu), ppu, webp)
    s.collection.objects.unlink(o)
    return im


def frame():
    import cv2
    s = bpy.context.scene
    tmp = f'/tmp/prop-{os.getpid()}.png'
    s.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    im = cv2.imread(tmp, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    os.remove(tmp)
    return im


def part_mask(part):
    """Qué se ve de unas piezas (el resto las tapa, pero no se dibuja)."""
    s = bpy.context.scene
    hidden = [o for o in s.objects if o.type in ('MESH', 'CURVES') and o not in part]
    for o in hidden:
        o.is_holdout = True
    n, s.cycles.samples = s.cycles.samples, 24
    m = frame()[..., 3]
    s.cycles.samples = n
    for o in hidden:
        o.is_holdout = False
    return m


def save(name, im, anchor, ppu, webp=92):
    import cv2
    os.makedirs(OUT, exist_ok=True)
    cv2.imwrite(f'{OUT}/{name}.webp', np.round(np.clip(im, 0, 1) * 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, webp])
    # Un archivo de medidas por imagen: se pueden renderizar varias a la vez.
    os.makedirs('/tmp/props-meta', exist_ok=True)
    json.dump({'x': round(anchor[0], 1), 'y': round(anchor[1], 1), 'u': ppu, 'w': im.shape[1], 'h': im.shape[0]}, open(f'/tmp/props-meta/{name}.json', 'w'))
    print('listo', name, im.shape)
