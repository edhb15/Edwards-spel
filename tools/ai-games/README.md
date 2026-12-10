# Spelfabriken – AI bygger spelen som spelarna beskriver

I världen finns en ny byggnad, **🤖 Spelfabriken** (längst ner, under Mitt rum), och en knapp **🤖 Bygg ett spel** i menyn.
Där skriver man ett namn och beskriver spelet man vill ha. En AI bygger spelet via [OpenRouter](https://openrouter.ai) (som standard Claude Opus 5.5 från Anthropic), och sedan granskar admin det.
Godkända spel får en egen spelautomat i världen, bredvid fabriken, och syns i **Alla spel**.

```
Spelare beskriver ett spel ─► rader i Supabase ─► roboten (GitHub Actions, var 5:e minut)
                                                     │  AI:n bygger spelet (OpenRouter)
                                                     ▼
                                   ai-games/games/<id>.html + ai-games/games.json
                                                     │
Admin: edhb15.github.io/edwards-spel/?admin&code=…  ─► ✅ Godkänn ─► spelautomat i världen
```

Det finns ingen egen server: idéerna sparas i samma Supabase-tabell `scores` som allt annat, och roboten är ett GitHub Actions-jobb som lägger in spelen i repot. GitHub Pages publicerar dem.

## Så sätter du igång (en gång)

1. **Slå på GitHub Actions** för repot om det inte redan är på (fliken *Actions*).
2. Gå till **Settings → Secrets and variables → Actions → New repository secret** och lägg till två hemligheter:

   | Namn | Värde |
   |---|---|
   | `OPENROUTER_API_KEY` | En API-nyckel från [openrouter.ai/keys](https://openrouter.ai/keys). Kontot behöver krediter ([openrouter.ai/credits](https://openrouter.ai/credits)). Sätt gärna en kreditgräns på nyckeln när du skapar den, så kan den aldrig kosta mer än så. |
   | `ADMIN_CODE` | Din hemliga admin-kod, t.ex. `pingvin-raket-mango-47`. **Välj en lång kod** (minst 12 tecken, gärna några ord) – inte bara siffror som `123123`. |

   Skriv aldrig koden eller nyckeln i någon fil i repot – bara som hemligheter.
3. Klart! Roboten kör var 5:e minut. Vill du inte vänta: *Actions → Spelfabriken → Run workflow*.

Varför en lång kod? Koden står aldrig i repot, men sidan måste kunna kontrollera den, så en "fingeravtryck" av koden ligger i `games.json`. Med en kort kod (som 6 siffror) skulle någon kunna gissa sig fram till den. En lång kod med några ord går inte att gissa.

## Granska spelen (admin)

Öppna

```
https://edhb15.github.io/edwards-spel/?admin&code=DIN-KOD
```

(eller `…/edwards-spel/admin.html?code=DIN-KOD`). Koden tas bort från adressfältet direkt och sparas bara tills du stänger fliken, så den hamnar inte i historiken.

| Avdelning | Vad du kan göra |
|---|---|
| 🔍 Att granska | ▶ **Testa här** (spelet öppnas på sidan), ↗ Ny flik, ✅ **Godkänn**, ❌ Neka, 🔁 Bygg om |
| 🛠️ På väg | Idéer som väntar eller byggs just nu |
| 🌍 Publicerade i världen | 🗑️ Ta bort från världen, 🔁 Bygg om |
| 🗂️ Nekade, borttagna och misslyckade | 🔁 Bygg om (t.ex. om AI:n misslyckades) |

Knapparna gör inte ändringen direkt: de skickar ett signerat beslut som roboten utför vid nästa körning (oftast inom 5–10 minuter, sedan någon minut till för GitHub Pages). Sidan visar "väntar på roboten" så länge.
Skriver man fel kod står det **Fel kod.**

## Gränser och kostnad

- Varje spelare kan beställa **3 spel per dag**. Roboten bygger högst **3 per person och dag** (fler beställningar får beskedet att försöka i morgon) och högst **10 spel per dag** totalt (resten väntar i kön till nästa dag). Spel som admin bygger om räknas inte.
- Ett spel kostar ungefär **3–5 kr** (0,30–0,50 USD) i OpenRouter-krediter med standardmodellen. Med 10 spel om dagen blir det högst ungefär 1 000–1 500 kr i månaden, oftast mycket mindre. Sänk `AI_DAILY_LIMIT` eller sätt en kreditgräns på nyckeln om du vill vara säker. Vad varje spel kostade står i loggen för körningen (*Actions → Spelfabriken*) och på [openrouter.ai/activity](https://openrouter.ai/activity).
- Tar krediterna slut väntar spelen i kön tills du fyller på, de försvinner inte.
- Det tar oftast **5–15 minuter** från beställning till färdigt spel. GitHub kör ibland schemalagda jobb lite senare än var 5:e minut.
- GitHub stänger av schemalagda jobb i repon där inget har hänt på 60 dagar. Då startar du det igen under *Actions → Spelfabriken → Enable workflow*.

Valfria inställningar (**Settings → Secrets and variables → Actions → Variables**):

| Variabel | Standard | Betyder |
|---|---|---|
| `AI_DAILY_LIMIT` | `10` | Max antal spel som byggs per dag (svensk tid) |
| `AI_PER_PERSON_LIMIT` | `3` | Max antal spel per namn och dag |
| `AI_MODEL` | `anthropic/claude-opus-5.5` | Vilken modell på OpenRouter som bygger spelen. Namnet står på modellens sida på [openrouter.ai/models](https://openrouter.ai/models) |
| `AI_FALLBACK_MODEL` | `anthropic/claude-opus-4.8` | Modellen som tar över om den första inte svarar eller säger nej. `none` stänger av det |
| `AI_EFFORT` | `high` | Hur noga AI:n tänker: `low`, `medium`, `high`, `xhigh`, `max` (högre = bättre men dyrare) |
| `AI_MOCK` | – | Sätt till `1` för att testa hela flödet utan API-nyckel: då byggs ett litet testspel (fånga stjärnor) i stället |

## Säkerhet

- Spelen körs i en **sandlåda** (`<iframe sandbox>`) på `play.html`. De kan inte läsa resten av sidan, inte skicka något till internet (roboten lägger in en Content-Security-Policy i varje spel) och inte spara något mellan besöken.
- AI:n får tydliga regler: barnvänligt (från 7 år), inget blod, inga elaka saker om riktiga personer. Ber någon om ett känt spel (t.ex. Minecraft) blir det ett eget spel i samma stil, med egna namn och figurer. Går en idé inte alls att göra snäll byggs den inte (den hamnar under *Misslyckade* med en förklaring). Fula ord i namnet tas bort.
- **Inget spel syns i världen innan du har godkänt det.** Den som beställde spelet kan testa sitt eget spel innan dess (det står "Väntar på granskning" på det).
- Admin-besluten kan inte förfalskas utan koden, och samma beslut kan inte skickas igen.

## Filer

| Fil | Vad |
|---|---|
| `js/aifactory.js` | Spelfabriken i världen: beställa, Mina spel, Spelarnas spel |
| `play.html` | Spelar ett AI-spel i en sandlåda |
| `admin.html`, `js/admin.js` | Admin-sidan |
| `tools/ai-games/worker.mjs` | Roboten: läser idéer och beslut, ber AI:n (via OpenRouter) bygga spelen, skriver `games.json` |
| `tools/ai-games/prompt.mjs` | Instruktionerna till AI:n (ändra här om spelen ska bli annorlunda) |
| `.github/workflows/ai-games.yml` | Kör roboten var 5:e minut och sparar spelen i repot |
| `ai-games/games.json` | Listan över alla spel och deras status (skrivs av roboten) |
| `ai-games/state.json` | Robotens minne (räknare, använda beslut). Skrivs av roboten |
| `ai-games/games/<id>.html` | Spelen |
| `ai-games/lib/three.min.js` | three.js (för 3D-spel), så spelen inte behöver hämta något utifrån |

### Rader i `scores`

| Board | Betyder |
|---|---|
| `u:aq:<id>:<del>:<text>` | En idé. Texten (namn + beskrivning) delas upp på flera rader eftersom board får vara högst 60 tecken. `score` = antal delar, `name` = vem som beställde |
| `u:ab:<id>` | Roboten har börjat bygga spelet |
| `u:av:<id>:<beslut>:<tid>:<token>` | Ett admin-beslut (1 godkänn, 2 neka, 3 ta bort, 4 bygg om), signerat med admin-koden |
| `u:play:ai`, `u:time:ai` | Någon spelar ett AI-spel (räknas i live-flödet och för bossen) |

### Köra roboten själv

Roboten behöver bara Node 22 (inga paket att installera):

```bash
AI_MOCK=1 ADMIN_CODE=din-kod node tools/ai-games/worker.mjs
```

Med en riktig nyckel: sätt `OPENROUTER_API_KEY` i stället för `AI_MOCK=1`.
