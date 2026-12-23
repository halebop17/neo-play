// Node test of the JS program and graphics steps: parodius.zip + public/data/parodius -> P1, M1, C1, C2, S1, SHA-1 compared with beta2.
//   bundle: npx esbuild tools/parodius/cart-test.ts --bundle --platform=node --format=esm --outfile=<scratch>/cart-test.mjs
//   run (from the repo root): node <scratch>/cart-test.mjs <parodius.zip>
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { buildProgram } from '../../src/builders/parodius/prom';
import { buildGfx } from '../../src/builders/parodius/gfx';
import { swap16 } from '../../src/builders/fantasy-zone/prom';
import { addIntroTiles } from '../../src/builders/core/intro';

// beta2 (MAME zip: P1 word-swapped, as stored there)
const WANT: Record<string, string> = {
  p1: 'be056a90b4fc0dedee8da6748026db6faefed6b8', m1: '471caecd6d66c537a89118a204b08139355958a9',
  c1: '03fdd5c11bb9cf99f35dc733f22b78f9b513944b', c2: '35ea7b129d4b24f727c5a3d9c435a04695ca6d08', s1: '9ac0d76074724ef6f3fbfea74cb88d1de2097ab4',
};
const files = new Map<string, Uint8Array>();
for (const [k, v] of Object.entries(unzipSync(readFileSync(process.argv[2])))) files.set(k.split('/').pop()!, v);
const d = (n: string) => new Uint8Array(readFileSync(`public/data/parodius/${n}`));
let t0 = Date.now();
const { p1, m1 } = await buildProgram(files, d('p1-patch.bin'), d('m1-patch.bin'));
console.log(`program in ${Date.now() - t0} ms`);
t0 = Date.now();
const g = buildGfx(files, d('gfx-plan.bin'));
const intro = (n: string) => new Uint8Array(readFileSync(`public/data/intro/${n}`));
addIntroTiles(g.c1, g.c2, { c1: intro('c1.bin'), c2: intro('c2.bin'), adpcm: intro('adpcma.bin') }, { tileBase: 0x10C00, vromAt: 0xFD0000 });
console.log(`graphics in ${Date.now() - t0} ms`);
let bad = 0;
for (const [k, b] of Object.entries({ p1: swap16(p1), m1, ...g })) {
  const h = createHash('sha1').update(b).digest('hex');
  console.log(`${k} ${h} ${h === WANT[k] ? 'IDENTICAL to beta2' : 'DIFFERENT'}`);
  bad += +(h !== WANT[k]);
}
process.exitCode = bad ? 2 : 0;
