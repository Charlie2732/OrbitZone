# Spec 002 – Fiendeplan, ufo och fiendeskott

**Status**: Utkast, byggs direkt efter godkännande 2026-12-06. Bygger på spec 001 (som uteslöt fiendeskott).

## Mål
Fienderna är andra flygplan och ett ufo-fat som skjuter tillbaka. Varje typ har ett eget vapen som går att känna igen på avstånd (referens: användarens bild med tre fiendeskepp, egna voxelmodeller).

## Krav
- **FR-001** Fyra fiendetyper, alla egna voxelmodeller: *Sköld* (röd, bred), *Spets* (grön, smal), *Tvilling* (vit/röd, dubbelskrov) och *Fat* (ufo).
- **FR-002** Varje typ har ett vapen: Sköld skjuter en salva om tre blå klot mot spelaren; Spets skjuter en ring av sex röda minor åt alla håll; Tvilling skjuter två snabba, långa lila skott i sidled; Fat släpper gröna skott rakt ned när spelaren är under det.
- **FR-003** Fiender skjuter bara när de är nära synfältet och spelaren lever.
- **FR-004** Träffas spelaren av ett fiendeskott förstörs skeppet (som vid krock) och återuppstår efter en stund. `?ododlig` gör spelaren oförstörbar, och skott då bara försvinner.
- **FR-005** Skotttakt och skottfart är live-reglage i panelen (grupp Fiende) och påverkar alla typer.
- **FR-006** Fiendeskott kostar inte 60 fps: samlad pool, få kuber per skott.
- **FR-007** Fienderna vänder sig mot spelaren.

## Utanför
Liv och game over, poäng, vågor, bossar, att skott träffar staden.

## Konstitutionskontroll
I känslan: skott med tydliga färger och ljud. II: pool på 256 skott och korta modeller. III: reglage för takt och fart. IV: egna modeller och ljud, bara roller och färgblock från referensen. V: ett enkelt `switch` per vapen.
