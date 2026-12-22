"""
Recorte del perro sobre fondo verde: transparencia y color de cada pixel.

Cada pixel del borde es una mezcla de perro y fondo. En vez de un corte fijo, se
mide cuánto verde tiene respecto del verde del fondo y del pelo que hay AHÍ cerca
(la luz cambia de un lado a otro), y de eso sale su transparencia. El color del
borde se toma del pelo de adentro: así no queda ningún filo verde, negro ni rojo.
"""
import numpy as np
from scipy import ndimage as nd


def local_mean(values, weight, sigma):
    """Promedio de `values` alrededor, contando solo donde `weight` > 0."""
    w = nd.gaussian_filter(weight.astype(np.float32), sigma)
    v = nd.gaussian_filter((values * weight).astype(np.float32), sigma)
    return v / np.maximum(w, 1e-4), w


def smoothstep(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def main_body(mask):
    """La mancha más grande (el perro), sin motas sueltas."""
    labels, n = nd.label(mask)
    if n <= 1:
        return mask
    sizes = np.bincount(labels.ravel())
    sizes[0] = 0
    return labels == sizes.argmax()


def belt_top(f, treadmill_top):
    """Primera fila de la cinta de correr: gris oscura en buena parte del ancho."""
    h = f.shape[0]
    mx, mn = f.max(axis=2), f.min(axis=2)
    frac = (((mx - mn) < 28) & (mx < 95)).mean(axis=1)
    rows = np.nonzero(frac[h // 2:] > 0.35)[0]
    return h // 2 + int(rows[0]) if len(rows) else int(treadmill_top * h)


def cut_hand(alpha, f, curve=None, fit_only=False):
    """Borra la mano que lo sostiene desde arriba, sin tocar la cabeza.

    En cada columna se busca dónde la piel pasa a ser pelo, y por esos puntos (más el
    contorno que se ve a los lados) se traza una sola curva suave: la del cráneo. Un
    brillo del pelo que parezca piel no puede abrir un agujero, solo se borra sobre la curva.

    Con `fit_only` devuelve solo la curva [a, b, c, centro]; con `curve` usa esa (la ya
    suavizada entre cuadros vecinos)."""
    h, w = alpha.shape
    solid = alpha > 0.5
    r, b = (nd.gaussian_filter(f[..., i], 2.5) for i in (0, 2))
    skin = solid & (b > 0.51 * r) & (r > 90)
    hand = np.nonzero(solid[:5].any(axis=0))[0]
    if len(hand) == 0:
        return None if fit_only else alpha
    # La mano va de su ancho arriba hacia abajo: se sigue la piel unida al borde superior.
    labels, _ = nd.label(skin[: h // 3])
    ids = np.unique(labels[:5][labels[:5] > 0])
    joined = np.isin(labels, ids)
    x0, x1 = hand.min(), hand.max()
    xs, ys, ws = [], [], []
    for x in range(max(0, x0 - 70), min(w, x1 + 70)):
        col = np.nonzero(solid[:, x])[0]
        if len(col) == 0:
            continue
        if col[0] > 5:  # a los lados de la mano: el contorno real
            xs.append(x); ys.append(col[0]); ws.append(2.0)
        else:
            run = joined[:, x]
            if run[: 20].any():
                # Fin de la piel seguida (tolera la sombra entre los dedos).
                gap = np.nonzero(~nd.binary_closing(np.r_[run, np.zeros(12, bool)], iterations=6)[:-12])[0]
                gap = gap[gap > 8]
                if len(gap):
                    xs.append(x); ys.append(gap[0]); ws.append(1.0)
    if len(xs) < 20:
        return None if fit_only else alpha
    xs, ys, ws = (np.array(v, float) for v in (xs, ys, ws))
    # El cráneo es lo más alto que calza: se descartan de a poco los puntos que se alejan.
    base = np.percentile(ys, 35)
    keep = np.abs(ys - base) < h * 0.045
    c = np.array([0, 0, base])
    mid = (x0 + x1) / 2
    for _ in range(6):
        if keep.sum() < 15:
            break
        c = np.polyfit(xs[keep] - mid, ys[keep], 2, w=ws[keep])
        if c[0] < 0.0005:  # siempre redonda hacia arriba
            c = np.array([0.0012, 0, np.median(ys[keep] - 0.0012 * (xs[keep] - mid) ** 2)])
        d = ys - np.polyval(c, xs - mid)
        keep = np.abs(d) < max(4.0, 1.5 * np.median(np.abs(d[keep])))
    if fit_only:
        return np.array([*c, mid])
    line = np.polyval(c, np.arange(w) - mid) if curve is None else np.polyval(curve[:3], np.arange(w) - curve[3])
    cut = smoothstep(np.arange(h)[:, None] - line[None], 0.5, 3.5)
    # Solo donde está la mano (en los lados manda el contorno real).
    zone = np.zeros(w, bool)
    zone[max(0, x0 - 12): x1 + 12] = True
    hands = nd.binary_dilation(joined, iterations=6).any(axis=0)
    zone |= hands & (np.abs(np.arange(w) - mid) < (x1 - x0) * 0.62)
    out = np.where(zone[None], alpha * cut, alpha)
    # Restos de mano fuera de esas columnas, por encima de la curva.
    out[: h // 3][nd.binary_dilation(joined, iterations=3) & (np.arange(h // 3)[:, None] < line[None] + 1)] = 0
    return out


def matte(frame, treadmill_top=None, remove_hand=False, curve=None, fit_only=False):
    """(rgb, alfa) del perro. `frame`: RGB uint8 a la resolución original del video."""
    f = frame.astype(np.float32)
    # El color viene a media resolución en el video: se suaviza apenas, para que el contorno no tenga dientes.
    soft = np.stack([nd.gaussian_filter(f[..., i], 0.7) for i in range(3)], axis=-1)
    r, g, b = soft[..., 0], soft[..., 1], soft[..., 2]
    green = g - np.maximum(r, b)

    # Seguro fondo y seguro perro; lo demás es borde.
    back = green > 20
    dog = main_body(green < 6)
    gb, _ = local_mean(green, back, 9)
    gb = np.where(gb > 15, gb, np.median(green[back]))
    gd, gw = local_mean(green, nd.binary_erosion(dog, iterations=2), 5)
    gd = np.where(gw > 0.01, np.minimum(gd, 4), -20)
    alpha = np.clip((gb - green) / np.maximum(gb - gd, 8), 0, 1)

    if treadmill_top is not None:
        top = belt_top(f, treadmill_top)
        # Sobre la cinta (gris) el perro se reconoce por lo rojizo del pelo.
        warm = np.clip((r - np.maximum(g, b) - 5) / 16, 0, 1)
        warm = np.maximum(warm, np.clip((r - b - 16) / 22, 0, 1))
        k = np.clip((np.arange(alpha.shape[0]) - (top - 5)) / 4, 0, 1)[:, None]
        alpha = alpha * (1 - k) + np.minimum(alpha, warm) * k
        body = nd.binary_opening(alpha > 0.5, iterations=2)
        above = np.nonzero(body[max(0, top - 90): top].any(axis=0))[0]
        if len(above):
            side = np.ones(alpha.shape[1], bool)
            side[max(0, above.min() - 45): above.max() + 45] = False
            alpha[top - 4:, side] = 0
        # Las líneas de la cinta son finas: se van con lo que no es parte del cuerpo.
        zone = np.zeros(alpha.shape, bool)
        zone[top - 6:] = True
        alpha = np.where(zone & ~nd.binary_dilation(body, iterations=3), 0, alpha)
        # Y cualquier punta gris y delgada pegada al perro (los bordes de la máquina).
        solid = alpha > 0.5
        thin = solid & ~nd.binary_dilation(nd.binary_opening(solid, iterations=7), iterations=4)
        grey = nd.gaussian_filter(r - b, 2) < 18
        parts, n = nd.label(thin)
        if n:
            share = nd.mean(grey, parts, np.arange(1, n + 1))
            alpha = np.where(np.isin(parts, 1 + np.nonzero(share > 0.6)[0]), 0, alpha)

    # Contorno parejo, apenas hacia adentro.
    alpha = nd.gaussian_filter(alpha, 1.0)
    alpha = np.clip((alpha - 0.5) * 1.55 + 0.42, 0, 1)
    if fit_only:
        return cut_hand(alpha, f, fit_only=True)
    if remove_hand:
        alpha = cut_hand(alpha, f, curve)
    body = main_body(alpha > 0.35)
    alpha = alpha * nd.binary_dilation(body, iterations=3)
    # Adentro del perro no hay nada transparente (reflejos verdes en la panza, brillos).
    inside = nd.binary_erosion(body, iterations=4)
    holes, n = nd.label(nd.binary_fill_holes(body) & ~body)
    if n:
        # Un hueco se tapa entero o no se tapa: entre la cola y la pata sí se ve el fondo.
        tone = nd.mean(green, holes, np.arange(1, n + 1))
        inside |= np.isin(holes, 1 + np.nonzero(tone < 12)[0])
    alpha = np.where(inside, 1, alpha)

    # Color: el pelo de adentro se extiende hacia el borde y un poco más afuera.
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    # Sin el reflejo verde: en el pelo colorado, el verde queda a medio camino entre el azul y el rojo.
    fur = smoothstep(r - b, 14, 34)
    g = g * (1 - fur) + np.minimum(g, b + 0.47 * (r - b) + 1) * fur
    g = np.minimum(g, np.maximum(r, b) * 1.01 + 1)
    rgb = np.stack([r, g, b], axis=-1)
    core = nd.binary_erosion(alpha > 0.97, iterations=2)
    out = rgb.copy()
    fill = np.zeros_like(rgb)
    have = np.zeros(alpha.shape, np.float32)
    # De cerca con todo detalle; lejos basta con una versión chica (es solo relleno).
    small = 4
    lo_c = core[::small, ::small].astype(np.float32)
    lo_rgb = rgb[::small, ::small]
    for sigma in (1.6, 6, 30):
        if sigma < 3:
            w = nd.gaussian_filter(core.astype(np.float32), sigma)
            layer = np.stack([nd.gaussian_filter(rgb[..., i] * core, sigma) for i in range(3)], axis=-1)
        else:
            w = nd.gaussian_filter(lo_c, sigma / small)
            layer = np.stack([nd.gaussian_filter(lo_rgb[..., i] * lo_c, sigma / small) for i in range(3)], axis=-1)
            grow = lambda v: np.repeat(np.repeat(v, small, axis=0), small, axis=1)[: alpha.shape[0], : alpha.shape[1]]
            w, layer = grow(w), grow(layer)
        layer = layer / np.maximum(w, 1e-5)[..., None]
        take = np.clip(w * 60, 0, 1) * (1 - have)
        fill += layer * take[..., None]
        have += take
    fill /= np.maximum(have, 1e-4)[..., None]
    near = nd.gaussian_filter(core.astype(np.float32), 0.8)[..., None]
    out = np.where(core[..., None], rgb, rgb * near + fill * (1 - near))
    # Un toque de contraste, como se ve el pelo a la luz.
    lum = (out * np.array([0.299, 0.587, 0.114], np.float32)).sum(axis=-1, keepdims=True)
    out = (lum + (out - lum) * 1.06 - 128) * 1.05 + 131
    return np.clip(out, 0, 255), alpha.astype(np.float32)
