// Node test of the Ghouls'n Ghosts builder's ROM-made parts: the ROM folder + public/data/neo-ghouls -> GNGPROG.PRG, GNGFIX.FIX, GNGFMAP.PRG,
// GNGSPR0-3.SPR, compared with the release's checksums (gng.json "release").
//   npx esbuild tools/neo-ghouls/gfx-test.ts --bundle --platform=node --format=esm --outfile=<dir>/gfx-test.mjs
//   node gfx-test.mjs <rom dir> <public/data/neo-ghouls> <public/data/intro>
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { blockTiles, fixTiles, loadRegion, makeProg, spriteTiles, variantTiles } from '../../src/builders/neo-ghouls/graphics';
import { sprBank3 } from '../../src/builders/neo-ghouls/cd';

const [romDir, dir, introDir] = process.argv.slice(2);
const info = JSON.parse(readFileSync(`${dir}/gng.json`, 'utf8'));
const files = new Map(readdirSync(romDir).map((f) => [f, new Uint8Array(readFileSync(`${romDir}/${f}`))]));
const sha = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
const check = (name: string, b: Uint8Array) => {
  const h = sha(b), want = info.release[name];
  console.log(`${name.padEnd(14)} ${String(b.length).padStart(8)} ${h === want ? 'IDENTICAL' : `DIFFERENT (${h} vs ${want})`}`);
  if (h !== want) process.exitCode = 1;
};
let t = Date.now();
const lap = (what: string) => { console.log(`  ${what}: ${Date.now() - t} ms`); t = Date.now(); };
check('GNGPROG.PRG', makeProg(files, new Uint8Array(readFileSync(`${dir}/prog-patch.bin`)))); lap('program');
const reg = loadRegion(files); lap('region');
const { fix, fmap } = fixTiles(reg); lap('fix');
check('GNGFIX.FIX', fix); check('GNGFMAP.PRG', fmap);
const spr = spriteTiles(reg); lap('sprites');
for (let b = 0; b < 3; b++) check(`GNGSPR${b}.SPR`, spr.subarray(b << 20, (b + 1) << 20));
const vt = variantTiles(reg, info.variants); lap('variants');
const intro = { c1: new Uint8Array(readFileSync(`${introDir}/c1.bin`)), c2: new Uint8Array(readFileSync(`${introDir}/c2.bin`)) };
check('GNGSPR3.SPR', sprBank3(spr.subarray(3 << 20), vt, blockTiles(reg, info.rain), intro, blockTiles(reg, info.fire), info));
