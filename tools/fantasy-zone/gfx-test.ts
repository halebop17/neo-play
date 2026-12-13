// Node test of the JS graphics build: fantzone.zip + gfx-plan.bin -> C1 / C2 / S1, SHA-1 compared with the release's.
//   bundle: npx esbuild gfx-test.ts --bundle --platform=node --format=esm --outfile=gfx-test.mjs; run (from the repo root): node gfx-test.mjs <fantzone.zip> <gfx-plan.bin>
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { buildGfx } from '../../src/builders/fantasy-zone/gfx';
import { addIntroTiles } from '../../src/builders/core/intro';

// 1.0.1: the game's tiles from the plan, plus the halebop intro's tiles (public/data/intro) from tile 0x6B00
const WANT = { c1: 'b82248060e22008503a6ed01c229be03bad61d62', c2: 'b1d541ff949fdfb6c7d6c8e3fd70e6aed65fec52', s1: '2e778082974d1100da53420bfe8b70ea6c177c40' };
const [zip, plan] = process.argv.slice(2);
const files = new Map<string, Uint8Array>();
for (const [k, v] of Object.entries(unzipSync(readFileSync(zip)))) if (!k.includes('__MACOSX')) files.set(k.split('/').pop()!, v);
const t0 = Date.now();
const out = buildGfx(files, readFileSync(plan));
const intro = (n: string) => new Uint8Array(readFileSync(`public/data/intro/${n}`))   // run from the repo root;
addIntroTiles(out.c1, out.c2, { c1: intro('c1.bin'), c2: intro('c2.bin'), adpcm: intro('adpcma.bin') }, { tileBase: 0x6B00, vromAt: 0x60000 });
console.log(`built in ${Date.now() - t0} ms`);
let bad = 0;
for (const k of ['c1', 'c2', 's1'] as const) {
  const h = createHash('sha1').update(out[k]).digest('hex');
  console.log(`${k} ${h} ${h === WANT[k] ? 'IDENTICAL to the release' : 'DIFFERENT'}`);
  bad += +(h !== WANT[k]);
}
process.exitCode = bad ? 2 : 0;
