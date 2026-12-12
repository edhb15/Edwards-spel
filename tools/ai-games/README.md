# Spelfabriken – AI bygger spelen som spelarna beskriver

I världen finns en ny byggnad, **🤖 Spelfabriken** (längst ner, under Mitt rum), och en knapp **🤖 Bygg ett spel** i menyn.
Där skriver man ett namn och beskriver spelet man vill ha. Admin säger OK till idén (eller tar bort den), en AI bygger spelet via [OpenRouter](https://openrouter.ai) (som standard de gratis modellerna Muse Ember 1.1 från Meta och, som reserv, Flint 1.1 från Recursive), och sedan granskar admin det.
Godkända spel får en egen spelautomat i världen, bredvid fabriken, och syns i **Alla spel**.

```
Spelare beskriver ett spel ─► rader i Supabase ─► Admin: 💡 ✅ Bygg spelet  (eller 🗑️ Ta bort idén)
                                                     │
                                                  roboten (GitHub Actions, var 5:e minut)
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
   | `OPENROUTER_API_KEY` | En API-nyckel från [openrouter.ai/keys](https://openrouter.ai/keys). De gratis modellerna kostar inget, så kontot behöver inga krediter (men det får inte ha minussaldo). |
   | `ADMIN_CODE` | Din hemliga admin-kod, t.ex. `pingvin-raket-mango-47`. **Välj en lång kod** (minst 12 tecken, gärna några ord) – inte bara siffror som `123123`. |

   Skriv aldrig koden eller nyckeln i någon fil i repot – bara som hemligheter.

   Kolla också [openrouter.ai/settings/privacy](https://openrouter.ai/settings/privacy): gratismodellerna körs av företag som kan spara det som skickas till dem (se *Integritet* nedan). Om inställningarna där inte tillåter det hittar OpenRouter ingen modell, och spelen väntar i kön (det står i loggen för körningen).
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
| 💡 Nya idéer – väntar på ditt OK | ✅ **Bygg spelet** eller 🗑️ **Ta bort idén**. En borttagen idé byggs aldrig och texten sparas inte |
| 🔍 Att granska | ▶ **Testa här** (spelet öppnas på sidan), ↗ Ny flik, ✅ **Godkänn**, ❌ Neka, 🔁 Bygg om |
| 🛠️ På väg | Idéer som väntar på roboten eller byggs just nu. 🗑️ Ta bort idén går fortfarande |
| 🌍 Publicerade i världen | 🗑️ Ta bort från världen, 🔁 Bygg om |
| 🗂️ Nekade, borttagna och misslyckade | 🔁 Bygg om (t.ex. om AI:n misslyckades) |

**Nya idéer kollar du först** (så är det från början): inget byggs förrän du har tryckt ✅ Bygg spelet. Spelaren ser "Admin kollar din idé först". Är du borta en tid kan du trycka **Bygg direkt i stället** högst upp på sidan; då bygger roboten alla nya idéer själv (även de som väntar), och du kan fortfarande neka spelen efteråt. Samma knapp slår på det igen. Idéer som ingen har sagt OK till på 7 dagar försvinner.

Knapparna gör inte ändringen direkt: de skickar ett signerat beslut som roboten utför vid nästa körning (oftast inom 5–10 minuter, sedan någon minut till för GitHub Pages). Sidan visar "väntar på roboten" så länge.
Skriver man fel kod står det **Fel kod.**

## Gränser och kostnad

- Varje spelare kan beställa **3 spel per dag**. Roboten bygger högst **3 per person och dag** (fler beställningar får beskedet att försöka i morgon) och högst **10 spel per dag** totalt (resten väntar i kön till nästa dag). Spel som admin bygger om räknas inte.
- **Det är gratis** med standardmodellerna (de slutar på `:free`), och reservmodellen är också gratis, så det kan aldrig kosta något. Byter du `AI_MODEL` till en modell som inte är gratis kostar varje spel krediter, och då syns kostnaden i loggen för körningen (*Actions → Spelfabriken*) och på [openrouter.ai/activity](https://openrouter.ai/activity).
- Gratismodellerna har gränser hos OpenRouter: **20 anrop i minuten och 50 om dagen** (1 000 om dagen om kontot någon gång har köpt krediter för minst 10 dollar). Roboten gör högst ett anrop per spel och bygger högst 10 spel om dagen, så det räcker. Blir det ändå fullt väntar spelen i kön till nästa körning, de försvinner inte.
- Gratismodellerna är mindre och snabbare än de stora betalmodellerna, så spelen kan bli enklare. Vill du ha bättre spel kan du sätta `AI_MODEL` till t.ex. `anthropic/claude-opus-5.5` (kostar ungefär 3–5 kr per spel).
- Det tar oftast **5–15 minuter** från ditt OK (eller från beställningen, om idéer byggs direkt) till färdigt spel. GitHub kör ibland schemalagda jobb lite senare än var 5:e minut.
- GitHub stänger av schemalagda jobb i repon där inget har hänt på 60 dagar. Då startar du det igen under *Actions → Spelfabriken → Enable workflow*.

Valfria inställningar (**Settings → Secrets and variables → Actions → Variables**):

| Variabel | Standard | Betyder |
|---|---|---|
| `AI_DAILY_LIMIT` | `10` | Max antal spel som byggs per dag (svensk tid) |
| `AI_PER_PERSON_LIMIT` | `3` | Max antal spel per namn och dag |
| `AI_MODEL` | `meta/muse-ember-1.1:free` | Vilken modell på OpenRouter som bygger spelen. Namnet står på modellens sida på [openrouter.ai/models](https://openrouter.ai/models) |
| `AI_FALLBACK_MODEL` | `recursive/flint-v1.1:free` | Modellen som tar över om den första inte svarar, är full eller säger nej. `none` stänger av det. Välj en gratismodell (`:free`) om det ska förbli gratis |
| `AI_EFFORT` | `high` | Hur noga AI:n tänker: `low`, `medium`, `high`, `xhigh`, `max` (högre = bättre men långsammare, och dyrare på betalmodeller) |
| `AI_MOCK` | – | Sätt till `1` för att testa hela flödet utan API-nyckel: då byggs ett litet testspel (fånga stjärnor) i stället |

## Säkerhet

- Spelen körs i en **sandlåda** (`<iframe sandbox>`) på `play.html`. De kan inte läsa resten av sidan, inte skicka något till internet (roboten lägger in en Content-Security-Policy i varje spel) och inte spara något mellan besöken.
- AI:n får tydliga regler: barnvänligt (från 7 år), inget blod, inga elaka saker om riktiga personer. Ber någon om ett känt spel (t.ex. Minecraft) blir det ett eget spel i samma stil, med egna namn och figurer. Går en idé inte alls att göra snäll byggs den inte (den hamnar under *Misslyckade* med en förklaring). Fula ord i namnet tas bort.
- **Ingen idé byggs innan du har sagt OK** (om du inte har valt *Bygg direkt*), och dumma idéer kan du ta bort innan de blir spel.
- **Inget spel syns i världen innan du har godkänt det.** Den som beställde spelet kan testa sitt eget spel innan dess (det står "Väntar på granskning" på det).
- Admin-besluten kan inte förfalskas utan koden, och samma beslut kan inte skickas igen.

## Integritet

- Det som skickas till AI:n är spelets namn och beskrivningen som spelaren skrev. **Spelarens namn skickas inte**: AI:n skriver `{{NAMN}}` på startskärmen och roboten fyller i namnet själv efteråt.
- Gratismodellerna körs av andra företag (just nu Google och Meta för Muse Ember, Recursive för Flint). Gratistjänster får ofta spara och använda det som skickas till dem. Därför står det i Spelfabriken att man inte ska skriva riktiga namn eller något hemligt i beskrivningen. Vilka företag som får användas styr du på [openrouter.ai/settings/privacy](https://openrouter.ai/settings/privacy).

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
| `u:av:<id>:<beslut>:<tid>:<token>` | Ett admin-beslut (1 godkänn, 2 neka, 3 ta bort från världen, 4 bygg om, 5 ta bort idén, 6 OK till idén, 7/8 med id `config`: bygg nya idéer direkt / kolla dem först), signerat med admin-koden |
| `u:play:ai`, `u:time:ai` | Någon spelar ett AI-spel (räknas i live-flödet och för bossen) |

### Köra roboten själv

Roboten behöver bara Node 22 (inga paket att installera):

```bash
AI_MOCK=1 ADMIN_CODE=din-kod node tools/ai-games/worker.mjs
```

Med en riktig nyckel: sätt `OPENROUTER_API_KEY` i stället för `AI_MOCK=1`.
