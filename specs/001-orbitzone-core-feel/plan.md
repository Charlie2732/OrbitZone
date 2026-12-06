# Implementation Plan: OrbitZone – kärnkänsla

**Branch**: `001-orbitzone-core-feel` | **Date**: 2026-12-06 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification från `specs/001-orbitzone-core-feel/spec.md`

## Summary

Ett statiskt webbspel: skepp med tröghet som flyger runt en voxelcylinder, skjuter, möter en
fiendetyp och sprängs i kuber med glow och skärmskakning. Tekniken är Vite + TypeScript +
Three.js. Alla kuber ritas med `InstancedMesh` (få draw calls), glow görs med bloom i en
efterbehandlingspass, och all känsla styrs av ett enda `tuning`-objekt som `lil-gui` redigerar
live. Spelet byggs till statiska filer och publiceras på GitHub Pages. Se [research.md](research.md)
för besluten.

## Technical Context

**Language/Version**: TypeScript 5.x (strict), Node 22 för bygg

**Primary Dependencies**: `three` (rendering, bloom via `EffectComposer` + `UnrealBloomPass`), `lil-gui` (panel), `vite` (bygg/dev). Inga fler.

**Storage**: N/A (panelvärden sparas inte mellan sessioner, enligt spec)

**Testing**: Vitest för ren logik (vinkelvarv, URL-parametrar, adaptiv kvalitet, tröghet). Känsla och fps verifieras manuellt enligt [quickstart.md](quickstart.md).

**Target Platform**: Aktuella Chrome/Safari/Firefox, dator och ny mobil (WebGL2)

**Project Type**: Webbspel, statisk sajt (ingen server)

**Performance Goals**: 60 fps på ny mobil (SC-001), ≥45 fps lägsta med 50 fiender (SC-002)

**Constraints**: Ett fåtal draw calls, inga allokeringar per bildruta i spelloopen, bloom i halv upplösning, pixelratio tak 2 (sänks adaptivt)

**Scale/Scope**: ≤500 fiender (`?fiender=500` är stresstest), ≤4000 partiklar som tak, ca 10 källfiler

## Constitution Check

| Princip | Bedömning |
|---|---|
| I. Känslan före funktionerna | OK. Scope låst av FR-015; inga extrafunktioner planeras. |
| II. 60 fps är ett krav | OK. Instansning, objektpool, fast tidssteg, adaptiv kvalitet och mätning på mobil i quickstart. |
| III. Justerbart live | OK. Ett enda `tuning`-objekt är enda källan; alla känslovärden läses därifrån varje bildruta. |
| IV. Egen identitet | OK. Skepp, fiende ("Skrym"), spelnamn och ljud är egna; ljud syntetiseras med WebAudio, inga filer. |
| V. Enkel kod | OK. Inget ECS, inget ramverk, inga extra beroenden; spelets tillstånd är vanliga arrayer och klasser. |

Ingen avvikelse, så Complexity Tracking är tomt. Omkontroll efter design: oförändrat OK.

## Project Structure

### Documentation (this feature)

```text
specs/001-orbitzone-core-feel/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── url-and-panel.md
└── tasks.md             # skapas av /speckit-tasks
```

### Source Code (repository root)

```text
index.html
package.json
tsconfig.json
vite.config.ts           # base: './' så att sajten fungerar under /OrbitZone/
.github/workflows/deploy.yml
src/
├── main.ts              # startar allt, kör loopen (fast tidssteg + rendering)
├── tuning.ts            # TUNING-objektet med alla justerbara värden + standardvärden
├── params.ts            # läser ?fiender, ?ododlig, ?debug
├── world.ts             # cylindermatte: vinkel<->position, varv, kortaste vinkelavstånd
├── input.ts             # tangentbord + touch -> {styr, skjut}
├── voxels.ts            # voxelmodeller (skepp, fiende, skott, bana) som kubmallar
├── entities.ts          # Ship, Enemy, Bullet och deras uppdatering
├── particles.ts         # partikelpool för explosioner
├── render.ts            # Three-scen, kamera, InstancedMesh, bloom, skärmskakning
├── quality.ts           # fps-mätning och adaptiv nedskalning
├── audio.ts             # syntetiserat ljud (skott, explosion)
└── panel.ts             # lil-gui kopplad till TUNING
tests/
└── unit/                # world, params, quality, ship-tröghet
```

**Structure Decision**: Enkelt enprojekt utan lager. En fil per ansvar så att varje del går att
förklara separat (princip V). Allt spelrelaterat som är känsla lever i `tuning.ts`.

## Complexity Tracking

Inga avvikelser att motivera.
