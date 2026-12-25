// Program and graphics of the builder against the release's checksums, without a browser:  node tools/landstalker/gfx-test.ts <rom or zip>
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { buildGfx, type GfxLists } from '../../src/builders/landstalker/gfx.ts';

const N = new URL('../../', import.meta.url), read = (p: string) => new Uint8Array(readFileSync(new URL(p, N)));
let rom = new Uint8Array(readFileSync(process.argv[2]));
if (rom[0] === 0x50 && rom[1] === 0x4b) rom = Object.values(unzipSync(rom))[0] as Uint8Array<ArrayBuffer>;
const build = JSON.parse(new TextDecoder().decode(read('src/builders/landstalker/build.json')));
const t = Date.now(), g = buildGfx(rom, read('public/data/landstalker/gfx-plan.bin'), build.gfx as GfxLists), intro = 0xfc00 * 64;
g.c1.set(read('public/data/intro/c1.bin'), intro); g.c2.set(read('public/data/intro/c2.bin'), intro);
let bad = 0;
for (const [k, b] of [['c1', g.c1], ['c2', g.c2], ['s', g.s1]] as const) {
  const same = createHash('sha1').update(b).digest('hex') === build.release[k];
  console.log(k, same ? 'identical to the release' : 'DIFFERENT'); if (!same) bad++;
}
console.log(`${Date.now() - t} ms`); process.exit(bad);
