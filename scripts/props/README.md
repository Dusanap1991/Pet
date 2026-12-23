# Accesorios en 3D

Se necesita Python 3.13 con `bpy` (Blender), `opencv-python-headless` y `scikit-image`:

    python3 -m venv .venv && .venv/bin/pip install bpy opencv-python-headless scikit-image
    .venv/bin/python scripts/props/head.py gorra-lado     # uno, o sin nombre: todos
    .venv/bin/python scripts/props/things.py cama-classic
    .venv/bin/python scripts/props/rest.py manta-dog      # manta, sofá, celular, agua y bebedero
    .venv/bin/python scripts/props/hunt.py pato-vuela     # pato y pimentones de la caza, corazón, gota, miga
    .venv/bin/python scripts/props/juntar.py              # recorta y junta las medidas
