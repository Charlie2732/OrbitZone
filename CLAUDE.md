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

# Teknisk skuld: slumpberoende tester

- Flera enhetstester använder `Math.random` utan eget fast slumpfrö, så utfallet beror på var slumpströmmen ligger (hur många `Math.random`-anrop tidigare tester i samma fil har gjort). Kända instabila tester: `tests/unit/stage2.test.ts` ("skytten kommer först efter 30 s, och två i sista fasen") och `tests/unit/triangles.test.ts` ("vaktar en kristall du inte har hämtat", höjdkontrollen `Math.abs(e.y - c.y) < 3` har liten marginal: nominellt ca 2,86 mot gränsen 3). Dessutom föll en gång "byter flygriktning (eller spawnar om) bara när de är utom bild", ej reproducerat.
- Undersökt 2026-12-18 med seedad `Math.random` mot före-Enforcer-versionen (`acb7401`) och nuvarande: stage2-felet finns också före Enforcers AI (frö 10). Kristallvaktstestet passerar ensamt men föll på 3 av 22 fröer i hela filen i nuvarande version; i de fallen är hjärnan aldrig aktiv och banan är identisk med före-versionen, så Enforcers AI är inte orsaken. Slumpkällan som flyttar höjden är inte funnen.
- Åtgärd senare: ge varje test oberoende och reproducerbara slumpfrön (till exempel en seedad `Math.random` i en vitest-setup per test) innan testernas toleranser ses över. Ändra inte toleranser eller spelkod för att få testerna att passera utan att först ha den orsaken klarlagd.

# Alien Enforcer (bana 1, typ `skold`): godkänd design och spelmekanik

Manuellt testad och godkänd av användaren. Koden: `src/enforcerai.ts` (hjärnan), `src/entities.ts` (grenen `isEnf`, `releaseBolt`, attackplatser), `src/render.ts` (skott, laddning, mynningsblixt) och `src/audio.ts` (ljud). Gäller bara Enforcer på bana 1; Interceptor, Gemini, Hunter, bossar och andra banor är orörda (`skold` på bana 2 och 4 och i `?robot` använder fortfarande det gamla skottet).

## Hjärnan (steg A)
- Tillstånd: Approach, Flank, Engage, **Charge**, Recover, Reposition, Search. Beslut ca 5 Hz (0,2 s), förskjutna per individ; rörelsen räknas fram varje bildruta. Inga allokeringar efter att hjärnan skapats.
- Personlighet slumpas en gång per individ (seed = `e.phase`): aggressivitet, tålamod, vikt (tröghet), försiktighet, träffsäkerhet och boltens fart. Samma seed ger samma individ.
- Taktik: skär av din färdriktning, trycker på framför nosen eller följer vid sidan (aldrig samma anfallssätt två gånger i rad). Tung acceleration och mjuk inbromsning, tyngre lutning och girning i renderingen (`heavy`-flaggan i `writeTriangle`).
- Cloak: hjärnan läser bara `Game.perceive()`, aldrig skeppets verkliga läge, väjningsskydd eller Raptors immunitet. Osynlig: Search (loiter kring senast sedda). Laddningen avbryts, eller en redan laddad bolt avfyras mot senast KÄNDA läge, aldrig mot det dolda. Cloak och Perfect Cloak bevaras.
- Kristallvakt: vaktar en Enforcer en kristall gäller den gamla flockregeln.

## Heavy Plasma Bolt (steg B)
- Enforcer har en enda karakteristisk attack; variationen kommer från position, timing, precision och personlighet.
- Förlopp: Engage (position 10–26 enheter, höjdskillnad högst 9, personlig nedkylning 3–10 s) → **Charge 0,7–0,9 s** (saktar in, glödande pipor, laddljud) → **ett skott** från vänster eller höger pipa (alternerar, mynningsblixt, avfyrningsljud) → **Recover 1,2–1,8 s sårbar, utan väjning** → Reposition.
- Skottet: ny skottsort `tung`, fart 11–13 enheter/s (individuell), träffradie 0,3 = den synliga kärnan (inte glöden), en träff som övriga skott. Ritas med befintliga `puff()`-partiklar: skarp vitvarm kärna, kontrollerad rödglöd, tät tapererad svans och korta bågar. Ingen ny mesh, draw call eller ljuskälla.
- Sikte: prediktivt (din uppfattade fart gånger flygtid, högst 1,2 s) med personlig ledfaktor 0,6–1,0. Målet låses ca 0,25 s före avfyring (en tydlig kursändring ger miss), litet felsikte (0,35–1,55 enheter) och 12 % av skotten bedöms fel med flit (siktar på låst läge utan ledning).
- Vapenpositioner (modellens normaliserade enhet, `ENF_MUZZLE_FWD` 0,44 och `ENF_MUZZLE_UP` 0,22 i `enemies.ts`): två pipor uppe och nere på nosen, skala `enforcerScale()`.
- Rättvisa med flera: attackplatser (en Enforcer laddar åt gången, två när 8 eller fler lever), minst 0,9 s mellan avfyringar, högst 3 bolter samtidigt (annars väntar laddningen). Väntande Enforcers fortsätter manövrera taktiskt.
- Ljud (procedurellt i `audio.ts`): `playEnforcerCharge` (0,8 s stigande såg med sub och öppnande filter, via hooken `enforcerCharge`, högst två åt gången) och `playEnforcerFire` (tung låg smäll med fallande vinande).
- Tester: `tests/unit/enforcerai.test.ts` (hjärnan) och `tests/unit/enforcerattack.test.ts` (laddtid, ett skott, Recover, fart, Cloak); `ship.test.ts` och `triangles.test.ts` anpassade till laddningen.

## Mätning
- Användarens Intel HD 520 ger ca 21 fps i spelet (mätt av användaren efter fas B). Headless A/B med 11 Enforcers (`ab.mjs`, ±1–1,5 fps brus) visade ingen försämring mot före fas B. Spelet är GPU-bundet (CPU ca 30 %).
- Teknik att använda vid fortsatt arbete: Enemy Test Arena (`?fiendetyp=enforcer&fiender=N&enemydebug`, se avsnittet ovan).

# Alien Interceptor (bana 1, typ `spets`): fas A, manuellt godkänt flygbeteende

Manuellt testad av användaren: flygbeteendet är betydligt bättre, kollisionerna har minskat, enstaka kollisioner när spelaren själv korsar flygbanan är acceptabla. Koden: `src/interceptorai.ts` (hjärnan), `src/entities.ts` (grenen `isInt`, attackplatser `intAtt`), `src/render.ts` (`agile`-flaggan i `writeTriangle`), `src/enemydebug.ts` (tillståndsnamn). Gäller bara Interceptor på bana 1. Enforcer, Gemini, Hunter, bossar och andra banor är orörda.

## Hjärnan
- Tillstånd: Stalk, Setup, Strike, Break, Recover, Search. Beslut ca 5 Hz (förskjutna per individ), styrning varje bildruta med dt-baserad tidskonstant (fps-oberoende, testat vid 21/60/120). Inga allokeringar efter att hjärnan skapats.
- Personlighet slumpas en gång per individ (seed = `e.phase`): aggressivitet, risk, vighet, precision, reaktion, tålamod. Strike-fart 20–25 u/s (individuell), Stalk-fart 13–20 u/s.
- Attackplatser: högst två samtidiga Setup/Strike, minst 1,2 s mellan nya attacker. Recover efter hårda avbrott, utan väjning. Ingen Squad ännu.
- Vapnet är oförändrat (`fireTriangle`, skottsort `lang`) men avfyras nu bara under Strike. Det ersätts i fas B av ett unikt grönt plasmavapen.
- Cloak och Perfect Cloak: hjärnan läser bara `Game.perceive()`. Osynlig: Break/Search, inget nytt Strike.

## Säkerhetsmarginal (justerad efter manuellt test)
- Redan i Setup (igen vid Setups slut och när linjen låses, 28 enheter före) förutsägs din höjd vid passagen och minst `INT_MIN_PASS` = 3,5 enheter rum krävs på någon sida. Annars avbryts anfallet: ny vinkel och ny höjdnivå (Stalk), eller kontrollerat Break om Strike redan pågår.
- Planerad sida behålls (ingen växling). I ett låst anfall är planen den enda styrsignalen; avböjningen (förutsägelse 0,8 s framåt, räckvidd ca 5 enheter, tak 14 u/s) går åt samma håll. I övriga tillstånd böjer den av i höjd.
- Riktningsbyte högst var 0,6 s (`dirT`), nytt frö behåller nosens riktning.
- Träffytor och kollisionsregler är oförändrade; spelaren kan fortfarande kollidera genom att flyga in i dess färdväg.

## Tester och kvarstående problem
- `tests/unit/interceptorai.test.ts`: Strike-fart, passagemarginal >3,5, fps-oberoende, attackplatser, Recover, Cloak, inga kontakter mot flygande skepp. Passerade vid senaste körningarna.
- Enforcers tester (`enforcerai`, `enforcerattack`) passerade på 12 fröer, både före Interceptor och nu: Enforcer opåverkad.
- **Flyttat till fas B (vapnet ersätts):** `triangles.test.ts` "skjuter riktade skott rakt fram bara när spelaren ligger framför nosen på samma höjd" (förutsätter det gamla vapnets beteende; min omskrivning faller på alla fröer 1–12 och är ej löst) och `ship.test.ts` "varje typ skjuter sitt eget vapen" för `spets` (förväntar skott inom 0,05 s, men Interceptor skjuter nu bara under Strike). Testkraven är inte sänkta och testerna är inte dolda; de faller tills fas B.
- **Osäkert:** `triangles.test.ts` "Interceptor byter riktning kontrollerat…" föll på fröna 4–6 före `dirT`-spärren men inte på 1–12 efteråt. Vi vet inte om orsaken var fladder eller tidsgränsen (höjd till 60 s, kravet oförändrat); behöver seedad bekräftelse. "rör sig åt sin riktning" föll en gång (frö 9), ouppklarat.
- Kända sedan tidigare, finns också före Interceptor: "skjuter dit du är på väg, inte dit du är" och "vaktar en kristall du inte har hämtat" (se teknisk skuld ovan).
- Ingen full testsvit är körd efter de sista ändringarna. FPS: en enda mätning (11 Interceptors, 25,4 fps) i nivå med tidigare.
