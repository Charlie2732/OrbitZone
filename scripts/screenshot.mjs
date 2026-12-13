// Skärmbilder av spelet, så att utvecklaren (och Claude) kan se vad som ritas. Kör: node scripts/screenshot.mjs "<url-parametrar>" "<steg>" [prefix]
// Mappen screenshots/ töms på .png-filer i början av varje körning.
// Exempel (Raptor, väjning, 6 bilder var 0,1 s):
//   node scripts/screenshot.mjs "?skepp=3&fiender=0" "start,wait:500,down:ShiftLeft,up:ShiftLeft,shots:vaj:6:100" raptor
// Steg (kommaseparerade):
//   start               hoppar förbi studiobilden, namnbilden och skeppsvalet (Enter) och väntar på banintrot
//   wait:ms             väntar
//   press:Tangent       trycker och släpper en tangent (Playwrights namn, t.ex. Enter, Space, ArrowUp, ShiftLeft, KeyV)
//   down:Tangent / up:Tangent   håller in / släpper
//   clip:x:y:b:h:namn   en utsnitt (pixlar), med DSF=2 i miljön blir det förstorat
//   shot:namn           en skärmbild  -> screenshots/<prefix>_<namn>.png
//   shots:namn:antal:ms   flera bilder med ms mellan, namn_1 ... namn_N
// Servern måste redan köra (npm run dev, port 5199). Miljövariabler: URL (standard http://localhost:5199), W och H (fönsterstorlek), INTRO_MS (väntan på studiobilden).
import { chromium } from 'playwright';
import fs from 'fs';

const base = process.env.URL ?? 'http://localhost:5199';
const query = process.argv[2] ?? '';
const steps = (process.argv[3] ?? 'start,shot:start').split(',').map((s) => s.trim()).filter(Boolean);
const prefix = process.argv[4] ?? 'bild';
const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 720);
const INTRO_MS = Number(process.env.INTRO_MS ?? 9000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync('screenshots', { recursive: true });
for (const f of fs.readdirSync('screenshots')) if (f.endsWith('.png')) fs.rmSync('screenshots/' + f); // töm gamla bilder: bara den senaste körningens bilder sparas
const browser = await chromium.launch({
  headless: true, channel: process.env.SOFT ? undefined : 'chromium',
  args: [...(process.env.SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11']), '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: Number(process.env.DSF ?? 1) });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) errors.push('http ' + r.status() + ' ' + r.url()); });
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(base + (query.startsWith('?') || query === '' ? '/' : '/?') + query, { waitUntil: 'domcontentloaded', timeout: 120000 });
const t0 = Date.now();
const out = [];
for (const st of steps) {
  const [cmd, a, b, c] = st.split(':');
  if (cmd === 'start') {
    await sleep(INTRO_MS); // studiobilden
    let seenSelect = false;
    for (let i = 0; i < 16; i++) { // Enter: namnbilden -> skeppsvalet (texten STRENGTHS syns) -> bekräfta; klart när skeppsvalet har synts och sedan försvunnit
      const sel = await page.evaluate(() => /STRENGTHS/.test(document.body.innerText));
      if (seenSelect && !sel) break;
      if (sel) seenSelect = true;
      await page.keyboard.press('Enter'); await sleep(2500);
    }
    await sleep(3500); // banan startar
  } else if (cmd === 'wait') await sleep(Number(a));
  else if (cmd === 'press') await page.keyboard.press(a);
  else if (cmd === 'down') await page.keyboard.down(a);
  else if (cmd === 'up') await page.keyboard.up(a);
  else if (cmd === 'clip') { const [x, y, w, h] = [a, b, c, st.split(':')[4]].map(Number); const name = st.split(':')[5]; const f = `screenshots/${prefix}_${name}.png`; await page.screenshot({ path: f, clip: { x, y, width: w, height: h }, timeout: 120000 }); out.push(f + ` (t=${Date.now() - t0} ms)`); }
  else if (cmd === 'shot') { const f = `screenshots/${prefix}_${a}.png`; await page.screenshot({ path: f, timeout: 120000 }); out.push(f + ` (t=${Date.now() - t0} ms)`); }
  else if (cmd === 'shots') {
    const n = Number(b), gap = Number(c);
    for (let i = 1; i <= n; i++) { const f = `screenshots/${prefix}_${a}_${i}.png`; await page.screenshot({ path: f, timeout: 120000 }); out.push(f + ` (t=${Date.now() - t0} ms)`); if (i < n) await sleep(gap); }
  } else console.warn('okänt steg:', st);
}
await browser.close();
console.log(out.join('\n'));
if (errors.length) console.log('FEL I SIDAN:\n' + [...new Set(errors)].slice(0, 8).join('\n'));
