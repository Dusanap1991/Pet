"""Estudio de fotos del cuy: recibe una pose del modelo y devuelve la imagen (usa Blender como módulo).

    pip install bpy numpy scipy scikit-image pillow OpenEXR   # en un entorno aparte, Python 3.13

Cada foto trae dos imágenes: el cuy con pelaje gris medio (la luz) y un mapa de qué zona de
color es cada pelo. La app las junta con los colores que elijas: un solo juego de videos
sirve para todos los pelajes.
"""
import os
import bpy
import numpy as np
import OpenEXR
from model import SEG

W, H = 640, 420          # px
PPU = 3.1                # px por unidad del dibujo
FLOOR = 40               # px bajo el suelo


def srgb(r, g, b):
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return f(r), f(g), f(b), 1


class Studio:
    def __init__(self, samples=48, width=W, height=H, ppu=PPU, center=0.0, tmp='/tmp/cuy'):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = self.scene = bpy.context.scene
        self.tmp = tmp
        sc.render.engine = 'CYCLES'
        c = sc.cycles
        c.device = 'CPU'
        c.samples = samples
        c.use_adaptive_sampling = True
        c.adaptive_threshold = 0.03
        c.use_denoising = True
        c.denoiser = 'OPENIMAGEDENOISE'
        c.max_bounces = 6
        c.diffuse_bounces = 3
        c.glossy_bounces = 2
        c.transmission_bounces = 4
        c.transparent_max_bounces = 6
        c.pixel_filter_type = 'BLACKMAN_HARRIS'
        c.filter_width = 1.3
        sc.cycles_curves.shape = 'RIBBONS'
        sc.render.film_transparent = True
        sc.render.resolution_x, sc.render.resolution_y = width, height
        sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
        sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
        sc.render.image_settings.color_depth = '16'
        sc.view_settings.view_transform = 'Raw'
        sc.render.use_persistent_data = True
        vl = self.layer = sc.view_layers[0]
        a = vl.aovs.add()
        a.name, a.type = 'zona', 'COLOR'
        # Cámara de lejos con teleobjetivo, apenas desde arriba: como una foto de verdad.
        cam = bpy.data.cameras.new('cam')
        ob = bpy.data.objects.new('cam', cam)
        sc.collection.objects.link(ob)
        dist, tilt = 900.0, np.radians(5)
        cam.type = 'PERSP'
        cam.sensor_width = 36
        cam.lens = 36 * dist / (width / ppu)
        cam.clip_end = 5000
        mid = height / 2 / ppu - FLOOR / ppu
        ob.location = (center, -dist * np.cos(tilt), mid + dist * np.sin(tilt))
        ob.rotation_euler = (np.pi / 2 - tilt, 0, 0)
        sc.camera = ob
        self.lights()
        self.mats = self.materials()
        self.objects = []

    def lights(self):
        w = bpy.data.worlds.new('w')
        self.scene.world = w
        if not w.use_nodes:
            w.use_nodes = True
        n, l = w.node_tree.nodes, w.node_tree.links
        bg = next(x for x in n if x.type == 'BACKGROUND')
        # Cielo de estudio: claro arriba, suelo tibio que rebota un poco.
        tc = n.new('ShaderNodeTexCoord')
        sep = n.new('ShaderNodeSeparateXYZ')
        ramp = n.new('ShaderNodeValToRGB')
        mr = n.new('ShaderNodeMapRange')
        mr.inputs['From Min'].default_value = -1
        l.new(tc.outputs['Generated'], sep.inputs[0])
        l.new(sep.outputs['Z'], mr.inputs['Value'])
        l.new(mr.outputs[0], ramp.inputs[0])
        e = ramp.color_ramp.elements
        e[0].position, e[0].color = 0.30, (0.34, 0.31, 0.28, 1)
        e[1].position, e[1].color = 0.85, (0.95, 0.98, 1.05, 1)
        l.new(ramp.outputs[0], bg.inputs[0])
        bg.inputs[1].default_value = 0.62
        for loc, size, power, col in [((-40, -330, 420), 230, 5.2e6, (1, 0.97, 0.93)), ((60, 330, 300), 260, 3.2e6, (0.93, 0.97, 1)), ((330, -200, 150), 160, 0.9e6, (1, 1, 1))]:
            d = bpy.data.lights.new('l', 'AREA')
            d.size, d.energy, d.color = size, power, col
            o = bpy.data.objects.new('l', d)
            o.location = loc
            v = np.array([0, 0, 30]) - np.array(loc)
            import mathutils
            o.rotation_euler = mathutils.Vector(v).to_track_quat('-Z', 'Y').to_euler()
            self.scene.collection.objects.link(o)

    def materials(self):
        out = {}

        def make(name, zone=(0, 0, 0), attr=None):
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            n, l = m.node_tree.nodes, m.node_tree.links
            n.clear()
            o = n.new('ShaderNodeOutputMaterial')
            aov = n.new('ShaderNodeOutputAOV')
            aov.aov_name = 'zona'
            if attr:
                a = n.new('ShaderNodeAttribute')
                a.attribute_name = attr
                l.new(a.outputs['Color'], aov.inputs['Color'])
            else:
                aov.inputs['Color'].default_value = (*zone, 1)
            out[name] = m
            return m, n, l, o

        # Pelo: gris medio, con brillo a lo largo y cada pelo un poco distinto.
        m, n, l, o = make('hair', attr='zona')
        h = n.new('ShaderNodeBsdfHairPrincipled')
        h.model = 'CHIANG'
        h.parametrization = 'COLOR'
        t = n.new('ShaderNodeAttribute')
        t.attribute_name = 'tono'
        l.new(t.outputs['Color'], h.inputs['Color'])
        h.inputs['Roughness'].default_value = 0.42
        h.inputs['Radial Roughness'].default_value = 0.55
        h.inputs['Random Roughness'].default_value = 0.2
        h.inputs['Coat'].default_value = 0.0
        l.new(h.outputs[0], o.inputs[0])

        def solid(name, color, rough, zone=(0, 0, 0), attr=None, spec=0.5, sss=0.0, coat=0.0):
            m, n, l, o = make(name, zone, attr)
            b = n.new('ShaderNodeBsdfPrincipled')
            b.inputs['Base Color'].default_value = color
            b.inputs['Roughness'].default_value = rough
            b.inputs['Specular IOR Level'].default_value = spec
            if sss:
                b.inputs['Subsurface Weight'].default_value = sss
                b.inputs['Subsurface Radius'].default_value = (1.6, 0.7, 0.45)
                b.inputs['Subsurface Scale'].default_value = 1.0
            b.inputs['Coat Weight'].default_value = coat
            b.inputs['Coat Roughness'].default_value = 0.02
            l.new(b.outputs[0], o.inputs[0])

        solid('skin', (0.17, 0.16, 0.15, 1), 0.8, attr='zona', spec=0.1)
        solid('foot', srgb(0.80, 0.60, 0.53), 0.55, sss=0.25, spec=0.3)
        solid('ear', srgb(0.66, 0.46, 0.41), 0.6, sss=0.35, spec=0.25)
        solid('nose', srgb(0.84, 0.60, 0.56), 0.42, sss=0.3, spec=0.4)
        solid('dark', srgb(0.22, 0.10, 0.09), 0.6, spec=0.2)
        solid('line', srgb(0.36, 0.22, 0.19), 0.7, spec=0.1)
        solid('mouth', srgb(0.42, 0.13, 0.13), 0.5)
        solid('tongue', srgb(0.86, 0.45, 0.45), 0.4, sss=0.2)
        solid('tooth', srgb(0.96, 0.93, 0.84), 0.25)
        solid('eye', srgb(0.09, 0.045, 0.035), 0.06, spec=0.7, coat=1.0)
        solid('rim', srgb(0.23, 0.16, 0.14), 0.45, spec=0.4)
        solid('claw', srgb(0.85, 0.76, 0.68), 0.35)
        solid('whisker', srgb(0.93, 0.92, 0.9), 0.4)
        return out

    def clear(self):
        for o in self.objects:
            d = o.data
            bpy.data.objects.remove(o)
            (bpy.data.meshes if isinstance(d, bpy.types.Mesh) else bpy.data.hair_curves).remove(d)
        self.objects = []

    def add_mesh(self, mat, v, t, zone=None):
        me = bpy.data.meshes.new(mat)
        me.vertices.add(len(v))
        me.vertices.foreach_set('co', v.astype(np.float32).ravel())
        me.loops.add(len(t) * 3)
        me.loops.foreach_set('vertex_index', t.astype(np.int32).ravel())
        me.polygons.add(len(t))
        me.polygons.foreach_set('loop_start', np.arange(0, len(t) * 3, 3, dtype=np.int32))
        me.update()
        me.shade_smooth()
        if zone is not None:
            a = me.attributes.new('zona', 'FLOAT_COLOR', 'POINT')
            a.data.foreach_set('color', np.hstack([np.eye(3)[zone], np.ones((len(v), 1))]).astype(np.float32).ravel())
        me.materials.append(self.mats[mat])
        o = bpy.data.objects.new(mat, me)
        self.scene.collection.objects.link(o)
        self.objects.append(o)

    def add_curves(self, mat, pts, width, zone=None, tone=None):
        n = len(pts)
        c = bpy.data.hair_curves.new(mat)
        c.add_curves([SEG] * n)
        c.attributes['position'].data.foreach_set('vector', pts.astype(np.float32).ravel())
        r = c.attributes.get('radius') or c.attributes.new('radius', 'FLOAT', 'POINT')
        r.data.foreach_set('value', (np.broadcast_to(width, (n, SEG)) / 2).astype(np.float32).ravel())
        if zone is not None:
            a = c.attributes.new('zona', 'FLOAT_COLOR', 'CURVE')
            a.data.foreach_set('color', np.hstack([np.eye(3)[zone], np.ones((n, 1))]).astype(np.float32).ravel())
        if tone is not None:
            a = c.attributes.new('tono', 'FLOAT_COLOR', 'POINT')
            a.data.foreach_set('color', np.concatenate([np.repeat(tone[..., None], 3, -1), np.ones((n, SEG, 1))], -1).astype(np.float32).ravel())
        c.materials.append(self.mats[mat])
        o = bpy.data.objects.new(mat, c)
        self.scene.collection.objects.link(o)
        self.objects.append(o)

    def shoot(self, meshes, furs, strands, name='f'):
        """Devuelve (luz, zona, alfa): dos imágenes lineales premultiplicadas y la transparencia."""
        self.clear()
        for mat, v, t, zone in meshes:
            self.add_mesh(mat, v, t, zone)
        P, Wd, Z, T = [], [], [], []
        for fur, v, drag in furs:
            pts, nr = fur.grow(v, drag)
            # Lo que está al otro lado del cuerpo no se ve: no se dibuja.
            see = nr[:, 1] < 0.45
            tone = 0.36 + 0.13 * (fur.rand[:, None] - 0.5) + np.linspace(-0.09, 0.09, SEG)[None]
            P.append(pts[see]); Wd.append(fur.width[see]); Z.append(fur.patch[see]); T.append(tone[see])
        self.add_curves('hair', np.concatenate(P), np.concatenate(Wd), np.concatenate(Z), np.concatenate(T))
        for mat, pts, width in strands:
            self.add_curves(mat, pts, width)
        path = f'{self.tmp}/{name}.exr'
        os.makedirs(self.tmp, exist_ok=True)
        self.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        ch = {k: c for part in OpenEXR.File(path, separate_channels=True).parts for k, c in part.channels.items()}
        get = lambda part, cs: np.stack([next(ch[k].pixels for k in ch if part in k and k.endswith('.' + c)) for c in cs], -1).astype(np.float32)
        img, zone = get('Combined', 'RGBA'), get('zona', 'RGB')
        os.remove(path)
        return img[..., :3], zone, img[..., 3]


# ---------- pelajes ----------
# Color (sRGB) de las zonas A, B y C, y tono de la piel. Los mismos que usa la app (src/renderer/cuy/coats.ts).
COATS = {
    'tricolor': ((0.80, 0.47, 0.20), (0.97, 0.94, 0.90), (0.20, 0.16, 0.14), (1, 1, 1)),
    'canela': ((0.66, 0.40, 0.22), (0.66, 0.40, 0.22), (0.66, 0.40, 0.22), (0.95, 0.9, 0.88)),
    'dorado': ((0.87, 0.66, 0.36), (0.98, 0.93, 0.84), (0.87, 0.66, 0.36), (1, 1, 1)),
    'blanco': ((0.97, 0.95, 0.92), (0.97, 0.95, 0.92), (0.97, 0.95, 0.92), (1.08, 1.03, 1.03)),
    'negro': ((0.19, 0.17, 0.17), (0.19, 0.17, 0.17), (0.19, 0.17, 0.17), (0.5, 0.45, 0.46)),
    'gris': ((0.55, 0.55, 0.57), (0.97, 0.95, 0.93), (0.55, 0.55, 0.57), (0.92, 0.88, 0.9)),
}


def develop(light, zone, alpha, coat='tricolor', gain=2.6):
    """Junta luz y zonas con los colores de un pelaje. Devuelve RGBA de 8 bits (sin premultiplicar)."""
    lin = lambda c: np.array([x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c])
    a, b, c, skin = COATS[coat]
    al = np.maximum(alpha, 1e-4)[..., None]
    z = np.clip(zone / al, 0, 1)
    rest = np.clip(1 - z.sum(-1, keepdims=True), 0, 1)
    tint = z @ np.stack([lin(a), lin(b), lin(c)]) * gain + rest * lin(skin)
    rgb = np.clip(light / al, 0, None) * tint
    rgb = rgb / (1 + np.maximum(0, rgb - 0.75) * 0.6)
    rgb = np.clip(rgb, 0, 1)
    s = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-6) ** (1 / 2.4) - 0.055)
    return (np.dstack([s, np.clip(alpha, 0, 1)]) * 255 + 0.5).astype(np.uint8)
