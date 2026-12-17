// Gör en kopia av en GLB med bildtexturen nedskalad (PNG, lossless), geometri och material orörda. Användning: node scripts/shrinkglbtex.mjs in.glb ut.glb 1024
// Skalningen görs med webbläsarens canvas (playwright finns redan i projektet). Originalfilen ändras inte.
import fs from 'fs';
import { chromium } from 'playwright';
const [inp, outp, sizeArg] = process.argv.slice(2), size = Number(sizeArg || 1024);
const b = fs.readFileSync(inp), jl = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + jl)), binStart = 20 + jl + 8;
const view = (i) => { const v = j.bufferViews[i], s = binStart + (v.byteOffset || 0); return b.subarray(s, s + v.byteLength); };
const browser = await chromium.launch({ channel: 'chromium' }), page = await browser.newPage();
const newImages = [];
for (const im of j.images ?? []) {
  const b64 = view(im.bufferView).toString('base64');
  const url = await page.evaluate(async ([b64, size]) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, size, size);
    return c.toDataURL('image/png');
  }, [b64, size]);
  newImages.push(Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
const imgViews = new Map((j.images ?? []).map((im, k) => [im.bufferView, newImages[k]]));
const parts = []; let off = 0;
j.bufferViews.forEach((v, i) => { const d = imgViews.get(i) ?? Buffer.from(view(i)); const pad = (4 - (d.length % 4)) % 4; v.byteOffset = off; v.byteLength = d.length; parts.push(d, Buffer.alloc(pad)); off += d.length + pad; });
j.buffers[0].byteLength = off;
const bin = Buffer.concat(parts); let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12); head.write('glTF', 0, 'ascii'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
const ch = (t, d) => { const h = Buffer.alloc(8); h.writeUInt32LE(d.length, 0); h.write(t, 4, 'ascii'); return Buffer.concat([h, d]); };
fs.writeFileSync(outp, Buffer.concat([head, ch('JSON', js), ch('BIN\0', bin)]));
console.log('skrev', outp, fs.statSync(outp).size, 'byte, textur', size);
