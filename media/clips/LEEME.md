# Videos del perro

Aquí van los videos originales (fondo verde) con los que se arma el estilo
**Realista**. La herramienta `scripts/clips/process.py` les quita el fondo y la
cinta de correr, los estabiliza, busca dónde repetirlos sin salto y los guarda en
`assets/dog/` como WebM con transparencia.

## Agregar o cambiar un clip

1. Copia el video aquí con su nombre (por ejemplo `06-echarse.mp4`).
2. Agrégalo en `scripts/clips/clips.json`: qué tramo usar (`start`, `end` en
   segundos), si se repite (`"kind": "loop"`) o se ve una vez (`"once"`), y si
   tiene cinta de correr (`"treadmillTop": 0.8`, la altura donde empieza la cinta,
   y `"stabilize": true`).
3. Ejecuta:

```bash
python3 scripts/clips/process.py
```

Necesita `ffmpeg` (con libvpx-vp9), `numpy` y `Pillow`.

## Cómo pedir los videos

Imagen a video, con la foto de perfil del perro como imagen inicial, de 4 a 6
segundos y en 1080p. Prompt base (cambia `[ACCIÓN]`):

```
Photorealistic video of this exact red smooth-haired dachshund (same dog as the reference image), full body visible at all times with margin around it, side profile view facing right. [ACCIÓN] Static camera at the dog's eye level, no zoom, no camera movement, no cuts. Solid flat chroma-key green background (#00B140), evenly lit, no floor texture, no props, no other animals, no text. Soft even studio lighting, minimal shadows. Natural, realistic dog movement. The first and last frames show the same pose so the clip can loop seamlessly.
```

Clips que ya están: quieto, caminar, correr, sentarse (y levantarse, que es el
mismo al revés), sentado, echado, dormir, olfatear, comer, feliz, ladrar,
colgando del pellejo (de frente; la mano se borra sola con `removeHand`), sentado
de frente, bostezar, estirarse (también es la reverencia antes de jugar),
sacudirse y echarse (y pararse, que es el mismo al revés).

De los mismos videos salen además `arrancar` y `frenar` (antes y después del tramo de
caminar) y `girar` (del bostezo: pasa de frente a perfil; al revés y espejado da la media
vuelta completa).

De los videos de siempre salen también `mirar`, `mirarSentado`, `mirarEchado` (gira la
cabeza hacia ti), `ladear` (la cabeza, sentado de frente) y `atrapar` (un bocado del suelo).

**Para procesar** (varios a la vez, según los núcleos del equipo):

```
sh scripts/clips/all.sh            # todos
sh scripts/clips/all.sh caminar    # solo algunos
```

Al final `all.sh` recalcula cómo se encadenan (`transitions.py`) y revisa cuadro por cuadro que no
haya agujeros, partes transparentes ni cortes (`check.py`). El recorte del fondo está en
`matte.py`. Los clips tranquilos usan `"pingpong": true`: van y vuelven, sin unión visible.

**Después de `all.sh`** hay que recalcular las mallas de movimiento, porque `transitions.py`
borra las anteriores de la tabla (tarda una media hora; necesita `pip install torch torchvision`
en versión CPU):

```
python3 scripts/clips/flows.py
```

Los que faltan: rascarse la oreja.

Si un video nuevo sale con el perro más cerca o más lejos que en los demás, se
corrige con `zoom` en clips.json (por ejemplo 0.94 = 6 % más chico).

Si en el video el perro se detiene, el procesador lo detecta (en los clips en
cinta) y usa solo el tramo en que camina; igual conviene revisar con
`python3 scripts/clips/process.py <clip>` qué tramo eligió.
