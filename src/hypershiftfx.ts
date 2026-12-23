// HYPERSHIFT, steg 2: visuell energieffekt (bara utseende, ingen gameplay). En enda liten additiv yta med shader:
//  Fältet: ett tunt skal tätt kring skeppet (barn till skeppsmodellen, följer alltså dess renderade läge och orientering exakt). Rubinröda filament
//     ritas som konturlinjer i ett långsamt strömmande brus: de delar sig, tätnar och smälter samman av sig själva, och små ljuspunkter färdas längs dem.
// Inget ritas och inget räknas när effekten är inaktiv (visible = false). Inga ljuskällor, inga pass, inga allokeringar per bildruta, inget pow() i shadern.
import * as THREE from 'three';

const NOISE = `
  float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
               mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }`;
const RUBY = 'vec3 deep = vec3(0.50, 0.012, 0.06), ruby = vec3(1.0, 0.10, 0.17), hot = vec3(1.0, 0.40, 0.44);'; // #FF536D (linjärt) med djupare rubin och en ljusare kärna, aldrig vitt

const FADE_IN = 0.32, FADE_OUT = 0.75; // fältet växer fram på 0,32 s och dras ihop och löses upp på 0,75 s
const sm = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface HypershiftFx {
  /** Fältet: läggs som barn till skeppsmodellen. */ field: THREE.Mesh;
  /** Varje bildruta. activeT = sekunder sedan aktiveringen (annars < 0), offT = sekunder sedan avaktiveringen (annars < 0). */
  update(time: number, activeT: number, offT: number): void;
}

/** len = skeppets längd i skeppsmodellens egna enheter. */
export function makeHypershiftFx(len: number, style: 0 | 1 | 2 = 2): HypershiftFx { // 0 = filamentvarianten, 1 = första Liquid Plasma, 2 = förädlad Liquid Plasma (djupare rubin, mindre täckning, bruten kontur); 0 och 1 är kvar för A/B
  const plasma = style > 0;
  const fu = { uT: { value: 0 }, uAmp: { value: 0 }, uTight: { value: 0 }, uStyle: { value: plasma ? 1 : 0 }, uRef: { value: style === 2 ? 1 : 0 }, uSweep: { value: 1 } }; // uStyle: 0 = filamentvarianten (bevarad för A/B), 1 = Liquid Plasma
  const field = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14), new THREE.ShaderMaterial({
    uniforms: fu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `uniform float uT, uStyle; varying vec3 vP; varying float vRim;
      void main() { vP = position;
        float sw = 1.0 + 0.13 * sin(position.x * 3.1 + uT * 1.7 + position.z * 2.3) + 0.09 * sin(position.y * 4.3 - uT * 2.3 + position.x * 1.9); // skalet andas och böljar: aldrig en fast ellips
        sw = mix(sw, 1.0 + (sw - 1.0) * 0.4, uStyle); // Liquid Plasma: tätare mot skrovets form
        vec4 mv = modelViewMatrix * vec4(position * sw, 1.0);
        vRim = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); // 0 där skalet ses från kanten
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uT, uAmp, uTight, uStyle, uSweep, uRef; varying vec3 vP; varying float vRim; ${NOISE}
      void main() {
        vec3 p = vP; // enhetssfär: x längs skeppet (nosen +), y upp, z ut mot vingarna
        ${RUBY}
        if (uStyle < 0.5) { // filamentvarianten (oförändrad, kvar för A/B)
        float w1 = n3(p * vec3(1.1, 2.0, 2.0) + vec3(-uT * 0.7, uT * 0.21, uT * 0.13)); // långsamt fält som böjer filamenten
        vec3 q = vec3(p.x * 1.25 - uT * 1.5, p.y * 2.3, p.z * 2.3) + (w1 - 0.5) * 1.6; // utdraget längs skeppet: filamenten löper längs skrovet och strömmar bakåt
        float a = n3(q), b = n3(q * 1.7 + vec3(uT * 0.9, 3.1, 7.7) + (w1 - 0.5) * 0.8);
        float la = abs(a - 0.5), lb = abs(b - 0.5); // konturlinjer i bruset: tunna kurvor som delar sig och går ihop när bruset rör sig
        float wa = 0.035 + fwidth(a) * 1.1, wb = 0.026 + fwidth(b) * 1.1; // minst ca en bildpunkt breda: inget flimmer i liten storlek
        float f1 = 1.0 - smoothstep(0.0, wa, la), f2 = 1.0 - smoothstep(0.0, wb, lb);
        float halo = (1.0 - smoothstep(0.0, 0.17, la)); halo = halo * halo * 0.13; // diskret lokal glöd kring huvudfilamenten
        float cov = smoothstep(0.38 + 0.25 * uTight, 0.70 + 0.2 * uTight, n3(p * vec3(0.8, 1.6, 1.6) + vec3(uT * 0.33, -uT * 0.19, uT * 0.15))); // var energin koncentreras just nu
        float k = n3(vec3(p.x * 2.2 - uT * 4.2, p.y * 1.8 + uT * 0.5, p.z * 1.8)); // ljuskoncentrationer som färdas längs filamenten
        float node = smoothstep(0.60, 0.88, k) * f1;
        float ends = 1.0 - smoothstep(0.5, 0.98, abs(p.x)); // tonar ut mot nos och akter (ingen synlig bubbla)
        float e = ((f1 * 0.8 + f2 * 0.4 * cov + halo) * (0.18 + 0.82 * cov) + node * 1.3) * smoothstep(0.04, 0.5, vRim); // kanten tonas bort: ingen bubbelkontur
        vec3 col = mix(deep, ruby, clamp(f1 + f2 * 0.6, 0.0, 1.0));
        col = mix(col, hot, clamp(node * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col * (e * ends * uAmp * 0.85), 1.0);
        } else { // Liquid Plasma: samma brus (fem uppslag) och samma yta, men energin ritas som sammanhängande flytande strängar som samlas, tunnas ut och smälter ihop
          float surge = 0.4 * sin(uT * 0.73 + p.z * 1.7) + 0.25 * sin(uT * 1.37 + p.y * 2.1 + 1.0); // oregelbundet flöde: energin rusar och saktar in olika på olika ställen
          float w1 = n3(p * vec3(0.8, 1.7, 1.7) + vec3(-uT * 0.5, uT * 0.17, uT * 0.11));
          vec3 q = vec3(p.x * 0.8 - uT * 1.1 - surge, p.y * 1.9, p.z * 1.9) + (w1 - 0.5) * 2.0; // utdraget längs skeppet: energin följer skrovet i stället för att slutas till slingor
          float a = n3(q);
          float b = n3(q * vec3(1.1, 1.5, 1.5) + vec3(uT * 0.45, 3.1, 7.7)); // var plasman samlas (tjock) och tunnas ut
          float cov = smoothstep(0.30 + 0.07 * uRef + 0.3 * uTight, 0.66 + 0.06 * uRef + 0.25 * uTight, n3(p * vec3(0.6, 1.3, 1.3) + vec3(uT * 0.28, -uT * 0.16, uT * 0.12)));
          float thick = cov * (0.4 + 0.6 * smoothstep(0.3, 0.75, b));
          float la = abs(a - 0.5), wa = 0.02 + 0.16 * thick * thick + fwidth(a) * 1.1; // halva bredden: breda band där plasman samlas (grannar flyter ihop), mot noll i ändarna
          float hgt = clamp(1.0 - la / wa, 0.0, 1.0); // profilen tvärs över strängen (1 = mitten)
          float body = smoothstep(0.0, 0.4, hgt) * smoothstep(0.02, 0.22, thick); // mjuka kanter och avsmalnande ändar: inga avhuggna trådar
          float spec = smoothstep(0.45 + 0.2 * uRef, 0.8 + 0.06 * uRef, hgt) * (1.0 - 0.5 * smoothstep(0.8 + 0.08 * uRef, 1.0, hgt)) * mix(0.25 - 0.2 * uRef, 1.0, 0.5 + 0.5 * sign(a - 0.5)); // ljusreflex förskjuten mot ena kanten: blank, metallisk yta (smalare i den förädlade varianten)
          float k = n3(vec3(p.x * 2.0 - uT * 3.2 - surge * 1.5, p.y * 1.8 + uT * 0.4, p.z * 1.8)); // koncentrerade reflexer som färdas längs energin
          float glint = smoothstep(0.58, 0.86, k);
          float halo = 1.0 - smoothstep(0.0, wa * 2.5 + 0.05, la); halo = halo * halo * 0.1 * thick;
          float ends = 1.0 - smoothstep(0.55, 0.98, abs(p.x));
          float xf = mix(1.35, -1.35, uSweep); // aktiveringen: en front sveper från nosen till aktern och lämnar energin efter sig
          float reveal = smoothstep(xf - 0.02, xf + 0.3, p.x);
          float edge = exp(-(p.x - xf) * (p.x - xf) / 0.012) * (1.0 - smoothstep(0.75, 1.0, uSweep));
          vec3 dp = mix(deep, vec3(0.40, 0.0, 0.03), uRef), rb = mix(ruby, vec3(0.86, 0.03, 0.085), uRef); // förädlad: djupare, mer mättad rubin
          vec3 col = dp * body * (0.9 + 0.35 * uRef) + rb * (body * hgt * (0.55 - 0.3 * uRef) + halo) + mix(rb, hot, 0.6 + 0.15 * uRef) * (spec * body * (0.35 + 1.3 * glint) * (1.0 + 0.7 * uRef)); // mörkröd plasma mot smala ljusa reflexer
          col = col * reveal + mix(ruby, hot, 0.45) * edge * (0.12 + 0.88 * body) * 0.6; // svepets framkant lyser bara i själva energin (ingen röd skiva framför nosen)
          float brk = mix(1.0, smoothstep(0.42, 0.6, w1), uRef * (1.0 - smoothstep(0.35, 0.8, vRim))); // förädlad: nära silhuetten finns energin bara fläckvis (bryter den sammanhängande ovala konturen), utan extra brusuppslag
          gl_FragColor = vec4(col * (brk * ends * smoothstep(0.14, 0.62, vRim) * uAmp * 1.15), 1.0); // konturen tonas bort tidigare än i filamentvarianten: energin ligger över skrovet, inte som en slinga runt det
        }
      }`,
  }));
  field.visible = false; field.frustumCulled = false; field.renderOrder = 6;
  const SX = len * 0.56, SY = len * 0.14, SZ = len * 0.43; // tätt kring skrovet (skeppet är brett och platt): 10 % kortare och 30 % lägre än första varianten, fortfarande utanför skrovets halva tjocklek (ca 0,10 av längden)

  let warm = 3;
  return { field, update(time, activeT, offT) {
    const active = activeT >= 0;
    let amp = 0, scale = 1, tight = 0, sweep = 1;
    if (active && plasma) { amp = sm(0, 0.1, activeT); sweep = Math.min(1, activeT / 0.38); } // Liquid Plasma: energin sveper över skrovet på 0,38 s (ingen uppblåsning)
    else if (active) { const k = sm(0, FADE_IN, activeT); amp = k * (1 + 0.25 * (1 - sm(0.15, 0.7, activeT))); scale = 0.55 + 0.45 * k; } // växer snabbt och mjukt fram direkt runt skeppet (inifrån skrovet och ut), med en svagt starkare början
    else if (offT >= 0 && offT < FADE_OUT) { const k = sm(0, FADE_OUT, offT); amp = (1 - k) * (1 - k); scale = 1 - (plasma ? 0.22 : 0.36) * k; tight = k; } // dras ihop mot skrovet och löses upp
    if (warm > 0) { warm--; field.visible = true; fu.uAmp.value = 0; field.scale.set(SX, SY, SZ); return; } // första bildrutorna: shadern kompileras osynligt (ingen hack vid första aktiveringen)
    field.visible = amp > 0.001;
    if (field.visible) { fu.uT.value = time % 1000; fu.uAmp.value = amp; fu.uTight.value = tight; fu.uSweep.value = sweep; field.scale.set(SX * scale, SY * scale, SZ * scale); }
  } };
}
