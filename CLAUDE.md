# Arbetsregler

- Gissa aldrig. Säg vad du vet, och säg tydligt när du är osäker.
- Ändra bara det jag ber om. Ändra inget annat.
- Trianglarbudget: varje bana max ca 850 000 trianglar. Räkna innan du lägger till modeller och mät fps i `?debug` före och efter. Om fps sjunker mer än 1–2, stoppa och rapportera.
- Sänk aldrig grafiken (upplösning, modeller, effekter) utan att fråga mig.
- Innan push: lista exakt vad du har ändrat och vilka filer.
- Pusha bara när jag skriver "pusha".
- Visuella ändringar: ta själv en skärmbild och titta på den innan du säger att det är klart. Kör `node scripts/screenshot.mjs "<url-parametrar>" "<steg>" <prefix>` (se skriptets huvud; dev-servern på port 5199 måste köra), läs bilden i `screenshots/`, beskriv vad du ser, jämför med det som önskades (till exempel texturen i `public/vfx/`) och fixa tills det stämmer.
- Skärmbildsmappen `screenshots/` töms automatiskt av skriptet i början av varje körning, så bara den senaste körningens bilder finns kvar. Spara inget där som ska behållas.
