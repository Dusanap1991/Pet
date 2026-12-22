#!/usr/bin/env python3
"""
Revisa cada cuadro de cada clip ya procesado y avisa de recortes malos:

    python3 scripts/clips/check.py [clip…]

  - agujeros dentro del perro que no estaban en los cuadros vecinos (los chicos son
    reales: entre la cola y la pata, o bajo la oreja)
  - partes del cuerpo semitransparentes (fantasmas de un fundido)
  - silueta que cambia de golpe de un cuadro a otro (algo se cortó)
  - restos de verde
Sale con error si encuentra algo.
"""
import json
import os
import subprocess
import sys
from multiprocessing import Pool

import numpy as np
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(ROOT, os.environ.get('PET_DIR', 'assets/dog'))
# Clips donde sí se forman huecos reales (apoya el hocico en las patas): "gaps" en clips.json.
with open(os.path.join(ROOT, 'scripts', 'clips', 'clips.json')) as fh:
    GAPS = {n for n, c in json.load(fh)['clips'].items() if c.get('gaps')}


def check(item):
    name, clip = item
    w, h = clip['width'], clip['height']
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', os.path.join(DIR, clip['file']), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
        capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 4)
    bad, areas, holes = [], [], []
    for f in frames:
        a = f[..., 3]
        solid = a > 128
        areas.append(solid.sum())
        labels, n = nd.label(nd.binary_fill_holes(solid) & ~solid)
        # Solo huecos de verdad (no el espacio entre las patas, que da al suelo).
        top = np.nonzero(solid.any(axis=1))[0].min()
        low = top + (h - top) * 0.62
        size = 0
        for k, (sy, _) in enumerate(nd.find_objects(labels), 1):
            if sy.start < low:
                size = max(size, int((labels == k).sum()))
        holes.append(size)
        ghost = ((a > 25) & (a < 215) & nd.binary_erosion(a > 25, iterations=7)).sum()
        if ghost > 450:
            bad.append((len(areas) - 1, f'semitransparente ({ghost} px)'))
        c = f[..., :3].astype(int)
        green = (solid & (c[..., 1] > np.maximum(c[..., 0], c[..., 2]) + 14)).sum()
        if green > 250:
            bad.append((len(areas) - 1, f'verde ({green} px)'))
    areas, holes = np.array(areas, float), np.array(holes)
    for k in range(len(frames)):
        near = np.r_[holes[max(0, k - 6): k], holes[k + 1: k + 7]]
        if name not in GAPS and holes[k] > 900 and holes[k] > 3 * (np.median(near) + 30):
            bad.append((k, f'agujero ({holes[k]} px)'))
        if k and abs(areas[k] / areas[k - 1] - 1) > 0.06:
            bad.append((k, f'cambia {100 * (areas[k] / areas[k - 1] - 1):+.0f} % de golpe'))
    return name, len(frames), int(holes.max()), bad


def main():
    with open(os.path.join(DIR, 'manifest.json')) as fh:
        clips = json.load(fh)['clips']
    items = [(n, c) for n, c in clips.items() if len(sys.argv) < 2 or n in sys.argv[1:]]
    failed = 0
    with Pool() as pool:
        for name, n, hole, bad in pool.imap(check, items):
            failed += len(bad)
            print(f'{name:13s} {n:4d} cuadros  mayor hueco {hole:4d} px  ' + ('bien' if not bad else f'{len(bad)} PROBLEMAS: ' + ', '.join(f'{k}: {t}' for k, t in bad[:4])))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
