"""Recorta lo que sobra de cada imagen y junta sus medidas en `medidas.json`."""
import glob
import json
import os

import cv2

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/props')
KEEP = ('cama-', 'plato', 'comida-', 'teclado-', 'bebedero', 'pato-vuela', 'pimenton-rojo-vuela', 'pimenton-amarillo-vuela', 'pimenton-verde-vuela')  # van apiladas: no se recortan
path = f'{D}/medidas.json'
old = json.load(open(path)) if os.path.exists(path) else {}
for f in sorted(glob.glob('/tmp/props-meta/*.json')):
    n = os.path.basename(f)[:-5]
    m = json.load(open(f))
    if not n.startswith(KEEP):
        im = cv2.imread(f'{D}/{n}.webp', -1)
        x, y, w, h = cv2.boundingRect((im[..., 3] > 6).astype('uint8'))
        if (w, h) != (m['w'], m['h']):
            cv2.imwrite(f'{D}/{n}.webp', im[y:y + h, x:x + w], [cv2.IMWRITE_WEBP_QUALITY, 94])
            m.update(x=round(m['x'] - x, 1), y=round(m['y'] - y, 1), w=w, h=h)
    old[n] = m
    os.remove(f)
out = {k: old[k] for k in sorted(old) if os.path.exists(f'{D}/{k}.webp')}
open(path, 'w').write('{\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in out.items()) + '\n}\n')
print(len(out), 'imágenes')
