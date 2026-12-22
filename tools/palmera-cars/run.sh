#!/bin/sh
# Bygger models/cars/cars.bin till Palmera Bay. Användning: tools/palmera-cars/run.sh bilen.blend [arbetsmapp]
set -e
here=$(cd "$(dirname "$0")" && pwd); game=$here/../../games/palmera-bay
blend=$(realpath "$1"); work=${2:-$(mktemp -d)}; work=$(realpath "$work")
mkdir -p "$work/w"; cp "$here/visible.html" "$work/w/vis.html"; cp "$game/lib/three.min.js" "$work/w/three.js"
python3 "$here/1-read.py" "$work" "$blend"
python3 "$here/2-sort.py" "$work"
node "$here/3-visible.js" "$work"
python3 "$here/4-shape.py" "$work"
mkdir -p "$game/models/cars"
node "$here/5-pack.mjs" "$work" "$game/models/cars/cars.bin" 1
