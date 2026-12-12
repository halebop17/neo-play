// Node test of the JS graphics build: fantzone.zip + gfx-plan.bin -> C1 / C2 / S1, SHA-1 compared with the release's.
//   bundle: npx esbuild gfx-test.ts --bundle --platform=node --format=esm --outfile=gfx-test.mjs; run: node gfx-test.mjs <fantzone.zip> <gfx-plan.bin>
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { buildGfx } from '../../src/builders/fantasy-zone/gfx';

const WANT = { c1: 'f9e151fac1c6c525d2cc24ddcf63b4457cec8903', c2: '2bf699e1bff39adaa582bb66cb83c067f73358f6', s1: '2e778082974d1100da53420bfe8b70ea6c177c40' };
const [zip, plan] = process.argv.slice(2);
const files = new Map<string, Uint8Array>();
for (const [k, v] of Object.entries(unzipSync(readFileSync(zip)))) if (!k.includes('__MACOSX')) files.set(k.split('/').pop()!, v);
const t0 = Date.now();
const out = buildGfx(files, readFileSync(plan));
console.log(`built in ${Date.now() - t0} ms`);
let bad = 0;
for (const k of ['c1', 'c2', 's1'] as const) {
  const h = createHash('sha1').update(out[k]).digest('hex');
  console.log(`${k} ${h} ${h === WANT[k] ? 'IDENTICAL to the release' : 'DIFFERENT'}`);
  bad += +(h !== WANT[k]);
}
process.exitCode = bad ? 2 : 0;
