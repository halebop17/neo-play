// Node test of the Neo Bobble builder's disk-made parts: disk image + public/data/neo-bobble -> X68PROG.PRG, X68FIX.FIX, the playfield
// tiles and tables, X68BIG.PRG, compared with the 0.5 release's checksums (bobble.json "release").
//   npx esbuild tools/neo-bobble/prog-test.ts --bundle --platform=node --format=esm --outfile=/tmp/x/prog-test.mjs
//   node prog-test.mjs <disk.dim> <public/data/neo-bobble>
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { diskFiles } from '../../src/builders/neo-bobble/disk';
import { bandTile, makeFix, makePlayfield } from '../../src/builders/neo-bobble/playfield';
import { makeProg } from '../../src/builders/neo-bobble/prog';

const [dim, dir] = process.argv.slice(2);
const info = JSON.parse(readFileSync(`${dir}/bobble.json`, 'utf8'));
const sha = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
const check = (name: string, b: Uint8Array, want: string) => {
  const h = sha(b);
  console.log(`${name.padEnd(14)} ${String(b.length).padStart(8)} ${h === want ? 'IDENTICAL' : `DIFFERENT (${h} vs ${want})`}`);
  if (h !== want) process.exitCode = 1;
};
const t0 = Date.now();
const files = diskFiles(readFileSync(dim));
console.log(`disk: ${files.size} files`);
const pf = makePlayfield(files);
console.log('meta', JSON.stringify(pf.meta) === JSON.stringify(info.playfield) ? 'same' : `DIFFERENT ${JSON.stringify(pf.meta)} vs ${JSON.stringify(info.playfield)}`);
check('tables', pf.tables, info.release.tables);
const prog = makeProg(files, pf.tables, {
  head: readFileSync(`${dir}/prog-head.bin`), conv: readFileSync(`${dir}/conv-code.bin`), patch: readFileSync(`${dir}/img-patch.bin`),
}, info);
check('X68PROG.PRG', prog, info.release['X68PROG.PRG']);
check('X68FIX.FIX', makeFix(files.get('stage.dat')!), info.release['X68FIX.FIX']);
check('X68BIG.PRG', files.get(info.big)!, info.release['X68BIG.PRG']);
// SPR: playfield tiles + band tile, padded to the intro's first tile; the intro's own tiles are checked with the whole disc
const head = new Uint8Array(info.intro_tile * 128);
head.set(pf.spr); head.set(bandTile(), pf.spr.length);
console.log(`spr: ${pf.spr.length / 128} playfield tiles + band; intro from tile ${info.intro_tile.toString(16)}`);
console.log(`in ${Date.now() - t0} ms`);
export { head };
