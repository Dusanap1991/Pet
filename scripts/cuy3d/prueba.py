"""Hoja de prueba: python prueba.py salida.png [pelos] [muestras] — varias poses de una vez."""
import sys, time
import numpy as np
from PIL import Image
from model import Cuy
from render import Studio, develop
out, hairs, samples = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
names = sys.argv[4].split(',') if len(sys.argv) > 4 else ['lado']
coat = sys.argv[5] if len(sys.argv) > 5 else 'tricolor'
POSES = {
    'lado': {}, 'frente': dict(yaw=-90), 'tres': dict(yaw=-45), 'mirar': dict(head_yaw=-55),
    'abajo': dict(head_pitch=-28, head_z=-9), 'chilla': dict(head_pitch=20, jaw=0.9), 'parado': dict(rear=52), 'duerme': dict(flat=1, z=-8, blink=1, tuck=1, head_z=-6),
    'cuelga': dict(yaw=-90, pitch=70, dangle=1, z=40), 'cerca': {},
}
t = time.time(); m = Cuy(hairs); print('modelo', round(time.time() - t, 1), len(m.fur.rest))
ims = []
for n in names:
    s = Studio(samples, *((900, 760, 9.0, 48) if n == 'cerca' else ()))
    t = time.time(); im = develop(*s.shoot(*m.pose(**POSES[n])), coat); print(n, round(time.time() - t, 1), 's')
    bg = np.array([196, 214, 226]); a = im[..., 3:] / 255; ims.append(Image.fromarray((im[..., :3] * a + bg * (1 - a)).astype(np.uint8)))
cols = min(3, len(ims)); w, h = ims[0].size
o = Image.new('RGB', (cols * w, -(-len(ims) // cols) * h))
for i, im in enumerate(ims): o.paste(im, (i % cols * w, i // cols * h))
o.save(out)
