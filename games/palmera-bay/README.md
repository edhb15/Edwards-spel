# Palmera Bay

En öppen 3D-värld i tredjepersonsvy: gå runt i en solig kuststad full av människor. Nästan allt (staden, bilarna, ljudet och musiken) skapas i webbläsaren med kod. Människorna formas av en skulpterad 3D-modell av en kropp (se Tack nedan) som spelet gör om till varje person: kvinnor, män, barn och äldre, smala och kraftiga, med egna ansikten, frisyrer, kläder och skor.

## Styrning

| Dator | iPhone / iPad | Vad |
|---|---|---|
| WASD / piltangenter | vänster tumme | gå (och köra) |
| Shift | » | springa |
| Mellanslag | ⤒ | hoppa (handbroms i bil) |
| Mus (klicka först) | höger tumme | titta runt |
| E | 💬 | prata med någon / öppna en dörr / sätta dig (bänk, stol, soffa, säng) |
| F | 🚗 | köra en parkerad bil, sno en bil från någon som kör / gå ur |
| G | ✋ | sno något i en affär |
| Q | 👋 | vinka (folk vinkar tillbaka) |
| H | 📯 | tuta (sirenen på och av i en polisbil) |
| Esc | ❚❚ | meny: tid på dygnet, volym, grafik |

## Vad finns i staden?

- Sex stadsdelar: Mango Heights (villor), Coral Quarter, Downtown (skyskrapor), Palm Grove Park, Sunset Plaza (foodtrucks) och Neon Mile (art deco-hotell med neon).
- Strand med parasoller, solstolar, livräddartorn, strandbaren Sandbar och en lång pir.
- Dygnscykel: soluppgång över havet, solnedgång bakom hotellen, stjärnor och neon på natten.
- Människor med skelett och procedurell animation: de håller till höger på trottoaren, väntar på grönt, pratar med varandra, tittar i mobilen, sitter på bänkar och kaféer, solar, badar, joggar, dansar på natten och säljer tacos. De tittar på dig, svarar när du pratar med dem, blir sura om du springer in i dem och hoppar undan om du kör för nära (ingen blir skadad).
- Trafik som håller sig i filen, stannar vid rödljus, köar och bromsar för fotgängare.
- Många sorters hus: villor med veranda, staket och tegeltak, tegelhus med brandtrappor och vattentorn, betonghus med balkonger, butiksgator, hotell och kontorstorn.
- Du kan gå in i husen. Villornas ytterdörrar öppnar du med E, affärernas glasdörrar glider upp av sig själva. Inne finns vardagsrum, kök, sovrum, barnrum och badrum, och ett 15-tal sorters affärer: kafé, bageri, pizzeria, diner, glassbar, juicebar, livsmedelsbutik, apotek, klädbutik, bokhandel, blomsteraffär, spelhall, surfbutik, leksaksaffär, elektronikbutik och frisör. Hotell och kontor har reception, trappor och hissar.
- I affärerna står det personal bakom disken som pratar med dig, gäster sitter vid borden och ibland är någon hemma i villorna.

## Brott, stjärnor och polisen

Allt är på låtsas och barnvänligt: inga vapen, och ingen blir skadad.

- **Sno bilar:** gå fram till en bil som står still eller kör sakta i trafiken och tryck F. Föraren hoppar ur och skriker efter dig. Parkerade bilar kan få larmet att tjuta, och en polisbil är det allra värsta att sno.
- **Andra brott:** att köra omkull folk, knuffa folk när du springer, krocka med polisbilar, köra för fort förbi en polisbil, sno saker i affärer (G) och att stanna kvar i någons hus när de ber dig gå.
- **Stjärnor (1–5):** varje brott gör polisen mer intresserad. Stjärnorna syns uppe till höger (under kartan på mobilen). En lång jakt ger också fler stjärnor.
- **Polisen:** två polisbilar patrullerar staden. När du är efterlyst kommer polisbilar med blåljus och sirener, lika många som stjärnorna. De kör efter dig genom gatunätet. Om du är till fots stannar de, och poliser hoppar ur och springer efter dig. Från fyra stjärnor kommer en helikopter med strålkastare. Polisbilarna och helikoptern syns som blinkande prickar på kartan.
- **Komma undan:** när ingen polis ser dig blinkar stjärnorna. Håll dig undan tillräckligt länge (längre ju fler stjärnor du har), så ger polisen upp. Det är bra att gömma sig inne i ett hus, för där ser inte helikoptern dig.
- **BUSTED!** Om en polis får tag i dig, eller om polisbilarna stänger in dig när du står still i en bil, åker du fast. Du kommer ut från polisstationen (🚓 på kartan) utan stjärnor.

## Filer

- `js/city.js` – staden (kvarter, gator, strand, pir, gångvägar för folk)
- `js/houses.js` – husen: fasader, tak, dörrar, fönster och rummen man kan gå in i
- `js/interiors.js` – möbler och inredning (byggs när du kommer nära), dörrar som öppnas och folket inne i husen
- `js/body.js` – laddar kroppsmodellen, ger den ett skelett och formar om den till varje person
- `js/human.js`, `js/anim.js` – människorna (ansikten, hår, kläder, skor) och deras rörelser
- `models/body/` – kroppsmodellen (se `models/body/CREDITS.md`)
- `js/npc.js` – vad människorna gör och hur de reagerar
- `js/cars.js` – bilmodeller, polisbilar, billarm, trafik och körning
- `js/police.js` – stjärnor, brott, polisjakter, poliser till fots, helikoptern och polisstationen
- `js/env.js` – himmel, sol, måne, dimma och hav
- `js/player.js` – du och kameran
- `js/audio.js` – allt ljud (stadsbrus, vågor, fåglar, motor, radio, sirener, helikopter, billarm)
- `js/main.js` – startar allt och kör spelet
- `lib/three.min.js` – three.js r186 (MIT, se `lib/three-LICENSE.txt`)

Testa lokalt med valfri webbserver i repots rot och öppna `games/palmera-bay/index.html`. Lägg till `?fps` i adressen för att se bilder per sekund, eller `?simple` för de enkla människorna utan kroppsmodellen.

## Uppdateringar

Alla spelets filer laddas med ett versionsnummer (`?v=4`) i `index.html`, både i import-kartan, i skript-taggarna och i länken till stilmallen. Höj numret överallt när koden ändras. Annars kan webbläsaren blanda nya filer med gamla från sin cache (GitHub Pages låter webbläsare spara filer i 10 minuter), och spelet startar inte.

## Tack

Människornas kroppar bygger på 3D-modellen ["TOPOLOGY PRACTICE"](https://sketchfab.com/3d-models/topology-practice-0adf49f7cad14f8080d236d90a293b90) av [nguyenducthanhst16](https://sketchfab.com/nguyenducthanhst16), licens [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modellen är ändrad för spelet.
