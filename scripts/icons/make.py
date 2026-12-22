#!/usr/bin/env python3
"""
Regenera los íconos con la cara del perro de los videos:

    python3 scripts/icons/make.py      (o npm run icons)

  build/icon.png          ícono de la app (instaladores)
  assets/icon.png         el mismo, para las ventanas
  assets/icon.ico         el mismo, para los accesos directos de Windows
  assets/tray*.png        bandeja de Windows, a color
  assets/trayTemplate*    barra de menú de macOS: silueta que el sistema pinta sola

Necesita ffmpeg, numpy, scipy y Pillow (igual que scripts/clips/process.py).
"""
import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'clips'))
import process as clips  # noqa: E402
from matte import matte  # noqa: E402

# De frente y sonriendo.
SRC, AT = 'media/clips/17-sentado-frente.mp4', 14.375
SKY = ((150, 216, 240), (62, 146, 196))


def portrait():
    """El perro recortado, a la resolución original del video."""
    frame = clips.read_frames(os.path.join(ROOT, SRC), AT, AT + 0.05, 24)[0]
    rgb, alpha = matte(frame)
    # Un pixel menos de borde: en grande no se nota ningún resto de verde.
    a = Image.fromarray((alpha * 255).astype(np.uint8), 'L').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    im.putalpha(a)
    return im.crop(im.getbbox())


def rounded(size, box, radius):
    big = Image.new('L', (size * 2, size * 2), 0)
    ImageDraw.Draw(big).rounded_rectangle([v * 2 for v in box], radius * 2, fill=255)
    return big.resize((size, size), Image.LANCZOS)


def app_icon(dog, colors=SKY, size=1024):
    pad, r = 100, 185  # márgenes y esquinas de los íconos de macOS
    y = np.linspace(0, 1, size)[:, None, None]
    grad = np.array(colors[0]) * (1 - y) + np.array(colors[1]) * y
    bg = Image.fromarray(np.broadcast_to(grad, (size, size, 3)).astype(np.uint8), 'RGB').convert('RGBA')
    # Luz suave detrás de la cabeza.
    glow = Image.new('L', (size, size), 0)
    ImageDraw.Draw(glow).ellipse([210, 130, 814, 734], fill=120)
    bg = Image.composite(Image.new('RGBA', bg.size, (255, 255, 255, 255)), bg, glow.filter(ImageFilter.GaussianBlur(110)))

    # De la cabeza al pecho, ocupando casi todo el ancho.
    bust = dog.crop((0, 0, dog.width, int(dog.width * 1.1)))
    head = bust.crop((0, 0, bust.width, int(bust.width * 0.5))).getbbox()
    k = 700 / (head[2] - head[0])
    bust = bust.resize((round(bust.width * k), round(bust.height * k)), Image.LANCZOS)
    color = bust.convert('RGB').filter(ImageFilter.UnsharpMask(3, 70, 2))
    color.putalpha(bust.getchannel('A'))
    x = round(size / 2 - (head[0] + head[2]) / 2 * k)
    top = pad + 66
    layer = Image.new('RGBA', (size, size))
    layer.paste(color, (x, top))
    shade = Image.new('RGBA', (size, size), (20, 40, 60, 0))
    shade.putalpha(ImageChops.offset(layer.getchannel('A'), 0, 14).filter(ImageFilter.GaussianBlur(22)).point(lambda v: v * 0.45))
    bg.alpha_composite(shade)
    bg.alpha_composite(layer)
    out = Image.new('RGBA', (size, size))
    out.paste(bg, (0, 0), rounded(size, (pad, pad, size - pad, size - pad), r))
    return out


def face(dog):
    """Solo la cabeza (hasta la punta de las orejas), en un cuadrado."""
    head = dog.crop((0, 0, dog.width, int(dog.width * 0.5))).getbbox()
    w = head[2] - head[0]
    h = int(w * 0.82)
    im = dog.crop((head[0], head[1], head[2], head[1] + h))
    out = Image.new('RGBA', (w, w))
    # El cuello se corta redondeado.
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, -h, w, h - 1], int(w * 0.36), fill=255)
    im.putalpha(ImageChops.multiply(im.getchannel('A'), m))
    out.paste(im, (0, (w - h) // 2))
    return out


def template(size):
    """Silueta para la barra de menú de macOS: un solo color, con ojos y nariz calados."""
    s = 16
    n = size * s
    u = n / 18
    box = lambda x0, y0, x1, y1: [x0 * u, y0 * u, x1 * u, y1 * u]
    a = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(a)
    # Cabeza y hocico.
    d.ellipse(box(3.6, 1.6, 14.4, 12.4), fill=255)
    d.ellipse(box(5.4, 7.0, 12.6, 16.4), fill=255)
    # Orejas: primero el borde que las separa de la cabeza, después la oreja.
    for side in (1, -1):
        ear = Image.new('L', (n, n), 0)
        ImageDraw.Draw(ear).ellipse(box(1.5, 2.2, 5.6, 13.0), fill=255)
        ear = ear.rotate(-13, center=(4.2 * u, 3 * u), resample=Image.BICUBIC)
        if side < 0:
            ear = ear.transpose(Image.FLIP_LEFT_RIGHT)
        gap = ear.filter(ImageFilter.MaxFilter(2 * int(0.55 * u) + 1))
        # Arriba la oreja nace de la cabeza: ahí no hay separación.
        gap.paste(0, (0, 0, n, int(4.6 * u)))
        a = ImageChops.lighter(ImageChops.subtract(a, gap), ear)
    d = ImageDraw.Draw(a)
    for x in (6.95, 11.05):
        d.ellipse(box(x - 0.8, 6.3, x + 0.8, 7.9), fill=0)
    d.ellipse(box(7.5, 11.2, 10.5, 13.3), fill=0)
    # Un poco de aire alrededor.
    k = int(n * 0.93)
    air = Image.new('L', (n, n), 0)
    air.paste(a.resize((k, k), Image.LANCZOS), ((n - k) // 2, (n - k) // 2))
    a = air
    out = Image.new('RGBA', (size, size), (0, 0, 0, 255))
    out.putalpha(a.resize((size, size), Image.LANCZOS))
    return out


def main():
    dog = portrait()
    icon = app_icon(dog)
    icon.save(os.path.join(ROOT, 'build', 'icon.png'))
    icon.crop((90, 90, 934, 934)).resize((256, 256), Image.LANCZOS).save(os.path.join(ROOT, 'assets', 'icon.png'))
    # Para los accesos directos de Windows de quien ya tiene la app instalada.
    icon.crop((90, 90, 934, 934)).save(os.path.join(ROOT, 'assets', 'icon.ico'), sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
    f = face(dog)
    for name, size in [('tray', 16), ('tray@2x', 32), ('tray@3x', 48)]:
        small = f.resize((size, size), Image.LANCZOS)
        rgb = small.convert('RGB').point(lambda v: min(255, int(v * 1.18))).filter(ImageFilter.UnsharpMask(1, 60, 0))
        rgb.putalpha(small.getchannel('A'))
        rgb.save(os.path.join(ROOT, 'assets', f'{name}.png'))
    template(18).save(os.path.join(ROOT, 'assets', 'trayTemplate.png'))
    template(36).save(os.path.join(ROOT, 'assets', 'trayTemplate@2x.png'))
    print('íconos listos')


if __name__ == '__main__':
    main()
