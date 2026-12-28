# Servern för Palmera Bay

En liten server som skickar vidare var alla är, deras skott och explosioner, håller reda på vilka hus som är skadade och nere, och sköter chatten. GitHub Pages kan bara visa filer, så servern måste ligga någon annanstans: här på [Cloudflare Workers](https://workers.cloudflare.com), som har en gratisplan. Alla är anslutna till ett och samma "Durable Object" (`World` i `worker.mjs`).

## Starta den (en gång)

1. Skapa en nyckel på https://openrouter.ai/settings/keys. Sätt gärna en gräns för hur mycket den får kosta.
2. Gå till https://dash.cloudflare.com och logga in. Det går med GitHub, Google, Apple eller e-post.
3. Välj **Workers & Pages → Create → Import a repository** (knapparna kan heta lite olika), koppla GitHub och välj det här repot.
4. Fyll i:
   - **Project name:** `palmera-bay`
   - **Root directory** (kan ligga under avancerade inställningar): `server/palmera-bay`
   - **Build command:** lämna tomt. **Deploy command:** `npx wrangler deploy`
   - Grenen ska vara `main`, så ändringarna måste vara där först.
5. När den är klar: öppna **Settings → Variables and Secrets** för `palmera-bay`, lägg till `OPENROUTER_API_KEY` med typen **Secret** och tryck på Deploy. **Skriv aldrig nyckeln i någon fil i repot.**
6. Cloudflare visar adressen, ungefär `https://palmera-bay.DITT-NAMN.workers.dev`. Öppna den med `/health` efter. Det ska stå `"chat":true`.
7. Skriv in adressen som `palmeraServer` i `games/palmera-bay/js/config.js`, med `wss://` först och `/ws` sist, och höj `?v=` i `index.html`.

Sedan uppdateras servern av sig själv när något ändras på `main`. Spelarna kopplas då om efter ett par sekunder. Hus som är nere och avstängningar finns kvar.

**Fungerar inte chatten?** Skriv något i chatten och öppna `/health` direkt efteråt. Där står vad som är fel vid `problem`, till exempel att nyckeln inte fungerar (401) eller att [openrouter.ai/settings/privacy](https://openrouter.ai/settings/privacy) inte tillåter gratismodellerna (404).

## Inställningar (Variables and Secrets på Cloudflare)

| Namn | Vad |
| --- | --- |
| `OPENROUTER_API_KEY` | Nyckeln (Secret). Utan den fungerar allt utom chatten. |
| `CHAT_MODEL` | Modellen som läser meddelandena; flera med komma emellan är reserver. Från början gratismodeller. |

Sidorna som får ansluta står i `wrangler.jsonc` (`ALLOWED_ORIGINS`).

## Gränser

**Cloudflares gratisplan** räcker till ungefär 50 speltimmar om dagen, alla spelare ihopräknade. Tar det slut spelar man ensam tills nästa dag (midnatt UTC). Det kostar aldrig något om man inte själv byter plan.

**Gratismodellerna på OpenRouter** har en gräns: ungefär 20 frågor i minuten och 50 om dagen för hela kontot (1000 om dagen om man någon gång har köpt för 10 dollar). När den är nådd går det inte att chatta, för inget skickas utan att ha lästs. Är ni många är en billig betalmodell bättre: välj en på openrouter.ai/models och skriv dess namn i `CHAT_MODEL`.

## Vad som skickas till OpenRouter

Texten i meddelandet, de tre senaste meddelandena från samma person (för att hitta elaka ord som delats upp) och namnet man valt. Inget annat. Meddelandena sparas inte av servern. Den sparar vilka hus som är skadade, och vilka som är avstängda (webbläsarens hemliga nummer och nätverkets adress) tills avstängningen är slut.

## Avstängningen

Fem minuter räknas av servern per webbläsare. Den som kommer med en ny webbläsare från samma nätverk under tiden är också avstängd, så att man inte kan komma undan. De som redan spelade därifrån påverkas inte.

## Fusk

Den som skjuter avgör om det blev träff, så någon som ändrar i koden kan fuska. Servern begränsar hur mycket skada, hur långt och hur ofta. Chatten och de fem minuterna avgörs bara av servern.

## Prova på egen dator

Skriv `OPENROUTER_API_KEY=din-nyckel` i filen `.dev.vars` här (den hamnar inte i repot), och sedan:

```bash
cd server/palmera-bay && npm ci && npm run dev
```

Starta spelet från en lokal webbserver och lägg till `?server=ws://localhost:8787/ws` i adressen. `npm test` provar servern med en låtsas-AI.
