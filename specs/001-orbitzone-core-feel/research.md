# Research: OrbitZone – kärnkänsla

Inga `NEEDS CLARIFICATION` återstod efter tekniksvaret. Nedan är de beslut som planen vilar på.

## 1. Cylinderbanan
- **Decision**: Allt spelstate lagras i (vinkel θ, höjd y), inte i 3D. Rendering mappar till
  `x = R·sin θ, z = R·cos θ`. Avstånd mellan objekt = kortaste vinkelskillnad × R (wrap till −π..π).
- **Rationale**: Sömmen försvinner som problem (FR-002, SC-007): inget objekt har en "kant" att
  korsa. Enkelt att förklara.
- **Alternatives**: Spela i 2D med x som loopar och duplicera objekt vid kanten, avvisat (buggar i sömmen).

## 2. Kamera och riktning
- **Decision**: Kameran följer skeppets θ med mjuk fördröjning, ser mot cylinderns utsida från
  sidan (Resogun-lik). Skeppet riktar sig åt det håll det senast styrde; skott går åt det hållet.
- **Rationale**: Ger känslan av fart och att banan är rund, utan komplex kameralogik.

## 3. Voxelrendering
- **Decision**: Två `InstancedMesh` med samma kubgeometri: en för "kroppar" (skepp, fiender,
  skott, banans rutnät) och en för partiklar. `instanceMatrix` och `instanceColor` skrivs varje
  bildruta från förallokerade arrayer.
- **Rationale**: 2 draw calls oavsett antal kuber (princip II). Enklare än per-typ-mesh.
- **Alternatives**: En mesh per objekt, avvisat (för många draw calls). Egen shader/GPU-partiklar,
  avvisat (för komplext att förklara).

## 4. Glow
- **Decision**: `EffectComposer` + `UnrealBloomPass` från Three.js examples, i halv upplösning.
  Kuber har emissiva, ljusa färger mot mörk bakgrund; styrka/tröskel/radie finns i panelen.
- **Rationale**: Beprövat, få rader kod. Bloom är den dyraste delen på mobil, så den är första
  steget i den adaptiva nedskalningen.
- **Alternatives**: Fejkat glow med additiva halo-sprites, billigare men ser sämre ut; behålls som reservplan om bloom inte klarar 60 fps på mobil.

## 5. Partiklar och explosioner
- **Decision**: Fast ringbuffert med max antal (t.ex. 4000) i typade arrayer. Vid explosion
  skapas `explosionKuber × kvalitet` fragment med slumpad hastighet, rotation, livslängd och
  tyngdlös drift med luftmotstånd. Fragment kan börja i fiendens egna kubers positioner så det ser ut som att modellen spricker.
- **Rationale**: Inga allokeringar under spel; tak ger garanterad kostnad (edge case `?fiender=500`).

## 6. Skärmskakning
- **Decision**: "Trauma"-modell: explosioner lägger till trauma (0..1) som avtar linjärt; kamerans
  förskjutning = trauma² × styrka × brus. Styrka och avtagande i panelen.
- **Rationale**: Små explosioner skakar lite, kedjor skakar mycket; välkänd metod, enkel.

## 7. Tröghet och styrning
- **Decision**: Hastighet närmar sig målhastighet med `v += (mål − v) × (1 − exp(−k·dt))`, där
  `k` = tröghetsvärde (olika för acceleration och inbromsning). Samma för θ-fart och y-fart.
- **Rationale**: Oberoende av bildhastighet, ett tal att skruva på.

## 8. Fast tidssteg
- **Decision**: Simulering i 120 Hz med ackumulator; rendering en gång per `requestAnimationFrame`.
  `dt` begränsas till 0,1 s så att flikbyte inte ger hopp (edge case).
- **Rationale**: Samma känsla på 60 och 120 Hz-skärmar.

## 9. Fiende ("Skrym")
- **Decision**: En typ. Svävar mot skeppet med begränsad fart och lätt sinusvågig sidorörelse så
  att flockar sprids. Spawnas jämnt fördelade runt cylindern. En träff förstör den; ingen respawn
  i v1 utöver att antalet hålls uppe vid `?fiender=N` (ny fiende en bit bort efter förstörelse) så att
  det finns något att skjuta på.
- **Rationale**: Uppfyller FR-005 och "rör sig mot spelaren" utan AI-system.

## 10. Kollisioner
- **Decision**: Cirkel mot cirkel i (båglängd, y)-rymd, brute force. 100 skott × 500 fiender är
  50 000 jämförelser per steg, väl inom budget.
- **Alternatives**: Spatial grid, avvisat tills mätning visar behov (princip V).

## 11. Adaptiv kvalitet
- **Decision**: Glidande medelvärde av bildtid över ~1 s. Under 55 fps: sänk `kvalitet` i steg
  (0,1) mot golv 0,25; över 58 fps stabilt i 5 s: höj sakta. Kvalitet skalar partikelantal först,
  sedan renderingens pixelratio och bloom av.
- **Rationale**: SC-003. Partikelreducering krävs av spec; resten är reserv.

## 12. Ljud
- **Decision**: WebAudio, syntetiserat: skott = kort fallande fyrkantsvåg, explosion = filtrerat
  brus med fallande tonhöjd. Startas vid första tryck/tangent (webbläsarkrav).
- **Rationale**: Egna ljud, inga filer, ingen licensfråga (FR-009, princip IV).

## 13. Indata
- **Decision**: Tangentbord: piltangenter/WASD styr, mellanslag skjuter. Touch: dra på vänster
  halva av skärmen styr (virtuell joystick), stor skjutknapp till höger; multi-touch.

## 14. Test
- **Decision**: Vitest för ren logik. Ingen automatisk fps-/känseltest; verifieras manuellt på riktig mobil.

## 15. Publicering
- **Decision**: `vite build` med `base: './'`; GitHub Actions-workflow (`actions/deploy-pages`)
  publicerar `dist/`. Inga serverkrav.
- **Rationale**: Relativ bas fungerar oavsett repo-namn under Pages.
