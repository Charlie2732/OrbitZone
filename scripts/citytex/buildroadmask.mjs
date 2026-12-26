// Genererar stadens vägmask (public/city/roadmask.png) offline från src/cityroadmask.ts, så att spelet slipper bygga den vid start.
// Körning: node scripts/citytex/buildroadmask.mjs      (kräver bara node och projektets rolldown; ändrar inget annat)
// PNG:n är RGBA 8 bitar, filter 0, utan gamma/färgprofil: kanalerna R väg/yta, G cyan, B magenta, A markeringar är rena data (spelet packar upp dem själv, ingen färgrymdskonvertering).
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { encodePNG } from './png.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(root, 'node_modules', '.roadmask-')), out = path.join(tmp, 'cityroadmask.mjs');
execFileSync(process.execPath, [path.join(root, 'node_modules/rolldown/bin/cli.mjs'), path.join(root, 'src/cityroadmask.ts'), '--format', 'esm', '--external', 'three', '-o', out], { stdio: 'inherit' });
const mod = await import(pathToFileURL(out).href), { buildRoadMaskData, MASK_SIZE } = mod, mall = process.argv[2] === 'mall'; // 'mall': utan portvägarna (roadmask_mall.png)
if (mall) { mod.setRoadGates(false); mod.setMallStreet(true); } // utan portvägar, med huvudinfarten
const data = Buffer.from(buildRoadMaskData(MASK_SIZE));
const dest = path.join(root, mall ? 'public/city/roadmask_mall.png' : 'public/city/roadmask.png');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, encodePNG({ w: MASK_SIZE, h: MASK_SIZE, ch: 4, data }));
fs.rmSync(tmp, { recursive: true, force: true });
console.log('skrev', dest, fs.statSync(dest).size, 'byte');
