# Gränssnitt: URL-parametrar, tangenter och panel

Spelet har inget nätverks-API. De "externa" gränssnitten är adressen, indata och panelen.

## URL-parametrar
| Parameter | Effekt | Ogiltigt värde |
|---|---|---|
| `?fiender=N` | Startar med N fiender (heltal 0–500) | Ignoreras → standard 12 |
| `?ododlig` | Skeppet förstörs inte vid kollision | – |
| `?debug` | Panelen synlig från start (och fps-räknare) | – |
| `?skepp=pil` / `?skepp=klinga` | Väljer skepp (ritningar i docs/skeppsritningar.md). Pil är standard | Ignoreras → pil |

Parametrar kan kombineras: `?debug&fiender=50&ododlig`.

## Indata
| Åtgärd | Tangentbord | Touch |
|---|---|---|
| Styr vänster/höger | A D | dra i vänstra halvan |
| Styr upp/ner | W S (eller ↑ ↓) | dra i vänstra halvan |
| Skjut åt vänster / höger, oberoende av flygriktning (som Resogun) | ← → (eller Z X) | knapparna ◀ ▶ |
| Skjut dit skeppet tittar | Mellanslag, Enter, J, K eller musknapp på spelytan | – |
| Visa/dölj panel | `P` | – |

## Panel
Alla fält i `Tuning` (se [data-model.md](../data-model.md)) som skjutreglage, grupperade i
Skepp / Skott / Explosion / Skakning / Glow / Fiende, plus skrivskyddad fps och kvalitetsnivå.
Ändringar gäller direkt (nästa bildruta). Inget sparas.
