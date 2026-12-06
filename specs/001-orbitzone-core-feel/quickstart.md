# Quickstart: validera OrbitZone – kärnkänsla

## Förutsättningar
Node 22+, en modern webbläsare, helst en ny mobil på samma nätverk.

## Köra
```bash
npm install
npm run dev -- --host     # öppna adressen på dator och mobil
npm test                  # enhetstester för ren logik
npm run build && npm run preview
```

## Valideringsscenarier
1. **Flyga och skjuta (US1)** – `?fiender=0`. Håll → och släpp: skeppet glider vidare. Flyg ett helt varv: inga hopp. Håll mellanslag: kontinuerlig eld. Förväntat: FR-002, FR-003, FR-004, SC-007.
2. **Explosioner (US2)** – standardstart. Skjut en fiende: kubexplosion, glow och skakning i samma bildruta. Flyg in i en fiende: skeppet exploderar, omstart efter paus.
3. **Panelen (US3)** – `?debug`: panelen syns. Dra `explosionCubes`, `shakeStrength`, `bloomStrength` under spel: effekt direkt. Sätt värden till 0 och max: ingen krasch. `P` döljer/visar.
4. **Prestanda (US4)** – `?debug&fiender=50` på mobil: fps-räknaren ska ligga ≥58 normalt och aldrig <45. Prova `?fiender=500` på svag enhet: `kvalitet` ska sjunka och fps återhämta till ≥30 inom 5 s.
5. **URL (US5)** – `?fiender=abc`, `?fiender=-3`: standardvärde. `?ododlig`: kollision dödar inte.
6. **Sömmen** – flyg över sömmen med många fiender: inga objekt försvinner eller dubbleras.
7. **Publicering** – push till `main`; GitHub Actions publicerar. Öppna Pages-adressen och upprepa scenario 1–2.

## Känsloutvärdering (SC-006)
Låt 10 personer spela 2 minuter och fråga om explosionerna känns tillfredsställande.
