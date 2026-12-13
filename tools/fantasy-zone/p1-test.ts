// Node test of the JS P-ROM build: fantzone.zip + p1-patch.bin -> P1, compared with the release's fz-p1.p1 (stored word-swapped).
//   bundle: npx esbuild p1-test.ts --bundle --platform=node --format=esm --outfile=p1-test.mjs; run: node p1-test.mjs <fantzone.zip> <p1-patch.bin>
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { buildP1, swap16 } from '../../src/builders/fantasy-zone/prom';

const WANT = '1e54ac5dc160c40b8a9563f94d24599255efad07';     // fz-p1.p1 in the 1.0.1 release's fzneo.zip
const [zip, patch] = process.argv.slice(2);
const files = new Map<string, Uint8Array>();
for (const [k, v] of Object.entries(unzipSync(readFileSync(zip)))) if (!k.includes('__MACOSX')) files.set(k.split('/').pop()!, v);
const t0 = Date.now();
const p1 = await buildP1(files, readFileSync(patch));
const h = createHash('sha1').update(swap16(p1)).digest('hex');
console.log(`built in ${Date.now() - t0} ms\nfz-p1.p1 ${h} ${h === WANT ? 'IDENTICAL to the release' : 'DIFFERENT'}`);
process.exitCode = h === WANT ? 0 : 2;
