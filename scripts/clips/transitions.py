#!/usr/bin/env python3
"""
Calcula cómo encadenar los clips: para cada cuadro de un video, por qué cuadro del
siguiente conviene entrar para que la pose calce y el cambio casi no se note.

    python3 scripts/clips/transitions.py     # después de process.py

Compara los cuadros ya procesados (alineados por el punto de apoyo y al mismo
tamaño) y escribe assets/dog/transitions.json:
  enter["a>b"] = { f: [cuadro de b por cada STEP cuadros de a], d: "dígitos 0-9, qué tan distinta es la pose" }
  stops[k]     = cuadros de "frenar" por los que se puede entrar desde el cuadro k de "caminar",
                 uno por paso (para frenar más cerca o más lejos)
"""
import json
import os
import subprocess
from multiprocessing import Pool

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(ROOT, 'assets', 'dog')
STEP = 3
# Lienzo común, en px del clip a tamaño normal: alrededor del punto de apoyo.
X0, X1, Y0, Y1 = -440, 440, -480, 24
GRID = (88, 50)
# Los clips que se ven una vez se empiezan desde el principio, salvo que se diga hasta qué cuadro se puede entrar.
MOUTH = ['comer', 'atrapar', 'olfatear']
ENTRY = {'frenar': 46, 'echarse': 52, 'arrancar': 8, 'pararse': 12, 'sentarse': 10, 'levantarse': 10, 'estirarse': 6}


def features(name, clip):
    w, h = clip['width'], clip['height']
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', os.path.join(DIR, clip['file']), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
        capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 4)
    z = clip.get('zoom', 1)
    # Caja del lienzo común en coordenadas del recorte.
    box = (clip['anchorX'] + X0 / z, clip['anchorY'] + Y0 / z, clip['anchorX'] + X1 / z, clip['anchorY'] + Y1 / z)
    out = []
    for f in frames:
        a = f[..., 3:4].astype(np.float32) / 255
        pre = np.concatenate([f[..., :3] * a, a * 255], axis=2).astype(np.uint8)
        im = Image.fromarray(pre, 'RGBA').crop([int(round(v)) for v in box]).resize(GRID, Image.BOX)
        out.append(np.asarray(im, np.float32).ravel())
    return np.stack(out)


def mouth(clip):
    """La punta del hocico en cada cuadro: abajo de lo más adelantado (sirve con la cabeza en el suelo)."""
    w, h = clip['width'], clip['height']
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', os.path.join(DIR, clip['file']), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
        capture_output=True, check=True).stdout
    out = []
    for f in np.frombuffer(raw, np.uint8).reshape(-1, h, w, 4):
        ys, xs = np.nonzero(f[..., 3] > 128)
        near = xs > xs.max() - 46
        out.append([int(xs.max() - 16), int(np.percentile(ys[near], 96)) - 6])
    return out


def main():
    with open(os.path.join(DIR, 'manifest.json')) as fh:
        clips = json.load(fh)['clips']
    with Pool() as pool:
        feats = dict(zip(clips, pool.starmap(features, clips.items())))
    enter = {}
    for a, fa in feats.items():
        for b, fb in feats.items():
            if a == b:
                continue
            last = len(fb) if clips[b]['loop'] else ENTRY.get(b, 0) + 1
            cand = fb[:last]
            best, dist = [], ''
            for k in range(0, len(fa), STEP):
                d = np.abs(cand - fa[k]).mean(axis=1)
                i = int(np.argmin(d))
                best.append(i)
                dist += str(min(9, int(d[i] / 3)))
            enter[f'{a}>{b}'] = {'f': best, 'd': dist}
    # Frenar: el mejor cuadro de cada paso del tramo en que todavía camina.
    # Solo las patas: al frenar baja la cabeza, y eso no debe confundir en qué parte del paso va.
    legs = lambda v: v.reshape(len(v), GRID[1], GRID[0], 4)[:, int(GRID[1] * 0.72):].reshape(len(v), -1)
    walk, stop = legs(feats['caminar']), legs(feats['frenar'])
    stride = len(walk)
    stops = []
    for f in walk:
        d = np.abs(stop[:ENTRY['frenar']] - f).mean(axis=1)
        stops.append([int(s + np.argmin(d[s:s + stride])) for s in range(0, len(d) - stride // 2, stride)])
    with open(os.path.join(DIR, 'transitions.json'), 'w') as fh:
        json.dump({'step': STEP, 'enter': enter, 'stops': stops, 'mouth': {n: mouth(clips[n]) for n in MOUTH}}, fh, separators=(',', ':'))
    print(f'transitions.json: {len(enter)} pares, {os.path.getsize(fh.name) // 1024} KB')
    show = ['quieto>arrancar', 'frenar>quieto', 'quieto>feliz', 'sentado>echarse', 'sentarse>sentado', 'levantarse>quieto', 'girar>caminar', 'girar>quieto', 'quieto>girar', 'caminar>correr', 'echarse>echado', 'echado>dormir']
    for k in show:
        print(f'  {k:20s} entra en {enter[k]["f"][-1]:3d} (dif {enter[k]["d"][-1]})')
    print('  frenar desde caminar:', stops)


if __name__ == '__main__':
    main()
