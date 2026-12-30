# Servern för Palmera Bay

En liten server som skickar vidare var alla är, deras skott och explosioner och håller reda på vilka hus som är skadade och nere. GitHub Pages kan bara visa filer, så servern måste ligga någon annanstans: här på [Cloudflare Workers](https://workers.cloudflare.com), som har en gratisplan. Alla är anslutna till ett och samma "Durable Object" (`World` i `worker.mjs`).

## Starta den (en gång)

1. Gå till https://dash.cloudflare.com och logga in. Det går med GitHub, Google, Apple eller e-post.
2. Välj **Workers & Pages → Create → Import a repository** (knapparna kan heta lite olika), koppla GitHub och välj det här repot.
3. Fyll i:
   - **Project name:** `palmera-bay`
   - **Root directory** (kan ligga under avancerade inställningar): `server/palmera-bay`
   - **Build command:** lämna tomt. **Deploy command:** `npx wrangler deploy`
   - Grenen ska vara `main`, så ändringarna måste vara där först.
4. Cloudflare visar adressen, ungefär `https://palmera-bay.DITT-NAMN.workers.dev`. Öppna den med `/health` efter. Det ska stå `"ok":true`.
5. Skriv in adressen som `palmeraServer` i `games/palmera-bay/js/config.js`, med `wss://` först och `/ws` sist, och höj `?v=` i `index.html`.

Sedan uppdateras servern av sig själv när något ändras på `main`. Spelarna kopplas då om efter ett par sekunder. Hus som är nere finns kvar.

Sidorna som får ansluta står i `wrangler.jsonc` (`ALLOWED_ORIGINS`).

## Gränser

**Cloudflares gratisplan** räcker till ungefär 50 speltimmar om dagen, alla spelare ihopräknade. Tar det slut spelar man ensam tills nästa dag (midnatt UTC). Det kostar aldrig något om man inte själv byter plan.

## Namnen

Högst 12 tecken. Namn med ord från listan `BAD` i `worker.mjs` visas inte (samma lista som i spelets `js/rubies.js`).

## Fusk

Den som skjuter avgör om det blev träff, så någon som ändrar i koden kan fuska. Servern begränsar hur mycket skada, hur långt och hur ofta.

## Prova på egen dator

```bash
cd server/palmera-bay && npm ci && npm run dev
```

Starta spelet från en lokal webbserver och lägg till `?server=ws://localhost:8787/ws` i adressen. `npm test` provar servern.
