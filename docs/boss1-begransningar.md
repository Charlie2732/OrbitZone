# Bana 1:s tefat: kvarstående begränsningar

Gäller Plasma Burst, den taktiska rörelsen och väjningen (version efter commit "feat: implement stage 1 Plasma Burst, aggressive tactical AI and improved evasive maneuvers").

## Väjning
- Mitt i ett platsbyte har bossen så lite tid kvar när ett skott upptäcks (ca 0,35 s i stället för ca 0,5 s) att ingen väjning hinner undan. Den avstår då. I väjningstestet (150 frön, taktik på) genomfördes 85 av 139 möjligheter, alla 85 lyckades, 54 avstods (39 %). Med taktiken av avstods 0.
- Följden är att bossen är lättare att träffa medan den flyger än när den står still. Det är avsiktligt (spelaren ska ha chanser) men ej mätt i riktigt spel.
- Högre väjningsacceleration (64–80) gav inget bättre resultat; gränsen är tiden, inte accelerationen.
- Bossen sänker sin fart i sidled (30 %) och höjd (20 %) i ca 0,5 s när ett skott som skulle träffa upptäckts. Inget annat bromsar den.

## Plasma Burst
- Salvan hinner ikapp en spelare som flyger bort i full fart. Solfjädern och gardinen (långsammare) hinner bara ikapp en som flyger bort i lägre fart; mot full fart väljer bossen salvan.
- Inget ljud ännu (`enemyShot` hoppar över 'burst').
- Grafiken är verifierad i spel av användaren, men ingen skärmdump togs av Claude under utvecklingen.
- Bossen kan ha rört sig så att solfjäder/gardin inte går att lägga vid avfyrning; då skjuts en salva i stället.

## Rörelse
- Bossen ligger i spelarens skottlinje mindre än förr (stillastående spelare: ca 15–25 % av tiden mot 55–60 % förut). Spelaren kan skjuta bakåt och lodrätt, men bossen är mindre av en stillastående måltavla.
- Ändrade defaultvärden som kan justeras i `?debug`: kryssfart 12, acceleration 26, återhämtning 0,9 s, väjchans 0,5, väjningsacceleration 52, vilor (Beam 1,5 s, Burst 2 s, Tractor 16,5 s, Ambush 18 s).

## Instabilt test
- `tests/unit/stage2.test.ts` ("sandstormens vindbyar och sköldskytten > skytten kommer först efter 30 s, och två i sista fasen", rad ca 119) föll i vissa hela körningar (`expected +0 to be 1`) men gick igenom när filen kördes ensam och i flera andra hela körningar. Det rör bana 2 och inte bossen. Orsaken är inte utredd; testet bör undersökas separat (misstanke: slump eller tid i skyttens uppkomst).
- Vid slutlig regression (3 hela körningar efter varandra) gick alla 506 tester igenom.

## Prestanda
- Simuleringen: 128 µs/tick (utan Burst och taktik) mot 133 µs/tick (allt på), medel över 3 x 60 s. Enstaka tick-toppar (50–140 ms) syns i båda och är JIT/GC-brus i testkörningen.
- Flest samtidiga Burst-skott: 4. Varje skott ritas som ca 14 partiklar, alltså ca 60 av 6000 i partikelpoolen. Inga nya modeller eller trianglar.
- fps kunde inte mätas i denna miljö (headless med programvaru-GL gav 0,7 fps, ej jämförbart). Användaren har speltestat på sin Intel HD 520 och godkänt.
