# Feature Specification: OrbitZone – kärnkänsla (första spelbara versionen)

**Feature Branch**: `001-orbitzone-core-feel`

**Created**: 2026-12-06

**Status**: Draft

**Input**: User description: "Ett arkadskjutspel i rymden som heter OrbitZone, för webbläsare (dator och mobil), inspirerat av spelkänslan i Resogun och Defender men med egen grafik och eget ljud. Banan är en cylinder som skeppet flyger runt horisontellt och kommer tillbaka där det började. Allt består av små voxelkuber som sprängs i bitar med glow-effekter. Första versionen ska BARA innehålla: skeppet med tröghet, skjutande, en fiendetyp och voxelexplosioner med partiklar, skärmskakning och glow. Målet är att det ska kännas extremt tillfredsställande att spela. Krav: justeringspanel för känsla, 60 fps på ny mobil med automatisk partikelreducering, testparametrar i URL:en."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Flyga och skjuta runt cylindern (Priority: P1)

Spelaren styr ett skepp byggt av voxelkuber som flyger horisontellt runt en cylinderformad bana. Skeppet har tröghet: det accelererar mjukt, glider vidare när spelaren släpper styrningen och bromsar in. Flyger man tillräckligt långt åt ett håll kommer man tillbaka till startpunkten. Spelaren kan skjuta i skeppets färdriktning.

**Why this priority**: Styrning och skjutande är grunden för spelkänslan; utan dem finns inget spel att förfina.

**Independent Test**: Starta spelet utan fiender, flyg ett helt varv och skjut. Delivers en spelbar flygkänsla.

**Acceptance Scenarios**:

1. **Given** skeppet står stilla, **When** spelaren håller in styrning åt höger, **Then** skeppet accelererar gradvis och rör sig runt cylindern.
2. **Given** skeppet är i fart, **When** spelaren släpper styrningen, **Then** skeppet glider vidare och saktar in gradvis i stället för att stanna direkt.
3. **Given** skeppet flyger åt ett håll, **When** det passerat hela cylinderns omkrets, **Then** det är tillbaka där det började utan synligt hopp.
4. **Given** spelet körs, **When** spelaren trycker på skjut, **Then** skott avfyras i färdriktningen och kan hållas nedtryckta för kontinuerlig eld.

---

### User Story 2 - Fiender och voxelexplosioner (Priority: P1)

En fiendetyp, också byggd av voxelkuber, finns på banan och rör sig mot/runt spelaren. När ett skott träffar en fiende spricker den i små kuber som flyger ut med glow, partiklar och skärmskakning. Om en fiende träffar skeppet förstörs skeppet med motsvarande explosion.

**Why this priority**: Explosionerna är kärnan i "extremt tillfredsställande"; en fiende krävs för att utlösa dem.

**Independent Test**: Starta med fiender, skjut en fiende och bedöm explosionens utseende, glow och skakning.

**Acceptance Scenarios**:

1. **Given** en fiende är i skottlinjen, **When** ett skott träffar, **Then** fienden försvinner och ersätts av en kubexplosion med glow och skärmskakning inom samma bildruta.
2. **Given** en fiende rör sig mot skeppet, **When** de kolliderar, **Then** skeppet exploderar och spelet startar om efter en kort paus.
3. **Given** många fiender förstörs i snabb följd, **When** explosionerna överlappar, **Then** spelet förblir flytande och läsbart.

---

### User Story 3 - Justeringspanel för känsla (Priority: P2)

Utvecklare/speldesigner öppnar en panel (via tangent eller `?debug` i adressen) och ändrar live: skeppets fart och tröghet, skotthastighet, antal kuber per explosion, skärmskakningens styrka och glow-styrka. Ändringar syns direkt utan omstart.

**Why this priority**: Känslan måste finjusteras iterativt; panelen är verktyget för att nå målet.

**Independent Test**: Öppna panelen, ändra varje värde under spel och se omedelbar effekt.

**Acceptance Scenarios**:

1. **Given** spelet körs, **When** användaren trycker panelens tangent, **Then** panelen visas/döljs utan att spelet avbryts.
2. **Given** sidan öppnas med `?debug`, **When** den laddats, **Then** panelen är synlig från start.
3. **Given** panelen är öppen, **When** ett värde ändras, **Then** effekten märks direkt i spelet.

---

### User Story 4 - Prestanda på mobil och olika enheter (Priority: P2)

Spelet fungerar på dator och mobil (touchstyrning på mobil). Det håller 60 bilder/s på en ny mobil och minskar automatiskt antalet partiklar på svagare enheter så att det förblir spelbart.

**Why this priority**: Spelkänsla kräver jämn bildhastighet; målplattformen inkluderar mobil.

**Independent Test**: Kör på en ny mobil med många fiender och på en svagare enhet; mät bildhastighet.

**Acceptance Scenarios**:

1. **Given** en ny mobil, **When** spelet körs med stora explosioner, **Then** bildhastigheten ligger stabilt på 60 fps.
2. **Given** en svagare enhet vars bildhastighet understiger målet, **When** det pågått en stund, **Then** partikelmängden sänks automatiskt tills spelet är flytande.
3. **Given** en mobil, **When** spelaren använder touchkontroller, **Then** kan skeppet styras och skjuta.

---

### User Story 5 - Testparametrar i URL:en (Priority: P3)

Via adressen kan testare styra spelet, t.ex. `?fiender=50` startar med 50 fiender och `?ododlig` gör skeppet oförstörbart.

**Why this priority**: Underlättar stresstest och känsloutvärdering men påverkar inte spelet för vanliga spelare.

**Independent Test**: Öppna spelet med parametrarna och verifiera effekten.

**Acceptance Scenarios**:

1. **Given** adressen innehåller `?fiender=50`, **When** spelet startar, **Then** 50 fiender finns på banan.
2. **Given** adressen innehåller `?ododlig`, **When** en fiende kolliderar med skeppet, **Then** skeppet överlever.
3. **Given** parametrar saknas eller är ogiltiga, **When** spelet startar, **Then** standardvärden används.

---

### Edge Cases

- Skeppet flyger över cylinderns "sömmen": inga hopp, fiender eller skott får försvinna/dubbleras vid övergången.
- Extremt många samtidiga explosioner (t.ex. `?fiender=500`): partiklar begränsas så bildhastigheten hålls.
- Flera tangenter/touch samtidigt (styra och skjuta).
- Ogiltigt värde i URL (`?fiender=abc`, negativt tal): ignoreras med standardvärde.
- Fliken tappar fokus och återfår det: spelet hoppar inte i tid/fysik.
- Panelvärden satta till extremer (0 eller max): spelet kraschar inte.
- Skärmrotation/storleksändring på mobil.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Spelet MUST köras i en modern webbläsare på dator och mobil utan installation.
- **FR-002**: Spelbanan MUST vara en cylinder där skeppet flyger horisontellt och kommer tillbaka till startpunkten efter ett helt varv, utan synligt hopp.
- **FR-003**: Skeppet MUST ha tröghet (gradvis acceleration och inbromsning) som styrs av justerbara värden.
- **FR-003a**: Skeppet MUST kunna röra sig fritt upp och ner över hela banans höjd, oberoende av rörelsen runt cylindern.
- **FR-004**: Spelaren MUST kunna skjuta, inklusive kontinuerlig eld när skjut hålls nedtryckt.
- **FR-005**: Spelet MUST innehålla exakt en fiendetyp som rör sig på banan och kan förstöras av skott.
- **FR-006**: Kollision mellan fiende och skepp MUST förstöra skeppet och starta om spelet efter en kort paus.
- **FR-007**: Alla objekt (skepp, fiende, skott, banan) MUST vara uppbyggda av små voxelkuber.
- **FR-008**: När ett objekt förstörs MUST det sprängas i separata kuber med partiklar, glow och skärmskakning.
- **FR-009**: Spelet MUST ha egen grafik och eget ljud (ljud för åtminstone skott och explosion).
- **FR-010**: En justeringspanel MUST kunna öppnas/stängas med en tangent och visas direkt med `?debug`.
- **FR-011**: Panelen MUST låta användaren ändra live: skeppets fart, tröghet, skotthastighet, antal kuber per explosion, skärmskakning och glow-styrka.
- **FR-012**: Spelet MUST automatiskt sänka antalet partiklar när bildhastigheten understiger målet.
- **FR-013**: URL-parametern `?fiender=N` MUST starta spelet med N fiender; `?ododlig` MUST göra skeppet oförstörbart; ogiltiga värden MUST ignoreras.
- **FR-014**: Spelet MUST kunna styras med tangentbord på dator och touch på mobil.
- **FR-015**: Första versionen MUST NOT innehålla poäng, nivåer, fler fiendetyper, power-ups eller menyer utöver det som beskrivs.

### Key Entities

- **Skepp**: Spelarens voxelfarkost; har position runt cylindern, fart och riktning.
- **Fiende**: Enda fiendetypen; voxelobjekt med position och rörelse.
- **Skott**: Projektil från skeppet med riktning och hastighet.
- **Explosion/partikel**: Kubfragment med glow och livslängd som skapas vid förstörelse.
- **Känsleinställningar**: Uppsättning justerbara värden (fart, tröghet, skotthastighet, kuber per explosion, skärmskakning, glow).
- **Testparametrar**: Värden från adressen (antal fiender, oödlighet, debug).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Spelet håller minst 58 fps i genomsnitt på en ny mobil under normalt spel och under stora explosioner.
- **SC-002**: Med `?fiender=50` på en ny mobil faller bildhastigheten inte under 45 fps vid något enskilt ögonblick.
- **SC-003**: På en svagare enhet återgår bildhastigheten till minst 30 fps inom 5 sekunder efter att partikelreduceringen aktiverats.
- **SC-004**: Ett värde som ändras i justeringspanelen syns i spelet inom 1 sekund, utan omstart.
- **SC-005**: En ny spelare kan flyga, skjuta och förstöra en fiende inom 30 sekunder efter att sidan öppnats, utan instruktioner.
- **SC-006**: Minst 8 av 10 testspelare beskriver explosionerna/spelkänslan som "tillfredsställande" eller bättre i en kort enkät.
- **SC-007**: Ett helt varv runt cylindern kan flygas utan synliga hopp eller försvunna objekt.

## Assumptions

- Målplattformar är nuvarande versioner av större webbläsare på dator och mobil; "ny mobil" avser en toppmodell från de senaste ca 3 åren.
- Spelet är enspelare och kräver ingen inloggning eller server.
- Skeppet flyger vänster/höger runt cylindern och kan även röra sig fritt upp och ner över hela banans höjd, som i Resogun; skjuter i färdriktningen (Defender-stil).
- Fienderna rör sig mot skeppet; exakt beteende bestäms i planeringen.
- Ljud skapas av projektet själv; inget upphovsrättsskyddat material används.
- Justeringspanelens värden sparas inte mellan sessioner i första versionen.
- Inget poängsystem eller speltillstånd utöver "spelar" och "död/omstart" ingår.
