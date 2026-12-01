# Skrämma läraren 👻

Ett 3D-spel i webbläsaren: smyg runt i skolan, skräm lärarna och bli **5 stjärnor efterlyst** – utan att pengarna tar slut.
Gjort för iPhone först, men går lika bra att spela på dator (Safari, Chrome, Edge, Firefox).

**▶ Spela:** `https://edhb15.github.io/edwards-spel/games/skramma-lararen/` (när GitHub Pages är påslaget för repot)

## Regler i korthet

| | Hur det funkar |
|---|---|
| 🪙 Pengar | Börjar på 2 000. +1 varannan sekund. Välta något: −500. Bli fångad: −1 000. Under 0 = förlust direkt (exakt 0 går bra). |
| 🏆 Poäng | +1 var tredje sekund. Välta något: −500. Bli fångad: −2 500. Kan bli minus. Sparas på topplistan när du vinner. |
| ⭐ Efterlyst | 0–5 stjärnor. Små saker 0,1, mellanstora 0,3–0,5, stora upp till 1. Skrämslar 0,25–0,8 (×1,5 för biträdande rektor, ×2 för rektorn). 5 stjärnor = vinst. |

Vem som jagar: 0–1 ★ Fröken Frost · över 1 ★ + Herr Kvist · över 2 ★ + bitr. rektor Berg · över 3 ★ + bitr. rektor Holm · över 4 ★ + rektor Ståhl.
Välter du något vet **alla** som jagar dig direkt var du är.

Sätt att skrämma: hoppa ut ur ett skåp eller en toalett, dyk upp runt ett hörn, skräm någon som är upptagen, smyg fram bakifrån, prutt-kudde på stolen, salt i kaffet. Hoppar du samtidigt får du bonus.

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

## Filer

| Fil | Innehåll |
|---|---|
| `index.html`, `css/style.css` | Sidan, menyer och HUD |
| `js/map.js` | Planritningarna som data |
| `js/world.js` | Bygger väggar, golv, tak, trappor, dörrar och skyltar |
| `js/catalog.js`, `js/props.js` | Möbler, saker som kan välta, gömställen och "stationer" där personalen gör saker |
| `js/physics.js` | Fysik för saker som välts (cannon-es) |
| `js/nav.js` | Vägfinnande (A*) för personalen över alla våningar |
| `js/staff.js`, `js/characters.js` | Personalens AI och utseende/animationer |
| `js/player.js`, `js/input.js`, `js/collide.js` | Spelaren, kameran och styrningen |
| `js/game.js` | Reglerna: pengar, poäng, stjärnor, skrämslar, fångad, vinst och förlust |
| `js/ui.js`, `js/audio.js`, `js/fx.js` | HUD, kartor, ljud (allt genererat i koden) och effekter |
| `js/leaderboard.js`, `js/config.js` | Topplistan |
| `lib/` | Three.js (r186) och cannon-es, nedbantade och minifierade – inga CDN behövs |

Alla siffror som styr balansen (startpengar, straff, hur många stjärnor saker ger) finns överst i `js/game.js` och `js/catalog.js`.

## Topplistan

Spelet använder **samma Supabase-tabell `scores`** som de andra spelen (inställningarna i `js/config.js`), med `board = 'skramma-lararen'`.
Tabellen tillåter bara poäng ≥ 0, men här kan poängen bli negativ – därför sparas `poäng + 1 000 000` online och dras av igen när listan visas.
Varje resultat blir en ny rad, inget skrivs över. Går databasen inte att nå sparas resultatet på enheten (localStorage) och listan visar de lokala resultaten.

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
