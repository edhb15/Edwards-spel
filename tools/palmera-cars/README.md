# Bilarna i Palmera Bay

Skripten som gör om en 3D-modell av en stadsjeep till sju olika bilar (sedan, halvkombi, stadsjeep, sportbil,
skåpbil, kombi och crossover) i `games/palmera-bay/models/cars/cars.bin`. De behövs bara om bilarna ska ändras.

1. `1-read.py` läser modellen (.blend)
2. `2-sort.py` sorterar delarna (lack, glas, krom, lampor …) och tar bort märken, grillribbor, skyltar och inredning
3. `3-visible.js` tar reda på vilka ytor som syns utifrån
4. `4-shape.py` böjer om bilen till varje karosstyp (måtten finns i `types_.py`) och bygger nya grillar
5. `5-pack.mjs` gör tre detaljnivåer av varje bil, fem sorters hjul, och packar allt i en fil

```bash
pip install bpy numpy && npm install meshoptimizer playwright
tools/palmera-cars/run.sh bilen.blend
```

Modellen själv ligger inte här. Skripten är skrivna för just den: namnen på materialen och måtten är dess egna.
