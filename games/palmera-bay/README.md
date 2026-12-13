# Palmera Bay

En öppen 3D-värld i tredjepersonsvy: gå runt i en solig kuststad full av människor. Nästan allt (staden, bilarna, ljudet och musiken) skapas i webbläsaren med kod. Människorna formas av en skulpterad 3D-modell av en kropp (se Tack nedan) som spelet gör om till varje person: kvinnor, män, barn och äldre, smala och kraftiga, med egna ansikten, frisyrer, kläder och skor.

## Styrning

| Dator | iPhone / iPad | Vad |
|---|---|---|
| WASD / piltangenter | vänster tumme | gå (och köra) |
| Shift | » | springa |
| Mellanslag | ⤒ | hoppa (handbroms i bil) |
| Mus (klicka först) | höger tumme | titta runt |
| E | 💬 | prata med någon / sätta dig på en bänk |
| F | 🚗 | köra en parkerad bil / gå ur |
| Q | 👋 | vinka (folk vinkar tillbaka) |
| B | 💃 | dansa (folk klappar) |
| H | 📯 | tuta |
| Esc | ❚❚ | meny: tid på dygnet, volym, grafik |

## Vad finns i staden?

- Sex stadsdelar: Mango Heights (villor), Coral Quarter, Downtown (skyskrapor), Palm Grove Park, Sunset Plaza (foodtrucks) och Neon Mile (art deco-hotell med neon).
- Strand med parasoller, solstolar, livräddartorn, strandbaren Sandbar och en lång pir.
- Dygnscykel: soluppgång över havet, solnedgång bakom hotellen, stjärnor och neon på natten.
- Människor med skelett och procedurell animation: de håller till höger på trottoaren, väntar på grönt, pratar med varandra, tittar i mobilen, sitter på bänkar och kaféer, solar, badar, joggar, dansar på natten och säljer tacos. De tittar på dig, svarar när du pratar med dem, blir sura om du springer in i dem och hoppar undan om du kör för nära (ingen blir skadad).
- Trafik som håller sig i filen, stannar vid rödljus, köar och bromsar för fotgängare.

## Filer

- `js/city.js` – staden (kvarter, hus, gator, strand, pir, gångvägar för folk)
- `js/body.js` – laddar kroppsmodellen, ger den ett skelett och formar om den till varje person
- `js/human.js`, `js/anim.js` – människorna (ansikten, hår, kläder, skor) och deras rörelser
- `models/body/` – kroppsmodellen (se `models/body/CREDITS.md`)
- `js/npc.js` – vad människorna gör och hur de reagerar
- `js/cars.js` – bilmodeller, trafik och körning
- `js/env.js` – himmel, sol, måne, dimma och hav
- `js/player.js` – du och kameran
- `js/audio.js` – allt ljud (stadsbrus, vågor, fåglar, motor, radio)
- `js/main.js` – startar allt och kör spelet
- `lib/three.min.js` – three.js r186 (MIT, se `lib/three-LICENSE.txt`)

Testa lokalt med valfri webbserver i repots rot och öppna `games/palmera-bay/index.html`. Lägg till `?fps` i adressen för att se bilder per sekund, eller `?simple` för de enkla människorna utan kroppsmodellen.

## Uppdateringar

Alla spelets filer laddas med ett versionsnummer (`?v=2`) i `index.html`, både i import-kartan, i skript-taggarna och i länken till stilmallen. Höj numret överallt när koden ändras. Annars kan webbläsaren blanda nya filer med gamla från sin cache (GitHub Pages låter webbläsare spara filer i 10 minuter), och spelet startar inte.

## Tack

Människornas kroppar bygger på 3D-modellen ["TOPOLOGY PRACTICE"](https://sketchfab.com/3d-models/topology-practice-0adf49f7cad14f8080d236d90a293b90) av [nguyenducthanhst16](https://sketchfab.com/nguyenducthanhst16), licens [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modellen är ändrad för spelet.
