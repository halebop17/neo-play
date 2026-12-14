// Node test of the JS program and graphics steps: parodius.zip + public/data/parodius -> P1, M1, C1, C2, S1, SHA-1 compared with beta1.
//   bundle: npx esbuild tools/parodius/cart-test.ts --bundle --platform=node --format=esm --outfile=<scratch>/cart-test.mjs
//   run (from the repo root): node <scratch>/cart-test.mjs <parodius.zip>
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { buildProgram } from '../../src/builders/parodius/prom';
import { buildGfx } from '../../src/builders/parodius/gfx';
import { swap16 } from '../../src/builders/fantasy-zone/prom';

// beta1 (MAME zip: P1 word-swapped, as stored there)
const WANT: Record<string, string> = {
  p1: '1c62f42e7d3a46c593340b41cd9c9a11b54decfc', m1: '6b0359c1e3889bc86cf363386380b37303d18db4',
  c1: '370ebb2eef347208b20a5356d7038b346c650b7c', c2: '0ca7e8a8b6406dc6db86ecc283b6d549245170d0', s1: '9ac0d76074724ef6f3fbfea74cb88d1de2097ab4',
};
const files = new Map<string, Uint8Array>();
for (const [k, v] of Object.entries(unzipSync(readFileSync(process.argv[2])))) files.set(k.split('/').pop()!, v);
const d = (n: string) => new Uint8Array(readFileSync(`public/data/parodius/${n}`));
let t0 = Date.now();
const { p1, m1 } = await buildProgram(files, d('p1-patch.bin'), d('m1-patch.bin'));
console.log(`program in ${Date.now() - t0} ms`);
t0 = Date.now();
const g = buildGfx(files, d('gfx-plan.bin'));
console.log(`graphics in ${Date.now() - t0} ms`);
let bad = 0;
for (const [k, b] of Object.entries({ p1: swap16(p1), m1, ...g })) {
  const h = createHash('sha1').update(b).digest('hex');
  console.log(`${k} ${h} ${h === WANT[k] ? 'IDENTICAL to beta1' : 'DIFFERENT'}`);
  bad += +(h !== WANT[k]);
}
process.exitCode = bad ? 2 : 0;
