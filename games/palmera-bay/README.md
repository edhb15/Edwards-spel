# Palmera Bay

En öppen 3D-värld i tredjepersonsvy: gå runt i en solig kuststad full av människor. Allt (staden, människorna, bilarna, ljudet och musiken) skapas i webbläsaren med kod – inga nedladdade modeller eller ljudfiler.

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
- `js/human.js`, `js/anim.js` – människorna och deras rörelser
- `js/npc.js` – vad människorna gör och hur de reagerar
- `js/cars.js` – bilmodeller, trafik och körning
- `js/env.js` – himmel, sol, måne, dimma och hav
- `js/player.js` – du och kameran
- `js/audio.js` – allt ljud (stadsbrus, vågor, fåglar, motor, radio)
- `js/main.js` – startar allt och kör spelet
- `lib/three.min.js` – three.js r186 (MIT, se `lib/three-LICENSE.txt`)

Testa lokalt med valfri webbserver i repots rot och öppna `games/palmera-bay/index.html`. Lägg till `?fps` i adressen för att se bilder per sekund.
