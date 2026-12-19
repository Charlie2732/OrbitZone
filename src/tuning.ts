// Alla värden som påverkar spelkänslan. Allt annat i spelet läser härifrån varje bildruta,
// så panelen (panel.ts) kan ändra dem live. Lägg aldrig känsloförändrande tal någon annanstans.

export interface Tuning {
  shipSpeedAngular: number; // enheter/s runt cylindern (oberoende av banans radie)
  shipSpeedVertical: number; // enheter/s upp/ner
  accelInertia: number; // hög = snabb acceleration
  brakeInertia: number; // låg = lång glidning
  shipFill: number; // fyllnadsljus som lyser upp skeppets skrov (0 = av)
  shipPitch: number; // nosens lutning (grader) när skeppet flyger upp/ner
  shipBank: number; // rullning (grader) runt längdaxeln när skeppet flyger upp/ner
  shipTiltSpeed: number; // hur snabbt skeppet går in i lutningen (1/s; högt = nästan direkt)
  fireRate: number; // skott/s
  bulletSpeed: number; // enheter/s
  bulletInherit: number; // hur stor del av skeppets höjdfart skotten ärver (0 = flyger rakt, 1 = följer skeppets rörelse)
  bulletLife: number; // s
  bulletTrail: number; // svans efter skotten, 0 = ingen (Life Force-känsla), 1 = lång glödande ström
  explosionCubes: number; // fragment per förstört objekt
  explosionSpeed: number; // enheter/s
  explosionLife: number; // s
  shakeStrength: number;
  shakeDecay: number;
  rumble: number; // vibration i handkontrollen, 0 = av
  hitstop: number; // korta stopp i spelet vid träff, millisekunder
  vignette: number; // mörka hörn, 0 = av
  chroma: number; // färgsplittring vid stora explosioner, 0 = av // 1/s
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  enemySpeed: number; // enheter/s
  bossHealth: number; // hur mycket skada bossen tål (kroppen tar 1 per skott, ögat 3)
  bossLaserEvery: number; // sekunder mellan bossens laser
  bossRingEvery: number; // sekunder mellan bossens ring av skott
  bossRingGap: number; // så många kulor saknas i ringen (luckan du kan slinka igenom)
  bossDodge: number; // chans (0–1) att bossen väjer när ett av dina skott är på väg mot den
  crystalLife: number; // sekunder en kristall ligger kvar
  crystalMagnet: number; // inom så här långt drar skeppet kristallen till sig
  bombRange: number; // hur långt bombens chockvåg når
  shipHit: number; // träffytans radie på ditt skepp (halveras på mobil)
  flameLength: number; // motoreldens längd (x)
  flameHue: number; // färgen längst bak i elden (grader på färgcirkeln: 300 = magenta, 260 = lila, 210 = blå)
  flamePower: number; // motoreldens ljusstyrka (x)
  l1CalmEnd: number; // när den lugna starten tar slut och uppbyggnaden börjar
  l1AlertAt: number; // tidpunkten då stadens fönster blinkar rött (svärmen kommer en sekund senare)
  l1AlertLen: number; // hur länge fönstren blinkar rött före svärmen
  l1SwarmLen: number; // hur länge svärmens fas varar innan andningspausen
  l1BreatherLen: number; // andningspausens längd, nästan inga fiender
  l1PeakAt: number; // när den svåraste vågen kommer (varning 3 s före)
  l1PeakLen: number; // hur länge toppen varar
  l1QuietLen: number; // tid utan fiender, med varning, före bossen
  l1Calm: number; // fiender samtidigt i den lugna starten
  l1Build: number; // fiender samtidigt i uppbyggnaden (grupper från båda håll)
  l1Swarm: number; // hur många som kommer upp bakom husen
  l1Peak: number; // fiender samtidigt i toppen (utöver den tunga)
  l2HunterAt: number; // tidpunkten då första jägaren kommer in (i fas 1)
  l2ShooterAt: number; // tidpunkten då första sköldskytten kommer (i fas 1)
  l2Fleets: number; // så många formationer om 5 som får vara ute samtidigt från fas 2 (nästa kommer från andra hållet)
  l2FleetGap: number; // tid (s) innan en andra formation kommer, när det finns plats för fler
  l2Hunters: number; // jägare ute samtidigt i fas 4 och 5
  l2Shooters: number; // sköldskyttar samtidigt i fas 4 och 5
  l2BreatherAt: number; // när andningspausen före sista fasen börjar (inga nya fiender)
  l2BreatherLen: number; // andningspausens längd
  l2BossAt: number; // när bossen kommer på bana 2 (s sedan banan började): efter sista fasen (från 120 s)
  crystalScore: number; // bana 1–2: poäng per kristall (ingen kombomultiplikator)
  crystalComboTime: number; // bana 1–2: så många sekunder förlänger en kristall kombots tid (aldrig över comboWindow)
  gradeS: number; // poäng för betyg S
  gradeA: number; // poäng för betyg A
  gradeB: number; // poäng för betyg B (under det blir det C)
  comboWindow: number; // sekunder utan kill innan kombot nollställs
  crystalValue: number; // poäng per kristall (mätaren tar 500 per fyllning, två fyllningar till bossen)
  crashMargin: number; // krashhöjd relativt stadens högsta punkt: lägre (mer negativt) = du kan dyka längre ner mellan husen
  enemyDodge: number; // chans (0–1) att en fiende väjer när ett av dina skott är på väg mot den. 0 = väjer aldrig
  enemyBehindMul: number; // fiender bakom skeppet (åt motsatt håll mot dit det tittar) rör sig så här många gånger snabbare
  cubeRound: number; // kubernas rundade kanter (0 = skarpa)
  shine: number; // blänk på kuberna (0 = matta, 1 = blanka)
  envLight: number; // ljus från omgivningen som kuberna reflekterar
  exposure: number; // total ljusstyrka efter filmisk färgton
  enemyFireInterval: number; // sekunder mellan fiendeskott (före typens egen faktor)
  enemyBulletSpeed: number; // grundfart för fiendeskott (enheter/s)
  hunterCount: number; // jägare på bana 2
  hunterSpeed: number; // jägarens fart in från kanten, tills den syns (enheter/s)
  hunterAttack: number; // farten in mot spelaren när den anfaller
  hunterFlee: number; // farten när den flyr efter skottet
  hunterEvery: number; // sekunder mellan en jägares spjutskott
  hunterLead: number; // jägaren siktar framför dig (gånger fasens värde; 0 = siktar dit du är)
  hunterDodge: number; // jägaren väjer för dina skott (gånger fasens chans; 0 = väjer aldrig)
  hunterSalvo: number; // högsta antal spjut i en salva (1 = ett skott, som förut)
  hunterSalvoGap: number; // sekunder mellan spjuten i en salva
  hunterBeamSpeed: number; // spjutskottets fart (enheter/s)
  moonDistance: number; // halvmånen (bana 3): minsta avstånd i sidled till spelaren (enheter)
  moonBulletSpeed: number; // halvmånens skottfart (enheter/s)
  moonFirstShot: number; // tid från inflygning till första (översta) halvmånens skott (s)
  moonPause: number; // paus mellan salvorna: översta, mitten, nedersta, en åt gången (s)
  moonCharge: number; // uppladdningstid för den som skjuter härnäst (s)
  moonHp: number; // träffar en halvmåne tål
  moonShots: number; // antal skott per solfjäder
  tefatSpeed: number; // tefatets fart mot spelaren (enheter/s)
  ufoSize: number; // bana 3:s boss, tefatet: diameter (enheter)
  ufoHeight: number; // höjd (mitten) över botten
  ufoDistance: number; // avstånd i sidled från skeppet (åt höger) där tefatet står stilla när bossen dyker upp, i enheter längs banan
  ufoTilt: number; // lutning mot kameran (grader)
  ufoSpin: number; // snurrfart runt egen lodrät axel (grader per sekund)
  ufoDome: number; // glödstyrka: kupolen (isblå)
  ufoCore: number; // kärnan under (lila)
  ufoLead: number; // tefatets förutseende: 0 = siktar där du är, 1 = där du kommer att vara
  ufoAdapt: number; // hur mycket tefatet anpassar sig efter hur du klarar dig (0 = inte alls)
  ufoSpiralSpin: number; // hur snabbt spiralens solfjäder gungar (tre gånger detta i radianer/s)
  ufoSpiralGap: number; // tid mellan klotsalvorna (s): glesare = bredare luckor
  ufoSpiralEvery: number; // sekunder mellan tefatets plasmaspiral
  ufoLaserEvery: number; // sekunder mellan tefatets stråle (0 = av)
  ufoLampSpeed: number; // lamporna på kanten: hur många lampor per sekund löpljuset springer
  ufoLampStrength: number; // och styrka
  level3Pause: number; // bana 3: pausen mellan stegen i turordningen (s)
  railCharge: number; // skepp 2: railgunens laddtid (s)
  railDamage: number; // skepp 2: strålens skada, i vanliga skott (halvmånen tål 3, bossen räknar likadant)
  missileCount: number; // Raptor: antal robotar per salva (bomb-knappen)
  burstTime: number; // Phantom: så länge överdriften varar (s)
  burstMul: number; // Phantom: eldhastigheten under överdriften (gånger)
  burstCooldown: number; // Phantom: tid tills den kan användas igen (s)
  boss1Size: number; // bana 1:s boss (tefatet): diameter i enheter (träffytan följer med)
  boss1Tilt: number; // lutning mot kameran (grader; negativt = undersidan med energikällan syns)
  boss1Spin: number; // långsam rotation runt egen lodrät axel (grader/s)
  boss1Glow: number; // glödstyrka: lampor och energikälla (x)
  boss1Env: number; // reflexernas styrka i skrovet (x)
  boss1Rough: number; // skrovets råhet (x på texturens): lägre = blankare
  boss1Normal: number; // normalkartans styrka (x): lägre = mjukare yta, mindre gryn
  boss1Brain: number; // 1 = bana 1:s boss rör sig med hjärnan (boss1movement.ts), 0 = den gamla fjäderrörelsen (för jämförelse)
  boss1Speed: number; // kryssfart (enh/s)
  boss1Accel: number; // acceleration vid kryssning (enh/s²); inbromsning är 1,45 gånger så stark
  boss1Dash: number; // rycket: toppfart (enh/s)
  boss1DashAccel: number; // rycket: acceleration (enh/s²)
  boss1DashBrake: number; // rycket: inbromsning (enh/s²)
  boss1EvadeAccel: number; // väjningen: acceleration i höjdled (enh/s²)
  boss1React: number; // reaktionstid (s): hur gammal bossens bild av skeppet och skotten är
  boss1Evade: number; // väjchans per hotande skott (0..1)
  boss1Rest: number; // vila efter en väjning (s)
  boss1Recover: number; // återhämtning efter ryck och väjning (s, mitt i spannet)
  boss1Chaos: number; // hur mycket den slingrar (x)
  boss1Entrance: number; // 1 = bana 1:s boss kommer in med den filmiska entrén (≈4 s), 0 = gamla entrén
  boss1WaveQ: number; // energivågens nivå: 0 = följer grafikkvaliteten, 1 = låg, 2 = mellan, 3 = hög (för test)
  boss1Ambush: number; // 1 = bana 1:s boss kan göra Hyperspeed Ambush (ett varv runt cylindern och en hård inbromsning), 0 = av
  boss1Intercept: number; // 1 = bana 1:s boss kan göra Predictive Interception (en Ambush som möter dig framifrån när du flytt länge åt ett håll), 0 = av (som förut)
  boss1AmbushV: number; // Hyperspeed Ambush: toppfart (enh/s)
  boss1AmbushFirst: number; // Hyperspeed Ambush: tidigast efter så här lång tid (s) från bossens start
  boss1AmbushCool: number; // Hyperspeed Ambush: vila mellan två gånger (s; 2/3 av det när bossen är arg)
  boss1Tractor: number; // 1 = bana 1:s boss kan använda Tractor Beam (en blå stråle som drar skeppet mot tefatet), 0 = av
  boss1TractorCool: number; // Tractor Beam: vila mellan två gånger (s; 70 % av det när bossen är arg)
  boss1Plasma: number; // 1 = bana 1:s boss kan använda Plasma Beam (en orange energistråle som låser sin riktning och dödar vid träff), 0 = av
  boss1Burst: number; // 1 = bana 1:s boss kan använda Plasma Burst (salvor av lila plasmaskott: salva, solfjäder, gardin), 0 = av
  boss1BurstSpeed: number; // Plasma Burst: projektilfart (gånger grundfarten 20/16/13 enh/s). Salvan hinner ikapp en spelare som flyger bort i full fart; solfjädern och gardinen (långsammare) hinner bara ikapp en som flyger bort i lägre fart
  boss1BurstChance: number; // Plasma Burst: chans per beslut (x). 1 = 30–55 %
  boss1BurstWarn: number; // Plasma Burst: förvarning (s)
  boss1Tactics: number; // taktiska positionsbyten (framför/bakom, ovanför/under) på (1) / av (0)
  boss1LineMax: number; // längst tid bossen får ligga kvar i din skottlinje i sträck (s)
  boss1OutMax: number; // längst tid utanför skottlinjen innan den återvänder dit (s)
  boss1ModeMin: number; // lägenas minimitider (x)
  boss1FlankCool: number; // vila mellan flankeringar (s)
  boss1DistHoverLo: number;
  boss1DistHoverHi: number;
  boss1DistPursueLo: number;
  boss1DistPursueHi: number;
  boss1DistRepoLo: number;
  boss1DistRepoHi: number;
  boss1DistFlankLo: number;
  boss1DistFlankHi: number;
  boss1DistRetreatLo: number;
  boss1DistRetreatHi: number;
  boss1RetreatAt: number;
  boss1MinDist: number;
  boss1MaxDist: number;
  // Avstånd (enheter, längs banan) till skeppet: önskat sidoavstånd per läge, retreat-tröskel, och ett mjukt minimum/maximum i strid som brus och framförhållning inte kan bryta (sidbyten, väjning, Tractor, Ambush och Plasma Beam berörs inte). Största avståndet ligger under den synliga bågen (camArc 38° = ca 32 enheter) och skottens räckvidd (34).
  boss1BurstRange: number; // Plasma Burst: längsta avstånd (enheter) bossen väljer den på
  boss1Repulsor: number; // 1 = bana 1:s boss kan släppa Repulsor Wave (chockvåg som knuffar bort dig vid närstrid och intensiv beskjutning), 0 = av
  boss1RepulsorCool: number; // Repulsor Wave: vila mellan två gånger (s; 70 % av det när bossen är arg)
  boss1RepulsorFirst: number; // Repulsor Wave: tidigast efter så här lång tid (s) från bossens start
  boss1RepulsorNear: number; // Repulsor Wave: bossens bild av dig måste ligga närmare än så här (enheter) under en kort stund
  boss1RepulsorHits: number; // Repulsor Wave: så många träffar på bossen inom 1,5 s krävs (intensiv beskjutning)
  boss1RepulsorRange: number; // Repulsor Wave: vågens räckvidd (enheter); den synliga fronten och knuffen använder samma värde
  boss1RepulsorForce: number; // Repulsor Wave: knuffens längd (enheter) nära bossen; avtar linjärt till 0 vid räckvidden
  boss1RepulsorCharge: number; // Repulsor Wave: uppladdningen/förvarningen (s)
  boss1Combo: number; // 1 = bana 1:s boss kombinerar attackerna (Ambush, Repulsor, Burst + en uppföljande Beam/Burst/Tractor), 0 = av
  boss1ComboAmbush: number; // Attackkombinationer: andel av Ambush som får ett planerat uppföljningsanfall (resten är taktisk ompositionering)
  boss1ComboChance: number; // Attackkombinationer: chans att en kombination planeras efter Repulsor Wave respektive Plasma Burst
  boss1ComboCool: number; // Attackkombinationer: vila (s) som bara blockerar NYA kombinationer (de vanliga attackerna fortsätter som vanligt)
  boss1ComboFirst: number; // Attackkombinationer: första tidigast efter (s) från bossens start
  boss1ComboGap: number; // Attackkombinationer: minsta tid (s) mellan förstastegets slut och uppföljningen
  boss1ComboWindow: number; // Attackkombinationer: utgångstid (s) efter förstastegets slut; därefter avbryts planen
  boss1ComboShield: number; // Attackkombinationer: faktor på chansen för Plasma Beam och Plasma Burst medan Energy Shield är aktiv (1 = ingen skillnad); vilorna ändras aldrig
  boss1AwayBoost: number; // Avståndskorrigering: 1 = bossen kan få högre toppfart bort från dig på nära håll (upp till rycktoppfarten boss1Dash; aldrig mot dig), 0 = av (tidigare beteende)
  boss1AwayFrom: number; // Avståndskorrigering: börjar verka när bossens bild av dig ligger närmare än så här (enh)
  boss1AwayNear: number; // Avståndskorrigering: närmare än så här (enh) verkar den även när du står stilla; längre bort bara när du närmar dig bossen
  boss1AwayFull: number; // Avståndskorrigering: full effekt vid så här litet avstånd (enh)
  boss1RepulsorAbsorb: number; // Repulsor Wave: 1 = skott som Energy Shield tar emot räknas som träffar för Repulsor (aldrig för att tända ny sköld), 0 = bara träffar som tar skada
  boss1ShieldBonusMin: number; // Energy Shield: den offensiva bonusen (Beam/Burst-chansen) gäller bara när bossen ligger minst så här långt bort (enh)
  boss1ComboMinDist: number; // Attackkombinationer: Beam- och Burst-uppföljning startar bara när bossen ligger minst så här långt bort (enh); Tractor undantagen
  boss1Phases: number; // Bossfaser (bana 1): Faser på (1) / av (0): av = alltid fas 1
  boss1PhaseA: number; // Bossfaser (bana 1): Fas 2 börjar vid HP-andel
  boss1PhaseB: number; // Bossfaser (bana 1): Fas 3 börjar vid HP-andel
  boss1PhaseTrans: number; // Bossfaser (bana 1): Fasbyte: inga nya attackstarter (s)
  boss1PhaseNear: number; // Bossfaser (bana 1): Fasfart: ingen extra fart närmare än (enh)
  boss1PhaseFar: number; // Bossfaser (bana 1): Fasfart: full extra fart från (enh)
  boss1P2Cool: number; // Bossfaser (bana 1): Fas 2: offensiva vilor (x)
  boss1P3Cool: number; // Bossfaser (bana 1): Fas 3: offensiva vilor (x)
  boss1P2Chance: number; // Bossfaser (bana 1): Fas 2: offensiva chanser (x)
  boss1P3Chance: number; // Bossfaser (bana 1): Fas 3: offensiva chanser (x)
  boss1P2Util: number; // Bossfaser (bana 1): Fas 2: sköld/Repulsor-vilor (x)
  boss1P3Util: number; // Bossfaser (bana 1): Fas 3: sköld/Repulsor-vilor (x)
  boss1P2ComboCool: number; // Bossfaser (bana 1): Fas 2: kombo-vila (s)
  boss1P3ComboCool: number; // Bossfaser (bana 1): Fas 3: kombo-vila (s)
  boss1P2ComboChance: number; // Bossfaser (bana 1): Fas 2: kombo-chans efter Repulsor/Burst
  boss1P3ComboChance: number; // Bossfaser (bana 1): Fas 3: kombo-chans efter Repulsor/Burst
  boss1P2ComboAmbush: number; // Bossfaser (bana 1): Fas 2: Ambush med uppföljning (andel)
  boss1P3ComboAmbush: number; // Bossfaser (bana 1): Fas 3: Ambush med uppföljning (andel)
  boss1P2Flank: number; // Bossfaser (bana 1): Fas 2: flankeringsvila (x)
  boss1P3Flank: number; // Bossfaser (bana 1): Fas 3: flankeringsvila (x)
  boss1P2ModeMin: number; // Bossfaser (bana 1): Fas 2: lägesminimum (x)
  boss1P3ModeMin: number; // Bossfaser (bana 1): Fas 3: lägesminimum (x)
  boss1P2LineMax: number; // Bossfaser (bana 1): Fas 2: tid i skottlinjen (x)
  boss1P3LineMax: number; // Bossfaser (bana 1): Fas 3: tid i skottlinjen (x)
  boss1P2Speed: number; // Bossfaser (bana 1): Fas 2: fart i vanlig rörelse (x)
  boss1P3Speed: number; // Bossfaser (bana 1): Fas 3: fart i vanlig rörelse (x)
  boss1P2Accel: number; // Bossfaser (bana 1): Fas 2: acceleration (x)
  boss1P3Accel: number; // Bossfaser (bana 1): Fas 3: acceleration (x)
  boss1P2Spark: number; // Bossfaser (bana 1): Fas 2: urladdningar per sekund
  boss1P3Spark: number; // Bossfaser (bana 1): Fas 3: urladdningar per sekund
  boss1Shield: number; // 1 = bana 1:s boss kan tända Energy Shield (tar emot dina vanliga skott en stund vid intensiv beskjutning), 0 = av
  boss1ShieldHits: number; // Energy Shield: så många träffar på bossen inom fönstret krävs
  boss1ShieldWindow: number; // Energy Shield: träffarnas tidsfönster (s)
  boss1ShieldWarn: number; // Energy Shield: förvarningen innan den tar emot skott (s)
  boss1ShieldTime: number; // Energy Shield: hur länge den tar emot skott (s)
  boss1ShieldFade: number; // Energy Shield: upplösningen efteråt (s), skotten går igenom igen
  boss1ShieldCool: number; // Energy Shield: vila efter den slocknat (s; 70 % när bossen är arg)
  boss1ShieldFirst: number; // Energy Shield: tidigast efter så här lång tid (s) från bossens start
  boss1ShieldChance: number; // Energy Shield: chans per beslut (0..1) när villkoren uppfyllts
  boss1BurstCool: number; // Plasma Burst: vila mellan två gånger (s; 70 % av det när bossen är arg)
  boss1PlasmaCool: number; // Plasma Beam: vila mellan två gånger (s; 70 % av det när bossen är arg)
  boss1TractorPull: number; // Tractor Beam: dragkraftens styrka (1 = normal; taket följer alltid skeppets egen toppfart, så det går alltid att flyga loss)
  boss1Aggro: number; // hur ofta den ryckar och flankerar (x)
  rouletteBomb: number; // bana 1–2, full POWER-mätare: vikt för BOMB (chansen = vikten delat med summan av vikterna som går att få)
  rouletteShield: number; // vikt för SHIELD
  rouletteWeapon: number; // vikt för WEAPON UP
  rouletteLife: number; // vikt för EXTRA LIFE (sällsynt: 10 av 100 = 1 gång på 10)
  rewardBag: number; // Phantom Energy fas A: 1 = viktad blandningspåse (standard), 0 = den gamla slumpen med vikterna ovan (för A/B)
  crystalDiff: number; // 0 = alla kristaller är crystalValue värda (standard), 1 = värde per fiendetyp (Enforcer 30, Interceptor 35, Gemini 40, Hunter 45)
  skillBonus: number; // 0 = av (standard), 1 = combo x3–4 ger +10 % och x5+ +20 % kristallvärde
  perfectPower: number; // 0 = av (standard), 1 = Perfect Cloak och Perfect Break Turn ger +25 POWER
  rouletteSpin: number; // hur länge rouletten snurrar innan den stannar (s)
  weaponUpTime: number; // WEAPON UP: så länge det varar (s)
  weaponUpFan: number; // WEAPON UP på Phantom: vinkeln (grader) mellan mittskottet och sidoskotten i solfjädern
  weaponUpRaptorDmg: number; // WEAPON UP på Raptor: skadan per skott (gånger) med den tredje kanonen i mitten
  shieldGrace: number; // SHIELD: sekunder skydd efter att den burna skölden tagit en träff
  maxLives: number; // flest liv man kan ha (EXTRA LIFE)
  pierceTime: number; // Raptor: så länge pansarbrytande skott varar (s)
  pierceCooldown: number; // Raptor: laddtid (s)
  wraithMetal: number; wraithRough: number; wraithEnv: number; wraithNormal: number; wraithEmis: number; // Phantom Wraith (dev): materialreglage, standard = GLB:ns egna värden (faktor 1, 1, miljö 1, normal 0,43, emissive 3,7)
  mkTilt: number; mkMetal: number; mkRough: number; mkEnv: number; mkNormal: number; mkEmis: number; mkFill: number; mkEnvNew: number; mkSmooth: number; mkRotSpeed: number; mkTurnSoft: number; mkReturn: number; mkSig: number; gfdProfile: number; alnAccX: number; alnBrakeX: number; alnRevX: number; alnAccY: number; alnBrakeY: number; motionSlow: number; alrTime: number; alrEnergy: number; gfdAccX: number; gfdBrakeX: number; gfdRevX: number; gfdAccY: number; gfdBrakeY: number; mkEnergy: number; mkDirect: number; // Phantom Mark II (dev, ?markii): lutning, material (standard = GLB:ns egna värden) och eget fyllnadsljus (3,8 i stället för shipFill 38)
  wraithTilt: number; // Phantom Wraith (dev, ?wraith): lutning mot kameran i grader, −90…+90, standard 40. Reglaget finns bara i dev-bygget.
  raptorWuRate: number; // Raptor WEAPON UP (testvariant): skott/s medan WEAPON UP är aktiv. standard 9; 0 = av (gamla beteendet, raptorFireMul). Skadan per skott är oförändrad.
  raptorFireMul: number; // Raptor: eldhastighet (gånger); skadan per skott delas med samma tal, så totala styrkan är densamma
  vaporWidth: number; // Raptors ångstrimmor: bandets bredd som andel av planets längd
  raptorDodge: number; // Raptors väjning: 1 = Hollywood (hård kräng mot kameran, svep ut mot bilden, ångstrimmor från vingspetsarna, full efterbrännare), 2 = enkel vridning. Båda behåller din höjdstyrning
  pierceDamage: number; // Raptor: skadan per träff under det (gånger), och skotten går igenom fienderna
  missileBlast: number; // Raptor: explosionens radie runt en träff (enheter); allt inom den dör
  missileSpeed: number; // Raptor: robotarnas toppfart (enheter/s)
  enemyMissileTurn: number; // fiendens sökande robotar: hur snabbt de svänger mot dig (rad/s)
  missileTurn: number; // Raptor: hur snabbt robotarna svänger mot sitt mål (rad/s)
  missileLife: number; // Raptor: så länge en robot flyger (s)
  railCount: number; // skepp 2: antal railgunskott när banan börjar (som bomberna)
  shockRadius: number; // skepp 2: chockvågens radie (enheter)
  shockCooldown: number; // skepp 2: vila mellan chockvågorna (s)
  desertLines: number; // styrkan på cylinderns streck i öknen (1 = som i staden)
  citySkyGlow: number; // bana 1: styrkan på himlens rosa/lila glöd vid horisonten (1 = som i första versionen)
  cityMajorLines: number; // bana 1: styrkan på de tjocka, starka lodräta strecken (var sjätte), 1 = som förut
  stormStrength: number; // sandstormens täthet på bana 2 (0 = ingen storm)
  stormPush: number; // sandstormens vindbyar: högsta fart (enheter/s) som byarna knuffar planet upp och ner (0 = inga byar)
  stormEvery: number; // sekunder från en sandstorm till nästa
  fleetSpeed: number; // krigsskeppens fart (enheter/s)
  fleetEvery: number; // sekunder från att en formation lämnat till nästa
  windowBlink: number; // bana 1: andel av husens fönster som tänds och släcks långsamt (resten ändras aldrig)
  windowBlinkSpeed: number; // bana 1: takten på de blinkande fönstren (1 = normal)
  musicVolume: number; // 0 = ingen musik
  camMobile: number; // telefon liggande: kamerans avstånd gånger det här (lägre = närmare, cylindern och allt i den blir större, men du ser mindre åt sidorna)
  camArc: number; // hur stor del av banan som syns: halva bågen i grader (45 = en fjärdedel av omkretsen). Lägre = närmare
  camLead: number; // kameran siktar så här många sekunder före skeppet i flygriktningen
  camFollow: number; // hur snabbt kameran hinner ikapp (högt = stel, lågt = mjuk)
  enemyScale: number; // fiendernas storlek
  camHeight: number; // kamerans höjd över skeppets nivå (0 = i skeppets höjd, tittar rakt fram)
  camFollowY: number; // hur mycket kameran följer skeppet upp och ner (0 = fast i banans mitt, 1 = alltid i skeppets höjd)
  camFov: number; // synfält i grader
  slowEvery: number; // sekunder innan slow motion kan slå till igen
  slowLast: number; // "i sista ögonblicket": skottet ska ha högst så här många sekunder kvar när du väjer
  shipScale: number; // extra storlek på ditt skepp (1 = som fienderna), större på smala skärmar
  shipBaseRoll: number; // grundlutning på alla skepp mot kameran runt längdaxeln (grader), så att man ser ovansidan och vingarna
  shipLift: number; // hur mycket skeppets egna färger lyfts så att detaljerna syns mot mörkret
  modelScale: number; // storlek på skepp, fiender, skott och fragment (1 = standard)
}

export interface TuningDef {
  key: keyof Tuning;
  group: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number; // standardvärde
}

export const TUNING_DEFS: TuningDef[] = [
  { key: 'shipSpeedAngular', group: 'Skepp', label: 'Fart runt (enh/s)', min: 4, max: 90, step: 1, value: 16 },
  { key: 'shipSpeedVertical', group: 'Skepp', label: 'Fart upp/ner', min: 1, max: 20, step: 0.5, value: 11.5 },
  { key: 'accelInertia', group: 'Skepp', label: 'Acceleration', min: 0.5, max: 30, step: 0.1, value: 8 },
  { key: 'brakeInertia', group: 'Skepp', label: 'Inbromsning (lågt = glid)', min: 0.5, max: 30, step: 0.1, value: 3.5 },
  { key: 'shipFill', group: 'Skepp', label: 'Fyllnadsljus på skrovet (0 = av)', min: 0, max: 80, step: 1, value: 38 },
  { key: 'shipPitch', group: 'Skepp', label: 'Lutning nos (grader)', min: 0, max: 60, step: 1, value: 0 },
  { key: 'shipBank', group: 'Skepp', label: 'Rullning vingar (grader)', min: 0, max: 80, step: 1, value: 35 },
  { key: 'shipTiltSpeed', group: 'Skepp', label: 'Lutningshastighet', min: 2, max: 100, step: 1, value: 30 },
  { key: 'fireRate', group: 'Skott', label: 'Eldhastighet (/s)', min: 1, max: 40, step: 0.5, value: 4 },
  { key: 'bulletSpeed', group: 'Skott', label: 'Skotthastighet (enh/s)', min: 20, max: 200, step: 2, value: 45 },
  { key: 'bulletInherit', group: 'Skott', label: 'Skott ärver skeppets höjdfart (0–1)', min: 0, max: 1, step: 0.05, value: 0.4 },
  { key: 'bulletLife', group: 'Skott', label: 'Skottets livslängd (s)', min: 0.2, max: 3, step: 0.05, value: 0.8 },
  { key: 'bulletTrail', group: 'Skott', label: 'Svans efter skott', min: 0, max: 1, step: 0.05, value: 0 },
  { key: 'explosionCubes', group: 'Explosion', label: 'Kuber per explosion', min: 0, max: 300, step: 1, value: 120 },
  { key: 'explosionSpeed', group: 'Explosion', label: 'Spridningsfart', min: 1, max: 40, step: 0.5, value: 10 },
  { key: 'explosionLife', group: 'Explosion', label: 'Livslängd (s)', min: 0.2, max: 4, step: 0.05, value: 1.2 },
  { key: 'shakeStrength', group: 'Skakning', label: 'Styrka', min: 0, max: 4, step: 0.05, value: 1 },
  { key: 'rumble', group: 'Skakning', label: 'Vibration i kontrollen', min: 0, max: 1, step: 0.05, value: 1 },
  { key: 'hitstop', group: 'Skakning', label: 'Hitstop (ms)', min: 0, max: 150, step: 5, value: 40 },
  { key: 'vignette', group: 'Grafik', label: 'Vinjett', min: 0, max: 1, step: 0.01, value: 0.45 },
  { key: 'chroma', group: 'Grafik', label: 'Färgsplittring (explosion)', min: 0, max: 2, step: 0.05, value: 0.12 },
  { key: 'shakeDecay', group: 'Skakning', label: 'Avtagande (/s)', min: 0.5, max: 10, step: 0.1, value: 2.5 },
  { key: 'bloomStrength', group: 'Glow', label: 'Styrka', min: 0, max: 4, step: 0.05, value: 0.8 },
  { key: 'bloomRadius', group: 'Glow', label: 'Radie', min: 0, max: 1.5, step: 0.05, value: 0.6 },
  { key: 'bloomThreshold', group: 'Glow', label: 'Tröskel', min: 0, max: 1, step: 0.01, value: 0.8 },
  { key: 'enemyFireInterval', group: 'Fiende', label: 'Tid mellan skott (s)', min: 0.4, max: 20, step: 0.1, value: 12 },
  { key: 'enemyBulletSpeed', group: 'Fiende', label: 'Skottfart (enh/s)', min: 5, max: 60, step: 1, value: 8 },
  { key: 'cubeRound', group: 'Grafik', label: 'Rundade kanter', min: 0, max: 0.3, step: 0.01, value: 0.14 },
  { key: 'shine', group: 'Grafik', label: 'Blänk', min: 0, max: 1, step: 0.01, value: 0.4 },
  { key: 'envLight', group: 'Grafik', label: 'Omgivningsljus', min: 0, max: 1.5, step: 0.01, value: 0.25 },
  { key: 'exposure', group: 'Grafik', label: 'Exponering', min: 0.3, max: 2, step: 0.01, value: 0.7 },
  { key: 'enemySpeed', group: 'Fiende', label: 'Fart (enh/s)', min: 0, max: 60, step: 1, value: 3.5 },
  { key: 'crashMargin', group: 'Skepp', label: 'Krashhöjd (lägre = dyk djupare)', min: -2.5, max: 1, step: 0.1, value: -1.2 },
  { key: 'enemyDodge', group: 'Fiende', label: 'Väjer för skott (chans)', min: 0, max: 1, step: 0.05, value: 0.7 },
  { key: 'bossHealth', group: 'Boss', label: 'Bossens liv', min: 10, max: 1000, step: 10, value: 150 },
  { key: 'bossLaserEvery', group: 'Boss', label: 'Laser var (s, 0 = av)', min: 0, max: 30, step: 1, value: 0 },
  { key: 'bossRingEvery', group: 'Boss', label: 'Skottring var (s)', min: 2, max: 20, step: 1, value: 5 },
  { key: 'bossRingGap', group: 'Boss', label: 'Lucka i ringen (kulor)', min: 0, max: 8, step: 1, value: 3 },
  { key: 'bossDodge', group: 'Boss', label: 'Bossen väjer (chans)', min: 0, max: 1, step: 0.05, value: 0.5 },
  { key: 'crystalLife', group: 'Boss', label: 'Kristallen ligger kvar (s)', min: 2, max: 20, step: 0.5, value: 5 },
  { key: 'crystalMagnet', group: 'Boss', label: 'Magnetens räckvidd', min: 1.5, max: 8, step: 0.5, value: 6 },
  { key: 'bombRange', group: 'Skott', label: 'Bombens räckvidd', min: 10, max: 60, step: 1, value: 28 },
  { key: 'shipHit', group: 'Skepp', label: 'Träffyta ditt plan', min: 0.1, max: 1, step: 0.05, value: 0.6 },
  { key: 'flameLength', group: 'Motoreld', label: 'Eldens längd (x)', min: 0.4, max: 2.5, step: 0.05, value: 1 },
  { key: 'flameHue', group: 'Motoreld', label: 'Eldens färg längst bak', min: 0, max: 360, step: 1, value: 300 },
  { key: 'flamePower', group: 'Motoreld', label: 'Eldens styrka (x)', min: 0.2, max: 2.5, step: 0.05, value: 1 },
  { key: 'l1CalmEnd', group: 'Bana 1: manus', label: 'Lugn start slutar (s)', min: 5, max: 120, step: 1, value: 20 },
  { key: 'l1AlertAt', group: 'Bana 1: manus', label: 'Överraskning: varning vid (s)', min: 20, max: 200, step: 1, value: 50 },
  { key: 'l1AlertLen', group: 'Bana 1: manus', label: 'Överraskning: blinktid (s)', min: 0.5, max: 4, step: 0.1, value: 1 },
  { key: 'l1SwarmLen', group: 'Bana 1: manus', label: 'Svärmen: längd (s)', min: 5, max: 40, step: 1, value: 14 },
  { key: 'l1BreatherLen', group: 'Bana 1: manus', label: 'Andningspaus (s)', min: 3, max: 20, step: 1, value: 8 },
  { key: 'l1PeakAt', group: 'Bana 1: manus', label: 'Toppen börjar vid (s)', min: 30, max: 300, step: 1, value: 90 },
  { key: 'l1PeakLen', group: 'Bana 1: manus', label: 'Toppen: längd (s)', min: 10, max: 120, step: 1, value: 30 },
  { key: 'l1QuietLen', group: 'Bana 1: manus', label: 'Tyst före bossen (s)', min: 3, max: 20, step: 1, value: 6 },
  { key: 'l1Calm', group: 'Bana 1: manus', label: 'Lugn start: antal fiender', min: 0, max: 30, step: 1, value: 3 },
  { key: 'l1Build', group: 'Bana 1: manus', label: 'Uppbyggnad: antal fiender', min: 0, max: 30, step: 1, value: 6 },
  { key: 'l1Swarm', group: 'Bana 1: manus', label: 'Svärmen: antal fiender', min: 0, max: 30, step: 1, value: 8 },
  { key: 'l1Peak', group: 'Bana 1: manus', label: 'Toppen: antal fiender', min: 0, max: 40, step: 1, value: 10 },
  { key: 'l2HunterAt', group: 'Bana 2: manus', label: 'Första jägaren kommer vid (s)', min: 0, max: 120, step: 1, value: 15 },
  { key: 'l2ShooterAt', group: 'Bana 2: manus', label: 'Första sköldskytten kommer vid (s)', min: 0, max: 120, step: 1, value: 30 },
  { key: 'l2Fleets', group: 'Bana 2: manus', label: 'Krigsskeppsformationer samtidigt (från fas 2)', min: 1, max: 4, step: 1, value: 2 },
  { key: 'l2FleetGap', group: 'Bana 2: manus', label: 'Andra formationen kommer efter (s)', min: 1, max: 12, step: 0.5, value: 3 },
  { key: 'l2Hunters', group: 'Bana 2: manus', label: 'Jägare samtidigt i fas 4–5', min: 0, max: 8, step: 1, value: 3 },
  { key: 'l2Shooters', group: 'Bana 2: manus', label: 'Sköldskyttar samtidigt i fas 4–5', min: 0, max: 6, step: 1, value: 2 },
  { key: 'l2BreatherAt', group: 'Bana 2: manus', label: 'Andningspaus börjar vid (s)', min: 30, max: 300, step: 1, value: 113 },
  { key: 'l2BreatherLen', group: 'Bana 2: manus', label: 'Andningspaus: längd (s)', min: 0, max: 20, step: 1, value: 7 },
  { key: 'l2BossAt', group: 'Bana 2: manus', label: 'Bossen kommer vid (s)', min: 60, max: 400, step: 1, value: 180 },
  { key: 'crystalScore', group: 'Poäng', label: 'Poäng per kristall (bana 1–2)', min: 0, max: 500, step: 5, value: 50 },
  { key: 'crystalComboTime', group: 'Poäng', label: 'Kristall förlänger kombot (s)', min: 0, max: 2, step: 0.1, value: 0.5 },
  { key: 'gradeS', group: 'Poäng', label: 'Betyg S från (poäng)', min: 1000, max: 200000, step: 500, value: 28000 },
  { key: 'gradeA', group: 'Poäng', label: 'Betyg A från (poäng)', min: 1000, max: 200000, step: 500, value: 16000 },
  { key: 'gradeB', group: 'Poäng', label: 'Betyg B från (poäng)', min: 1000, max: 200000, step: 500, value: 8000 },
  { key: 'comboWindow', group: 'Poäng', label: 'Kombo: tid mellan kills (s)', min: 0.5, max: 5, step: 0.1, value: 2 },
  { key: 'crystalValue', group: 'Boss', label: 'Poäng per kristall', min: 5, max: 500, step: 5, value: 30 },
  { key: 'enemyBehindMul', group: 'Fiende', label: 'Fart bakifrån (x)', min: 1, max: 3, step: 0.05, value: 2.0 },
  { key: 'hunterCount', group: 'Jägare (bana 2)', label: 'Antal (vid ny omgång)', min: 0, max: 12, step: 1, value: 4 },
  { key: 'hunterSpeed', group: 'Jägare (bana 2)', label: 'Fart in från kanten', min: 8, max: 40, step: 1, value: 15 },
  { key: 'hunterAttack', group: 'Jägare (bana 2)', label: 'Fart in mot dig', min: 2, max: 20, step: 1, value: 7 },
  { key: 'hunterFlee', group: 'Jägare (bana 2)', label: 'Fart när den flyr', min: 8, max: 40, step: 1, value: 19 },
  { key: 'hunterEvery', group: 'Jägare (bana 2)', label: 'Tid mellan skott (s)', min: 1, max: 15, step: 0.5, value: 3.5 },
  { key: 'moonDistance', group: 'Halvmåne (bana 3)', label: 'Avstånd till spelaren', min: 8, max: 40, step: 1, value: 14 },
  { key: 'moonFirstShot', group: 'Halvmåne (bana 3)', label: 'Tid till första skottet (s)', min: 0.5, max: 6, step: 0.1, value: 1.5 },
  { key: 'moonPause', group: 'Halvmåne (bana 3)', label: 'Paus mellan salvorna (s)', min: 0.5, max: 6, step: 0.1, value: 3.2 },
  { key: 'moonCharge', group: 'Halvmåne (bana 3)', label: 'Uppladdningstid (s)', min: 0.3, max: 3, step: 0.1, value: 1 },
  { key: 'moonShots', group: 'Halvmåne (bana 3)', label: 'Antal skott per solfjäder', min: 1, max: 9, step: 1, value: 3 },
  { key: 'tefatSpeed', group: 'Tefat (bana 3)', label: 'Fart (enh/s)', min: 3, max: 30, step: 0.5, value: 10 },
  { key: 'ufoSize', group: 'Tefat-boss (bana 3)', label: 'Storlek: diameter (enheter)', min: 6, max: 26, step: 0.5, value: 10 },
  { key: 'ufoHeight', group: 'Tefat-boss (bana 3)', label: 'Höjd (mitten)', min: 4, max: 15, step: 0.1, value: 10.6 },
  { key: 'ufoDistance', group: 'Tefat-boss (bana 3)', label: 'Avstånd från skeppet när bossen dyker upp (enheter)', min: 5, max: 40, step: 0.5, value: 20 },
  { key: 'ufoTilt', group: 'Tefat-boss (bana 3)', label: 'Lutning mot kameran (°)', min: -30, max: 40, step: 1, value: 15 },
  { key: 'ufoSpin', group: 'Tefat-boss (bana 3)', label: 'Snurrfart (°/s)', min: -60, max: 60, step: 1, value: 10 },
  { key: 'ufoDome', group: 'Tefat-boss (bana 3)', label: 'Glöd: kupol', min: 0, max: 20, step: 0.5, value: 3 },
  { key: 'ufoCore', group: 'Tefat-boss (bana 3)', label: 'Glöd: kärna under', min: 0, max: 40, step: 0.5, value: 12 },
  { key: 'ufoLead', group: 'Tefat-boss (bana 3)', label: 'Förutseende (0 = där du är, 1 = där du blir)', min: 0, max: 1.5, step: 0.1, value: 0.7 },
  { key: 'ufoAdapt', group: 'Tefat-boss (bana 3)', label: 'Anpassar sig efter dig (0 = nej)', min: 0, max: 1.5, step: 0.1, value: 0.7 },
  { key: 'ufoSpiralSpin', group: 'Tefat-boss (bana 3)', label: 'Plasmaspiral: svepfart (1 = lugn)', min: 0.1, max: 2.5, step: 0.1, value: 0.6 },
  { key: 'ufoSpiralGap', group: 'Tefat-boss (bana 3)', label: 'Plasmaspiral: tid mellan klot (s, större = luckrare)', min: 0.1, max: 1, step: 0.05, value: 0.45 },
  { key: 'ufoSpiralEvery', group: 'Tefat-boss (bana 3)', label: 'Plasmaspiral var (s)', min: 3, max: 20, step: 0.5, value: 7 },
  { key: 'ufoLaserEvery', group: 'Tefat-boss (bana 3)', label: 'Stråle var (s, 0 = av)', min: 0, max: 30, step: 1, value: 0 },
  { key: 'ufoLampSpeed', group: 'Tefat-boss (bana 3)', label: 'Lampor: löpljusets fart (lampor/s, 0 = står still)', min: 0, max: 20, step: 0.5, value: 0 },
  { key: 'ufoLampStrength', group: 'Tefat-boss (bana 3)', label: 'Lampor: styrka', min: 0, max: 3, step: 0.1, value: 1.2 },
  { key: 'level3Pause', group: 'Turordning (bana 3)', label: 'Paus mellan stegen (s)', min: 0, max: 15, step: 0.5, value: 3 },
  { key: 'railCharge', group: 'Skepp 2', label: 'Railgun: laddtid (s)', min: 0.1, max: 4, step: 0.1, value: 0.6 },
  { key: 'railDamage', group: 'Skepp 2', label: 'Railgun: skada (skott)', min: 1, max: 30, step: 1, value: 5 },
  { key: 'missileCount', group: 'Raptor', label: 'Robotar: antal per salva', min: 1, max: 12, step: 1, value: 2 },
  { key: 'burstTime', group: 'Phantom', label: 'Överdrift: längd (s)', min: 1, max: 10, step: 0.5, value: 3.5 },
  { key: 'burstMul', group: 'Phantom', label: 'Överdrift: eldhastighet (x)', min: 1, max: 5, step: 0.1, value: 2.9 },
  { key: 'rouletteBomb', group: 'Roulett', label: 'Vikt: BOMB', min: 0, max: 100, step: 1, value: 30 },
  { key: 'rouletteShield', group: 'Roulett', label: 'Vikt: SHIELD', min: 0, max: 100, step: 1, value: 30 },
  { key: 'rouletteWeapon', group: 'Roulett', label: 'Vikt: WEAPON UP', min: 0, max: 100, step: 1, value: 30 },
  { key: 'rouletteLife', group: 'Roulett', label: 'Vikt: EXTRA LIFE (10 = ca 1 av 10)', min: 0, max: 100, step: 1, value: 10 },
  { key: 'rewardBag', group: 'Roulett', label: 'Blandningspåse (1 = på, 0 = gammal slump)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'crystalDiff', group: 'Roulett', label: 'Kristallvärde per fiendetyp (A/B, av)', min: 0, max: 1, step: 1, value: 0 },
  { key: 'skillBonus', group: 'Roulett', label: 'Combo-bonus på kristallvärde (A/B, av)', min: 0, max: 1, step: 1, value: 0 },
  { key: 'perfectPower', group: 'Roulett', label: 'Perfect-bonus +25 POWER (på)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'rouletteSpin', group: 'Roulett', label: 'Snurr (s)', min: 0.2, max: 2, step: 0.1, value: 0.6 },
  { key: 'weaponUpTime', group: 'Roulett', label: 'WEAPON UP: längd (s)', min: 3, max: 30, step: 1, value: 10 },
  { key: 'weaponUpFan', group: 'Roulett', label: 'WEAPON UP: solfjäderns vinkel (°)', min: 2, max: 25, step: 1, value: 9 },
  { key: 'weaponUpRaptorDmg', group: 'Roulett', label: 'WEAPON UP Raptor: skada (x)', min: 1, max: 2, step: 0.05, value: 1.5 },
  { key: 'shieldGrace', group: 'Roulett', label: 'SHIELD: skydd efter träff (s)', min: 0.3, max: 3, step: 0.1, value: 1.2 },
  { key: 'maxLives', group: 'Roulett', label: 'Flest liv', min: 3, max: 9, step: 1, value: 5 },
  { key: 'boss1Size', group: 'Boss bana 1 (tefat)', label: 'Storlek: diameter (enheter)', min: 5, max: 16, step: 0.5, value: 8.5 },
  { key: 'boss1Tilt', group: 'Boss bana 1 (tefat)', label: 'Lutning mot kameran (°)', min: -40, max: 40, step: 1, value: -7 },
  { key: 'boss1Spin', group: 'Boss bana 1 (tefat)', label: 'Rotation (°/s)', min: -40, max: 40, step: 1, value: 8 },
  { key: 'boss1Glow', group: 'Boss bana 1 (tefat)', label: 'Glöd: lampor och energikälla (x)', min: 0, max: 8, step: 0.1, value: 2.5 },
  { key: 'boss1Env', group: 'Boss bana 1 (tefat)', label: 'Reflexer i skrovet (x)', min: 0, max: 4, step: 0.05, value: 1.3 },
  { key: 'boss1Rough', group: 'Boss bana 1 (tefat)', label: 'Skrovets råhet (x, lägre = blankare)', min: 0.1, max: 1.5, step: 0.05, value: 0.45 },
  { key: 'boss1Normal', group: 'Boss bana 1 (tefat)', label: 'Normalkartans styrka (x)', min: 0, max: 2, step: 0.05, value: 0.3 },
  { key: 'boss1Brain', group: 'Boss bana 1 (tefat)', label: 'Hjärna på (1) / gammal rörelse (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1Speed', group: 'Boss bana 1 (tefat)', label: 'Kryssfart (enh/s)', min: 3, max: 20, step: 0.5, value: 12 },
  { key: 'boss1Accel', group: 'Boss bana 1 (tefat)', label: 'Acceleration (enh/s²)', min: 6, max: 50, step: 1, value: 26 },
  { key: 'boss1Dash', group: 'Boss bana 1 (tefat)', label: 'Ryck: toppfart (enh/s)', min: 12, max: 32, step: 0.5, value: 21 },
  { key: 'boss1DashAccel', group: 'Boss bana 1 (tefat)', label: 'Ryck: acceleration (enh/s²)', min: 20, max: 90, step: 1, value: 45 },
  { key: 'boss1DashBrake', group: 'Boss bana 1 (tefat)', label: 'Ryck: inbromsning (enh/s²)', min: 15, max: 80, step: 1, value: 30 },
  { key: 'boss1EvadeAccel', group: 'Boss bana 1 (tefat)', label: 'Väjning: acceleration (enh/s²)', min: 15, max: 80, step: 1, value: 52 },
  { key: 'boss1React', group: 'Boss bana 1 (tefat)', label: 'Reaktionstid (s)', min: 0.05, max: 0.6, step: 0.01, value: 0.22 },
  { key: 'boss1Evade', group: 'Boss bana 1 (tefat)', label: 'Väjchans per skott', min: 0, max: 1, step: 0.05, value: 0.5 },
  { key: 'boss1Rest', group: 'Boss bana 1 (tefat)', label: 'Vila efter väjning (s)', min: 0, max: 8, step: 0.1, value: 2.5 },
  { key: 'boss1Recover', group: 'Boss bana 1 (tefat)', label: 'Återhämtning (s)', min: 0.6, max: 3, step: 0.1, value: 0.9 },
  { key: 'boss1Chaos', group: 'Boss bana 1 (tefat)', label: 'Slingrande (x)', min: 0, max: 2, step: 0.1, value: 1 },
  { key: 'boss1Entrance', group: 'Boss bana 1 (tefat)', label: 'Filmisk entré (1) / gammal (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1WaveQ', group: 'Boss bana 1 (tefat)', label: 'Vågens nivå (0 auto, 1 låg, 2 mellan, 3 hög)', min: 0, max: 3, step: 1, value: 0 },
  { key: 'boss1Ambush', group: 'Boss bana 1 (tefat)', label: 'Hyperspeed Ambush på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1Intercept', group: 'Boss bana 1 (tefat)', label: 'Predictive Interception på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1AmbushV', group: 'Boss bana 1 (tefat)', label: 'Ambush: toppfart (enh/s)', min: 80, max: 260, step: 5, value: 170 },
  { key: 'boss1AmbushFirst', group: 'Boss bana 1 (tefat)', label: 'Ambush: första tidigast efter (s)', min: 0, max: 60, step: 0.5, value: 14 },
  { key: 'boss1AmbushCool', group: 'Boss bana 1 (tefat)', label: 'Ambush: vila mellan (s)', min: 8, max: 60, step: 0.5, value: 18 },
  { key: 'boss1Burst', group: 'Boss bana 1 (tefat)', label: 'Plasma Burst på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1BurstCool', group: 'Boss bana 1 (tefat)', label: 'Plasma Burst: vila mellan (s)', min: 1, max: 40, step: 0.25, value: 2 },
  { key: 'boss1BurstSpeed', group: 'Boss bana 1 (tefat)', label: 'Plasma Burst: projektilfart (x)', min: 0.8, max: 2.5, step: 0.05, value: 1.4 },
  { key: 'boss1BurstChance', group: 'Boss bana 1 (tefat)', label: 'Plasma Burst: chans per beslut (x)', min: 0, max: 2, step: 0.05, value: 1 },
  { key: 'boss1BurstWarn', group: 'Boss bana 1 (tefat)', label: 'Plasma Burst: förvarning (s)', min: 0.25, max: 1, step: 0.05, value: 0.45 },
  { key: 'boss1Tactics', group: 'Boss bana 1 (tefat)', label: 'Taktiska positionsbyten på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1LineMax', group: 'Boss bana 1 (tefat)', label: 'Längst i din skottlinje (s)', min: 0.5, max: 10, step: 0.1, value: 1.5 },
  { key: 'boss1OutMax', group: 'Boss bana 1 (tefat)', label: 'Längst utanför skottlinjen (s)', min: 2, max: 15, step: 0.5, value: 6 },
  { key: 'boss1ModeMin', group: 'Boss bana 1 (tefat)', label: 'Lägenas minimitider (x)', min: 0.2, max: 2, step: 0.05, value: 1 },
  { key: 'boss1DistHoverLo', group: 'Boss bana 1 (tefat)', label: 'Avstånd hover: från (enh)', min: 10, max: 40, step: 0.5, value: 18 },
  { key: 'boss1DistHoverHi', group: 'Boss bana 1 (tefat)', label: 'Avstånd hover: till (enh)', min: 10, max: 40, step: 0.5, value: 22 },
  { key: 'boss1DistPursueLo', group: 'Boss bana 1 (tefat)', label: 'Avstånd pursue: från (enh)', min: 6, max: 40, step: 0.5, value: 16 },
  { key: 'boss1DistPursueHi', group: 'Boss bana 1 (tefat)', label: 'Avstånd pursue: till (enh)', min: 6, max: 40, step: 0.5, value: 20 },
  { key: 'boss1DistRepoLo', group: 'Boss bana 1 (tefat)', label: 'Avstånd reposition: från (enh)', min: 8, max: 40, step: 0.5, value: 18 },
  { key: 'boss1DistRepoHi', group: 'Boss bana 1 (tefat)', label: 'Avstånd reposition: till (enh)', min: 8, max: 40, step: 0.5, value: 24 },
  { key: 'boss1DistFlankLo', group: 'Boss bana 1 (tefat)', label: 'Avstånd flankering: från (enh)', min: 8, max: 40, step: 0.5, value: 18 },
  { key: 'boss1DistFlankHi', group: 'Boss bana 1 (tefat)', label: 'Avstånd flankering: till (enh)', min: 8, max: 40, step: 0.5, value: 22 },
  { key: 'boss1DistRetreatLo', group: 'Boss bana 1 (tefat)', label: 'Avstånd retreat: från (enh)', min: 14, max: 45, step: 0.5, value: 24 },
  { key: 'boss1DistRetreatHi', group: 'Boss bana 1 (tefat)', label: 'Avstånd retreat: till (enh)', min: 14, max: 45, step: 0.5, value: 28 },
  { key: 'boss1RetreatAt', group: 'Boss bana 1 (tefat)', label: 'Retreat när närmare än (enh)', min: 4, max: 25, step: 0.5, value: 13 },
  { key: 'boss1MinDist', group: 'Boss bana 1 (tefat)', label: 'Mjukt minimiavstånd i strid (enh)', min: 0, max: 25, step: 0.5, value: 13 },
  { key: 'boss1MaxDist', group: 'Boss bana 1 (tefat)', label: 'Mjukt största avstånd i strid (enh)', min: 20, max: 40, step: 0.5, value: 29 },
  { key: 'boss1FlankCool', group: 'Boss bana 1 (tefat)', label: 'Flankering: vila mellan (s)', min: 2, max: 30, step: 0.5, value: 5 },
  { key: 'boss1BurstRange', group: 'Boss bana 1 (tefat)', label: 'Plasma Burst: längsta avstånd (enh)', min: 15, max: 60, step: 1, value: 38 },
  { key: 'boss1Repulsor', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1RepulsorCool', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: vila mellan (s)', min: 2, max: 40, step: 0.5, value: 8 },
  { key: 'boss1RepulsorFirst', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: första tidigast efter (s)', min: 0, max: 40, step: 0.5, value: 6 },
  { key: 'boss1RepulsorNear', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: närhetsavstånd (enh)', min: 4, max: 30, step: 0.5, value: 11 },
  { key: 'boss1RepulsorHits', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: träffar inom 1,5 s', min: 1, max: 12, step: 1, value: 3 },
  { key: 'boss1RepulsorRange', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: räckvidd (enh)', min: 6, max: 30, step: 0.5, value: 15 },
  { key: 'boss1RepulsorForce', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: knuff nära bossen (enh)', min: 0, max: 20, step: 0.5, value: 8 },
  { key: 'boss1RepulsorCharge', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: uppladdning (s)', min: 0.3, max: 2, step: 0.05, value: 0.7 },
  { key: 'boss1Combo', group: 'Boss bana 1 (tefat)', label: 'Attackkombinationer på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1ComboAmbush', group: 'Boss bana 1 (tefat)', label: 'Kombo: Ambush med uppföljning (andel)', min: 0, max: 1, step: 0.05, value: 0.85 },
  { key: 'boss1ComboChance', group: 'Boss bana 1 (tefat)', label: 'Kombo: chans efter Repulsor/Burst', min: 0, max: 1, step: 0.05, value: 0.7 },
  { key: 'boss1ComboCool', group: 'Boss bana 1 (tefat)', label: 'Kombo: vila mellan kombinationer (s)', min: 0, max: 60, step: 0.5, value: 10 },
  { key: 'boss1ComboFirst', group: 'Boss bana 1 (tefat)', label: 'Kombo: första tidigast efter (s)', min: 0, max: 60, step: 0.5, value: 12 },
  { key: 'boss1ComboGap', group: 'Boss bana 1 (tefat)', label: 'Kombo: minst mellan stegen (s)', min: 0, max: 3, step: 0.05, value: 0.6 },
  { key: 'boss1ComboWindow', group: 'Boss bana 1 (tefat)', label: 'Kombo: utgångstid efter första steget (s)', min: 0.5, max: 10, step: 0.1, value: 3 },
  { key: 'boss1ComboShield', group: 'Boss bana 1 (tefat)', label: 'Kombo: offensiv chans under sköld (x)', min: 1, max: 3, step: 0.05, value: 1.6 },
  { key: 'boss1AwayBoost', group: 'Boss bana 1 (tefat)', label: 'Avstånd: backa undan på nära håll på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1AwayFrom', group: 'Boss bana 1 (tefat)', label: 'Avstånd: börjar verka under (enh)', min: 8, max: 20, step: 0.5, value: 13 },
  { key: 'boss1AwayNear', group: 'Boss bana 1 (tefat)', label: 'Avstånd: verkar även stilla närmare än (enh)', min: 0, max: 14, step: 0.5, value: 0 },
  { key: 'boss1AwayFull', group: 'Boss bana 1 (tefat)', label: 'Avstånd: full effekt vid (enh)', min: 4, max: 12, step: 0.5, value: 7 },
  { key: 'boss1RepulsorAbsorb', group: 'Boss bana 1 (tefat)', label: 'Repulsor Wave: räkna absorberade skott (1/0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1ShieldBonusMin', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: offensiv bonus bara över (enh)', min: 0, max: 30, step: 0.5, value: 13 },
  { key: 'boss1ComboMinDist', group: 'Boss bana 1 (tefat)', label: 'Kombo: uppföljning Beam/Burst minst avstånd (enh)', min: 0, max: 30, step: 0.5, value: 11 },
  { key: 'boss1Phases', group: 'Boss bana 1 (tefat)', label: 'Faser på (1) / av (0): av = alltid fas 1', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1PhaseA', group: 'Boss bana 1 (tefat)', label: 'Fas 2 börjar vid HP-andel', min: 0.5, max: 0.95, step: 0.01, value: 0.7 },
  { key: 'boss1PhaseB', group: 'Boss bana 1 (tefat)', label: 'Fas 3 börjar vid HP-andel', min: 0.05, max: 0.6, step: 0.01, value: 0.35 },
  { key: 'boss1PhaseTrans', group: 'Boss bana 1 (tefat)', label: 'Fasbyte: inga nya attackstarter (s)', min: 0, max: 3, step: 0.1, value: 0.8 },
  { key: 'boss1PhaseNear', group: 'Boss bana 1 (tefat)', label: 'Fasfart: ingen extra fart närmare än (enh)', min: 6, max: 20, step: 0.5, value: 13 },
  { key: 'boss1PhaseFar', group: 'Boss bana 1 (tefat)', label: 'Fasfart: full extra fart från (enh)', min: 10, max: 30, step: 0.5, value: 18 },
  { key: 'boss1P2Cool', group: 'Boss bana 1 (tefat)', label: 'Fas 2: offensiva vilor (x)', min: 0.3, max: 1.2, step: 0.05, value: 0.8 },
  { key: 'boss1P3Cool', group: 'Boss bana 1 (tefat)', label: 'Fas 3: offensiva vilor (x)', min: 0.3, max: 1.2, step: 0.05, value: 0.6 },
  { key: 'boss1P2Chance', group: 'Boss bana 1 (tefat)', label: 'Fas 2: offensiva chanser (x)', min: 0.8, max: 1.6, step: 0.05, value: 1.15 },
  { key: 'boss1P3Chance', group: 'Boss bana 1 (tefat)', label: 'Fas 3: offensiva chanser (x)', min: 0.8, max: 1.6, step: 0.05, value: 1.3 },
  { key: 'boss1P2Util', group: 'Boss bana 1 (tefat)', label: 'Fas 2: sköld/Repulsor-vilor (x)', min: 0.4, max: 1.2, step: 0.05, value: 1 },
  { key: 'boss1P3Util', group: 'Boss bana 1 (tefat)', label: 'Fas 3: sköld/Repulsor-vilor (x)', min: 0.4, max: 1.2, step: 0.05, value: 0.85 },
  { key: 'boss1P2ComboCool', group: 'Boss bana 1 (tefat)', label: 'Fas 2: kombo-vila (s)', min: 0, max: 30, step: 0.5, value: 7 },
  { key: 'boss1P3ComboCool', group: 'Boss bana 1 (tefat)', label: 'Fas 3: kombo-vila (s)', min: 0, max: 30, step: 0.5, value: 5 },
  { key: 'boss1P2ComboChance', group: 'Boss bana 1 (tefat)', label: 'Fas 2: kombo-chans efter Repulsor/Burst', min: 0, max: 1, step: 0.05, value: 0.85 },
  { key: 'boss1P3ComboChance', group: 'Boss bana 1 (tefat)', label: 'Fas 3: kombo-chans efter Repulsor/Burst', min: 0, max: 1, step: 0.05, value: 1 },
  { key: 'boss1P2ComboAmbush', group: 'Boss bana 1 (tefat)', label: 'Fas 2: Ambush med uppföljning (andel)', min: 0, max: 1, step: 0.05, value: 0.9 },
  { key: 'boss1P3ComboAmbush', group: 'Boss bana 1 (tefat)', label: 'Fas 3: Ambush med uppföljning (andel)', min: 0, max: 1, step: 0.05, value: 0.95 },
  { key: 'boss1P2Flank', group: 'Boss bana 1 (tefat)', label: 'Fas 2: flankeringsvila (x)', min: 0.3, max: 1.2, step: 0.05, value: 0.7 },
  { key: 'boss1P3Flank', group: 'Boss bana 1 (tefat)', label: 'Fas 3: flankeringsvila (x)', min: 0.3, max: 1.2, step: 0.05, value: 0.5 },
  { key: 'boss1P2ModeMin', group: 'Boss bana 1 (tefat)', label: 'Fas 2: lägesminimum (x)', min: 0.4, max: 1.2, step: 0.05, value: 0.9 },
  { key: 'boss1P3ModeMin', group: 'Boss bana 1 (tefat)', label: 'Fas 3: lägesminimum (x)', min: 0.4, max: 1.2, step: 0.05, value: 0.8 },
  { key: 'boss1P2LineMax', group: 'Boss bana 1 (tefat)', label: 'Fas 2: tid i skottlinjen (x)', min: 0.3, max: 1.2, step: 0.05, value: 0.8 },
  { key: 'boss1P3LineMax', group: 'Boss bana 1 (tefat)', label: 'Fas 3: tid i skottlinjen (x)', min: 0.3, max: 1.2, step: 0.05, value: 0.6 },
  { key: 'boss1P2Speed', group: 'Boss bana 1 (tefat)', label: 'Fas 2: fart i vanlig rörelse (x)', min: 1, max: 1.5, step: 0.01, value: 1.08 },
  { key: 'boss1P3Speed', group: 'Boss bana 1 (tefat)', label: 'Fas 3: fart i vanlig rörelse (x)', min: 1, max: 1.5, step: 0.01, value: 1.15 },
  { key: 'boss1P2Accel', group: 'Boss bana 1 (tefat)', label: 'Fas 2: acceleration (x)', min: 1, max: 1.5, step: 0.01, value: 1.1 },
  { key: 'boss1P3Accel', group: 'Boss bana 1 (tefat)', label: 'Fas 3: acceleration (x)', min: 1, max: 1.5, step: 0.01, value: 1.2 },
  { key: 'boss1P2Spark', group: 'Boss bana 1 (tefat)', label: 'Fas 2: urladdningar per sekund', min: 0, max: 12, step: 0.5, value: 2 },
  { key: 'boss1P3Spark', group: 'Boss bana 1 (tefat)', label: 'Fas 3: urladdningar per sekund', min: 0, max: 20, step: 0.5, value: 7 },
  { key: 'boss1Shield', group: 'Boss bana 1 (tefat)', label: 'Energy Shield på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1ShieldHits', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: träffar i fönstret', min: 0, max: 20, step: 1, value: 6 },
  { key: 'boss1ShieldWindow', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: fönster (s)', min: 0.5, max: 6, step: 0.1, value: 2 },
  { key: 'boss1ShieldWarn', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: förvarning (s)', min: 0.2, max: 2, step: 0.05, value: 0.5 },
  { key: 'boss1ShieldTime', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: aktiv tid (s)', min: 0.5, max: 8, step: 0.1, value: 3 },
  { key: 'boss1ShieldFade', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: upplösning (s)', min: 0.2, max: 2, step: 0.05, value: 0.6 },
  { key: 'boss1ShieldCool', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: vila efter (s)', min: 2, max: 60, step: 0.5, value: 12 },
  { key: 'boss1ShieldFirst', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: första tidigast efter (s)', min: 0, max: 60, step: 0.5, value: 10 },
  { key: 'boss1ShieldChance', group: 'Boss bana 1 (tefat)', label: 'Energy Shield: chans per beslut', min: 0, max: 1, step: 0.05, value: 0.6 },
  { key: 'boss1Plasma', group: 'Boss bana 1 (tefat)', label: 'Plasma Beam på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1PlasmaCool', group: 'Boss bana 1 (tefat)', label: 'Plasma Beam: vila mellan (s)', min: 1, max: 40, step: 0.25, value: 1.5 },
  { key: 'boss1Tractor', group: 'Boss bana 1 (tefat)', label: 'Tractor Beam på (1) / av (0)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'boss1TractorCool', group: 'Boss bana 1 (tefat)', label: 'Tractor Beam: vila mellan (s)', min: 8, max: 60, step: 0.5, value: 16.5 },
  { key: 'boss1TractorPull', group: 'Boss bana 1 (tefat)', label: 'Tractor Beam: dragkraft (1 = normal)', min: 0.3, max: 2, step: 0.1, value: 1 },
  { key: 'boss1Aggro', group: 'Boss bana 1 (tefat)', label: 'Ryck och flankering (x)', min: 0, max: 2, step: 0.1, value: 1 },
  { key: 'burstCooldown', group: 'Phantom', label: 'Överdrift: laddtid (s)', min: 2, max: 40, step: 1, value: 14 },
  { key: 'pierceTime', group: 'Raptor', label: 'Pierce: längd (s)', min: 1, max: 10, step: 0.5, value: 3.5 },
  { key: 'pierceCooldown', group: 'Raptor', label: 'Pierce: laddtid (s)', min: 2, max: 40, step: 1, value: 14 },
  { key: 'raptorWuRate', group: 'Roulett', label: 'WEAPON UP Raptor: skott/s (9 = standard, 0 = gamla 6/s)', min: 0, max: 14, step: 1, value: 9 },
  { key: 'raptorFireMul', group: 'Raptor', label: 'Snabbeld (x), skadan per skott delas med samma', min: 1, max: 3, step: 0.1, value: 1.5 },
  { key: 'vaporWidth', group: 'Raptor', label: 'Ångstrimma: bredd (andel av längden)', min: 0.01, max: 0.8, step: 0.01, value: 0.4 },
  { key: 'raptorDodge', group: 'Raptor', label: 'Väjning: 1 = Hollywood, 2 = enkel vridning', min: 1, max: 2, step: 1, value: 1 },
  { key: 'pierceDamage', group: 'Raptor', label: 'Pierce: skada (x)', min: 1, max: 6, step: 1, value: 2 },
  { key: 'missileBlast', group: 'Raptor', label: 'Robotar: explosionens radie', min: 0, max: 15, step: 0.5, value: 5 },
  { key: 'missileSpeed', group: 'Raptor', label: 'Robotar: fart', min: 10, max: 60, step: 1, value: 30 },
  { key: 'enemyMissileTurn', group: 'Fiende', label: 'Fiendens robotar: styrning', min: 0.5, max: 8, step: 0.1, value: 2.2 },
  { key: 'missileTurn', group: 'Raptor', label: 'Robotar: styrning', min: 1, max: 12, step: 0.5, value: 5 },
  { key: 'missileLife', group: 'Raptor', label: 'Robotar: flygtid (s)', min: 1, max: 6, step: 0.5, value: 3 },
  { key: 'railCount', group: 'Skepp 2', label: 'Railgun: antal', min: 0, max: 9, step: 1, value: 2 },
  { key: 'shockRadius', group: 'Skepp 2', label: 'Chockvåg: radie', min: 3, max: 25, step: 0.5, value: 10 },
  { key: 'shockCooldown', group: 'Skepp 2', label: 'Chockvåg: cooldown (s)', min: 1, max: 30, step: 0.5, value: 10 },
  { key: 'moonHp', group: 'Halvmåne (bana 3)', label: 'Träffar de tål', min: 1, max: 10, step: 1, value: 3 },
  { key: 'moonBulletSpeed', group: 'Halvmåne (bana 3)', label: 'Skottfart (enh/s)', min: 2, max: 60, step: 0.5, value: 6.5 },
  { key: 'hunterLead', group: 'Jägare (bana 2)', label: 'Siktar framför dig (x)', min: 0, max: 1.5, step: 0.1, value: 1 },
  { key: 'hunterDodge', group: 'Jägare (bana 2)', label: 'Väjer för skott (x)', min: 0, max: 2, step: 0.1, value: 1 },
  { key: 'hunterSalvo', group: 'Jägare (bana 2)', label: 'Salva: högst antal spjut', min: 1, max: 5, step: 1, value: 3 },
  { key: 'hunterSalvoGap', group: 'Jägare (bana 2)', label: 'Salva: tid mellan spjut (s)', min: 0.15, max: 1, step: 0.05, value: 0.4 },
  { key: 'hunterBeamSpeed', group: 'Jägare (bana 2)', label: 'Strålens fart (enh/s)', min: 30, max: 150, step: 5, value: 75 },
  { key: 'citySkyGlow', group: 'Grafik', label: 'Himlens glöd bana 1', min: 0, max: 1.5, step: 0.05, value: 0.7 },
  { key: 'cityMajorLines', group: 'Grafik', label: 'Starka strecken på bana 1', min: 0, max: 1, step: 0.05, value: 0.5 },
  { key: 'desertLines', group: 'Grafik', label: 'Strecken i öknen', min: 0.1, max: 1, step: 0.05, value: 0.45 },
  { key: 'stormStrength', group: 'Sandstorm', label: 'Täthet (0 = av)', min: 0, max: 1.2, step: 0.05, value: 0.45 },
  { key: 'stormPush', group: 'Sandstorm', label: 'Vindbyar: knuff (enh/s, 0 = av)', min: 0, max: 12, step: 0.5, value: 5 },
  { key: 'stormEvery', group: 'Sandstorm', label: 'Kommer var (s)', min: 20, max: 120, step: 5, value: 40 },
  { key: 'fleetSpeed', group: 'Krigsskepp (bana 2)', label: 'Fart (enh/s)', min: 6, max: 35, step: 1, value: 19 },
  { key: 'fleetEvery', group: 'Krigsskepp (bana 2)', label: 'Paus mellan formationer (s)', min: 3, max: 60, step: 1, value: 12 },
  { key: 'windowBlink', group: 'Stad (bana 1)', label: 'Blinkande fönster (andel)', min: 0, max: 0.5, step: 0.01, value: 0.15 },
  { key: 'windowBlinkSpeed', group: 'Stad (bana 1)', label: 'Blinkhastighet (x)', min: 0.2, max: 4, step: 0.1, value: 1 },
  { key: 'musicVolume', group: 'Ljud', label: 'Musikvolym', min: 0, max: 1, step: 0.01, value: 0.5 },
  { key: 'camMobile', group: 'Kamera', label: 'Närmare på telefon (x)', min: 0.6, max: 1.2, step: 0.01, value: 1 },
  { key: 'camArc', group: 'Kamera', label: 'Synlig båge (halv, grader)', min: 20, max: 60, step: 1, value: 38 },
  { key: 'camLead', group: 'Kamera', label: 'Framförhållning (s)', min: 0, max: 1.2, step: 0.05, value: 0.5 },
  { key: 'camFollow', group: 'Kamera', label: 'Följsamhet', min: 1, max: 15, step: 0.5, value: 5 },
  { key: 'enemyScale', group: 'Kamera', label: 'Storlek fiender', min: 0.8, max: 2, step: 0.05, value: 1.15 },
  { key: 'camHeight', group: 'Kamera', label: 'Höjd', min: -6, max: 24, step: 0.5, value: 0 },
  { key: 'camFollowY', group: 'Kamera', label: 'Följ skeppet i höjd', min: 0, max: 1, step: 0.05, value: 0 },
  { key: 'camFov', group: 'Kamera', label: 'Synfält (grader)', min: 20, max: 90, step: 1, value: 50 },
  { key: 'slowEvery', group: 'Slow motion', label: 'Igen efter (s)', min: 0, max: 60, step: 1, value: 20 },
  { key: 'slowLast', group: 'Slow motion', label: 'Sista ögonblicket (s)', min: 0.1, max: 0.8, step: 0.05, value: 0.3 },
  { key: 'shipScale', group: 'Kamera', label: 'Storlek ditt skepp', min: 0.6, max: 4, step: 0.05, value: 1.1 },
  { key: 'shipBaseRoll', group: 'Kamera', label: 'Skeppets lutning mot kameran (°)', min: -45, max: 70, step: 1, value: 20 },
  { key: 'shipLift', group: 'Grafik', label: 'Skeppets ljushet', min: 0, max: 1.5, step: 0.05, value: 0.6 },
  { key: 'modelScale', group: 'Kamera', label: 'Storlek skepp/fiender', min: 0.4, max: 3, step: 0.05, value: 1.2 },
];

/** Grundlutningen mot kameran i grader: Phantom ligger på 5, alla andra skepp på TUNING.shipBaseRoll. */
export function baseRollDeg(shipId: string): number { return shipId === 'klinga' ? 5 : TUNING.shipBaseRoll; }

if (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') TUNING_DEFS.push({ key: 'wraithTilt', group: 'Phantom', label: 'Wraith: lutning (°, bara ?wraith, dev)', min: -90, max: 90, step: 1, value: 20 });
if (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') TUNING_DEFS.push(
  { key: 'mkTilt', group: 'Phantom', label: 'Mark II: lutning (°)', min: -90, max: 90, step: 1, value: 15 },
  { key: 'mkMetal', group: 'Phantom', label: 'Mark II: metalness', min: 0, max: 1, step: 0.01, value: 1 },
  { key: 'mkRough', group: 'Phantom', label: 'Mark II: roughness', min: 0, max: 1, step: 0.01, value: 1 },
  { key: 'mkEnv', group: 'Phantom', label: 'Mark II: miljöreflektioner', min: 0, max: 3, step: 0.01, value: 1 },
  { key: 'mkNormal', group: 'Phantom', label: 'Mark II: normal map', min: 0, max: 1.5, step: 0.01, value: 0.65 },
  { key: 'mkEmis', group: 'Phantom', label: 'Mark II: emissive', min: 0, max: 8, step: 0.1, value: 2.2 },
  { key: 'mkEnergy', group: 'Phantom', label: 'Mark II: motorenergins intensitet', min: 0, max: 2, step: 0.05, value: 1 },
  { key: 'mkSmooth', group: 'Phantom', label: 'Mark II: Alien Smooth Flight (0 = av, 1 = på)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'mkRotSpeed', group: 'Phantom', label: 'Mark II: visuell rotationshastighet (1/s)', min: 0.5, max: 20, step: 0.1, value: 6 },
  { key: 'mkTurnSoft', group: 'Phantom', label: 'Mark II: mjukhet vid riktningsbyten', min: 0, max: 1, step: 0.05, value: 0.5 },
  { key: 'mkReturn', group: 'Phantom', label: 'Mark II: återgångshastighet till grundlutning (1/s)', min: 0.5, max: 20, step: 0.1, value: 2.75 },
  { key: 'mkSig', group: 'Phantom', label: 'Mark II: Alien Flight Signature (0 = av, 1 = på)', min: 0, max: 1, step: 1, value: 0 },
  { key: 'gfdProfile', group: 'Phantom', label: 'Mark II: flygprofil (0 = Classic, 1 = Gravity, 2 = Alien)', min: 0, max: 2, step: 1, value: 2 },
  { key: 'motionSlow', group: 'Motion Design (demo)', label: 'Slow motion 25 % (tangent M)', min: 0, max: 1, step: 1, value: 0 },
  { key: 'alrTime', group: 'Alien Gravity Rotation', label: 'Rotationens varaktighet (s)', min: 0.15, max: 1, step: 0.01, value: 0.45 },
  { key: 'alrEnergy', group: 'Alien Gravity Rotation', label: 'Energipåslagets intensitet (x)', min: 0, max: 3, step: 0.05, value: 1 },
  { key: 'alnAccX', group: 'Phantom', label: 'Alien: horisontell acceleration (1/s)', min: 2, max: 40, step: 0.1, value: 14 },
  { key: 'alnBrakeX', group: 'Phantom', label: 'Alien: horisontell inbromsning (1/s, lågt = glid)', min: 0.5, max: 30, step: 0.1, value: 2.5 },
  { key: 'alnRevX', group: 'Phantom', label: 'Alien: aktiv omkastning (1/s)', min: 2, max: 50, step: 0.1, value: 18 },
  { key: 'alnAccY', group: 'Phantom', label: 'Alien: vertikal acceleration (1/s)', min: 2, max: 40, step: 0.1, value: 13 },
  { key: 'alnBrakeY', group: 'Phantom', label: 'Alien: vertikal inbromsning (1/s)', min: 0.5, max: 30, step: 0.1, value: 4.5 },
  { key: 'gfdAccX', group: 'Phantom', label: 'Mark II flygning: horisontell acceleration (1/s)', min: 2, max: 30, step: 0.1, value: 10 },
  { key: 'gfdBrakeX', group: 'Phantom', label: 'Mark II flygning: horisontell inbromsning (1/s, lågt = glid)', min: 0.5, max: 30, step: 0.1, value: 3 },
  { key: 'gfdRevX', group: 'Phantom', label: 'Mark II flygning: omkastning till motsatt håll (1/s)', min: 2, max: 40, step: 0.1, value: 12 },
  { key: 'gfdAccY', group: 'Phantom', label: 'Mark II flygning: vertikal acceleration (1/s)', min: 2, max: 30, step: 0.1, value: 9 },
  { key: 'gfdBrakeY', group: 'Phantom', label: 'Mark II flygning: vertikal inbromsning (1/s)', min: 0.5, max: 30, step: 0.1, value: 3.5 },
  { key: 'mkEnvNew', group: 'Phantom', label: 'Mark II: reflektionsmiljö (0 = befintlig, 1 = ny studio)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'mkDirect', group: 'Phantom', label: 'Mark II: direktbelysning på skrovet (0 = bara miljö, felsökning)', min: 0, max: 1, step: 1, value: 1 },
  { key: 'mkFill', group: 'Phantom', label: 'Mark II: fyllnadsljus (skeppets egna, 0–80)', min: 0, max: 80, step: 0.1, value: 1.5 },
);
if (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') TUNING_DEFS.push(
  { key: 'wraithMetal', group: 'Phantom', label: 'Wraith: metalness', min: 0, max: 1, step: 0.01, value: 1 },
  { key: 'wraithRough', group: 'Phantom', label: 'Wraith: roughness', min: 0, max: 1, step: 0.01, value: 1 },
  { key: 'wraithEnv', group: 'Phantom', label: 'Wraith: miljöreflektioner', min: 0, max: 3, step: 0.05, value: 1 },
  { key: 'wraithNormal', group: 'Phantom', label: 'Wraith: normal map', min: 0, max: 1.5, step: 0.01, value: 0.43 },
  { key: 'wraithEmis', group: 'Phantom', label: 'Wraith: emissive', min: 0, max: 8, step: 0.1, value: 3.7 },
);

export const TUNING = {} as Tuning;

export function resetTuning(): void {
  for (const d of TUNING_DEFS) TUNING[d.key] = d.value;
}
resetTuning();
