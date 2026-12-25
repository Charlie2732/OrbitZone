// Startpunkt: kopplar ihop allt och kör spelloopen.
import { Game, ARRIVE_TIME, STAGE2, applyProductionConfig, type Hooks } from './entities';
import { SmoothView } from './smoothview';
import { Renderer, IS_MOBILE } from './render';
import { installDevTools } from './devtools';
import { Particles, EXPLOSION_FX, SHIP_DEATH_FX, type ExplosionFx } from './particles';
import { Quality } from './quality';
import { GFX } from './graphics';
import { parseParams } from './params';
import { initInput, pollInput, input } from './input';
import { rumble } from './gamepad';
import { initAudio, playShot, playExplosion, playEnemyShot, playEnforcerCharge, playEnforcerFire, playInterceptorWarn, playInterceptorShot, playGeminiCharge, playArmorHit, playHunterCharge, playHunterFire, playCryoFire, playCryoHit, playPickup, playCrystal, playPerfectPower, playRewardSfx, playBossBeam, playRift, playWind, muffle } from './audio';
import { gunTips } from './guns';
import { updateHud, announce, padMenu, setRestartHandler } from './hud';
import { COMBO_MAX } from './score';
import { makePops } from './scorepop';
import { bossShape } from './boss';
import { preloadVoice, playVoice, stopVoice, enableAbilitySfx, playAbilitySfx } from './voice';
import { enableHypershiftDemo, installHypershiftDemo, syncHypershift } from './hypershiftdemo';
import { preloadMusic, startMusic, toggleMusic, setMusicLevel, restartMusic } from './music';
import { preloadMenuMusic, startMenuMusic, stopMenuMusic, unlockMenuMusic } from './menumusic';
import { startIntro, updateIntro, introVisible } from './studiointro';
import { showStageIntro, STAGE_TOTAL } from './stageintro';
import { playClip, startArrivalSound, setDialogFiles, hasVoice, voiceDuration, type ArrivalSound, type VoiceId } from './voice';
import { PAIRS, chooseDialog, commitDialog } from './missiondialog';
import { skipTitle, titleVisible, titleStage, setShipPicker, menuMove, menuActivate, menuBack, revealMenu, selectBack, selectMove, selectFocus, selectActivate } from './titlescreen';
import { PICKABLE, savedShip, saveShip } from './shipchoice';
import type { ShipModelId } from './shipmodel';
import { needsRotate, tryLandscape, addFullscreenButton } from './orientation';
import { createPanel, type Stats } from './panel';
import { getEnemyModel } from './enemies';
import { getShip, nose, NOSE_DROP, MARKII_NOSE_DROP } from './ships';
import { RADIUS, angleDiff, modelUnit } from './world';
import { TUNING } from './tuning';

const STEP = 1 / 120; // simuleringen går alltid i 120 Hz, oavsett skärmens bildhastighet
const startShip: ShipModelId = new URLSearchParams(window.location.search).has('skepp') ? parseParams(window.location.search).shipModel : savedShip(); // adressen går före det sparade valet
const params = parseParams(window.location.search);
const ship = getShip(params.ship);
const game = new Game(params.enemies, params.invincible, ship);
applyProductionConfig(game); // bana 1 följer manuset, och bana 1:s boss har hjärnan (se entities.ts)
let enemyDebug: ((g: typeof game) => void) | null = null; // testlägen (?fiendetyp=, ?enemydebug) finns bara i dev-bygget, se devtools.ts
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('hypershift') === '1') { enableHypershiftDemo(); installHypershiftDemo(); } // HYPERSHIFT steg 1: presentationsprov (HUD och röster), bara dev
if (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') enemyDebug = installDevTools(game, params.level, window.location.search, (t, y, o) => renderer.project(t, y, o));
if (params.shipModel === 'skepp2') { game.skepp2 = true; game.rail.left = Math.max(0, Math.round(TUNING.railCount)); } // ?skepp=2: railgun på Shift/LT
if (new URLSearchParams(window.location.search).has('bomber')) game.endlessBombs = true; // ?bomber: obegränsat, för test
if (params.boss && params.level === 1) { game.fills = 2; game.startBoss(); }
{ const bf = Number(new URLSearchParams(window.location.search).get('bfas')); if (params.boss && params.level === 1 && bf >= 2) game.boss.hp = Math.round(game.boss.maxHp * (bf >= 3 ? 0.3 : 0.6)); } // ?bfas=2 / ?bfas=3: bossen startar med HP i fas 2 (60 %) eller fas 3 (30 %) och fasbytet visas direkt; bara nuvarande HP ändras, aldrig max-HP // ?boss: möt bossen direkt, för att testa
const renderer = new Renderer(document.getElementById('game') as HTMLCanvasElement, ship, startShip);
game.viewArc = () => renderer.viewHalfArc; // Wave Director lägger entréer utanför verkligt kamerasynfält
game.onScreen = (theta) => renderer.isVisibleTheta(theta); // Hunters Predator Lance laddar och avfyras bara när förvarningen syns i bild

if (params.level === 1) renderer.preloadDrone(); // bana 1:s topp har en tung drönare
const particles = new Particles();
const pops = makePops((theta, y, out) => renderer.project(theta, y, out)); // poängsiffror där fiender dör
/**
 * Mission Debrief (bossen på bana 1 besegrad): Phantom säger antingen "Target neutralized" + "Mission complete" eller "Sector secured" (50/50), och Command svarar alltid med nästa uppdrag.
 * Varje replik startar när den föregående faktiskt har spelat klart (ljudets egen slut-händelse), så inget överlappar eller klipps. debriefRun gör att en omstart eller ett banbyte avbryter kedjan.
 * Saknas en fil eller är ljudet blockerat går kedjan tyst vidare utan att hålla något.
 */
let debriefRun = 0, debriefBusy = false; // debriefBusy: dialogen pågår, övergången till bana 2 väntar tills Command talat klart
function missionDebrief(): void {
  debriefBusy = true;
  const run = ++debriefRun, ok = (): boolean => run === debriefRun && game.level === 1 && game.state === 'won';
  const end = (): void => { if (run === debriefRun) debriefBusy = false; };
  const command = (): void => { if (ok()) playClip('nextOp', end); else end(); };
  const b = hasVoice('secured') && Math.random() < 0.5;
  if (b) playClip('secured', command);
  else playClip('neutralized', () => { if (ok()) playClip('complete', command); else end(); });
}
let pendingStage = params.level; // banintrot visas först när startbilden är borta (och vid varje ny bana)
function goToLevel(level: number): void {
  pendingStage = level;
  debriefRun++; debriefBusy = false; stopVoice();
  game.startLevel(level);
  game.ship.arrive = ARRIVE_TIME;
  renderer.setLevel(level);
  setMusicLevel(level);
  if (level === 2) announce('LEVEL 2: DESERT');
  if (level === 3) announce('LEVEL 3: ICE WORLD');
  if (level === 4) announce('LEVEL 4: VOLCANO');
}
/** PLAY AGAIN efter Game Over: samma bana startar om på plats. Inga modeller, texturer eller renderingsresurser laddas om, och varken intro eller huvudmeny visas. Rekord och inställningar ligger kvar. */
function restartRun(): void {
  blasts.length = 0; hitstop = 0; // väntande efterexplosioner och ett pågående hitstop hör till den gamla omgången
  pendingStage = game.level; // banintrot (STAGE N) visas igen, som vid en ny bana
  debriefRun++; debriefBusy = false; stopVoice();
  game.startLevel(game.level); // liv, poäng, förmågor, mätare, våg- och bossmanus och skeppet nollställs
  game.ship.arrive = ARRIVE_TIME;
  restartMusic(); // banans låt från början, som vid ordinarie banstart
}
setRestartHandler(restartRun);
{ const fas = Number(new URLSearchParams(window.location.search).get('fas')); if (fas >= 1 && fas <= STAGE2.length) game.stageTime = STAGE2[fas - 1].from; } // ?bana=2&fas=N: börja i fas N av bana 2:s manus, för test
if (new URLSearchParams(window.location.search).has('storm')) game.forceStorm = true; // ?storm: stormen (och vindbyarna) ligger på hela tiden, för test
if (new URLSearchParams(window.location.search).has('plasma')) game.plasma = true; // ?plasma: Phantoms bomb är en plasma storm i stället för chockvågen, för test
if (new URLSearchParams(window.location.search).has('repulsor')) { Object.assign(TUNING, { boss1Ambush: 0, boss1Tractor: 0, boss1Plasma: 0, boss1Burst: 0, boss1RepulsorFirst: 2, boss1RepulsorCool: 5, boss1RepulsorHits: 0, boss1RepulsorNear: 60 }); } // ?repulsor: bara Repulsor Wave, utan krav på närhet eller beskjutning, för test
if (new URLSearchParams(window.location.search).has('avstand')) { Object.assign(TUNING, { boss1ShieldFirst: 4, boss1ShieldCool: 6, boss1AmbushFirst: 8 }); } // ?avstand: alla förmågor på, men Energy Shield kommer ofta och tidigt (för att prova avståndet när du trycker på under skölden)
if (new URLSearchParams(window.location.search).has('kombo')) { Object.assign(TUNING, { boss1AmbushFirst: 5, boss1AmbushCool: 10, boss1ComboFirst: 3, boss1ComboCool: 4 }); } // ?kombo: alla förmågor på, men Ambush och kombinationerna kommer tidigare (attackernas egna vilor och förvarningar är oförändrade), för test
if (new URLSearchParams(window.location.search).has('skold')) { Object.assign(TUNING, { boss1Ambush: 0, boss1Tractor: 0, boss1Plasma: 0, boss1Burst: 0, boss1Repulsor: 0, boss1ShieldFirst: 2, boss1ShieldCool: 5, boss1ShieldHits: 0, boss1ShieldChance: 1 }); } // ?skold: bara Energy Shield, utan krav på beskjutning, för test
if (new URLSearchParams(window.location.search).has('plasmastrale')) { Object.assign(TUNING, { boss1Ambush: 0, boss1Intercept: 0, boss1Tractor: 0, boss1Burst: 0, boss1Repulsor: 0, boss1PlasmaCool: 3 }); } // ?plasmastrale: bara Plasma Beam, tätt (för att granska utseendet)
if (new URLSearchParams(window.location.search).has('flotta')) TUNING.hunterCount = 0; // ?flotta: bara krigsskeppen, för test
if (new URLSearchParams(window.location.search).has('jagare')) { TUNING.hunterCount = 1; game.noFleet = true; } // ?bana=2&jagare: en enda jägare, för test
if (new URLSearchParams(window.location.search).has('robot')) { game.homingMissiles = true; if (params.level === 1) for (const e of game.enemies) e.kind = 'skold'; } // ?robot: bara sköldfiender, och de skjuter sökande robotar, för test
if (new URLSearchParams(window.location.search).has('slow')) game.alwaysSlow = true; // ?slow: slow motion vid varje väjning, för test
{ const m = Number(new URLSearchParams(window.location.search).get('manus')); if (m > 0 && params.level === 1) game.skipStage1(m); } // ?manus=sekunder: hoppa till en tidpunkt i bana 1:s manus, för test
if (params.level === 2) goToLevel(2);
if (params.level === 3) goToLevel(3); // ?bana=3: isvärlden, för test
if (params.level === 4) goToLevel(4); // ?bana=4: vulkanvärlden, för test
if (params.boss && params.level === 3) { game.targetEnemies = 0; game.fills = 2; game.startBoss(); } // ?bana=3&boss: tefatet, bana 3:s boss, för att se det
if (params.boss && params.level === 2) { TUNING.hunterCount = 0; game.targetEnemies = 0; TUNING.stormStrength = 0; game.fills = 2; game.startBoss(); } // ?bana=2&boss: möt bana 2:s boss direkt, för att testa
const quality = new Quality(); quality.lowFps = GFX.fpsLow; quality.highFps = GFX.fpsHigh; if (!GFX.adaptive) quality.level = GFX.effectLevel; // grafikprofilen: FPS-mål och, för fasta profiler, en fast effektnivå (Auto: 55/58 och nivå 1 som förut)
// På telefon backar kameran långt ut, så samma fart ser långsammare ut på skärmen: upp/ner får 1,5 gånger så hög fart (reglaget visar värdet).
if (IS_MOBILE) TUNING.shipSpeedVertical = Math.min(20, TUNING.shipSpeedVertical * 1.5);
// Fingerstyrning: kameran närmare (allt större) och halv träffyta, eftersom elden och styrningen är enklare att hantera då.
if (IS_MOBILE) { TUNING.camMobile = 0.8; TUNING.shipHit /= 2; }
// Skeppsvalet: storlek och träffyta utgår från grundvärdena (Phantom är det enda spelbara skeppet).
const BASE_SCALE = TUNING.shipScale, BASE_HIT = TUNING.shipHit;
function applyShip(id: ShipModelId): void {
  TUNING.shipScale = BASE_SCALE; TUNING.shipHit = BASE_HIT;
  game.gravityFlight = id === 'klinga'; // Phantom (Mark II): Alien-flygprofilen (gfdProfile 2) är ordinarie flygfysik, även i produktion
  game.burst = id === 'klinga'; // Phantom: överdrift på V/X (bomben är kvar)
  game.noseDrop = id === 'klinga' ? MARKII_NOSE_DROP : NOSE_DROP; // Mark II:s nosspets är uppmätt ur modellen (se ships.ts)
}
applyShip(startShip);
if (PICKABLE.some((p) => p.id === startShip)) setShipPicker(PICKABLE, startShip, (id) => { applyShip(id as ShipModelId); renderer.setShipModel(id as ShipModelId); saveShip(id as ShipModelId); });
if (IS_MOBILE) quality.level = 0.7; // telefoner börjar lägre i stället för att behöva ramla ner först
const stats: Stats = { fps: 60, quality: 1, enemies: params.enemies };

initInput(IS_MOBILE);
const gui = createPanel(params.debug, stats);
const bossInfo = { läge: '-', 'ur skottlinjen (s)': 0, 'väjvila (s)': 0, väjningar: 0, ryck: 0 }; // bana 1:s bosshjärna, bara i debug-panelen
{ const f = gui.addFolder('Boss bana 1: tillstånd'); for (const k of Object.keys(bossInfo)) f.add(bossInfo, k as keyof typeof bossInfo).listen().disable(); }
preloadMenuMusic(); // menymusiken (3,3 MB) laddas också direkt
preloadMusic(); // låten (7,7 MB) laddas medan studiobilden visas, så den kan starta direkt när spelet börjar
// PLAY AGAIN efter Game Over sätter en engångsflagga: då hoppas studiointrot och huvudmenyn över och banan startar direkt (sparade rekord, skepp och inställningar ligger kvar i localStorage)
const restarting = ((): boolean => { try { const r = sessionStorage.getItem('ps.restart') === '1'; sessionStorage.removeItem('ps.restart'); return r; } catch { return false; } })();
const introUp = (): boolean => !restarting && introVisible();
if (restarting) skipTitle(); else startIntro(); // "DUTCH GAME STUDIOS presents": tyst, spelet står still, och inget startar förrän den är klar
for (const ev of ['keydown', 'pointerdown'] as const) window.addEventListener(ev, () => { unlockMenuMusic(); if (introUp()) return; initAudio(); preloadVoice(); startMenuMusic(); if (musicOn) startMusic(); });
window.addEventListener('keydown', (e) => { // namnbilden: valfri tangent går vidare. Skeppsvalet: vänster/höger (och A/D) byter skepp, Enter bekräftar
  if (introUp()) return;
  if (titleStage() === 'menu') { // huvudmenyn: upp/ner (W/S), Enter eller mellanslag väljer, Escape går tillbaka från en undersida
    if (e.code === 'ArrowUp' || e.code === 'KeyW') menuMove(-1); else if (e.code === 'ArrowDown' || e.code === 'KeyS') menuMove(1);
    else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') menuActivate(); else if (e.code === 'Escape' || e.code === 'Backspace') menuBack();
    return;
  }
  // skeppsvalet: vänster/höger byter skepp, upp/ner flyttar markeringen, Enter väljer, Escape går tillbaka (först ur SHIP DETAILS)
  if (e.code === 'Escape' || e.code === 'Backspace') selectBack();
  else if (e.code === 'ArrowLeft' || e.code === 'KeyA') selectMove(-1);
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') selectMove(1);
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') selectFocus(-1);
  else if (e.code === 'ArrowDown' || e.code === 'KeyS') selectFocus(1);
  else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') selectActivate();
});
window.addEventListener('pointerup', () => { if (!introUp()) tryLandscape(); }); // helskärm godkänns bara när fingret släpps, inte när det trycks ner
addFullscreenButton();
window.addEventListener('keydown', (e) => { if (e.code === 'KeyM') toggleMusic(); }); // M: musik av/på

/** [ljusstyrka, ljusfärg, blixtstorlek] per fiendetyp på bana 1 (befintlig explosionslampa och addBlast; ingen ny ljuskälla). */
const EXPLOSION_LIGHT: Record<string, [number, number, number]> = { skold: [10, 0xff5a30, 5.5], spets: [7, 0x60ff70, 3.4], tvilling: [7, 0x70c8ff, 4.0], fat: [9, 0xffa030, 5.0] };
// HYPERSHIFT steg 3: gameplay-provläge (bara dev, &hypershift=2). C aktiverar; allt annat (tider, HUD, grafik, röster) följer spelets tillstånd.
const odFree = import.meta.env.DEV && new URLSearchParams(window.location.search).has('odfri'); // bara dev: ingen väntan mellan Overdrive-aktiveringar, för visuell provning
{ const p = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('odpulse') : null; if (p === null || p === '4') game.odSpeed = 1.5; } // ordinarie Overdrive (Reactor Surge): 1,5 × normal fart i sidled. Bara dev: &odpulse=0–3 ger den äldre farten 1,2 för jämförelse. // // Reactor Surge (bara dev): 1,5 × normal fart i sidled under Overdrive (ordinarie värde 1,2), samma mjuka in- och utgång
if (import.meta.env.DEV) { const v = Number(new URLSearchParams(window.location.search).get('odfart')); if (v > 0) game.odSpeed = v; } // bara dev (&odfart=1.2|1.5): Overdrives fart i sidled för sig, för att mäta fart och utseende var för sig
const sfxSolo = import.meta.env.DEV && new URLSearchParams(window.location.search).get('abilitysfx') === '2'; // bara dev: aktiveringsljuden utan aktiveringsrösterna (felsökning av mixen)
if (import.meta.env.DEV && (sfxSolo || new URLSearchParams(window.location.search).get('abilitysfx') === '1')) enableAbilitySfx(); // bara dev: aktiveringsljud för Hypershift, Stealth och Overdrive
const hyperFree = import.meta.env.DEV && new URLSearchParams(window.location.search).has('hyperfri');
const hyperPlay = startShip === 'klinga' && ((p) => p === null || p === '2')(import.meta.env.DEV ? new URLSearchParams(window.location.search).get('hypershift') : null); // ordinarie för Phantom. Bara dev: &hypershift=0 stänger av (A/B), =1 är det äldre presentationsprovet
if (hyperPlay) { enableHypershiftDemo(); game.hyperOn = true; window.addEventListener('keydown', (e) => { if (e.code === 'KeyC' && !e.repeat) game.hyperAsk = true; }); }
const hooks: Hooks = {
  hypershift(what) { if (hyperPlay && what === 'on') playAbilitySfx('hypershift'); if (hyperPlay && !(sfxSolo && what === 'on')) playVoice(what === 'on' ? 'hypershift' : what === 'off' ? 'hypershiftOff' : 'hypershiftReady'); },
  shot() {
    playShot();
    rumble(0, 0.25, 40, TUNING.rumble); // lätt puls i kontrollen
    renderer.kick(); // rekyl
    const s = game.ship;
    const now = performance.now(), first = now - lastShotAt > 300; // första skottet i en serie får en större blixt
    lastShotAt = now;
    const nz = nose(ship, TUNING.shipScale, game.noseDrop); // Phantom skjuter ett skott ur nosen: blixten sitter där, som skottet startar
    const tips = game.burst ? [{ along: s.facing * nz.dx * modelUnit(), up: (nz.dx * Math.sin(s.pitch) + nz.dy * Math.cos(s.pitch)) * modelUnit(), out: 0 }] : gunTips(ship, s.facing, s.pitch, s.roll);
    const sep = renderer.gunSepDir(s.y, (tips[0]?.up ?? 0) - (tips[1]?.up ?? 0), (tips[0]?.out ?? 0) - (tips[1]?.out ?? 0));
    particles.emitMuzzle(tips, s.theta, s.y, s.facing, s.velTheta, quality.level, first ? 2.6 : game.burstT > 0 ? 1.5 : 1, sep, game.burst, game.burstT > 0);
  },
  enemyShot(kind) { if (kind === 'tung') playEnforcerFire(); else if (kind === 'plasmasalva') playInterceptorShot(); else if (kind === 'cryo') playCryoFire(); else if (kind === 'lans') playHunterFire(); else if (kind !== 'burst') playEnemyShot(kind); },
  enforcerCharge() { playEnforcerCharge(); },
  interceptorWarn() { playInterceptorWarn(); },
  geminiCharge() { playGeminiCharge(); },
  armorHit(theta, y) { particles.emitArmorHit(theta, y, quality.level); playArmorHit(); },
  hunterCharge() { playHunterCharge(); },
  cryoHit() { playCryoHit(); }, // Plasma Burst har inget ljud ännu
  hit(theta, y, kind, mode) { particles.emitHitSparks(theta, y, quality.level, kind === 'boss' ? 1.8 : KILL_WEIGHT[kind ?? ''] ?? 1, mode); },
  cloakOn(perfect) { playAbilitySfx('stealth'); if (!sfxSolo) playVoice(perfect ? 'perfect' : 'stealth'); }, // Phantom: lyckad Cloak; Perfect Cloak ersätter Stealth engaged
  cloakOff() { playVoice('stealthOff'); },
  cloakReady() { playVoice('stealthReady'); },
  burstReady() { playVoice('overdriveReady'); },
  entrance() { if (mission === 'off') playVoice('online'); }, // skeppet blir synligt i entrén efter banintrot (inte vid respawn)
  burst() {
    if (game.burst) { playAbilitySfx('overdrive'); if (!sfxSolo) playVoice('overdrive'); } // bara Phantom
    rumble(0.4, 0.8, 300, TUNING.rumble);
    renderer.addTrauma(0.12); // (den gamla orange aktiveringsblixten är borttagen: Overdrive har nu bara Energy Sweep)
  },
  bomb(s) {
    if (game.burst) playVoice('shockwave'); // Shock Wave (Phantom)
    rumble(0.9, 0.6, 350, TUNING.rumble);
    renderer.addTrauma(0.3);
    if (game.burst) renderer.addExplosionLight(s.theta, s.y, 12, 0x2fe8ff); // Phantom: svagare, turkos blixt (ingen stor vit/orange blixt)
    else renderer.addExplosionLight(s.theta, s.y, 24);
    playExplosion(true);
  },
  enemyKilled(e, byBomb) {
    const boost = 1 + (0.5 * (game.combo - 1)) / (COMBO_MAX - 1); // kombon gör explosion och skakning större: x1 = 1,0 till x8 = 1,5
    const w = KILL_WEIGHT[e.kind] ?? 1; // tunga fiender ger större skakning, längre hit-stop och starkare vibration
    hitstop = Math.max(hitstop, (TUNING.hitstop * w) / 1000);
    rumble(0.35 * w, 0.5 * w, 130, TUNING.rumble);
    const green = e.kind === 'jagare';
    // krigsskeppet är tungt: större eldexplosion
    const efx = game.level === 1 && game.visualFx ? EXPLOSION_FX[e.kind] : undefined; // bana 1: egen explosionsprofil för Enforcer, Interceptor, Gemini och Hunter
    particles.spawnExplosion(getEnemyModel(e.kind), e.theta, e.y, e.facing, e.velTheta, quality.level, (e.kind === 'krigsskepp' ? 1.6 : 1) * boost, green ? 'green' : e.kind !== 'krigsskepp', efx);
    if (!byBomb) renderer.addTrauma(0.35 * w * boost); // bomben skakar en gång, inte en gång per fiende
    renderer.addExplosionLight(e.theta, e.y, efx ? EXPLOSION_LIGHT[e.kind][0] : 8, efx ? EXPLOSION_LIGHT[e.kind][1] : green ? 0x50ff40 : undefined);
    if (!byBomb) renderer.addBlast(e.theta, e.y, (efx ? EXPLOSION_LIGHT[e.kind][2] : e.kind === 'krigsskepp' ? 7 : 4.5) * boost, game.level, green); // träffblixt i två lager (bomben har sin egen stora effekt)
    playExplosion();
  },
  scored(points, combo, theta, y, kind) { pops.add(points, combo, theta, y, kind); },
  crystal(c) { playCrystal(game.crystalPoints / game.fillGoal()); particles.emitHitSparks(c.theta, c.y, quality.level, 0.35); }, // klang som stiger med mätaren och en liten gnista (befintlig partikelpool)
  perfect() { playPerfectPower(); },
  weapon() {
    announce('EXTRA BOMB'); // bana 1: bossen kommer när manuset är slut, inte när mätaren är full
    playPickup();
  },
  roulette(r) { playRewardSfx(game.roulette.bonus > 0 ? 'overflow' : r); if (game.burst && game.roulette.bonus <= 0) { if (r === 'weapon') playVoice('firepower'); else if (r === 'shield') playVoice('shieldOn'); } }, // rouletten har stannat (texten visas av hud.ts)
  shieldBroke(s) { // den burna skölden tog en träff: inget liv förloras
    if (game.burst) playVoice('shieldDown');
    rumble(0.7, 0.5, 250, TUNING.rumble);
    renderer.addTrauma(0.2);
    renderer.addExplosionLight(s.theta, s.y, 14, 0xb6ff5a);
    playExplosion(true);
  },
  l1Event(name) { // bana 1:s manus: varje stor våg varnas i förväg
    if (game.burst) { if (name === 'alert') playVoice('hostiles'); else if (name === 'heavy') playVoice('heavy'); } // bana 1:s befintliga varningar
    announce(name === 'alert' ? 'SWARM INCOMING' : name === 'heavy' ? 'HEAVY WAVE INCOMING' : name === 'warning' ? 'WARNING' : '');
  },
  enemyCharge() { playBossBeam(false); },
  bossBeam(phase) { playBossBeam(phase === 'fire'); },
  bossSpawned() { playRift(); if (game.burst) playVoice('threat'); },
  bossArrived(b) {
    rumble(0.6, 0.4, 400, TUNING.rumble);
    renderer.addTrauma(0.25);
    playExplosion(true);
    renderer.addExplosionLight(b.theta, b.y, 14);
  },
  bossHit(eye, b) {
    const sh = bossShape();
    if (eye) {
      const dir = angleDiff(game.ship.theta, b.theta) >= 0 ? 1 : -1;
      particles.spawnExplosion(ship.model, b.theta + (dir * sh.eyeDx) / RADIUS, b.y + sh.eyeDy, 1, 0, quality.level, 0.2, true); // gnistor från ögat
    }
  },
  bossDied(b) {
    if (game.burst) { if (game.level === 1) missionDebrief(); else { playVoice('neutralized'); playVoice('complete'); } } // bara bossar (hooken anropas bara från damageBoss); bana 1: Mission Debrief, övriga banor som förut (complete väntar på neutralized)
    bossSlowLeft = BOSS_SLOW_TIME; // slow motion medan bossen sprängs
    rumble(1, 0.8, 1500, TUNING.rumble);
    const sh = bossShape();
    const t0 = performance.now() / 1000;
    for (let i = 0; i < 14; i++) { // många explosioner över kroppen, sedan en stor på slutet
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      blasts.push({ at: t0 + 0.05 + i * 0.12, theta: b.theta + (Math.cos(a) * r * sh.rx) / RADIUS, y: b.y + Math.sin(a) * r * sh.ry, amount: 2.5, trauma: 0.15, light: 14, red: i % 2 === 0 });
    }
    blasts.push({ at: t0 + 1.9, theta: b.theta, y: b.y, amount: 8, trauma: 0.6, light: 30 });
    playExplosion(true);
  },
  shipKilled(s) {
    stopVoice();
    hitstop = Math.max(hitstop, (TUNING.hitstop * 3) / 1000);
    renderer.flashEdge(); // röd blixt i skärmkanten
    rumble(1, 1, 700, TUNING.rumble);
    // en stor första smäll, sedan fem mindre som följer efter över en halv sekund
    particles.spawnExplosion(ship.model, s.theta, s.y, s.facing, s.velTheta, quality.level, 3, false, game.burst ? SHIP_DEATH_FX : undefined); // Phantom: turkos urladdning, titanfragment och orange eld (inte den gamla lila modellens färger)
    renderer.addTrauma(0.8);
    renderer.addExplosionLight(s.theta, s.y, 18, game.burst ? 0x2fe8ff : undefined);
    playExplosion(true);
    for (let i = 0; i < 5; i++) {
      blasts.push({ at: performance.now() / 1000 + 0.1 + i * 0.11 + Math.random() * 0.05, theta: s.theta + (Math.random() - 0.5) * 0.05, y: s.y + (Math.random() - 0.5) * 2.5, fx: game.burst ? SHIP_DEATH_FX : undefined, color: game.burst ? 0x2fe8ff : undefined });
    }
  },
  gameOver() { if (game.burst) playVoice('failed'); },
  respawn(s) { // Phantom: kort turkos energipuls (gravitationssystemet återaktiveras): befintlig ljuskälla som avtar på ca 0,3 s och några turkosa gnistor
    renderer.snapCamera(s.theta); // kameran följer med till återkomstplatsen i stället för att svepa över banan
    if (game.burst && game.lives === 1) playVoice('lastLife');
    if (!game.burst) return;
    renderer.addExplosionLight(s.theta, s.y, 10, 0x2fe8ff);
    particles.emitHitSparks(s.theta, s.y, quality.level, 2, 0);
  },
};

// Dev: upprepa en explosionsprofil utan att döda något (?fxtest). __fxBoom('skold'|'spets'|'tvilling'|'fat', gammal?), __fxBoomAll(gammal?): gammal = true ger de gamla effekterna (utan profil).
if (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') {
  const boom = (kind: string, old = false): void => { const e = game.enemies.find((x) => x.alive && x.kind === kind); if (!e) return; const was = game.visualFx; game.visualFx = !old; hooks.enemyKilled?.(e, false); game.visualFx = was; };
  Object.assign(window, { __fxBoom: boom, __fxBoomAll: (old = false) => { for (const k of ['skold', 'spets', 'tvilling', 'fat']) boom(k, old); } });
}

let last = performance.now();
let stormOn = false;
let acc = 0;
// Dev-provläget &smooth=1 (Frame Pacing): simuleringen och bilden stegas med en utjämnad bildtid i stället för den senaste bildrutans råa längd.
// Verklig tid följs fortfarande (avvikelsen betalas tillbaka långsamt), ingen FPS-gräns och ingen kamerafördröjning. Utan parametern: exakt den gamla slingan.
const SMOOTH_Q = (import.meta.env.DEV ? new URLSearchParams(window.location.search).get('smooth') : null) ?? '2'; // ordinarie: '2' (bara bana 1). Bara dev: &smooth=0 originalslingan, &smooth=1 referensen
const SMOOTH = import.meta.env.DEV && SMOOTH_Q === '1';
// &smooth=2: simuleringen är originalets (fasta steg); bara de RITADE lägena flyttas till den utjämnade visningstiden (src/smoothview.ts).
const SMOOTH2 = SMOOTH_Q === '2'; const smView = SMOOTH2 ? new SmoothView() : null; let smOff = 0;
const smBuf = new Float32Array(12); let smN = 0, smI = 0, smDebt = 0;
let statTimer = 0;
const blasts: { at: number; theta: number; y: number; amount?: number; trauma?: number; light?: number; red?: boolean; fx?: ExplosionFx; color?: number }[] = []; // fördröjda explosioner: när du dör och när bossen går under
let musicOn = false; // musiken är av i menyn och startar när banan visar sitt namn (banintrot)
// Uppdragsintro (bana 1, första starten, PC): svart skärm, radioknaster, kommandorösten (staden tonas fram, STAGE 1), skeppets entré, bekräftelse; banmusik och kontroll direkt när den slutar. Av vid PLAY AGAIN, andra banor och mobil (dev: &intro=0).
let mission: 'off' | 'pre' | 'squelch' | 'command' | 'entry' | 'ack' = !restarting && !IS_MOBILE && params.level === 1 && !(import.meta.env.DEV && new URLSearchParams(window.location.search).get('intro') === '0') ? 'pre' : 'off';
let missionVeil: HTMLDivElement | null = null;
let cmdId: VoiceId = 'command', ackId: VoiceId = 'ack';
if (mission === 'pre') { const dlg = PAIRS[chooseDialog(import.meta.env.DEV ? Number(new URLSearchParams(window.location.search).get('dialog')) || 0 : 0)]; setDialogFiles(dlg.command, dlg.ack); } // vilket dialogpar (förladdas); dev: &dialog=1..12
if (mission === 'pre') { missionVeil = document.createElement('div'); Object.assign(missionVeil.style, { position: 'fixed', inset: '0', zIndex: '7', background: '#000', pointerEvents: 'none', opacity: '1' }); document.body.append(missionVeil); }
const ENGINE_FADE_LEAD = 0.6; // s före stopp: utklingningen börjar
let engineSfx: ArrivalSound | null = null, engineFading = false;
function missionRelease(): void { // bekräftelsen är slut: fiender, kontroll och banmusik
  if (mission === 'off') return;
  mission = 'off'; engineSfx?.stop(); engineSfx = null; game.entryGo = false; game.introHold = Math.min(game.introHold, 0.001);
  missionVeil?.remove(); missionVeil = null; musicOn = true; startMusic();
}
function missionStart(): void {
  mission = 'squelch';
  commitDialog(); // historiken: paret räknas som spelat nu
  setTimeout(() => { // menymusiken har tonat ut (1 s): inget överlapp
    playClip('squelch', () => {
      mission = 'command';
      if (!(hasVoice('command') && hasVoice('ack')) && hasVoice('command0') && hasVoice('ack0')) { cmdId = 'command0'; ackId = 'ack0'; } // det valda paret kunde inte laddas: originalparet (hela paret, aldrig blandat)
      showStageIntro(1, Math.min(STAGE_TOTAL, voiceDuration(cmdId) || STAGE_TOTAL)); // STAGE 1 under kommandorösten, staden tonas fram samtidigt
      if (missionVeil) { missionVeil.style.transition = 'opacity 2.2s ease-out'; missionVeil.style.opacity = '0'; }
      playClip(cmdId, () => { mission = 'entry'; game.entryGo = true; engineSfx = startArrivalSound(); engineFading = false; });
    });
  }, 1000);
  setTimeout(missionRelease, 45000); // skydd: ingenting får hålla spelet för alltid
}
let entered = false; // planet har swishat in efter startsidan
let hitstop = 0; // sekunder kvar av ett kort stopp i spelet vid träff

const SLOW_TIME = 2.8;
const PHANTOM_SLOW_TIME = 2.4; // slow motion när ett skott passerar nära medan Phantom är osynlig (s): hela osynlighetsförloppet syns i slow motion
let lastShotAt = 0;
const BOSS_SLOW_TIME = 2.4; // slow motion när bossen dör (s)
let bossSlowLeft = 0;
/** Hur tung en fiende känns när den dör: skakning, hit-stop och vibration skalas med den. */
const KILL_WEIGHT: Record<string, number> = { krigsskepp: 1.6, dronare: 1.5, jagare: 1.3, halvmane: 1.1, fat: 1.1, spets: 0.8, tefat: 0.8 };
const FULL_QUALITY = (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') && new URLSearchParams(window.location.search).has('fullkvalitet');
const MOTION_TEST = (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') && /[?&]motiontest(&|$)/.test(window.location.search);
/** Animationsdemo (dev): manövrerna upprepas var 16:e sekund av simuleringstid. Skriver bara `input.moveX/moveY`. */
const MOTION_STEPS: [number, number, number][] = [[1.6, 1, 0], [1.2, 0, 0], [1.6, -1, 0], [1.2, 0, 0], [1, 0, 1], [0.6, 0, 0], [1, 0, -1], [0.8, 0, 0], [1.4, 1, 1], [1.4, -1, -1], [0.6, 0, 0], [0.8, 1, 0], [0.8, -1, 0], [0.8, 1, 0], [1.2, 0, 0]];
let motionLabel: HTMLDivElement | null = null, motionShown = '';
function motionScript(t: number): void {
  let u = t % 16; input.moveX = 0; input.moveY = 0;
  for (const [d, x, y] of MOTION_STEPS) { if (u < d) { input.moveX = x; input.moveY = y; break; } u -= d; }
}
/** Dev (?markii): A/B-etikett och tangenterna N (animation) och M (slow, bara i demon). Skapas en gång, texten ändras bara vid byte. */
function motionUi(): void {
  if (!motionLabel) {
    motionLabel = document.createElement('div'); motionLabel.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);font:700 18px sans-serif;color:#7ff;z-index:99;pointer-events:none;text-shadow:0 0 6px #000';
    document.body.appendChild(motionLabel);
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyM' && MOTION_TEST) TUNING.motionSlow = TUNING.motionSlow >= 1 ? 0 : 1; });
  }
  const txt = 'GRAVITY PIVOT' + (TUNING.motionSlow >= 1 ? ' · SLOW 25 %' : '') + '  [M = slow]';
  if (txt !== motionShown) { motionShown = txt; motionLabel.textContent = txt; }
}
let slowLeft = 0, saves = 0;
function frame(now: number): void {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1); // efter flikbyte hoppar vi inte i tid, och tiden går aldrig bakåt
  last = now;
  if (!FULL_QUALITY && GFX.adaptive) quality.update(dt); // dev: &fullkvalitet = ingen adaptiv kvalitetssänkning (nivå 1 hela tiden)
  const intro = restarting ? false : updateIntro(dt);
  const title = titleVisible(); // ligger redan under studiobilden, så att den tonar över till startsidan och inte till spelet
  if (title && !intro) { startMenuMusic(); revealMenu(); } // musiken börjar så fort startsidan kommer, efter studiobilden
  if (!title) stopMenuMusic(); // banan har börjat: menymusiken tonas ut och banmusiken tar över
  if (!title && !entered) { entered = true; game.ship.arrive = ARRIVE_TIME; if (mission === 'pre') missionStart(); }
  if (mission === 'entry' && engineSfx && !engineFading && game.ship.arrive <= ENGINE_FADE_LEAD) { engineFading = true; engineSfx.fade(Math.max(0.03, game.ship.arrive)); } // ljudet tonas ut efter skeppets verkliga rörelse och är tyst när det stannar
  if (mission === 'entry' && game.ship.arrive <= 0) { mission = 'ack'; playClip(ackId, missionRelease); renderer.systemsPulse(); } // Systems Activation: energivågen startar i samma ögonblick som bekräftelsen börjar spelas (en gång: tillståndet lämnas direkt) // skeppet är på plats: bekräftelsen
  const holding = intro || title || needsRotate(); // spelet står still under studiobilden och startbilden, och när telefonen är stående
  if (pendingStage && !holding) { if (mission !== 'off') { game.holdIntro(1e9); pendingStage = 0; } else { showStageIntro(pendingStage); game.holdIntro(STAGE_TOTAL); pendingStage = 0; musicOn = true; startMusic(); } } // banintro: STAGE N och namnet; inga fiender förrän texten är borta

  for (let i = blasts.length - 1; i >= 0; i--) {
    const bl = blasts[i];
    if (now / 1000 < bl.at) continue;
    blasts.splice(i, 1);
    particles.spawnExplosion(ship.model, bl.theta, bl.y, 1, 0, quality.level, bl.amount ?? 1, bl.red ?? false, bl.fx);
    renderer.addTrauma(bl.trauma ?? 0.2);
    renderer.addExplosionLight(bl.theta, bl.y, bl.light ?? 7, bl.color);
    playExplosion();
  }

  const pad = pollInput();
  if (MOTION_TEST) motionUi(); // etiketten visas bara i animationsdemon, inte i den vanliga spelvyn
  if (MOTION_TEST) motionScript(game.time); // dev: ?markii&motiontest, skriptad styrning av den riktiga skeppsrörelsen (ingen ändring av fysik)
  const frozen = holding || game.introHold > 0 || game.ship.arrive > 0; // banintrot och skeppets entré
  if (frozen) input.dodge = false; // inget som trycks under dem följer med in i spelet
  if (frozen) input.bomb = false; // tryck på start- eller vridsidan ska inte följa med in i spelet
  if (pad.any && !introUp()) { initAudio(); preloadVoice(); startMenuMusic(); if (musicOn) startMusic(); }
  if (pad.start && !introUp() && !title) toggleMusic();
  padMenu(pad.nav, pad.ok);
  if (title && !introUp()) { // handkontrollen: valfri knapp på namnbilden; i skeppsvalet byter vänster/höger skepp och Start/A bekräftar
    if (titleStage() === 'menu') { if (pad.nav) menuMove(pad.nav); if (pad.ok || pad.start) menuActivate(); if (pad.back) menuBack(); }
    else { if (pad.back) selectBack(); if (pad.side) selectMove(pad.side); if (pad.nav) selectFocus(pad.nav); if (pad.start || pad.ok) selectActivate(); }
  }
  // slow motion vid en riktig räddning: nästan stillastående, glider mjukt in och ännu mjukare ut
  if (game.ship.saves !== saves) {
    saves = game.ship.saves; slowLeft = game.burst ? PHANTOM_SLOW_TIME : SLOW_TIME; // Phantom: kort slow motion när ett skott passerar nära medan skeppet är osynligt
    hitstop = Math.max(hitstop, 0.07); // en kort frysning markerar ögonblicket
    renderer.flashFocus();
    announce(game.burst ? 'PERFECT STEALTH' : 'PERFECT DODGE'); // Phantom: samma ruta, men det är osynligheten som räddade
    rumble(0.3, 0.7, 220, TUNING.rumble);
  }
  slowLeft = Math.max(0, slowLeft - dt);
  const ramp = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  const slow = ramp((SLOW_TIME - slowLeft) / 0.18) * ramp(slowLeft / 0.8);
  bossSlowLeft = Math.max(0, bossSlowLeft - dt);
  const bossSlow = ramp((BOSS_SLOW_TIME - bossSlowLeft) / 0.15) * ramp(bossSlowLeft / 0.8) * (bossSlowLeft > 0 ? 1 : 0);
  const scale = Math.max(0.12, 1 - 0.88 * slow - 0.75 * bossSlow) * (MOTION_TEST && TUNING.motionSlow >= 1 ? 0.25 : 1), step = STEP * scale; // kortare steg, så att rörelsen förblir mjuk
  renderer.slow = Math.max(slow, bossSlow * 0.7);
  game.timeScale = scale;
  muffle(slow);
  let dtS = dt, h = step, left = 0;
  let smRaw = false, smRun = false;
  const sm2 = SMOOTH2 && game.level === 1; // verifierad på bana 1 (även UFO-bossen); övriga banor kör originalslingan
  if (SMOOTH || sm2) {
    let mean = dt; if (smN > 0) { mean = 0; for (let i = 0; i < smN; i++) mean += smBuf[i]; mean /= smN; }
    if (dt > 0.09 || dt < 0.004 || (smN > 3 && Math.abs(dt - mean) > mean * 1.3)) { smN = 0; smI = 0; smDebt = 0; smRaw = true; } // hack eller flikbyte: börja om med rå tid
    else { smBuf[smI] = dt; smI = (smI + 1) % smBuf.length; if (smN < smBuf.length) smN++; mean = 0; for (let i = 0; i < smN; i++) mean += smBuf[i]; mean /= smN; dtS = mean + Math.max(-0.002, Math.min(0.002, smDebt * 0.1)); smDebt += dt - dtS; }
    if (holding) acc = 0; else if (hitstop > 0) hitstop -= dt; else if (sm2) { acc += dt * scale; smRun = true; } else { left = Math.max(1, Math.round(dtS / STEP)); h = (dtS * scale) / left; } // hela steg av lika längd: rörelsen per bildruta blir exakt den utjämnade tiden
  } else if (holding) acc = 0; else if (hitstop > 0) hitstop -= dt; else acc += dt * scale; // hitstop: simuleringen står still, bilden och skakningen går vidare
  let smSteps = 0; if (smView && sm2) smView.begin(game);
  while (import.meta.env.DEV && SMOOTH ? left-- > 0 : acc >= step) {
    smSteps++;
    game.update(h, input, hooks);
    if (hyperPlay && hyperFree && game.hyperCool > 0.5) game.hyperCool = 0.5; // bara dev (&hyperfri): ingen väntan mellan aktiveringar, för visuell provning
    if (odFree && game.burstCool > 0.5) game.burstCool = 0.5;
    if (game.hyperOn) syncHypershift(game.hyperT, game.hyperCool);
    if (quality.level >= 0.6 && TUNING.bulletTrail > 0) {
      for (const b of game.bullets) if (b.alive && Math.random() < TUNING.bulletTrail) particles.emitBulletTrail(b.theta, b.y, Math.sign(b.velTheta) || 1, quality.level);
    }
    particles.update(h);
    acc -= step;
  }
  if (smView && sm2) { // visningstiden går med den utjämnade bildtiden, simuleringen med sina hela steg: skillnaden är hur långt de ritade lägena flyttas
    smView.end(smSteps * step);
    if (holding) smOff = 0; else if (!smRun) { /* hitstop: bilden står still där den var, inget hopp tillbaka till simuleringens läge */ } else if (smRaw) smOff = acc; else smOff = Math.max(-0.045, Math.min(0.045, smOff + dtS * scale - smSteps * step));
    smView.shift(smOff);
  }
  try { renderer.draw(dtS * scale, game, particles, quality.level); } finally { if (smView) smView.restore(); } // de exakta värdena läggs alltid tillbaka, även om ritningen kastar ett fel
  updateHud(game, () => { if (debriefBusy) return false; goToLevel(2); }, !debriefBusy); // NEXT LEVEL väntar tills Command talat klart (slutskärmen står kvar)
  pops.update(dt);
  if (enemyDebug) enemyDebug(game);
  if (renderer.storm > 0 !== stormOn) { stormOn = renderer.storm > 0; if (stormOn) { announce('SANDSTORM'); playWind(); } }

  statTimer += dt;
  if (statTimer > 0.25) { statTimer = 0; { const br = game.brain, on = game.boss.active && game.level === 1 && game.bossBrain; bossInfo.läge = on ? br.mode + (br.bVisible ? '' : ' (osynlig)') : '-'; bossInfo['ur skottlinjen (s)'] = on ? Math.round(br.outT * 10) / 10 : 0; bossInfo['väjvila (s)'] = on ? Math.round(br.evadeRest * 10) / 10 : 0; bossInfo.väjningar = br.evades; bossInfo.ryck = br.dashes; }
  stats.fps = quality.fps; stats.quality = quality.level; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
