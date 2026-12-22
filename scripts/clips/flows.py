#!/usr/bin/env python3
"""
Calcula cómo se mueve cada parte del perro entre un video y el siguiente:

    python3 scripts/clips/flows.py             # después de transitions.py
    python3 scripts/clips/flows.py --faltantes # solo los cambios que no están (los videos no cambiaron)
    python3 scripts/clips/flows.py --afinar    # solo repite el ajuste fino de las siluetas

Para cada cambio posible toma unas pocas poses representativas del video de salida, la
pose más parecida del de llegada, y con un modelo de flujo óptico (RAFT) mide a dónde va
cada parte del cuerpo. La app usa esas mallas para LLEVAR al perro de una pose a la otra
(src/renderer/morph.ts) en vez de mezclar dos imágenes.

Escribe assets/dog/flows.bin (mallas, comprimidas) y su índice en transitions.json.
Necesita además torch y torchvision (versión CPU).
"""
import gzip
import json
import os
import subprocess
import sys
from multiprocessing import get_context

import cv2
import numpy as np
import torch
from scipy import ndimage as nd
from torchvision.models.optical_flow import Raft_Large_Weights, raft_large

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(ROOT, os.environ.get('PET_DIR', 'assets/dog'))
# Lienzo común: alrededor del punto de apoyo, a tamaño normal.
X0, Y0, W, H = -440, -480, 880, 504
GRID = (44, 25)
SMALL = (288, 168)
# Un paso de la malla guardada, en px del lienzo.
UNIT = 2

STAND = ['quieto', 'feliz', 'ladrar', 'mirar', 'atrapar', 'comer', 'sacudirse', 'estirarse', 'frenar', 'girar', 'levantarse', 'pararse', 'arrancar']
WALK = ['caminar', 'correr', 'olfatear']
TO_STAND = ['quieto', 'feliz', 'ladrar', 'mirar', 'atrapar', 'comer', 'sacudirse', 'estirarse', 'girar', 'caminar', 'correr', 'olfatear', 'sentarse', 'echarse']
PAIRS = {(a, b) for a in STAND + WALK for b in TO_STAND if a != b}
PAIRS |= {(a, 'arrancar') for a in STAND if a != 'arrancar'}
PAIRS |= {(a, b) for a in ('sentado', 'mirarSentado', 'sentarse') for b in ('sentado', 'mirarSentado', 'levantarse', 'echarse') if a != b}
PAIRS |= {(a, b) for a in ('echado', 'mirarEchado', 'dormir', 'echarse') for b in ('echado', 'mirarEchado', 'dormir', 'pararse') if a != b}
PAIRS |= {('pararse', 'sentado'), ('pararse', 'mirarSentado')}
PAIRS |= {(a, b) for a in ('frente', 'ladear', 'colgando', 'bostezar') for b in ('frente', 'ladear') if a != b}
# A mitad del giro está de frente: (origen, destino, cuadro de llegada)
MID = [('bostezar', 'girar'), ('frente', 'girar'), ('ladear', 'girar')]
FROM_MID = ['bostezar', 'frente', 'ladear', 'colgando']
# Al levantarlo pasa al giro desde cualquier pose.
PAIRS |= {(a, 'girar') for a in ('sentado', 'mirarSentado', 'echado', 'mirarEchado', 'dormir', 'sentarse', 'echarse')}
REPS = {'quieto': 9, 'feliz': 6, 'ladrar': 4, 'sentado': 7, 'echado': 9, 'dormir': 2, 'frente': 6, 'colgando': 4, 'caminar': 6, 'correr': 8, 'olfatear': 6, 'comer': 4}

if DIR.endswith('cuy'):
    # Los videos del cuy salen de pocas fotos: sus poses varían mucho menos.
    REPS = {'feliz': 5, 'ladrar': 3, 'caminar': 6, 'correr': 5, 'olfatear': 3, 'comer': 3, 'dormir': 1}


def load(clip):
    w, h = clip['width'], clip['height']
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', os.path.join(DIR, clip['file']), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
        capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 4)


def place(frame, clip):
    """El cuadro en el lienzo común (color premultiplicado)."""
    z = clip.get('zoom', 1)
    f = frame.astype(np.float32)
    f[..., :3] *= f[..., 3:] / 255
    s = SMALL[0] / W
    m = np.float32([[z * s, 0, (-clip['anchorX'] * z - X0) * s], [0, z * s, (-clip['anchorY'] * z - Y0) * s]])
    return cv2.warpAffine(cv2.GaussianBlur(f, (0, 0), 0.9), m, SMALL, flags=cv2.INTER_LINEAR)


def representatives(frames, n):
    """n poses que cubren bien el video, y a cuál se parece cada cuadro."""
    v = np.stack([cv2.resize(f, (44, 25), interpolation=cv2.INTER_AREA).ravel() for f in frames])
    chosen = [len(v) - 1]
    dist = np.abs(v - v[chosen[0]]).mean(axis=1)
    while len(chosen) < min(n, len(v)):
        chosen.append(int(dist.argmax()))
        dist = np.minimum(dist, np.abs(v - v[chosen[-1]]).mean(axis=1))
    chosen.sort()
    near = np.stack([np.abs(v - v[c]).mean(axis=1) for c in chosen]).argmin(axis=0)
    return chosen, [int(i) for i in near]


def spread(flow, mask):
    """El movimiento solo vale sobre el perro: hacia afuera se extiende, suave, el del borde."""
    m = nd.binary_erosion(mask > 150, iterations=1)
    f = np.dstack([nd.median_filter(flow[..., i], 5) for i in (0, 1)])
    out = np.zeros_like(f)
    have = np.zeros(m.shape, np.float32)
    for sigma in (2.2, 6, 16, 60):
        w = nd.gaussian_filter(m.astype(np.float32), sigma)
        layer = np.dstack([nd.gaussian_filter(f[..., i] * m, sigma) for i in (0, 1)]) / np.maximum(w, 1e-6)[..., None]
        k = np.clip(w * 30, 0, 1) * (1 - have)
        out += layer * k[..., None]
        have += k
    return out / np.maximum(have, 1e-5)[..., None]


def push(img, flow, t=1.0):
    """Lleva la imagen a lo largo de `flow`."""
    h, w = img.shape[:2]
    x, y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    qx, qy = x.copy(), y.copy()
    f = flow.astype(np.float32)
    for _ in range(10):
        fx = cv2.remap(f[..., 0], qx, qy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        fy = cv2.remap(f[..., 1], qx, qy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        qx, qy = qx * 0.4 + (x - t * fx) * 0.6, qy * 0.4 + (y - t * fy) * 0.6
    return cv2.remap(img, qx, qy, cv2.INTER_LINEAR)


class Mover:
    def __init__(self):
        self.net = raft_large(weights=Raft_Large_Weights.C_T_SKHT_V2).eval()

    def raw(self, pairs):
        prep = lambda f: torch.from_numpy(f[..., :3] + (255 - f[..., 3:]) * 0.45).permute(2, 0, 1) / 127.5 - 1
        with torch.no_grad():
            out = self.net(torch.stack([prep(a) for a, _ in pairs]), torch.stack([prep(b) for _, b in pairs]), num_flow_updates=6)[-1]
        return [o.permute(1, 2, 0).numpy() for o in out]

    def between(self, a, b):
        """(a→b, b→a), afinado: lo que no llegó a su lugar en la primera pasada se corrige en la segunda."""
        first = [spread(f, m[..., 3]) for f, m in zip(self.raw([(a, b), (b, a)]), (a, b))]
        moved = [push(a, first[0]), push(b, first[1])]
        second = self.raw([(moved[0], b), (moved[1], a)])
        out = []
        for f1, f2, m, src in zip(first, second, moved, (a, b)):
            f2 = spread(f2, m[..., 3])
            h, w = f1.shape[:2]
            x, y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
            add = cv2.remap(f2.astype(np.float32), x + f1[..., 0].astype(np.float32), y + f1[..., 1].astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            out.append(spread(f1 + add, src[..., 3]))
        return out


FIT = (176, 101)


def fit(pairs, flows, batch=24):
    """Afina las mallas para que la silueta ENTERA llegue a la de la otra pose.

    El modelo de flujo no sabe a dónde va lo que queda tapado (al girar, el cuerpo se
    esconde detrás del pecho). Aquí cada malla se ajusta, de lo grueso a lo fino, hasta que
    al seguirla se caiga siempre dentro del otro perro, con el mismo color y sin arrugas."""
    out = []
    px = torch.tensor([W / FIT[0], H / FIT[1]]).view(1, 2, 1, 1)
    ys, xs = torch.meshgrid(torch.arange(FIT[1]).float(), torch.arange(FIT[0]).float(), indexing='ij')
    base = torch.stack([xs, ys])[None]
    size = torch.tensor([FIT[0], FIT[1]]).view(1, 2, 1, 1).float()

    def image(f):
        used = f[: round(H * SMALL[0] / W)]
        return cv2.resize(used, FIT, interpolation=cv2.INTER_AREA).transpose(2, 0, 1) / 255

    def blur(t, s):
        if s < 0.6:
            return t
        r = int(s * 2.5) + 1
        k = torch.exp(-torch.arange(-r, r + 1).float() ** 2 / (2 * s * s))
        k = (k / k.sum()).view(1, 1, 1, -1).repeat(t.shape[1], 1, 1, 1)
        t = torch.nn.functional.conv2d(torch.nn.functional.pad(t, (r, r, 0, 0)), k, groups=t.shape[1])
        return torch.nn.functional.conv2d(torch.nn.functional.pad(t, (0, 0, r, r)), k.transpose(2, 3), groups=t.shape[1])

    for at in range(0, len(pairs), batch):
        part = pairs[at: at + batch]
        src = torch.from_numpy(np.stack([image(a) for a, _ in part])).float()
        dst = torch.from_numpy(np.stack([image(b) for _, b in part])).float()
        start = torch.from_numpy(np.stack([f for f in flows[at: at + batch]])).float() / px
        field = torch.nn.functional.interpolate(start, size=(GRID[1], GRID[0]), mode='area') if start.shape[-1] != GRID[0] else start.clone()
        first = field.clone()
        field.requires_grad_(True)
        opt = torch.optim.Adam([field], lr=0.9)
        inside = torch.nn.functional.interpolate(blur(src[:, 3:], 1.5), size=(GRID[1], GRID[0]), mode='area')
        for sigma, steps, lr in ((9, 45, 1.3), (4, 45, 0.8), (1.6, 45, 0.45), (0, 25, 0.25)):
            a, b = blur(src, sigma), blur(dst, sigma)
            for g in opt.param_groups:
                g['lr'] = lr
            for _ in range(steps):
                full = torch.nn.functional.interpolate(field, size=(FIT[1], FIT[0]), mode='bicubic', align_corners=False)
                p = (base + full + 0.5) / size * 2 - 1
                got = torch.nn.functional.grid_sample(b, p.permute(0, 2, 3, 1), align_corners=False, padding_mode='zeros')
                w = src[:, 3:]
                look = ((got[:, 3:] - a[:, 3:]).abs() * 3 + (got[:, :3] - a[:, :3]).abs().sum(1, keepdim=True)) * w
                dx, dy = field[..., :, 1:] - field[..., :, :-1], field[..., 1:, :] - field[..., :-1, :]
                bend = ((dx[..., 1:] - dx[..., :-1]) ** 2).mean() + ((dy[..., 1:, :] - dy[..., :-1, :]) ** 2).mean()
                tear = (torch.relu(-dx[:, :1] / 4 - 0.85) ** 2).mean() + (torch.relu(-dy[:, 1:] / 4 - 0.85) ** 2).mean()
                stay = (((field - first) ** 2) * inside).mean()
                loss = look.mean() * 60 + bend * 1.1 + (dx ** 2).mean() * 0.16 + (dy ** 2).mean() * 0.16 + tear * 40 + stay * 0.012
                opt.zero_grad()
                loss.backward()
                opt.step()
        out += list((field.detach() * px).numpy())
        print(f'afinadas {min(len(pairs), at + batch)}/{len(pairs)}', flush=True)
    return out


def pack(flow):
    # El alto de trabajo sobra un poco: se guarda justo el del lienzo.
    used = flow[: round(H * SMALL[0] / W)]
    small = cv2.resize(used.astype(np.float32), GRID, interpolation=cv2.INTER_AREA) * (W / SMALL[0])
    return np.clip(np.round(small / UNIT) + 128, 0, 255).astype(np.uint8)


def quantize(f):
    return np.clip(np.round(f.transpose(1, 2, 0) / UNIT) + 128, 0, 255).astype(np.uint8).ravel()


_own = None


def solve(pairs):
    """Las mallas de ida y vuelta de varios cambios (en un proceso aparte)."""
    global _own
    torch.set_num_threads(1)
    cv2.setNumThreads(1)
    _own = _own or Mover()
    small = lambda f: (np.stack([pack(f)]).reshape(GRID[1], GRID[0], 2).transpose(2, 0, 1).astype(np.float32) - 128) * UNIT
    raw = [_own.between(a, b) for a, b in pairs]
    go = fit(pairs, [small(ab) for ab, _ in raw])
    back = fit([(b, a) for a, b in pairs], [small(ba) for _, ba in raw])
    return [np.concatenate([quantize(f), quantize(g)]) for f, g in zip(go, back)]


class Poses:
    """Reconoce poses repetidas entre videos, para no calcular dos veces el mismo cambio."""

    def __init__(self):
        self.seen = []

    def id(self, frame):
        v = cv2.resize(frame, (72, 42), interpolation=cv2.INTER_AREA).astype(np.float32)
        for k, (u, _) in enumerate(self.seen):
            if np.abs(u - v).mean() < 0.9:
                return k
        self.seen.append((v, frame))
        return len(self.seen) - 1


def solve_all(jobs, frames_of):
    poses = Poses()
    keys = [tuple(poses.id(f) for f in frames_of(j)) for j in jobs]
    todo = sorted({k for k in keys if k[0] != k[1]})
    print(f'{len(jobs)} cambios, {len(poses.seen)} poses, {len(todo)} mallas por calcular', flush=True)
    still = np.full(GRID[0] * GRID[1] * 4, 128, np.uint8)
    done = {(k, k): still for k in range(len(poses.seen))}
    parts = [todo[k:k + 8] for k in range(0, len(todo), 8)]
    with get_context('spawn').Pool(min(4, os.cpu_count())) as pool:
        for n, (part, got) in enumerate(zip(parts, pool.imap(solve, [[(poses.seen[a][1], poses.seen[b][1]) for a, b in part] for part in parts]))):
            done.update(zip(part, got))
            print(f'listas {len(done) - len(poses.seen)}/{len(todo)}', flush=True)
    return [done[k] for k in keys]


def main():
    path = os.path.join(DIR, 'transitions.json')
    with open(os.path.join(DIR, 'manifest.json')) as fh:
        clips = json.load(fh)['clips']
    with open(path) as fh:
        table = json.load(fh)
    placed = {n: [place(f, c) for f in load(c)] for n, c in clips.items()}
    print('videos cargados', flush=True)
    mid = clips['girar']['frames'] // 2
    reps, near = {}, {}
    for n, frames in placed.items():
        if n == 'girar':
            reps[n], near[n] = [mid, len(frames) - 1], [0 if k <= mid + 4 else 1 for k in range(len(frames))]
        else:
            reps[n], near[n] = representatives(frames, REPS.get(n, 2))
    jobs = []
    for a, b in sorted(PAIRS):
        jobs += [(a, b, r, table['enter'][f'{a}>{b}']['f'][min(r // table['step'], len(table['enter'][f'{a}>{b}']['f']) - 1)] if b != 'girar' else 0) for r in reps[a]]
    jobs += [(a, 'girar@medio', r, mid + 1) for a, _ in MID for r in reps[a]]
    jobs += [('girar@medio', b, mid, 0 if b != 'frente' else table['enter']['girar>frente']['f'][mid // table['step']]) for b in FROM_MID]
    # El medio giro puede llegar espejado respecto de lo que sigue: "~" = el que sale va al revés.
    jobs += [(a, 'girar@medio~', r, mid + 1) for a in ('frente', 'ladear') for r in reps[a]]
    jobs += [('girar@medio', f'{b}~', mid, 0 if b != 'frente' else table['enter']['girar>frente']['f'][mid // table['step']]) for b in FROM_MID]
    data, index = [], {}
    every = jobs
    if '--faltantes' in sys.argv or '--afinar' in sys.argv:
        with gzip.open(os.path.join(DIR, 'flows.bin')) as fh:
            old = np.frombuffer(fh.read(), np.uint8)
        index = table['flows']
        data = list(old.reshape(-1, GRID[0] * GRID[1] * 4))
        done = set(index)
        # En el mismo orden en que están guardadas.
        every = sorted((j for j in jobs if f'{j[0]}>{j[1]}' in done), key=lambda j: (index[f'{j[0]}>{j[1]}']['at'], jobs.index(j)))
        jobs = [j for j in jobs if f'{j[0]}>{j[1]}' not in done]
    print(len(jobs), 'cambios', flush=True)
    if not data:
        frames_of = lambda j: (placed[j[0].split('@')[0]][j[2]][:, ::-1].copy() if j[1] == 'girar' or j[1].endswith('~') else placed[j[0].split('@')[0]][j[2]], placed[j[1].strip('~').split('@')[0]][j[3]])
        data = solve_all(jobs, frames_of)
        for k, (a, b, _, j) in enumerate(jobs):
            index.setdefault(f'{a}>{b}', {'at': k, 'to': []})['to'].append(int(j))
        return save(path, table, data, index, near)
    mover = Mover() if jobs else None
    for k, (a, b, i, j) in enumerate(jobs):
        fa, fb = placed[a.split('@')[0]][i], placed[b.strip('~').split('@')[0]][j]
        if b == 'girar' or b.endswith('~'):
            # El giro empieza mirando al revés de como termina.
            fa = fa[:, ::-1].copy()
        ab, ba = mover.between(fa, fb)
        entry = index.setdefault(f'{a}>{b}', {'at': len(data), 'to': []})
        entry['to'].append(int(j))
        data.append(np.concatenate([pack(ab).ravel(), pack(ba).ravel()]))
        if k % 25 == 0:
            print(f'{k}/{len(jobs)} {a}>{b}', flush=True)
    # Afinado de siluetas: de todas, o solo de las nuevas.
    todo = every if '--afinar' in sys.argv else jobs
    first = len(data) - len(todo)
    grids = np.stack(data[first:]).reshape(-1, 2, GRID[1], GRID[0], 2).transpose(0, 1, 4, 2, 3).astype(np.float32)
    grids = (grids - 128) * UNIT
    frames_of = lambda j: (placed[j[0].split('@')[0]][j[2]][:, ::-1].copy() if j[1] == 'girar' or j[1].endswith('~') else placed[j[0].split('@')[0]][j[2]], placed[j[1].strip('~').split('@')[0]][j[3]])
    both = [frames_of(j) for j in todo]
    go = fit(both, [g[0] for g in grids])
    back = fit([(b, a) for a, b in both], [g[1] for g in grids])
    for k, (f, g) in enumerate(zip(go, back)):
        data[first + k] = np.concatenate([quantize(f), quantize(g)])
    save(path, table, data, index, near)


def save(path, table, data, index, near):
    raw = np.stack(data)
    with open(os.path.join(DIR, 'flows.bin'), 'wb') as fh:
        # De a planos y por diferencias: comprime mucho mejor.
        fh.write(gzip.compress(raw.tobytes(), 9, mtime=0))
    table['near'] = near
    table['flows'] = index
    table['grid'] = list(GRID)
    table['unit'] = UNIT
    with open(path, 'w') as fh:
        json.dump(table, fh, separators=(',', ':'))
    print(f'flows.bin: {len(data)} mallas, {os.path.getsize(os.path.join(DIR, "flows.bin")) // 1024} KB')


if __name__ == '__main__':
    main()
