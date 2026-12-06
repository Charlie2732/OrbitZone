---

description: "Uppgiftslista för OrbitZone – kärnkänsla"
---

# Tasks: OrbitZone – kärnkänsla

**Input**: `specs/001-orbitzone-core-feel/` (plan.md, spec.md, research.md, data-model.md, contracts/url-and-panel.md, quickstart.md)

**Prerequisites**: plan.md, spec.md

**Tests**: Planen anger Vitest endast för ren logik (vinkelmatte, URL-parametrar, tröghet, adaptiv kvalitet). Känsla och fps verifieras manuellt enligt quickstart.md.

**Format**: `- [ ] T### [P?] [US?] Beskrivning med filsökväg`. `[P]` = kan göras parallellt (andra filer, inga oklara beroenden).

**Princip**: Varje känslovärde läses från `TUNING` (src/tuning.ts) varje bildruta, aldrig hårdkodat (konstitution III). Inga allokeringar per bildruta i spelloopen (II). Inga beroenden utöver `three`, `lil-gui`, `vite`, `vitest` (V).

## Phase 1: Setup

- [X] T001 Skapa Vite + TypeScript-projekt (strict) i repots rot: `package.json` (skript: dev, build, preview, test), `tsconfig.json`, `index.html` med en fullskärms-canvas och en tom `src/main.ts`
- [X] T002 Installera beroenden `three`, `lil-gui`, `@types/three` samt dev: `vite`, `typescript`, `vitest`
- [X] T003 [P] Skapa `vite.config.ts` med `base: './'` (research 15)
- [X] T004 [P] Skapa `.gitignore` (node_modules, dist) i repots rot
- [X] T005 [P] Skapa GitHub Actions-flödet `.github/workflows/deploy.yml` som bygger och publicerar `dist/` via `actions/deploy-pages` (FR-001, research 15)

---

## Phase 2: Foundational (blockerar alla user stories)

- [X] T006 Skapa `src/tuning.ts` med `TUNING`-objektet och alla fält, standardvärden och intervall enligt `data-model.md` Tuning (shipSpeedAngular … enemySpeed), samt exporterade min/max per fält för panelen
- [X] T007 [P] Skapa `src/world.ts`: `RADIUS`, `HEIGHT`, `wrapAngle(a)`, `angleDiff(a,b)` (kortaste, −π..π) och `toWorld(theta,y)` enligt `data-model.md` World (research 1)
- [X] T008 [P] Enhetstest `tests/unit/world.test.ts`: wrap över ±π, kortaste avstånd över sömmen, ett helt varv ger samma vinkel (SC-007)
- [X] T009 [P] Skapa `src/voxels.ts` med typen `VoxelModel` (`{dx,dy,dz,color}[]`) och modellerna för skepp, fiende ("Skrym") och skott; egna former, ingen kopia av Resogun (FR-007, FR-009, konstitution IV)
- [X] T010 Skapa `src/render.ts`: Three-scen, perspektivkamera som följer skeppets θ med mjuk fördröjning, ett `InstancedMesh` för kroppar med delad kubgeometri, `instanceColor`, resize/orientationchange-hantering, funktion `drawBodies(...)` som skriver instansmatriser från förallokerade arrayer (research 2, 3)
- [X] T011 Skapa `src/main.ts`-loopen: `requestAnimationFrame`, fast tidssteg 120 Hz med ackumulator, `dt` begränsat till 0,1 s (research 8, edge case fliktapp)
- [X] T012 [P] Skapa banans voxelrutnät (cylindervägg av svaga kuber) i `src/voxels.ts` och rita det i `src/render.ts` (FR-002, FR-007)

**Checkpoint**: tom cylinderbana syns, loopen går stabilt.

---

## Phase 3: User Story 1 – Flyga och skjuta runt cylindern (P1) 🎯 MVP

**Mål**: skepp med tröghet som flyger runt cylindern i θ och fritt upp/ner, och skjuter.

**Oberoende test**: `?fiender=0` – flyg ett helt varv, släpp styrningen och se glidning, håll mellanslag för eld (quickstart scenario 1).

- [X] T013 [P] [US1] Skapa `src/input.ts`: tangentbord (piltangenter/WASD, mellanslag) → `{moveX, moveY, fire}`; hanterar flera tangenter samtidigt (FR-014)
- [X] T014 [US1] Skapa `Ship` i `src/entities.ts` enligt `data-model.md` Ship: målhastighet från indata, `v += (mål − v)·(1 − exp(−k·dt))` med `TUNING.accelInertia` vid acceleration och `TUNING.brakeInertia` vid inbromsning, y begränsad till 0..HEIGHT, `facing` följer senaste styrriktning (FR-003, FR-003a, research 7)
- [X] T015 [P] [US1] Enhetstest `tests/unit/ship.test.ts`: glider vidare efter släppt styrning, når inte exakt stopp direkt, intervallets ytterkanter (0 och max) ger inget NaN/krasch
- [X] T016 [US1] Skapa skott i `src/entities.ts`: `Bullet`-pool (128), eldhastighet `TUNING.fireRate`, hastighet `TUNING.bulletSpeed`, livslängd `TUNING.bulletLife`, riktning = `ship.facing`, kontinuerlig eld när skjut hålls (FR-004)
- [X] T017 [US1] Rita skepp och skott i `src/render.ts` via `drawBodies` med modellerna från `src/voxels.ts`; kameran följer skeppet runt hela varvet utan hopp (FR-002, SC-007)
- [X] T018 [P] [US1] Skapa `src/audio.ts` med `initAudio()` (startas vid första tangent/tryck) och `playShot()` syntetiserat med WebAudio, kopplat till eld (FR-009, research 12)

**Checkpoint**: US1 spelbar och testbar på egen hand.

---

## Phase 4: User Story 2 – Fiender och voxelexplosioner (P1)

**Mål**: en fiendetyp, explosioner med kuber, partiklar, glow och skärmskakning; skeppet kan förstöras.

**Oberoende test**: standardstart – skjut en fiende, flyg in i en annan (quickstart scenario 2).

- [X] T019 [US2] Skapa `Enemy` ("Skrym") i `src/entities.ts` enligt `data-model.md` Enemy: svävar mot skeppet med fart `TUNING.enemySpeed` och sinusvåg via `phase`, rörelse i (θ,y) med `angleDiff` så sömmen inte spelar roll (FR-005, research 9)
- [X] T020 [US2] Spawna fiender jämnt fördelade runt cylindern vid start (standard 12) och efter förstörelse en bit bort från skeppet så antalet hålls (research 9) i `src/entities.ts`
- [X] T021 [US2] Kollisioner i `src/entities.ts`: skott↔fiende och fiende↔skepp som cirkel mot cirkel i (båglängd, y) med `angleDiff × RADIUS`, brute force (research 10, FR-006)
- [X] T022 [P] [US2] Skapa `src/particles.ts`: ringbuffert i typade arrayer enligt `data-model.md` Particle, `spawnExplosion(model, pos)` skapar `TUNING.explosionCubes × quality` fragment från modellens egna kuber med slump­hastighet `TUNING.explosionSpeed`, rotation, livslängd `TUNING.explosionLife`, luftmotstånd (FR-008, research 5)
- [X] T023 [US2] Lägg andra `InstancedMesh` för partiklar i `src/render.ts` och skriv matriser/färg/blekning per bildruta från partikelarrayerna
- [X] T024 [US2] Lägg bloom i `src/render.ts`: `EffectComposer` + `UnrealBloomPass` i halv upplösning med `TUNING.bloomStrength/bloomRadius/bloomThreshold` lästa varje bildruta; emissiva, ljusa färger mot mörk bakgrund (FR-008, research 4)
- [X] T025 [US2] Skärmskakning i `src/render.ts`: trauma 0..1 som avtar med `TUNING.shakeDecay`, kameraförskjutning = trauma² × `TUNING.shakeStrength` × brus; `addTrauma()` anropas vid explosion i samma bildruta som träffen (research 6)
- [X] T026 [US2] Anslut träff → `spawnExplosion` + `addTrauma` + `playExplosion()` (nytt, syntetiserat brus med fallande tonhöjd) i `src/audio.ts` och `src/entities.ts` (FR-008, FR-009)
- [X] T027 [US2] Skeppets död i `src/entities.ts` enligt `data-model.md` Ship: explosion, paus ~1,5 s (`respawnTimer`), sedan omstart med nollställda fiender och skott (FR-006)

**Checkpoint**: US1 + US2 ger spelets kärna: att skjuta och spränga ska redan nu kännas bra.

---

## Phase 5: User Story 3 – Justeringspanel för känsla (P2)

**Mål**: alla känslovärden justerbara live.

**Oberoende test**: quickstart scenario 3.

- [X] T028 [US3] Skapa `src/panel.ts` med `lil-gui`: ett reglage per `TUNING`-fält med min/max från `src/tuning.ts` (`data-model.md` Tuning), grupperade Skepp / Skott / Explosion / Skakning / Glow / Fiende, värden skrivs direkt i `TUNING` (FR-011, SC-004)
- [X] T029 [US3] Tangent `P` visar/döljer panelen utan att pausa spelet; panelen visas direkt vid `?debug` (FR-010) i `src/panel.ts` och `src/main.ts`
- [X] T030 [US3] Säkerställ att alla läsare av `TUNING` tål ytterkanterna (0 och max): `explosionCubes=0`, `fireRate` min, `bloomStrength=0`, `shakeStrength=0` ger inga krascher eller division med noll (edge case); gå igenom `src/entities.ts`, `src/particles.ts`, `src/render.ts`
- [X] T031 [P] [US3] Lägg till skrivskyddade fält för fps och kvalitetsnivå i panelen (`src/panel.ts`)

---

## Phase 6: User Story 4 – Prestanda och mobil (P2)

**Mål**: 60 fps på ny mobil, automatisk partikelreducering, touchstyrning.

**Oberoende test**: quickstart scenario 4 på riktig mobil.

- [X] T032 [P] [US4] Skapa `src/quality.ts` enligt `data-model.md` QualityState: glidande medelvärde av bildtid ~1 s, sänk `level` i steg om 0,1 under 55 fps mot golv 0,25, höj långsamt efter 5 s över 58 fps; exportera `quality.level` (FR-012, research 11)
- [X] T033 [P] [US4] Enhetstest `tests/unit/quality.test.ts`: sjunker vid låg fps, stannar på golvet, återhämtar sig, flappar inte
- [X] T034 [US4] Koppla `quality.level` i `src/particles.ts` (skalar antal fragment och tak 4000) och i `src/render.ts` (när nivån är låg: sänk pixelratio, därefter stäng av bloom)
- [X] T035 [US4] Touchstyrning i `src/input.ts`: virtuell joystick vänster halva, skjutknapp höger, multi-touch (styra och skjuta samtidigt) (FR-014)
- [X] T036 [US4] Mobilanpassning i `src/render.ts` och `index.html`: pixelratio tak 2, `touch-action: none`, ingen sidscroll, korrekt vid rotation/storleksändring
- [ ] T037 [US4] Mät på en ny mobil med `?debug&fiender=50` och `?fiender=500`; justera partikeltak, bloomupplösning och kubantal tills SC-001–SC-003 uppfylls. Om bloom inte klarar 60 fps: byt till halo-reserv enligt research 4 och notera i `research.md`

---

## Phase 7: User Story 5 – Testparametrar i URL:en (P3)

**Mål**: `?fiender=N`, `?ododlig`, `?debug`.

**Oberoende test**: quickstart scenario 5.

- [X] T038 [P] [US5] Skapa `src/params.ts` enligt `data-model.md` TestParams och `contracts/url-and-panel.md`: `enemies` (heltal, standard 12; ogiltigt/negativt/över gräns → standard), `invincible`, `debug` (FR-013)
- [X] T039 [P] [US5] Enhetstest `tests/unit/params.test.ts`: `?fiender=abc`, `?fiender=-3`, `?fiender=50`, `?fiender=9999`, saknade parametrar, kombinationer
- [X] T040 [US5] Anslut `params` i `src/main.ts` och `src/entities.ts`: starta med N fiender; `invincible` gör att fiende↔skepp-kollision inte förstör skeppet (kollision kan fortfarande ge liten effekt)

---

## Phase 8: Polish och publicering

- [ ] T041 [P] Verifiera sömmen: flyg över den med `?fiender=50` och kontrollera att inga skott, fiender eller partiklar försvinner/dubbleras (SC-007) i `src/entities.ts`/`src/particles.ts`
- [ ] T042 [P] Fliktapp: byt flik och kom tillbaka; bekräfta att tidssteg-begränsningen ger inget hopp (`src/main.ts`)
- [ ] T043 Finjustera standardvärden i `src/tuning.ts` med panelen tills det känns bra; skriv in slutvärdena
- [X] T044 [P] Skriv `README.md` med hur man kör, bygger, URL-parametrar och att allt (modeller, namn, ljud) är egna
- [ ] T045 Bygg (`npm run build`), förhandsgranska (`npm run preview`), pusha och bekräfta att GitHub Pages-sajten fungerar; kör quickstart scenario 1–7
- [ ] T046 Känsloutvärdering med 10 spelare enligt quickstart.md (SC-006) och notera resultatet

---

## Dependencies & Execution Order

- **Setup (1)** → **Foundational (2)** → användarstories.
- **US1** först (MVP). **US2** bygger på US1 (skott, skepp, render). **US3** kräver bara `tuning.ts` och kan göras parallellt med US2 när US1 är klar, men görs bäst under US2 så att känslan kan justeras direkt. **US4** kräver partiklar och bloom från US2. **US5** kräver fiender från US2 (`?fiender`), `?debug` kopplas mot US3.
- **Polish (8)** sist; T037 (mobilmätning) bör göras tidigt i US4, inte sist.

## Parallella möjligheter

- Setup: T003, T004, T005 samtidigt.
- Foundational: T007+T008, T009 och T012 samtidigt efter T006.
- US1: T013, T015 och T018 samtidigt.
- US2: T022 kan göras medan T019–T021 skrivs.
- US4/US5: T032+T033 och T038+T039 kan göras samtidigt av olika personer.

## Implementation Strategy

1. **MVP = Setup + Foundational + US1** (T001–T018): spelbar flygkänsla. Stanna och bedöm känslan.
2. Lägg **US2** (T019–T027): här avgörs "extremt tillfredsställande". Justera mot panelen (US3) så snart den finns.
3. **US4** och **US5**, därefter Polish och publicering.
4. Varje checkpoint: kör quickstart-scenariot, verifiera 60 fps och att nya känslovärden finns i panelen (kvalitetsgrind i konstitutionen).

## Sammanfattning

- Totalt 46 uppgifter. Setup 5, Foundational 7, US1 6, US2 9, US3 4, US4 6, US5 3, Polish 6.
