# Servern för Palmera Bay

En liten Node-server som skickar vidare var alla är, deras skott och explosioner, håller reda på vilka hus som är skadade och nere, och sköter chatten. GitHub Pages kan bara visa filer, så servern måste ligga någon annanstans: här på [Render](https://render.com).

## Starta den (en gång)

1. Skapa en nyckel på https://openrouter.ai/settings/keys. Sätt gärna en gräns för hur mycket den får kosta.
2. På Render: **New → Blueprint**, välj det här repot. `render.yaml` läses från huvudgrenen (`main`), så ändringarna måste vara där, eller så väljer du grenen.
3. Klistra in nyckeln när Render frågar efter `OPENROUTER_API_KEY`. **Skriv aldrig nyckeln i någon fil i repot.**
4. När den är igång: öppna `https://edhb15-palmera-bay.onrender.com/health`. Det ska stå `"chat":true`.
5. Om Render gav servern en annan adress: ändra `palmeraServer` i `games/palmera-bay/js/config.js` (den börjar med `wss://` och slutar med `/ws`) och höj `?v=` i `index.html`.

På gratisplanen somnar servern när ingen spelar. Den första som kommer kan få vänta ungefär en minut ("Connecting…"); man kan spela så länge. När servern startar om är alla hus hela igen, och ingen är avstängd från chatten.

## Inställningar (Environment på Render)

| Namn | Vad |
| --- | --- |
| `OPENROUTER_API_KEY` | Nyckeln. Utan den fungerar allt utom chatten. |
| `CHAT_MODEL` | Modellen som läser meddelandena; flera med komma emellan är reserver. Från början gratismodeller. |
| `ALLOWED_ORIGINS` | Sidorna som får ansluta. |

**Gratismodellerna har en gräns:** ungefär 20 frågor i minuten och 50 om dagen för hela kontot (1000 om dagen om man någon gång har köpt för 10 dollar). När den är nådd går det inte att chatta, för inget skickas utan att ha lästs. Är ni många är en billig betalmodell bättre: välj en i listan på openrouter.ai/models och skriv dess namn i `CHAT_MODEL`.

## Vad som skickas till OpenRouter

Texten i meddelandet, de tre senaste meddelandena från samma person (för att hitta elaka ord som delats upp) och namnet man valt. Inget annat. Ingenting sparas av servern.

## Avstängningen

Fem minuter räknas av servern per webbläsare. Den som kommer med en ny webbläsare från samma nätverk under tiden är också avstängd, så att man inte kan komma undan. De som redan spelade därifrån påverkas inte.

## Fusk

Den som skjuter avgör om det blev träff, så någon som ändrar i koden kan fuska. Servern begränsar hur mycket skada, hur långt och hur ofta. Chatten och de fem minuterna avgörs bara av servern.

## Prova på egen dator

```bash
cd server/palmera-bay && npm ci && OPENROUTER_API_KEY=din-nyckel npm start
```

Starta sedan spelet från en lokal webbserver och lägg till `?server=ws://localhost:8787/ws` i adressen. `npm test` provar servern med en låtsas-AI.
