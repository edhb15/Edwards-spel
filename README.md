# Edwards och Johns spel – en levande spelvärld

Den nya startsidan för Edwards och Johns spel. I stället för en lista med spel får man en hel värld att gå runt i – varje spel är en byggnad.

**▶ Spela:** https://edhb15.github.io/edwards-spel/ (när GitHub Pages är påslaget)

Spelen från [EoJ-spel](https://github.com/edhb15/EoJ-spel) finns som en kopia i `games/` här (plus `shared/` som de behöver), så världen startar sina egna kopior i stället för att länka till EoJ-spel. Förhandsklippen och bilderna hämtas fortfarande från EoJ-spel. Skrämma läraren och Palmera Bay är gjorda i det här repot (se nedan).

**Uppdatera kopian** när ett spel har ändrats i EoJ-spel (med EoJ-spel utcheckat bredvid det här repot):

```sh
tools/sync-eoj-games.sh            # eller: tools/sync-eoj-games.sh /sökväg/till/EoJ-spel
```

Skriptet ersätter `games/<spel>/` för spelen från EoJ-spel och `shared/` med det som är incheckat där. Skrämma läraren och Palmera Bay rörs inte.

## Vad finns i världen?

| Funktion | Var | Hur det funkar |
|---|---|---|
| 🌍 Levande spelvärld | Hela kartan | Gå med piltangenter/WASD eller klicka/tryck. Distrikt för varje spelkategori med egna mönster, 3D-byggnader, riktigt nattljus med gatlyktor, moln, fåglar och eldflugor. Byggnaderna lyser och får folkmassor när många spelar dem. Dag och natt följer svensk tid. Mynt (nya varje dag) och 8 artefakter att samla. |
| 🕵️ Daily Mystery Game | Mysterietornet | Ett hemligt spel per dag, samma för alla. 5 ledtrådar släpps kl 06, 10, 14, 18 och 21. Första som löser det får utmärkelsen *Dagens detektiv*. Daglig topplista. |
| 👹 Global Boss Battle | Bossarenan | Alla slåss mot samma boss **genom att spela spelen**: varannan minut du spelar = 100 skada, varje resultat = 100–2 500 skada, dagens mysteriespel = dubbel skada. Dör bossen kommer nästa direkt (lite starkare). Klarar ingen att döda den inom en vecka vinner bossen och nästa kommer. |
| 🧬 Spel som utvecklas efter dig | DNA-labbet | Spelprofil (typ, nivå, XP), spel-DNA per kategori, 4 personliga utmaningar varje dag, spelhistorik, utmärkelser och saker som låses upp (grottan, maratonspelare). |
| 🎲 Game Roulette | Knappen SURPRISE ME! / Lyckohjulet | Slumpat spel + slumpad utmaning + tidsgräns. Timern följer med när man kommer tillbaka. Utmana kompisar med en länk. |
| 🏠 Eget spelrum | Mitt rum / Granngatan | 12×8-rum med möbler, troféhylla (dina utmärkelser) och favoritspel på väggen. Köp saker för mynt, lås upp specialsaker. Visa upp på Granngatan och besök andras rum. |
| ⚔️ Utmana andra | Duellhallen | Bäst i ett spel (Stunt Rider, Ski to Death, Smita, Teacher Meltdown, Impossible Rooms, Skrämma läraren) eller Bäst av tre. 48 timmar på sig, resultaten räknas automatiskt. Veckans rival och vinster/förluster på profilen. |
| 🕵️ Hemliga upptäckter | Överallt | 11 hemligheter (hemliga knappar, en grotta, koder, påskägg). Hall of Fame visar hur många communityn har hittat tillsammans. |
| 📺 Gaming Live Feed | Live-tavlan + listen längst ner | Nya rekord, bossattacker, hemligheter, "X personer spelar Y just nu". Andra spelare syns som figurer i världen. |
| 🎯 Community Challenges | Monumentet | En gemensam utmaning per vecka. Når alla målet syns belöningen i världen (guldfontän, fyrverkerier, UFO …) och en sak låses upp till rummet. |
| 🏆 Globala topplistor | Hall of Fame | Spelens topplistor, bosskämpar, mest speltid, detektiver och hemlighetsjägare. Varje byggnad visar också spelets rekord och hur många som spelar just nu. |
| 🤖 Spelfabriken | Spelfabriken / knappen Bygg ett spel | Beskriv ett spel du vill ha, så bygger en AI det åt dig på några minuter. Admin granskar spelen, och godkända spel får en egen spelautomat i världen. Se [Spelfabriken](#spelfabriken--ai-byggda-spel). |

## Spel i det här repot

- **[Skrämma läraren](games/skramma-lararen/)** – 3D-spel där du smyger runt i skolan (byggd efter riktiga planritningar), skrämmer lärarna och försöker bli 5 stjärnor efterlyst utan att gå pank. Funkar på iPhone och dator. Se [games/skramma-lararen/README.md](games/skramma-lararen/README.md).
  På kartan är det den stora tegelskolan med klocktornet (och ett spöke på taket) längst ner i Skolgården. Spelet skickar själv `u:time:skramma` och `u:res:skramma-lararen`, så det räknas för bossen, live-flödet och utmaningarna precis som de andra spelen.

- **[Palmera Bay](games/palmera-bay/)** – öppen 3D-värld i tredjepersonsvy: en solig kuststad (egen påhittad stad, inte en kopia av något spel) med art deco-hotell, neonskyltar, strand, pir och en dygnscykel. Folk går på trottoarerna, väntar på grön gubbe, pratar med varandra, sitter på bänkar och kaféer, solar, badar, joggar och dansar på strandbaren på natten – och reagerar på dig. Bilar håller sig i filen och stannar vid rödljus; parkerade bilar kan du köra. Pengarna räcker till vapen, mat, kläder, frisör, hotellrum och egna företag som ger lön, och gatulopp mot klockan ger mer pengar. Vädret skiftar mellan sol, moln, regn och åska. Staden är stor, med skyskrapor, motorvägar med riktiga avfarter runt och över den (med en bro över havet), en racerbana med ett eget Grand Prix och en flygbas där du kan flyga stridsflygplan och bomba staden, så att husen rasar. Det finns en hamn med båtar och en järnväg med tåg som du kan åka med eller sno, och båda tar dig till en andra stad, Santa Marea. Man ser och kan skjuta andra som spelar, och chatta med dem (en AI läser varje meddelande först); det sköts av servern i [server/palmera-bay/](server/palmera-bay/README.md). Funkar på iPhone och dator. Se [games/palmera-bay/README.md](games/palmera-bay/README.md).
  **Dolt spel:** det finns inte på kartan, i spellistorna eller i mysteriet/lyckohjulet, och sökmotorer ombeds att inte visa det (`noindex`). Man kommer bara dit om man har länken till `games/palmera-bay/`. Spelet skickar själv `u:time:palmera` var 2:a minut, så speltiden räknas ändå för bossen.

## Online-delen

Allt delat (boss, live-flöde, mysteriet, rum, dueller) sparas i **samma Supabase-tabell `scores`** som topplistorna i EoJ-spel använder (`js/config.js`). Ingen ny inställning behövs. Världens rader har boards som börjar med `u:` så de aldrig blandas ihop med spelens poäng:

| Board | Betyder |
|---|---|
| `u:play:<spel>` | Någon startade ett spel |
| `u:time:<spel>` | 2 minuters speltid (skickas av spelen själva via `shared/eoj.js`; Skrämma läraren från sin `js/leaderboard.js`, Palmera Bay från `js/playtime.js`) → 100 skada |
| `u:rubies:palmera` | Hur många rubiner någon har i Palmera Bay (Rikaste mannen på spelets startskärm, från `js/rubies.js`) |
| `u:res:<topplista>` | Ett resultat i ett spel (skickas av spelen) → skada och duellresultat |
| `u:boss-n:<nr>:<start>:<k/w>` | En ny boss har kommit (k = förra dog, w = förra vann) |
| `u:mystery:<datum>` | Löste dagens mysterium (score = poäng) |
| `u:secret:<id>` | Hittade en hemlighet |
| `u:duel:<kod>:<format>:<spel>` | Vem som är med i en duell |
| `u:room:<layout>` | Ett rum på Granngatan (layouten är packad i board-namnet) |
| `u:pc`, `u:roulette` | Klarad personlig utmaning / Surprise Me-utmaning |
| `u:aq:…`, `u:ab:…`, `u:av:…` | Spelfabriken: idéer, "byggs nu" och admin-beslut (se [tools/ai-games/README.md](tools/ai-games/README.md)) |

Om databasen inte svarar (t.ex. pausat gratisprojekt) fungerar allt ändå – då sparas det bara på den egna enheten.

## Spelfabriken – AI-byggda spel

I Spelfabriken beskriver spelarna ett spel de vill ha, och en AI bygger det (via [OpenRouter](https://openrouter.ai), med gratismodeller som standard). Spelen granskas på admin-sidan innan de hamnar i världen:

```
https://edhb15.github.io/edwards-spel/?admin&code=DIN-KOD
```

**För att det ska fungera behövs två hemligheter** i *Settings → Secrets and variables → Actions*: `OPENROUTER_API_KEY` (API-nyckel från openrouter.ai, gratis att använda med standardmodellerna) och `ADMIN_CODE` (din admin-kod, välj en lång). Allt om hur det fungerar, gränser och kostnad står i [tools/ai-games/README.md](tools/ai-games/README.md).

## Lägg till ett nytt spel

Öppna `js/data.js`:

1. Lägg till spelet i `GAMES` med `x`/`y` (var dörren står på kartan) och vilket distrikt `d` det hör till.
2. Ge det 5 ledtrådar i `CLUES` och några utmaningar i `ROULETTE`.
3. Har det en topplista: sätt `board` på spelet och lägg till den i `BOARDS` (enhet, hur mycket skada ett resultat gör, och `offset` om spelet sparar poängen med ett tillägg – som Skrämma läraren, där poängen kan bli minus).

## Filer

- `index.html` – sidan
- `css/style.css` – utseendet
- `js/data.js` – spel, distrikt, ledtrådar, bossar, möbler, utmärkelser
- `js/core.js` – profil, databas, utmärkelser, popup-fönster
- `js/world.js` – världen (karta, gubbe, byggnader)
- `js/features.js` – allt som öppnas i byggnaderna
- `js/main.js` – start, länkar och hemligheter
- `js/aifactory.js`, `play.html`, `admin.html`, `js/admin.js`, `ai-games/`, `tools/ai-games/` – Spelfabriken
- `server/palmera-bay/` – servern för flera spelare och chatten i Palmera Bay (`render.yaml` startar den på Render)
- `games/` – spelen (kopierade från EoJ-spel, utom Skrämma läraren och Palmera Bay)
- `shared/` – topplistor, dela-knappar och bosskada för spelen från EoJ-spel (kopia av `shared/` där)
- `tools/sync-eoj-games.sh` – uppdaterar kopian av spelen från EoJ-spel
