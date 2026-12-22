#!/bin/sh
# Procesa todos los clips (o los que se indiquen), varios a la vez, y recalcula cómo se encadenan.
#   sh scripts/clips/all.sh [clip…]
cd "$(dirname "$0")/../.." || exit 1
# Antes de limitar los hilos: nproc también obedece esa variable.
CORES=$(nproc)
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
[ $# -gt 0 ] || set -- $(python3 -c "import json;c=json.load(open('scripts/clips/clips.json'))['clips'];print(*sorted(c,key=lambda n:c[n]['start']-c[n]['end']))")
printf '%s\n' "$@" | xargs -P "$CORES" -I{} sh -c 'python3 scripts/clips/process.py {} > /tmp/clip-{}.log 2>&1 && echo "listo {}" || { echo "FALLÓ {}"; tail -5 /tmp/clip-{}.log; }'
python3 scripts/clips/transitions.py | head -1
python3 scripts/clips/check.py
echo "Falta recalcular las mallas de movimiento: python3 scripts/clips/flows.py"
