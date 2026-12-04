# Skrämma läraren 👻

Ett 3D-spel i webbläsaren: smyg runt i skolan, skräm lärarna och bli **5 stjärnor efterlyst** – utan att pengarna tar slut.
Gjort för iPhone först, men går lika bra att spela på dator (Safari, Chrome, Edge, Firefox).

**▶ Spela:** `https://edhb15.github.io/edwards-spel/games/skramma-lararen/` (när GitHub Pages är påslaget för repot)

## Regler i korthet

| | Hur det funkar |
|---|---|
| 🪙 Pengar | Börjar på 2 000. +2 varje sekund. Välta något: −500. Bli fångad: −1 000. Under 0 = förlust direkt (exakt 0 går bra). |
| 🏆 Poäng | +1 varje sekund, plus bonus för skrämslar, kombos, uppdrag, guldkritor och när du kommer undan en jakt. Välta något: −500. Bli fångad: −2 500. Kan bli minus. Sparas på topplistan när du vinner. |
| ⭐ Efterlyst | 0–5 stjärnor. Små saker 0,1, mellanstora 0,3–0,5, stora upp till 1. Skrämslar 0,25–0,8 (×1,5 för biträdande rektor, ×2 för rektorn). 5 stjärnor = vinst. |

Vem som jagar: 0–1 ★ Fröken Frost · över 1 ★ + Herr Kvist · över 2 ★ + bitr. rektor Berg · över 3 ★ + bitr. rektor Holm · över 4 ★ + rektor Ståhl.
Välter du något vet **alla** som jagar dig direkt var du är.

Sätt att skrämma: hoppa ut ur ett skåp eller en toalett, dyk upp runt ett hörn, skräm någon som är upptagen, smyg fram bakifrån, prutt-kudde på stolen, salt i kaffet. Hoppar du samtidigt får du bonus.

## Mer att göra

- **📋 Uppdrag** – du har alltid tre (t.ex. "skräm rektorn", "ta dig till 2A", "hoppa ut ur ett skåp"). Varje klart uppdrag ger pengar och poäng och ett nytt dyker upp.
- **🔥 Kombo** – skräm någon igen inom 15 sekunder: ×2, ×3 … ger extra poäng och pengar. Varje skrämsel ger också poäng (stjärnor × 50).
- **🖍️ Guldkritor** – tolv är gömda i skolan. +150 pengar och +200 poäng var, och samlingen sparas mellan rundorna.
- **🔔 Händelser** – ungefär varannan minut: *Rast* (personalen tar kaffe – bra för pranks), *Lektionen börjar* (lärarna står vid tavlan) eller *Brandövning* (alla går till gympasalen).
- **🐷 Spargrisen** – allt du tjänar i en runda (pengar per sekund, uppdrag, guldkritor, skrämslar) läggs i spargrisen när rundan är slut – **dubbelt om du vinner**. Slutar du mitt i en runda får du behålla det du tjänat. Du börjar med 1 000 i spargrisen.
- **🛒 Affären** – köp nya personer och kläder för pengarna i spargrisen. Du ser dem i 3D innan du köper.
- **🏅 Utmärkelser** – 14 utmärkelser som sparas på enheten. Många ger dessutom ett klädesplagg gratis (annars kan du köpa det).
- Slow motion och skakningar när det händer något stort, och ditt personliga rekord visas när rundan är slut.

### Personer (2 500 🐷 styck)

| Person | Utseende | Specialförmåga |
|---|---|---|
| Nya eleven | Orange hoodie (gratis) | – |
| Maxi | Lockigt blont hår, röd tröja | Springer 8 % snabbare |
| Isak | Glasögon, grön tröja | Smyger 25 % snabbare – och är ändå tyst |
| Henry | Rött hår, blå keps | Dubbel hoppbonus när du skrämmer mitt i ett hopp |
| Valter | Blå rock och blå byxor, nästan inget hår, stora tjocka glasögon, två stora framtänder och tandställning | Skrämslar ger 25 % mer poäng |
| August | Långt svart hår, mössa, orange tröja | Personalen märker dig 15 % senare |
| Edward | Röd keps bakochfram, randig tröja | Kombotiden är 20 sekunder i stället för 15 |

### Kläder (400–5 000 🐷)

24 klädset som passar alla personer: egna kläder, grön hoodie, pyjamas med tofsmössa, Sverigetröjan, vinterjacka, kamouflage, busfrö, kock, brandman, guldkeps, pirat, neon, lava, is, racer, kung, DJ med hörlurar, galax, ninja, superhjälte med mantel, spökdräkt, astronaut, kunglig med krona och mantel, och guld.

**Dator:** WASD gå · mus titta (klicka i spelet) · Shift smyg · Space hoppa · E skräm/göm/bus · M karta · Esc paus
**Mobil:** dra med vänster tumme (litet drag = smyg) · dra med höger tumme för att titta · knapparna BU!, Hoppa och Smyg

## Skolan

Kartan är byggd från de fyra handritade planritningarna (våning 0, 1, 2 och 3). Alla mått står i `js/map.js` i meter
(x = väst→öst, z = norr→söder) med en kommentar om hur ritningarna tolkats:

- Sida 1 (våning 2 och 3) har norr uppåt, sida 2 (våning 0 och 1) har norr åt höger. Då hamnar varje trappa rätt:
  entrétrappan (våning 0 → 1) i nordost, trappan till våning 2 i nordväst, och två trappor mellan våning 2 och 3.
- Saker som inte finns på ritningarna och därför är gissade: **matsalen** längst ner i "Stairs to canteen",
  var exakt dörrarna sitter, och att våning 4 och Carl Larsson-trappan är stängda.

Vill du flytta ett rum, en dörr eller en trappa: ändra siffrorna i `js/map.js` och ladda om sidan.

## Grafik och prestanda

- Material som reagerar på ljus som i verkligheten (PBR) med reflektioner, och golv, väggar och tak med riktiga ytor (vinylplattor, trä, mattor, kakel, puts, akustikplattor).
- Ljuset från taklamporna och fönstren räknas ut en gång när spelet laddar ("bakas"), med mjuka skuggor i hörn och under möbler – det kostar ingenting medan man spelar.
- Fönstren visar himmel, träd och hus. Personerna är byggda av mjuka former med målade ansikten.
- **Bara det du ser ritas.** Varje våning är uppdelad i rutor på 12 × 12 m. Från kameran och spelaren räknas ut vilka rutor som syns (väggar skymmer), och bara de ritas – andra våningar ritas bara när du står vid en trappa. Saker som kan välta och personal som inte syns ritas inte heller.
- Upplösningen sänks automatiskt om telefonen inte hinner med (Inställningar → Grafik).

## Filer

| Fil | Innehåll |
|---|---|
| `index.html`, `css/style.css` | Sidan, menyer och HUD |
| `js/map.js` | Planritningarna som data |
| `js/world.js` | Bygger väggar, golv, tak, trappor, dörrar och skyltar, bakar ljuset och räknar ut vad som syns |
| `js/tiles.js` | Delar upp varje våning i rutor som kan ritas var för sig |
| `js/catalog.js`, `js/props.js` | Möbler, saker som kan välta, gömställen och "stationer" där personalen gör saker |
| `js/physics.js` | Fysik för saker som välts (cannon-es) |
| `js/nav.js` | Vägfinnande (A*) för personalen över alla våningar |
| `js/staff.js`, `js/characters.js` | Personalens AI och utseende/animationer |
| `js/player.js`, `js/input.js`, `js/collide.js` | Spelaren, kameran och styrningen |
| `js/game.js` | Reglerna: pengar, poäng, stjärnor, skrämslar, fångad, vinst och förlust |
| `js/fun.js`, `js/missions.js`, `js/progress.js` | Uppdrag, kombos, guldkritor, händelser, utmärkelser, spargrisen, personer, kläder och det som sparas mellan rundorna |
| `js/shop.js` | Affären (bilderna ritas av `js/main.js` med spelets egen 3D-motor) |
| `js/ui.js`, `js/audio.js`, `js/fx.js` | HUD, kartor, ljud (allt genererat i koden) och effekter |
| `js/leaderboard.js`, `js/config.js` | Topplistan |
| `lib/` | Three.js (r186, med RoomEnvironment) och cannon-es, nedbantade och minifierade – inga CDN behövs |
| `preview.jpg`, `preview.mp4` | Bild och film för byggnaden i världen |

Alla siffror som styr balansen (startpengar, straff, hur många stjärnor saker ger) finns överst i `js/game.js` och `js/catalog.js`.

## Topplistan

Spelet använder **samma Supabase-tabell `scores`** som de andra spelen (inställningarna i `js/config.js`), med `board = 'skramma-lararen'`.
Tabellen tillåter bara poäng ≥ 0, men här kan poängen bli negativ – därför sparas `poäng + 1 000 000` online och dras av igen när listan visas.
Varje resultat blir en ny rad, inget skrivs över. Går databasen inte att nå sparas resultatet på enheten (localStorage) och listan visar de lokala resultaten.

## I världen (Edwards och Johns spel)

Spelet står som en byggnad i **Skolgården** på kartan (`js/data.js` i roten, id `skramma`). Precis som de andra spelen säger det till världen hur mycket det spelas, i samma tabell:

- `u:time:skramma` (score 120) efter varje 2 minuter som en runda faktiskt pågår (inte i menyn eller när spelet är pausat) → skada på bossen och speltid.
- `u:res:skramma-lararen` (poäng + 1 000 000) när ett vinstresultat sparas → syns i live-flödet och räknas för bossen och dueller.

`preview.jpg` och `preview.mp4` är bilden och filmen som visas på byggnaden och i spelets ruta i världen.

## Lägga ut spelet på en webbplats

Spelet är bara statiska filer – ingen server-kod och inget byggsteg.

**GitHub Pages (det här repot):** Settings → Pages → *Deploy from a branch* → `main` / root. Spelet hamnar på `…/games/skramma-lararen/`.

**Annat webbhotell (Netlify, Vercel, eget webbhotell …):** ladda upp hela mappen `games/skramma-lararen/` som den är och öppna `index.html` via adressen.

Viktigt: spelet måste öppnas via `http://` eller `https://`, inte genom att dubbelklicka på filen (JavaScript-moduler fungerar inte från `file://`).
Testa lokalt så här, i mappen `games/skramma-lararen`:

```bash
python3 -m http.server 8000
```

…och öppna `http://localhost:8000`. På iPhone: lägg sidan på hemskärmen (Dela → Lägg till på hemskärmen) så startar den i helskärm.
