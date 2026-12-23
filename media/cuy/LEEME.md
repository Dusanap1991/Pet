# Fotos del cuy realista

El cuy tricolor de la app sale de estas 11 fotos con fondo verde. `scripts/clips/cuy_build.py`
las recorta, las lleva de una pose a otra y arma los mismos 27 videos que usa el perro:

```
python3 scripts/clips/cuy_build.py
PET_DIR=assets/cuy python3 scripts/clips/transitions.py
PET_DIR=assets/cuy python3 scripts/clips/flows.py
```

| Foto | Para qué |
| --- | --- |
| `01-perfil` | De pie: es la pose base, todo parte y termina aquí |
| `02-frente`, `03-tres-cuartos`, `04-casi-frente` | Girar, mirarte, sentarse de frente |
| `05-echado`, `06-dormido` | Descansar y dormir |
| `07-comer` | Comer y olfatear |
| `08-chillar` | Chillar |
| `09-parado` | Pararse en dos patas |
| `10-paso-a` | Caminar y correr (cada pata se mueve por separado) |
| `12-colgando` | Cuando lo tomas con el mouse |

## Otros colores con estas mismas fotos

Canela, dorado, negro y gris conservan las manchas y cambian el pelo (`COLORS` en
`scripts/clips/cuy_colores.py`). Comparten siluetas y transiciones con el tricolor: solo se generan
los videos, en su propia carpeta.

```
python3 scripts/clips/cuy_colores.py muestra.png     # para mirarlos primero
CUY_COLOR=negro python3 scripts/clips/cuy_build.py   # → assets/cuy/negro/ (unos 4 minutos)
```

Si cambian las poses del tricolor, hay que generar de nuevo todos los colores.

## Para hacer uno con otras manchas (o de un solo color)

Genera las mismas 11 poses con otro cuy, adjuntando siempre la imagen base:

```
Using the attached image as the exact same guinea pig (identical coat pattern, colors, markings, proportions and size), create a new photorealistic photo: [POSE]. Full body visible with generous margin, camera at the animal's eye level, same distance and scale as the reference. Solid flat chroma-key green background (#00B140), evenly lit, green floor, minimal shadow, no props, no hands, no text. Soft even studio lighting, sharp fur detail and whiskers. 16:9.
```

En `cuy_build.py` hay que marcar dónde quedaron los ojos, la nariz y las patas (`MARKS`, `PAWS`, `BELLY`).
