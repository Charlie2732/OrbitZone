# Data Model: OrbitZone – kärnkänsla

Allt spelstate är vanliga objekt i minnet. Positioner är (θ, y) på cylindern.

## Tuning (känsleinställningar) – `tuning.ts`
Enda källan för justerbara värden. Läses varje bildruta; ändras av panelen.

| Fält | Enhet | Standard (startvärde, ska justeras) | Intervall |
|---|---|---|---|
| shipSpeedAngular | enheter/s | 32 | 4–90 |
| shipSpeedVertical | enhet/s | 8 | 1–20 |
| accelInertia | 1/s | 6 | 0.5–30 |
| brakeInertia | 1/s | 3 | 0.5–30 |
| fireRate | skott/s | 12 | 1–40 |
| bulletSpeed | enheter/s | 80 | 20–200 |
| bulletLife | s | 0.8 | 0.2–3 |
| explosionCubes | antal | 40 | 0–200 |
| explosionSpeed | enhet/s | 10 | 1–40 |
| explosionLife | s | 1.2 | 0.2–4 |
| shakeStrength | enhet | 0.6 | 0–3 |
| shakeDecay | 1/s | 2.5 | 0.5–10 |
| bloomStrength | – | 1.2 | 0–4 |
| bloomRadius | – | 0.6 | 0–1.5 |
| bloomThreshold | – | 0.1 | 0–1 |
| enemySpeed | enheter/s | 10 | 0–60 |

Validering: panelen begränsar till intervallet; kod som läser värden MUST tåla intervallets ytterkanter (0 och max) utan krasch.

## TestParams – `params.ts`
`enemies: number` (default 12, heltal 0–500, annars default), `invincible: boolean`, `debug: boolean`.

## Ship
`theta, y, velTheta, velY, facing (−1|1), fireCooldown, alive, respawnTimer`.
Tillstånd: `alive → dead (explosion, paus ~1,5 s) → alive (återstart, fiender nollställs)`.

## Enemy ("Skrym")
`theta, y, velTheta, velY, phase (för vågrörelse), alive`. Modell: kubmall i `voxels.ts`.

## Bullet
`theta, y, velTheta, life`. Pool med fast storlek (t.ex. 128).

## Particle (explosionsfragment)
Typade arrayer: `theta/x,y,z, vx,vy,vz, rotation, life, maxLife, color`. Ringbuffert med tak
`maxParticles × quality`.

## VoxelModel
Lista av `{ dx, dy, dz, color }` i modellens eget rum. Används både för rendering och som start­positioner för explosionsfragment.

## QualityState
`level (0.25–1), avgFrameMs, timeSinceLastChange`. Skalar partikelmängd, därefter pixelratio och bloom.

## World
`radius R`, `height H`. Funktioner: `wrapAngle(a)`, `angleDiff(a,b)` (kortaste, −π..π), `toWorld(θ,y) → (x,y,z)`.
