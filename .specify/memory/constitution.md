# OrbitZone Constitution

## Core Principles

### I. Känslan före funktionerna
Spelkänslan är projektets viktigaste mål. En ny funktion MUST vägas mot hur den påverkar
känslan, och en funktion som försämrar den MUST skjutas upp eller utgå, även om den är
efterfrågad. Färre funktioner som känns extremt bra är att föredra framför många som känns
medelmåttigt.

### II. 60 fps är ett krav
Spelet MUST hålla 60 bilder/s på en ny mobil. Prestanda är en acceptanskriterium, inte ett
önskemål: en ändring som får bildhastigheten att understiga 60 fps på målenheten MUST
åtgärdas eller backas innan den räknas som klar. Visuella kostnader (partiklar, glow) MUST
kunna skalas ned automatiskt när bildhastigheten sjunker.

### III. Allt som påverkar känslan går att justera live
Varje värde som påverkar spelkänslan (fart, tröghet, skotthastighet, explosionsstorlek,
skärmskakning, glow m.fl.) MUST vara en namngiven, justerbar parameter som kan ändras under
spel utan omstart. Sådana värden MUST NOT vara hårdkodade på utspridda ställen. Ny
känslorelaterad logik MUST exponera sina värden i justeringspanelen.

### IV. Resogun-inspirerad stil, helt egen identitet
Stilen (voxlar, glow, cylinderbana) får likna Resogun, men alla modeller, fiender, namn och
ljud MUST vara egna. Inga tillgångar, namn eller ljud får kopieras eller i praktiken
återskapas från Resogun eller annat befintligt spel.

### V. Enkel kod som kan förklaras
Koden MUST vara enkel nog att ägaren kan förklara den rad för rad. Välj det enklaste
fungerande tillvägagångssättet; undvik onödiga abstraktioner, ramverk och beroenden. Ett
beroende eller en abstraktion MUST motiveras skriftligt innan den införs.

## Tekniska ramar

- Spelet körs i webbläsare på dator och mobil utan installation.
- Alla spelobjekt byggs av voxelkuber; den renderingsteknik som väljs MUST kunna uppfylla
  princip II (t.ex. instansierad rendering av kuber).
- Prestanda mäts på en ny mobil, inte bara på utvecklingsdatorn.

## Arbetssätt och kvalitetsgrindar

- Varje spec och plan MUST kontrolleras mot de fem principerna ovan.
- En ändring är klar först när: känslan är utvärderad i spelet, 60 fps är verifierat, nya
  känslovärden finns i panelen och koden är förklarbar.
- Avvikelser från en princip MUST dokumenteras med motivering i planen.

## Governance

Denna konstitution går före andra rutiner. Ändringar görs genom att uppdatera denna fil med
motivering och ny version. Versionering följer semantisk versionering: MAJOR för borttagna
eller omdefinierade principer, MINOR för nya principer eller väsentligt utökad vägledning,
PATCH för förtydliganden. Efterlevnad kontrolleras vid varje spec, plan och slutförd
uppgift.

**Version**: 1.0.0 | **Ratified**: 2026-12-06 | **Last Amended**: 2026-12-06
