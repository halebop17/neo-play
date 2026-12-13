// Node test of the packaging: the release's own cartridge files -> the three zips, every file inside compared with the release zips'.
// The status block of the READMEs is taken from the release's MAME README, so the READMEs must match too.
//   bundle: npx esbuild package-test.ts --bundle --platform=node --format=esm --outfile=package-test.mjs
//   run:    node package-test.mjs <release fzneo.zip> <folder with FantasyZone_{MAME,NeoSD,Darksoft}_1.0.1.zip>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { packageRelease } from '../../src/builders/fantasy-zone/package';
import { swap16 } from '../../src/builders/fantasy-zone/prom';

const [cartZip, relDir] = process.argv.slice(2);
const cart = unzipSync(readFileSync(cartZip));
const rel = (sys: string) => unzipSync(readFileSync(join(relDir, `FantasyZone_${sys}_1.0.1.zip`)));
const readme = new TextDecoder().decode(rel('MAME')['FantasyZone_MAME/README.txt']);
const status = readme.slice(readme.indexOf('STATUS:'), readme.indexOf('\nHOW TO RUN'));

const t0 = Date.now();
const out = await packageRelease({
  p1: swap16(cart['fz-p1.p1']), s1: cart['fz-s1.s1'], m1: cart['fz-m1.m1'], v1: cart['fz-v1.v1'], c1: cart['fz-c1.c1'], c2: cart['fz-c2.c2'],
}, '1.0.1', status);
console.log(`packaged in ${Date.now() - t0} ms`);

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
let bad = 0;
for (const sys of ['MAME', 'NeoSD', 'Darksoft']) {
  const f = out.find((o) => o.name === `FantasyZone_${sys}_1.0.1.zip`)!;
  const got = unzipSync(f.data!), want = rel(sys);
  const names = new Set([...Object.keys(got), ...Object.keys(want)].filter((n) => !n.endsWith('/')));
  for (const n of [...names].sort()) {
    let ok: boolean;
    if (!got[n] || !want[n]) ok = false;
    else if (n.endsWith('fzneo.zip')) {                  // the cartridge zip: compare what is inside (deflate output may differ)
      const g = unzipSync(got[n]), w = unzipSync(want[n]);
      ok = Object.keys(w).length === Object.keys(g).length && Object.keys(w).every((k) => g[k] && same(g[k], w[k]));
    } else ok = same(got[n], want[n]);
    console.log(`${ok ? 'same     ' : 'DIFFERENT'} ${n}${got[n] ? '' : ' (missing)'}${want[n] ? '' : ' (extra)'}`);
    bad += +!ok;
  }
  console.log(`  ${f.name}: ${(f.data!.length / 1048576).toFixed(1)} MB`);
}
process.exitCode = bad ? 2 : 0;
