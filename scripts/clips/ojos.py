"""Ubica los ojos en el video de frente, cuadro por cuadro, para ponerle lentes y audífonos.

Uso: python3 scripts/clips/ojos.py   ->  assets/{dog,cuy}/ojos.json  ([[x1, y1, x2, y2], ...] en px del video)
"""
import json
import subprocess

import cv2
import numpy as np

# Dónde están los ojos en el primer cuadro (a mano).
START = {'dog': [(83, 55), (150, 54)], 'cuy': [(124, 95), (211, 95)]}
HALF = 13


def frames(species):
    m = json.load(open(f'assets/{species}/manifest.json'))['clips']['frente']
    w, h = m['width'], m['height']
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', f'assets/{species}/frente.webm', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'], capture_output=True).stdout
    v = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 4)
    return [cv2.cvtColor(f[..., :3].copy(), cv2.COLOR_RGB2GRAY) for f in v]


def track(imgs, start):
    """Sigue cada ojo hacia adelante y hacia atrás (el video es un ciclo) y promedia: así no se corre."""
    def run(seq):
        p = np.array(start, np.float32).reshape(-1, 1, 2)
        out = [p.reshape(-1, 2).copy()]
        for a, b in zip(seq, seq[1:]):
            p, _, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, winSize=(2 * HALF + 1, 2 * HALF + 1), maxLevel=3)
            out.append(p.reshape(-1, 2).copy())
        return np.array(out)
    n = len(imgs)
    ahead = run(imgs)
    back = run([imgs[0]] + imgs[::-1])[1:][::-1]
    w = (np.arange(n) / (n - 1))[:, None, None]
    gap = float(np.abs(ahead - back).max())
    return ahead * (1 - w) + back * w, gap


if __name__ == '__main__':
    for species, start in START.items():
        imgs = frames(species)
        pts, gap = track(imgs, start)
        k = np.array([1, 2, 3, 2, 1], np.float32) / 9
        pad = np.concatenate([pts[-2:], pts, pts[:2]])
        smooth = sum(k[i] * pad[i:i + len(pts)] for i in range(5))
        json.dump([[round(float(c), 1) for c in p.reshape(-1)] for p in smooth], open(f'assets/{species}/ojos.json', 'w'), separators=(',', ':'))
        print(species, len(pts), 'diferencia máxima ida/vuelta:', round(gap, 1), 'px')
