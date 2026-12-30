// Node test of the Lady Killer builder's ROM-made parts: the ROM folder + public/data/lady-killer -> the cartridge's P1 / P2 / C1 / C2 / M1 / S1
// and the CD's files but the recorded sound, compared with the release's checksums (lk.json "release").
//   npx esbuild tools/lady-killer/gfx-test.ts --bundle --platform=node --format=esm --outfile=<dir>/gfx-test.mjs
//   node <dir>/gfx-test.mjs <rom dir> <public/data/lady-killer>
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cromPair, gfxRom, makeP1, makePrg, makeTiles, program, sprFiles, tileEmpty, MB } from '../../src/builders/lady-killer/graphics';

const [romDir, dir] = process.argv.slice(2), rd = (p: string) => new Uint8Array(readFileSync(p));
const info = JSON.parse(readFileSync(`${dir}/lk.json`, 'utf8'));
const files = new Map(readdirSync(romDir).map((f) => [f, rd(`${romDir}/${f}`)]));
let t = Date.now();
const prog = program(files), g = gfxRom(files), tem = tileEmpty(g);
const tiles = makeTiles(prog, g, rd(`${dir}/groups.bin`));
console.log(`tiles: ${tiles.length} in ${Date.now() - t} ms`);
const ic1 = rd(`${dir}/intro-c1.bin`), ic2 = rd(`${dir}/intro-c2.bin`);
const [c1, c2] = cromPair(tiles, ic1, ic2, info.cart.intro_tile);
const p2 = new Uint8Array(MB).fill(0xff); p2.set(rd(`${dir}/p2.bin`));
const made = new Map<string, Uint8Array>([
  ['p1.p1', makeP1(prog, g, tem, rd(`${dir}/p1-patch.bin`))], ['p2.p2', p2], ['c1.c1', c1], ['c2.c2', c2], ['m1.m1', rd(`${dir}/m1.bin`)], ['s1.s1', new Uint8Array(0x20000)],
  ['LKPROG.PRG', makePrg(prog, g, rd(`${dir}/prg-patch.bin`))], ['LKTEM.PRG', tem], ['LKFIX.FIX', new Uint8Array(0x20000)], ['LKZ80.Z80', rd(`${dir}/z80.bin`)],
  ['LKSND.PRG', rd(`${dir}/sndtab.prg`)], ['LKPAL.PRG', rd(`${dir}/pal.prg`)], ['LKPCS.PRG', rd(`${dir}/pcs.prg`)], ['LKGRP.PRG', rd(`${dir}/grp.prg`)],
  ['LKINTRO.PCM', rd(`${dir}/intro.pcm`)],
  ...sprFiles(tiles, ic1, ic2, info.cart.intro_tile).map((b, i) => [`LKSPR${i}.SPR`, b] as [string, Uint8Array]),
]);
console.log(`${Date.now() - t} ms`);
for (const [name, b] of made) {
  const same = createHash('sha1').update(b).digest('hex') === info.release[name];
  console.log(`${name.padEnd(12)} ${String(b.length).padStart(8)} ${same ? 'IDENTICAL' : 'DIFFERENT'}`);
  if (!same) process.exitCode = 1;
}
console.log('not made here:', Object.keys(info.release).filter((n) => !made.has(n)).join(', '));
