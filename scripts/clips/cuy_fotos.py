#!/usr/bin/env python3
"""Recorta las fotos del cuy (media/cuy/*.jpg, fondo verde) y les quita el reflejo verde.

Devuelve RGBA en color normal (sin premultiplicar), a 1344 px de ancho.
"""
import os

import cv2
import numpy as np
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PHOTOS = os.path.join(ROOT, 'media', 'cuy')
WIDTH = 1344
# Zonas que son cuy aunque se vean verdes (px de la foto a 2000 de ancho).
SOLID = {'09-parado': [(930, 700), (1200, 640), (1215, 740), (1170, 785), (1120, 815), (1085, 850), (1045, 885), (985, 905), (930, 850)]}


def cutout(name):
    img = cv2.imread(os.path.join(PHOTOS, name + '.jpg'))[..., ::-1].astype(np.float32) / 255
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    # Cuánto más verde que lo demás, en proporción: así la sombra en el suelo también es fondo.
    sm = [nd.gaussian_filter(c, 0.9) for c in (r, g, b)]
    key = (sm[1] - np.maximum(sm[0], sm[2])) / np.maximum(sm[1], 0.03)
    back = key > 0.55
    # El verde del fondo, extendido por debajo del cuy.
    w = nd.gaussian_filter(back.astype(np.float32), 40)
    level = nd.gaussian_filter(key * back, 40) / np.maximum(w, 1e-3)
    level = np.where(w > 0.02, level, np.median(key[back]))
    k = key / level
    # Un poco de verde es reflejo en el pelo (sobre todo el blanco de la panza), no fondo.
    a = 1 - np.clip((nd.gaussian_filter(k, 0.7) - 0.36) / (0.76 - 0.36), 0, 1)
    # Por dentro es sólido; las islas sueltas del fondo se borran.
    solid = nd.binary_opening(a > 0.55, iterations=6)
    lab, n = nd.label(solid)
    if n > 1:
        solid = lab == 1 + np.argmax(nd.sum(solid, lab, range(1, n + 1)))
    pad = np.pad(solid, 40)
    solid = nd.binary_fill_holes(nd.binary_closing(pad, iterations=9))[40:-40, 40:-40]
    # Lo que se cerró de más (entre los dedos) sigue siendo fondo si es bien verde.
    # …pero solo si llega hasta afuera, o es grande y claro: el brillo de los ojos también es verde.
    hole = (nd.gaussian_filter(k, 2.5) > 0.7) & solid
    lab, n = nd.label(hole | ~solid)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    size = nd.sum(np.ones_like(g), lab, range(n + 1))
    light = nd.mean(g, lab, range(n + 1))
    out_of = np.array([(i in edge or (size[i] > 2500 and light[i] > 0.2)) and i > 0 for i in range(n + 1)])
    solid = ~out_of[lab]
    core = nd.distance_transform_edt(solid)
    a = np.maximum(a, np.clip((core - 7) / 8, 0, 1))
    near = nd.distance_transform_edt(~solid)
    a = a * np.clip((150 - near) / 40, 0, 1)
    # Cerca del suelo no hay bigotes: lo que quede suelto es sombra.
    ys = np.nonzero(solid.any(axis=1))[0]
    floor = np.clip((np.arange(len(a))[:, None] - (ys.max() - 190)) / 60, 0, 1)
    a = a * (1 - floor * np.clip((near - 5) / 8, 0, 1))
    a = np.clip((a - 0.06) / 0.92, 0, 1)
    for name_, pts in SOLID.items():
        # Panza blanca tan verde por el reflejo que parece fondo.
        if name_ == name:
            m = np.zeros(a.shape, np.float32)
            cv2.fillPoly(m, [np.int32(np.float32(pts) * img.shape[1] / 2000)], 1.0)
            a = np.maximum(a, cv2.GaussianBlur(m, (0, 0), 2))
    # Quita el reflejo verde: el pelo nunca es más verde que su rojo y azul.
    warm = np.clip((r - b) * 4 - 0.15, 0, 1)
    cap = np.maximum(r, b) * 0.965 * (1 - warm) + (r * 0.56 + b * 0.26) * warm
    g2 = np.minimum(g, cap)
    out = np.dstack([r, g2, b])
    # Bordes semitransparentes: color del pelo cercano, sin fondo mezclado.
    m = (a > 0.97).astype(np.float32)
    fill = np.dstack([nd.gaussian_filter(out[..., i] * m, 4) for i in range(3)]) / np.maximum(nd.gaussian_filter(m, 4), 1e-3)[..., None]
    k = np.clip((0.97 - a) / 0.5, 0, 1)[..., None] * 0.8 * (nd.gaussian_filter(m, 4)[..., None] > 0.01)
    out = out * (1 - k) + fill * k
    pre = np.dstack([out * a[..., None], a])
    s = WIDTH / img.shape[1]
    pre = cv2.resize(pre, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    return np.dstack([pre[..., :3] / np.maximum(pre[..., 3:], 1e-4), pre[..., 3]]).clip(0, 1)
