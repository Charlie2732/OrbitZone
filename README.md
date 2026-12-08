# Phantom Strike

Ett arkadskjutspel i webbläsaren: flyg ett voxelskepp med tröghet runt en cylinderbana, skjut fiender och se dem
spricka i glödande kuber. Allt (modeller, fiende, namn, ljud) är egna. Stilen är inspirerad av Resogun.

## Köra

```bash
npm install
npm run dev -- --host   # öppna adressen på dator och mobil
npm test                # enhetstester
npm run build           # bygger till dist/
```

## Styrning

| | Dator | Mobil |
|---|---|---|
| Flyga | pilarna eller WASD | dra i vänstra delen av skärmen |
| Skjuta åt vänster / höger | Z / X, oavsett hur du flyger | ◀ / ▶ nere till höger |
| Skjuta dit skeppet tittar | mellanslag, Enter, J, K eller musknapp på spelytan | – |
| Panel | `P` | – |

## Testparametrar i adressen

- `?debug` – visar justeringspanelen direkt
- `?fiender=N` – starta med N fiender (0–500)
- `?ododlig` – skeppet förstörs inte
- `?skepp=pil` eller `?skepp=klinga` – välj skepp (Pil är standard)
- Kombinera: `?debug&fiender=50&ododlig`

## Justera känslan

Alla värden som påverkar känslan finns i `src/tuning.ts` och går att ändra live i panelen. Hittar du bra värden:
skriv in dem som nya standardvärden där.

## Koden i korthet

| Fil | Gör |
|---|---|
| `src/main.ts` | startar allt, kör loopen (fast 120 Hz simulering) |
| `src/tuning.ts` | alla justerbara känslovärden |
| `src/world.ts` | cylindermatte (vinkel + höjd, ingen söm) |
| `src/entities.ts` | skepp, fiender, skott, kollisioner |
| `src/particles.ts` | explosionsfragment |
| `src/render.ts` | Three.js: instanserade kuber, bloom, skärmskakning |
| `src/quality.ts` | sänker partiklar/upplösning/glow om fps blir för låg |
| `src/voxels.ts` | modellerna |
| `src/input.ts`, `src/audio.ts`, `src/panel.ts`, `src/params.ts` | indata, syntetiserat ljud, panel, URL |

## Publicera

Push till `main` kör `.github/workflows/deploy.yml` som testar, bygger och publicerar till GitHub Pages.
Aktivera i repots inställningar: Pages → Source: GitHub Actions.

## Musik

Banans musik är filen `public/musik/the-final-frontier.mp3` ("The Final Frontier", uppladdare x-cool41205, nedladdad från Pixabay). Kontrollera licensvillkoren på nedladdningssidan innan spelet delas vidare. Musik av/på med **M**, volym under Ljud i panelen (P).

## Tillkännagivanden

Skeppsmodell (Meshy AI, CC BY 4.0) och musik: se [CREDITS.md](CREDITS.md).
