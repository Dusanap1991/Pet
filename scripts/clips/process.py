#!/usr/bin/env python3
"""
Convierte los videos del perro (fondo verde) en clips con transparencia para la app.

    python3 scripts/clips/process.py            # procesa todo lo que diga clips.json
    python3 scripts/clips/process.py quieto     # solo uno

Para cada clip:
  1. Quita el fondo verde (y la cinta de correr, si la hay) y le saca el reflejo verde al pelo.
  2. Estabiliza al perro (en la cinta se va corriendo de a poco) y mide, cuadro a
     cuadro, cuánto retroceden las patas apoyadas (la velocidad del suelo).
  3. Si es un clip que se repite, busca (en los de cinta, solo donde el perro camina
     sin detenerse) el par de cuadros más parecidos para que el
     salto del final al principio no se note, y funde los últimos cuadros con los primeros.
  4. Recorta al perro, lo achica y lo guarda como WebM VP9 con transparencia en
     assets/dog/, junto a un manifest.json con el punto de apoyo y el tamaño.

Necesita ffmpeg (con libvpx-vp9), numpy y Pillow.
"""
import fcntl
import json
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CONFIG = os.path.join(ROOT, 'scripts', 'clips', 'clips.json')
OUT_DIR = os.path.join(ROOT, 'assets', 'dog')

# Resolución de trabajo: los videos de 1280x720 se procesan a 960 px de ancho (nítido en pantallas Retina).
WORK_W = 960


def read_frames(src, start, end, fps):
    """Cuadros RGB (uint8) del tramo [start, end) del video, a WORK_W de ancho."""
    probe = subprocess.run(
        ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src],
        capture_output=True, text=True, check=True,
    ).stdout.strip().split(',')
    w, h = int(probe[0]), int(probe[1])
    work_h = round(h * WORK_W / w / 2) * 2
    cmd = [
        'ffmpeg', '-v', 'error', '-ss', str(start), '-to', str(end), '-i', src,
        '-vf', f'fps={fps},scale={WORK_W}:{work_h}:flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
    ]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (WORK_W * work_h * 3)
    return np.frombuffer(raw[: n * WORK_W * work_h * 3], np.uint8).reshape(n, work_h, WORK_W, 3)


def key(frame, treadmill_top, remove_hand=False):
    """Alfa por cuadro: fuera el verde (fondo y piso) y, bajo la cinta, lo que no sea pata."""
    from PIL import ImageDraw, ImageFilter
    f = frame.astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    h, w = frame.shape[:2]
    k = w / 640.0
    gdom = g - np.maximum(r, b)
    alpha = np.clip((34.0 - gdom) / (34.0 - 8.0), 0, 1)
    if remove_hand:
        # La mano que sostiene al perro del pellejo entra por arriba: piel (más azul que el pelo,
        # proporcionalmente) unida al borde superior. En la app, la "mano" es tu cursor.
        skin = ((b > 0.52 * r) & (r > 105) & (alpha > 0.3)).astype(np.uint8) * 255
        img = Image.fromarray(skin, 'L').copy()
        for x in np.nonzero(skin[0] > 0)[0]:
            if img.getpixel((int(x), 0)) == 255:
                ImageDraw.floodfill(img, (int(x), 0), 128)
        hand = np.asarray(img) == 128
        hand = np.asarray(Image.fromarray(hand.astype(np.uint8) * 255, 'L').filter(ImageFilter.MaxFilter(5))) > 0
        alpha = np.where(hand, 0, alpha)
    if treadmill_top is not None:
        top = int(treadmill_top * h)
        # Dónde empieza la cinta en este cuadro: la primera fila (bajo la mitad) que es gris oscura
        # en buena parte del ancho. Así el corte calza aunque la cinta salga más arriba o más abajo.
        mx0, mn0 = f.max(axis=2), f.min(axis=2)
        dark = ((mx0 - mn0) < 28) & (mx0 < 95)
        frac = dark.mean(axis=1)
        rows_dark = np.nonzero(frac[h // 2:] > 0.35)[0]
        if len(rows_dark):
            top = h // 2 + int(rows_dark[0]) - int(2 * k)
        # En la zona de la cinta solo se quedan las patas: tonos café rojizos.
        brown = (r - np.maximum(g, b)) > 6
        rows = np.arange(h)[:, None] >= top
        alpha = np.where(rows & ~brown, 0, alpha)
        # Sobre la cinta solo pueden estar las patas: fuera de lo que queda bajo el cuerpo, todo afuera.
        above = alpha[max(0, top - int(50 * k)): top] > 0.5
        cols = np.nonzero(above.any(axis=0))[0]
        if len(cols):
            x0, x1 = max(0, cols.min() - int(22 * k)), min(w, cols.max() + int(22 * k))
            outside = np.ones(w, bool)
            outside[x0:x1] = False
            alpha[top:, outside] = 0
        # Las líneas finas (el borde de la cinta) se van con una "apertura": lo que mide 1-3 px desaparece.
        zone = slice(max(0, top - int(6 * k)), h)
        img = Image.fromarray((alpha[zone] * 255).astype(np.uint8), 'L')
        size = 5 if k > 1.2 else 3
        opened = np.asarray(img.filter(ImageFilter.MinFilter(size)).filter(ImageFilter.MaxFilter(size)), np.float32) / 255
        alpha[zone] = np.minimum(alpha[zone], opened)

    # Borde suave (sin escalones).
    a_img = Image.fromarray((alpha * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.6 * k))
    alpha = np.minimum(alpha, np.asarray(a_img, np.float32) / 255 + 0.0) * 0.5 + np.asarray(a_img, np.float32) / 255 * 0.5

    # Descontaminar el borde: en los pixeles semitransparentes se resta el verde del fondo que se mezcló.
    bg_mask = alpha < 0.02
    bg = np.median(f[bg_mask], axis=0) if bg_mask.sum() > 100 else np.array([88, 142, 96], np.float32)
    a3 = np.clip(alpha, 0.12, 1)[..., None]
    edge = ((alpha > 0.02) & (alpha < 0.97))[..., None]
    fg = np.clip((f - (1 - a3) * bg) / a3, 0, 255)
    f = np.where(edge, fg, f)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    # Reflejo verde en el pelo: en el borde se elimina del todo, adentro casi.
    limit = np.where(alpha < 0.97, np.maximum(r, b), np.maximum(r, b) * 1.03 + 3)
    g = np.minimum(g, limit)
    # En el pelo café en sombra (panza, entre las patas) el rebote verde da un tono oliva: se lleva el
    # verde a la proporción normal del pelo. No toca lo gris o negro (nariz, ojos) ni lo rosado (lengua).
    brownish = (r - b) > 25
    g = np.where(brownish, np.minimum(g, r * 0.72 + 4), g)
    rgb = np.stack([r, g, b], axis=-1)
    # Retoque de color suave: un poco más de saturación y calidez (la pantalla verde apaga el colorado).
    lum = (rgb * np.array([0.299, 0.587, 0.114], np.float32)).sum(axis=-1, keepdims=True)
    rgb = lum + (rgb - lum) * 1.12
    rgb = (rgb - 128) * 1.04 + 128
    rgb[..., 0] *= 1.02
    rgb[..., 2] *= 0.97
    return np.clip(rgb, 0, 255), alpha


def connected(alpha):
    """Deja solo lo que está pegado al cuerpo del perro (relleno desde el centro del cuerpo)."""
    from PIL import ImageDraw, ImageFilter
    m = (alpha > 0.3).astype(np.uint8) * 255
    ys, xs = np.nonzero(m)
    if len(xs) == 0:
        return alpha
    # Semilla: el pixel del perro más cercano al centro de su masa.
    cy, cx = ys.mean(), xs.mean()
    k = np.argmin((ys - cy) ** 2 + (xs - cx) ** 2)
    # .copy(): la imagen creada desde el arreglo comparte memoria de solo lectura y el relleno no se aplicaría.
    img = Image.fromarray(m, 'L').copy()
    ImageDraw.floodfill(img, (int(xs[k]), int(ys[k])), 128)
    keep = (np.asarray(img) == 128).astype(np.uint8) * 255
    # Un poco más ancho, para no comerse el borde suave del pelo.
    keep = np.asarray(Image.fromarray(keep, 'L').filter(ImageFilter.MaxFilter(7))) > 0
    return alpha * keep


def clean(alpha):
    """Quita motitas sueltas: se queda con la zona alrededor del cuerpo principal."""
    m = alpha > 0.5
    cols = m.sum(axis=0)
    rows = m.sum(axis=1)
    # Una columna cuenta si tiene algo de perro; la cola es fina (1-2 pixeles), así que basta con 1.
    keep_c = cols > 0
    keep_r = rows > 0
    if not keep_c.any() or not keep_r.any():
        return alpha
    x0, x1 = np.argmax(keep_c), len(keep_c) - np.argmax(keep_c[::-1])
    y0, y1 = np.argmax(keep_r), len(keep_r) - np.argmax(keep_r[::-1])
    out = np.zeros_like(alpha)
    out[max(0, y0 - 4): y1 + 4, max(0, x0 - 4): x1 + 4] = alpha[max(0, y0 - 4): y1 + 4, max(0, x0 - 4): x1 + 4]
    return out


MASK_CELL = 9


def write_mask(name, alphas, speeds=None):
    """Guarda en <clip>.mask.json la silueta de cada cuadro (en celdas de MASK_CELL px) y dónde
    están la cabeza (punto más alto) y la nariz (punto más adelantado de la mitad de arriba)."""
    import base64
    n, h, w = alphas.shape
    cols, rows = (w + MASK_CELL - 1) // MASK_CELL, (h + MASK_CELL - 1) // MASK_CELL
    frames, heads, noses, feet, spans = [], [], [], [], []
    for a in alphas:
        pad = np.zeros((rows * MASK_CELL, cols * MASK_CELL), np.float32)
        pad[:h, :w] = a
        cells = pad.reshape(rows, MASK_CELL, cols, MASK_CELL).mean(axis=(1, 3)) > 0.25
        frames.append(base64.b64encode(np.packbits(cells.flatten()).tobytes()).decode())
        ys, xs = np.nonzero(a > 0.5)
        if len(ys) == 0:
            heads.append([w / 2, 0]); noses.append([w, h / 2]); feet.append([]); spans.append([0, w]); continue
        top = ys.min()
        heads.append([float(np.median(xs[ys <= top + 6])), float(top)])
        # Patas apoyadas: columnas con perro en las filas más bajas (para la sombra de contacto).
        bottom = int(np.percentile(ys, 99.5))
        band = a[max(0, bottom - 8): bottom + 1] > 0.5
        fcols = np.nonzero(band.any(axis=0))[0]
        runs, start = [], None
        for c in range(len(fcols)):
            if start is None:
                start = fcols[c]
            if c == len(fcols) - 1 or fcols[c + 1] - fcols[c] > 3:
                runs.append([round(float((start + fcols[c]) / 2), 1), round(float(fcols[c] - start + 1), 1)])
                start = None
        feet.append(runs[:6])
        lows = xs[ys > top + (bottom - top) * 0.55]
        spans.append([round(float(lows.min()), 1), round(float(lows.max()), 1)] if len(lows) else [0, float(w)])
        upper = ys < top + (ys.max() - top) * 0.45
        k = np.argmax(np.where(upper, xs, -1))
        noses.append([float(xs[k]), float(ys[k])])
    with open(os.path.join(OUT_DIR, f'{name}.mask.json'), 'w') as fh:
        json.dump({'cell': MASK_CELL, 'cols': int(cols), 'rows': int(rows), 'frames': frames,
                   'head': [[round(x, 1), round(y, 1)] for x, y in heads],
                   'nose': [[round(x, 1), round(y, 1)] for x, y in noses],
                   'feet': feet, 'span': spans,
                   # Velocidad del suelo en cada cuadro (px/s): la app mueve al perro justo así.
                   **({'ground': [round(float(v), 1) for v in speeds]} if speeds is not None else {})},
                  fh, separators=(',', ':'))


def stance_speeds(alphas, fps):
    """Velocidad del suelo en cada cuadro (px/s, positiva = el perro avanza): cuánto
    retroceden las patas apoyadas del cuadro k al k+1. Es el "movimiento raíz" del
    clip: si el perro avanza en pantalla justo a esta velocidad, las patas quedan
    pegadas al suelo. Devuelve un valor por cuadro (el último repite el anterior)."""
    n = len(alphas)
    centers = []
    for a in alphas:
        m = a > 0.5
        ys_, xs_ = np.nonzero(m)
        if len(ys_) == 0:
            centers.append([])
            continue
        bottom = int(np.percentile(ys_, 99.5))
        band = m[max(0, bottom - 5): bottom + 1].any(axis=0)
        cols = np.nonzero(band)[0]
        cs, start = [], None
        for c in range(len(cols)):
            if start is None:
                start = cols[c]
            if c == len(cols) - 1 or cols[c + 1] - cols[c] > 3:
                if cols[c] - start >= 3:
                    cs.append((start + cols[c]) / 2)
                start = None
        centers.append(cs)
    raw = np.full(n, np.nan)
    near = 20 * WORK_W / 640
    for k in range(n - 1):
        back = []
        for c in centers[k]:
            if not centers[k + 1]:
                continue
            d = min(centers[k + 1], key=lambda q: abs(q - c)) - c
            if abs(d) < near and d <= 0.5:
                back.append(-d)
        if back:
            # Las patas que retroceden son las apoyadas; la que va al aire avanza.
            raw[k] = float(np.median(back)) * fps
    raw[n - 1] = raw[n - 2] if n > 1 else 0
    idx = np.arange(n)
    ok = ~np.isnan(raw)
    if not ok.any():
        return np.zeros(n)
    filled = np.interp(idx, idx[ok], raw[ok])
    # Mediana corta (quita saltos de un cuadro) y luego promedio.
    med = np.array([np.median(filled[max(0, k - 2): k + 3]) for k in range(n)])
    return smooth(med, 5)


def walking_window(speeds, min_len):
    """Tramo más largo en que el perro de verdad camina (sin paradas): ahí se busca la repetición."""
    if len(speeds) == 0:
        return 0, 0
    moving = speeds > 0.55 * np.percentile(speeds, 80)
    best, start = (0, len(speeds)), None
    best_len = 0
    for k in range(len(speeds) + 1):
        if k < len(speeds) and moving[k]:
            if start is None:
                start = k
        elif start is not None:
            if k - start > best_len:
                best, best_len = (start, k), k - start
            start = None
    return best if best_len >= min_len else (0, len(speeds))


def smooth(values, win):
    k = np.ones(win) / win
    pad = np.pad(values, (win // 2, win - 1 - win // 2), mode='edge')
    return np.convolve(pad, k, mode='valid')


def best_loop(small, min_len, max_len):
    """Par (i, j) de cuadros más parecidos con min_len <= j - i <= max_len."""
    n = len(small)
    best = (0, n - 1, float('inf'))
    for i in range(0, max(1, n - min_len)):
        for j in range(i + min_len, min(n, i + max_len + 1)):
            d = float(np.mean(np.abs(small[i] - small[j])))
            if d < best[2]:
                best = (i, j, d)
    return best


def walk_cuts(spec, rgbs, alphas, speeds, i, j, fps):
    """Del mismo video que la repetición i–j: cómo parte (hasta i) y cómo frena (desde j).

    Como son cuadros seguidos del original, la partida termina justo donde empieza la
    repetición, y la frenada sigue justo donde la repetición termina."""
    names = spec.get('cuts')
    if not names or speeds is None:
        return {}
    slow = 0.12 * np.median(speeds[i:j])
    a = i
    while a > 0 and speeds[a - 1] > slow:
        a -= 1
    a = max(0, a - 3)
    b = j
    while b < len(speeds) - 1 and speeds[b] > slow:
        b += 1
    b = min(len(speeds), b + 6)
    print(f'  parte en los cuadros {a}–{i} ({(i - a) / fps:.2f} s) y frena en {j}–{b} ({(b - j) / fps:.2f} s)')
    return {
        names['start']: (rgbs[a:i], alphas[a:i], speeds[a:i]),
        names['stop']: (rgbs[j:b], alphas[j:b], speeds[j:b]),
    }


def process_turn(name, spec, fps):
    """Media vuelta: el tramo en que pasa de frente a perfil, primero al revés y espejado
    (de perfil izquierdo a frente) y después normal (de frente a perfil derecho)."""
    src = os.path.join(ROOT, spec['src'])
    print(f'· {name}: {spec["src"]} [{spec["start"]}s–{spec["end"]}s] ida y vuelta')

    def cut(start, end):
        rgbs, alphas = [], []
        for fr in read_frames(src, start, end, fps):
            rgb, a = key(fr, None)
            rgbs.append(rgb)
            alphas.append(clean(connected(a)))
        return np.stack(rgbs), np.stack(alphas)

    rgbs, alphas = cut(spec['start'], spec['end'])
    front_rgb, front_a = cut(spec['frontal'], spec['frontal'] + 1.5 / fps)
    h, w = alphas.shape[1:3]

    def centered(rgb, a):
        # El perro gira sobre su centro: cada cuadro se corre para dejarlo en el medio.
        xs = np.nonzero((a > 0.5).any(axis=0))[0]
        mid = (np.nonzero(a > 0.5)[1].mean() + (xs.min() + xs.max()) / 2) / 2
        d = int(round(w / 2 - mid))
        return np.roll(rgb, d, axis=1), np.roll(a, d, axis=1)

    seq = [centered(r, a) for r, a in zip(rgbs, alphas)]
    front = centered(front_rgb[0], front_a[0])
    flip = lambda f: (f[0][:, ::-1], f[1][:, ::-1])
    mix = lambda p, q, t: (p[0] * (1 - t) + q[0] * t, p[1] * (1 - t) + q[1] * t)
    first, second = [flip(f) for f in seq[::-1]], seq
    # La cabeza pasa de un lado al otro por el frente.
    frames = first + [mix(first[-1], front, 0.5), front, mix(front, second[0], 0.5)] + second
    rgbs = np.stack([f[0] for f in frames])
    alphas = np.stack([f[1] for f in frames])
    ground = float(np.median([np.percentile(np.nonzero(a > 0.5)[0], 99.5) for a in alphas]))
    return {name: export(name, spec, fps, rgbs, alphas, None, ground, w / 2, False)}


def process(name, spec, fps):
    if spec.get('kind') == 'turn':
        return process_turn(name, spec, fps)
    src = os.path.join(ROOT, spec['src'])
    print(f'· {name}: {spec["src"]} [{spec["start"]}s–{spec["end"]}s]')
    frames = read_frames(src, spec['start'], spec['end'], fps)
    h, w = frames.shape[1:3]
    rgbs, alphas = [], []
    for fr in frames:
        rgb, a = key(fr, spec.get('treadmillTop'), spec.get('removeHand', False))
        a = clean(connected(a))
        rgbs.append(rgb)
        alphas.append(a)
    rgbs = np.stack(rgbs)
    alphas = np.stack(alphas)
    if spec.get('reverse'):
        # Por ejemplo "levantarse" = "sentarse" al revés.
        rgbs, alphas, frames = rgbs[::-1].copy(), alphas[::-1].copy(), frames[::-1]

    # Punto de apoyo (base de las patas) y centro del cuerpo de cada cuadro.
    masks = alphas > 0.5
    bottoms, cx = [], []
    for m in masks:
        ys, xs = np.nonzero(m)
        bottoms.append(np.percentile(ys, 99.5) if len(ys) else h)
        cx.append(xs.mean() if len(xs) else w / 2)
    bottoms, cx = np.array(bottoms), np.array(cx)

    # Estabilizar: en la cinta el perro se corre de a poco; se quita esa deriva lenta.
    shift = np.zeros(len(frames))
    if spec.get('stabilize'):
        drift = smooth(cx, max(3, int(fps * 1.5)))
        shift = np.round(drift.mean() - drift).astype(int)
        for k in range(len(frames)):
            if shift[k]:
                rgbs[k] = np.roll(rgbs[k], shift[k], axis=1)
                alphas[k] = np.roll(alphas[k], shift[k], axis=1)

    # Velocidad del suelo cuadro a cuadro (solo clips en cinta).
    speeds = stance_speeds(alphas, fps) if spec.get('treadmillTop') is not None else None
    if speeds is not None:
        print(f'  velocidad de la cinta: mediana {np.median(speeds):.0f} px/s (de {np.min(speeds):.0f} a {np.max(speeds):.0f})')

    # Repetición sin salto.
    kind = spec.get('kind', 'loop')
    cuts = {}
    if kind == 'loop':
        small = np.stack([
            np.asarray(Image.fromarray((np.dstack([rgbs[k], alphas[k][..., None] * 255])).astype(np.uint8)).resize((80, 45), Image.BILINEAR), np.float32)
            for k in range(len(frames))
        ])
        min_len, max_len = int(spec.get('minLen', 3) * fps), int(spec.get('maxLen', 12) * fps)
        a, b = (0, len(frames))
        if speeds is not None:
            # Si el perro se detiene en algún momento del video, ese tramo no sirve para caminar:
            # mientras está quieto la app lo seguiría moviendo y parecería una cinta.
            a, b = walking_window(speeds, min_len + 1)
            if (a, b) != (0, len(frames)):
                print(f'  camina de verdad entre los cuadros {a} y {b} ({(b - a) / fps:.1f} s)')
        look = small[a:b]
        if speeds is not None:
            # Caminando, lo que se nota al repetir son las patas: se comparan con más detalle y peso
            # que el resto del cuerpo, para que el paso siga justo donde iba.
            legs = []
            top = int(np.percentile(np.nonzero(alphas[a] > 0.5)[0], 60))
            low = int(np.percentile(np.nonzero(alphas[a] > 0.5)[0], 99.9)) + 4
            for k in range(a, b):
                zone = np.dstack([rgbs[k] * alphas[k][..., None], alphas[k] * 255])[top:low]
                legs.append(np.asarray(Image.fromarray(np.clip(zone, 0, 255).astype(np.uint8)).resize((240, 40), Image.BILINEAR), np.float32))
            look = np.concatenate([look.reshape(b - a, -1), 1.5 * np.stack(legs).reshape(b - a, -1)], axis=1)
        i, j, d = best_loop(look, min_len, max_len)
        i, j = i + a, j + a
        fade = min(int(fps * (0.4 if speeds is None else 0.17)), i, j - i - 1)
        print(f'  repetición: cuadros {i}–{j} ({(j - i) / fps:.2f} s), diferencia {d:.1f}, fundido {fade}')
        raw_rgbs, raw_alphas = rgbs, alphas
        rgbs_l = rgbs[i:j].copy()
        alphas_l = alphas[i:j].copy()
        for t in range(fade):
            k = len(rgbs_l) - fade + t
            mix = (t + 1) / (fade + 1)
            rgbs_l[k] = rgbs_l[k] * (1 - mix) + rgbs[i - fade + t] * mix
            alphas_l[k] = alphas_l[k] * (1 - mix) + alphas[i - fade + t] * mix
        rgbs, alphas = rgbs_l, alphas_l
        bottoms = bottoms[i:j]
        cuts = walk_cuts(spec, raw_rgbs, raw_alphas, speeds, i, j, fps)
        if speeds is not None:
            speeds = speeds[i:j]
    else:
        print(f'  una vez: {len(frames) / fps:.2f} s')

    ground = float(np.median(bottoms[: max(1, len(bottoms) // 4)])) if kind != 'loop' else float(np.median(bottoms))
    # Centro del cuerpo dentro del cuadro completo.
    center = float(np.mean(cx) + shift.mean())
    out = {name: export(name, spec, fps, rgbs, alphas, speeds, ground, center, kind == 'loop')}
    for cut, (rgb_c, alpha_c, speed_c) in cuts.items():
        out[cut] = export(cut, spec, fps, rgb_c, alpha_c, speed_c, ground, center, False)
    return out


def export(name, spec, fps, rgbs, alphas, speeds, ground, center, loop):
    """Recorta, guarda el video con transparencia y su silueta, y devuelve su entrada del manifiesto."""
    h, w = alphas.shape[1:3]
    # Recorte común con margen.
    union = (alphas > 0.08).any(axis=0)
    ys, xs = np.nonzero(union)
    m = 9
    x0, x1 = max(0, xs.min() - m), min(w, xs.max() + m)
    y0, y1 = max(0, ys.min() - m), min(h, ys.max() + m)
    x1 = x0 + (x1 - x0) // 2 * 2
    y1 = y0 + (y1 - y0) // 2 * 2
    tmp = tempfile.mkdtemp(prefix=f'clip-{name}-')
    try:
        for k in range(len(rgbs)):
            rgba = np.dstack([np.clip(rgbs[k], 0, 255), np.clip(alphas[k] * 255, 0, 255)]).astype(np.uint8)
            # Pixeles transparentes en negro: evita bordes verdes al comprimir.
            rgba[..., :3][rgba[..., 3] < 8] = 0
            Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA').save(os.path.join(tmp, f'{k:04d}.png'))
        out = os.path.join(OUT_DIR, f'{name}.webm')
        subprocess.run([
            'ffmpeg', '-v', 'error', '-y', '-framerate', str(fps), '-i', os.path.join(tmp, '%04d.png'),
            '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', str(spec.get('crf', 34)),
            '-row-mt', '1', '-auto-alt-ref', '0', '-an', out,
        ], check=True)
        # Primer cuadro como imagen, para mostrarlo al instante mientras carga el video.
        # Imagen de espera (mientras carga el video): WebP pesa ~10 veces menos que PNG.
        Image.open(os.path.join(tmp, '0000.png')).save(os.path.join(OUT_DIR, f'{name}.webp'), 'WEBP', quality=88, method=6)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    # Silueta por cuadro (para saber dónde se puede hacer clic) y puntos de la cabeza y la nariz.
    write_mask(name, alphas[:, y0:y1, x0:x1], speeds)

    size = os.path.getsize(os.path.join(OUT_DIR, f'{name}.webm'))
    print(f'  → assets/dog/{name}.webm  {x1 - x0}x{y1 - y0}, {len(rgbs)} cuadros, {size / 1024:.0f} KB')
    return {
        'file': f'{name}.webm',
        'poster': f'{name}.webp',
        'width': int(x1 - x0),
        'height': int(y1 - y0),
        'frames': len(rgbs),
        'fps': fps,
        'loop': loop,
        # Punto de apoyo dentro del recorte (base de las patas, centro del cuerpo).
        'anchorX': center - x0,
        'anchorY': ground - y0,
        # Pixeles del video por segundo que avanza el suelo bajo las patas (solo clips en cinta).
        'groundSpeed': round(float(np.median(speeds)), 1) if speeds is not None else None,
        # Corrección de tamaño: algunos videos se generaron con el perro un poco más cerca.
        'zoom': spec.get('zoom', 1),
    }


def main():
    with open(CONFIG) as fh:
        config = json.load(fh)
    os.makedirs(OUT_DIR, exist_ok=True)
    only = set(sys.argv[1:])
    manifest_path = os.path.join(OUT_DIR, 'manifest.json')
    done = {}
    fps = config.get('fps', 24)
    for name, spec in config['clips'].items():
        if only and name not in only:
            continue
        done.update(process(name, spec, fps))
    # Con candado: se pueden procesar varios clips a la vez, cada uno en su terminal.
    lock = open(os.path.join(tempfile.gettempdir(), 'pet-clips.lock'), 'w')
    fcntl.flock(lock, fcntl.LOCK_EX)
    manifest = {'clips': {}}
    if os.path.exists(manifest_path):
        with open(manifest_path) as fh:
            manifest = json.load(fh)
    manifest['clips'].update(done)
    # Escala común: largo del perro (de la cola a la nariz) en pixeles del recorte del clip "quieto".
    manifest['dogLengthPx'] = config['dogLengthPx']
    manifest['workWidth'] = WORK_W
    with open(manifest_path, 'w') as fh:
        json.dump(manifest, fh, indent=2)
    print('manifest.json actualizado')


if __name__ == '__main__':
    main()
