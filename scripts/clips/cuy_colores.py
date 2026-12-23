#!/usr/bin/env python3
"""
Otros colores para el cuy realista, con las mismas fotos: se conservan las manchas y cambia el pelo.

    python3 scripts/clips/cuy_colores.py muestra.png       # hoja para mirar los colores
    CUY_COLOR=negro python3 scripts/clips/cuy_build.py     # → assets/cuy/negro/*.webm

Cada pelo se separa en lo que tiene de naranjo, de oscuro y de blanco. Así los bordes de las
manchas, donde el pelo se mezcla, quedan bien en cualquier color. La piel (nariz, boca, patas)
y los ojos no se tocan. La silueta es la misma: las transiciones del tricolor sirven para todos.
"""
import os
import sys

import cv2
import numpy as np

# Lo naranjo: color y contraste. Lo oscuro: color y contraste.
COLORS = {
    'canela': ((.66, .41, .24), .9, (.38, .225, .145), .7),
    'dorado': ((.86, .70, .49), .62, (.58, .43, .29), .55),
    'negro': ((.125, .113, .110), .85, (.105, .095, .093), .8),
    'gris': ((.55, .55, .565), .75, (.25, .25, .265), .8),
}


def tint(im, name, eyes, nose, mouth, X, Y, ground):
    """`im`: foto premultiplicada (0–1). Los rasgos, en px del lienzo de trabajo."""
    from cuy_build import sm
    a = im[..., 3:]
    al = a[..., 0]
    rgb = (im[..., :3] / np.maximum(a, 1e-3)).clip(0, 1).astype(np.float32)
    lin = rgb ** 2.2
    lum = lin @ np.float32([.2126, .7152, .0722])
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
    L, A, B = (lab[..., k] for k in range(3))

    def near(v, s, w=al):
        g = lambda q: cv2.GaussianBlur(q.astype(np.float32), (0, 0), s)
        return g(v * w) / np.maximum(g(w), 1e-3)

    sat = (np.maximum(B, 0) * .6 + np.maximum(A, 0) * .9) / np.maximum(L, 14)
    org = sm(.10, .78, .7 * sat + .3 * near(sat, 1.0))
    dark = (1 - org) * sm(64, 28, .45 * L + .55 * near(L, 1.5))

    # La piel y los ojos, tal cual (menos el pelo naranjo que los rodea).
    front = len(eyes) == 2
    skin = np.zeros_like(L)
    for ex, ey in eyes:
        skin = np.maximum(skin, sm(1.25, .9, np.hypot((X - ex) / (16 if front else 24), (Y - ey - 3) / 23)) * sm(.62, .34, near(sat, .8)))
    (nx, ny), (mx, my) = nose, mouth
    face = np.maximum(sm(1.3, .8, np.hypot((X - nx) / (42 if front else 34), (Y - ny) / 30)),
                      sm(1.3, .8, np.hypot((X - mx) / (46 if front else 34), (Y - my) / (36 if front else 24))))
    skin = np.maximum(skin, face * sm(.80, .5, near(sat, 3)))
    skin = np.maximum(skin, sm(ground - 60, ground - 40, Y) * sm(.44, .30, near(sat, 2.5)) * sm(26, 40, near(L, 2.5)))
    # Sombra cálida sobre lo blanco (la panza): no es mancha.
    shade = np.maximum(skin, sm(.50, .34, near(sat, 9)) * sm(34, 46, near(L, 9)))
    org, dark = org * (1 - shade), dark * (1 - np.maximum(skin, shade * sm(38, 56, near(L, 1.5))))
    white = (1 - org - dark).clip(0, 1)

    def layer(w, bright=False):
        """El brillo de una mancha: donde el pelo está mezclado, el de sus vecinos puros."""
        core = (w ** 4) * al
        mean = (lum * core).sum() / max(core.sum(), 1e-3)
        g = lambda q: cv2.GaussianBlur(q.astype(np.float32), (0, 0), 7)
        local = (g(lum * core) + mean * .02) / (g(core) + .02)
        k = sm(.35, .95, w)
        mixed = lum * k + local * (1 - k)
        # Lo blanco mezclado solo se aclara; el pelo de color, solo se oscurece (la sombra sigue siendo sombra).
        return (np.maximum if bright else np.minimum)(lum, mixed), mean

    T, tc, D, dc = COLORS[name]
    lo, mo = layer(org)
    ld, md = layer(dark)
    lw, _ = layer(white, bright=True)
    o = np.float32(T) ** 2.2 * (np.clip(lo / mo, 1e-3, 3) ** tc)[..., None]
    d = np.float32(D) ** 2.2 * (np.clip(ld / max(md, 1e-4), 1e-3, 4) ** dc)[..., None]
    w = lw[..., None] * np.float32([1.03, 1, .96])
    out = o * org[..., None] + d * dark[..., None] + w * white[..., None]
    out = out * (1 - skin[..., None]) + lin * skin[..., None]
    out = np.where(out > .7, .7 + .3 * np.tanh((out - .7) / .3), out).clip(0, 1) ** (1 / 2.2)
    return np.dstack([out * a, a]).astype(np.float32)


def sheet(path):
    import cuy_build
    bg = np.array([.80, .86, .93])
    rows = []
    for name in COLORS:
        row = []
        for pose in ['perfil', 'frente', 'tres', 'dormido', 'chillar']:
            im = cuy_build.colored(pose, name)[180:830, 190:1190]
            row.append(cv2.resize(((im[..., :3] + bg * (1 - im[..., 3:])) * 255).clip(0, 255).astype(np.uint8), (640, 416), interpolation=cv2.INTER_AREA))
        rows.append(np.concatenate(row, 1))
    cv2.imwrite(path, np.concatenate(rows)[..., ::-1])


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    sheet(sys.argv[1])
