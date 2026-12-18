# Arbetsregler

- Gissa aldrig. Säg vad du vet, och säg tydligt när du är osäker.
- Ändra bara det jag ber om. Ändra inget annat.
- Trianglarbudget: varje bana max ca 850 000 trianglar. Räkna innan du lägger till modeller och mät fps i `?debug` före och efter. Om fps sjunker mer än 1–2, stoppa och rapportera.
- Sänk aldrig grafiken (upplösning, modeller, effekter) utan att fråga mig.
- Innan push: lista exakt vad du har ändrat och vilka filer.
- Pusha bara när jag skriver "pusha".
- Visuella ändringar: ta själv en skärmbild och titta på den innan du säger att det är klart. Kör `node scripts/screenshot.mjs "<url-parametrar>" "<steg>" <prefix>` (se skriptets huvud; dev-servern på port 5199 måste köra), läs bilden i `screenshots/`, beskriv vad du ser, jämför med det som önskades (till exempel texturen i `public/vfx/`) och fixa tills det stämmer.
- Skärmbildsmappen `screenshots/` töms automatiskt av skriptet i början av varje körning, så bara den senaste körningens bilder finns kvar. Spara inget där som ska behållas.

# Enemy Test Arena och debugvisning (permanenta utvecklingsverktyg)

Använd dessa verktyg vid all utveckling av fiendernas AI, flygbeteenden och attacker, och för att mäta fps med en enda fiendetyp. Dev-servern ska köra på port 5199.

- Koden ligger i `src/devtools.ts` och `src/enemydebug.ts` och laddas från `src/main.ts` bara när `import.meta.env.DEV` är sant eller bygget gjorts med `VITE_DEVTOOLS=1`. Det ordinarie produktionsbygget (`npm run build`) innehåller varken testläget eller debugvisningen (kontrollerat: inga spår av `fiendetyp`, `enemydebug` eller tillståndsnamnen). Utan parametrarna kostar verktygen en `null`-koll per bildruta i dev-bygget och ingenting i produktion.
- Verktygen ändrar inte vanlig gameplay, AI eller fysik; de väljer bara vilka fiender som spawnar och visar information.

## URL-parametrar
- `?fiendetyp=enforcer|interceptor|gemini|hunter` (bara bana 1): bara den typen spawnar. Ingen vågmanus, ingen boss (kraftmätaren startar inte heller bossen), och förstörda fiender återspawnar. Stad, kamera, fysik, AI och gameplay är de riktiga. Typerna är `skold` (Enforcer), `spets` (Interceptor), `tvilling` (Gemini) och `fat` (Hunter).
- `&fiender=N`: antal fiender samtidigt (standard 11, högst 500).
- `&enemydebug`: skriver typ och AI-tillstånd vid varje fiende i bild. Enforcer visar Approach, Flank, Engage, Recover, Reposition eller Search (med "+dodge" under väjning). De andra typerna visar `standard AI` eller `dodge` tills de får egen hjärna.
- Kombinera gärna med `&ododlig` (odödlig spelare) och `&stad=medel` (samma stad som vid fps-mätning).

## Testlänkar (dev-servern på port 5199)
- Enforcer ensam: `http://localhost:5199/?fiendetyp=enforcer&fiender=1&enemydebug&ododlig`
- Tre Enforcers: `http://localhost:5199/?fiendetyp=enforcer&fiender=3&enemydebug&ododlig`
- Elva Enforcers (belastning): `http://localhost:5199/?fiendetyp=enforcer&fiender=11&enemydebug&ododlig`
- Samma för de andra typerna: byt `enforcer` mot `interceptor`, `gemini` eller `hunter`.
- Utan debugtexten: ta bort `&enemydebug`.

## Arbetsregler för verktygen
- Fiender-AI utvecklas och testas först i arenan innan den testas i ordinarie bana.
- Mät fps med arenan som med `?debug`: en fiendetyp, samma antal före och efter.
- Rapportera att debugvisningen och testläget inte får finnas kvar i produktionsbygget, och kontrollera det med ett produktionsbygge (`npx vite build --outDir <tillfällig mapp>`) när verktygen ändras.
