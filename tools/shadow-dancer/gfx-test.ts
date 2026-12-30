// Node test of the Shadow Dancer builder's ROM-made parts: the ROM folder + public/data/shadow-dancer -> the disc's files but the recorded sound,
// compared with the release's checksums (sdn.json "release").
//   npx esbuild tools/shadow-dancer/gfx-test.ts --bundle --platform=node --format=esm --outfile=<dir>/gfx-test.mjs
//   node gfx-test.mjs <rom dir> <public/data/shadow-dancer> <public/data/intro>
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { makeGraphics, makeProg, program } from '../../src/builders/shadow-dancer/graphics';
import { sprOf } from '../../src/builders/shadow-dancer/cd';

const [romDir, dir, introDir] = process.argv.slice(2), rd = (p: string) => new Uint8Array(readFileSync(p));
const info = JSON.parse(readFileSync(`${dir}/sdn.json`, 'utf8'));
const files = new Map(readdirSync(romDir).map((f) => [f, rd(`${romDir}/${f}`)])), t = Date.now(), prog = program(files);
const made = new Map([['SDPROG.PRG', makeProg(prog, rd(`${dir}/prog-patch.bin`))],
  ...makeGraphics(files, prog, info.graphics, rd(`${dir}/plan.bin`), rd(`${dir}/tables.bin`), info.at, sprOf(rd(`${introDir}/c1.bin`), rd(`${introDir}/c2.bin`)), info.intro_tile)]);
console.log(`${Date.now() - t} ms`);
for (const [f, name] of [['conv.prg', 'SDCNV.PRG'], ['intro.prg', 'SDINTRO.PRG'], ['pal.tab', 'SDPAL.PRG'], ['z80.bin', 'SDZ80.Z80']]) made.set(name, rd(`${dir}/${f}`));
made.set('SDINTRO.PCM', rd(`${introDir}/adpcma.bin`));
for (const [name, b] of made) {
  const same = createHash('sha1').update(b).digest('hex') === info.release[name];
  console.log(`${name.padEnd(12)} ${String(b.length).padStart(8)} ${same ? 'IDENTICAL' : 'DIFFERENT'}`);
  if (!same) process.exitCode = 1;
}
console.log('not made here:', info.order.filter((n: string) => !made.has(n)).join(', '));
