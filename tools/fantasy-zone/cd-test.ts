// Node test of the Neo Geo CD build: the CD program, the disc writer and the music tracks, compared with the 1.0.1 release.
//   bundle: npx esbuild cd-test.ts --bundle --platform=node --format=esm --outfile=cd-test.mjs
//   run (from the repo root: it reads public/data/fantasy-zone):
//           node cd-test.mjs <fantzone.zip> <release fzneo.zip> <release disc folder (fz.bin, fz.cue, trackNN.wav)> <recordings> [tracks out]
//   <recordings>: a folder with cap/ and cap20/ (the desktop MAME recordings, neofantzone/recomp/build/snd) or flat cXX.wav (the WebAssembly
//   ones, record-all.mjs). The disc is built from the release's own cartridge files, so it must come out identical whatever the recordings;
//   each track is compared with the release's, sample by sample (how many differ, by how much, and how loud that is next to the music).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { buildCdProgram, buildP1 } from '../../src/builders/fantasy-zone/prom';
import { buildDisc } from '../../src/builders/fantasy-zone/cd';
import { checkCdtab, trackName, TRACKS, trackWav } from '../../src/builders/fantasy-zone/cd-tracks';
import { readWav, SOUND } from '../../src/builders/fantasy-zone/sound';

const [romZip, cartZip, discDir, recDir, outDir] = process.argv.slice(2);
const sha = (b: Uint8Array | string) => createHash('sha1').update(b).digest('hex');
let bad = 0;
const report = (what: string, ok: boolean, extra = '') => { console.log(`${ok ? 'IDENTICAL' : 'DIFFERENT'}  ${what}${extra ? '  ' + extra : ''}`); if (!ok) bad++; };

// 1. the CD program from the player's ROMs: P1, then the CD patch
const files = new Map<string, Uint8Array>();
for (const [k, v] of Object.entries(unzipSync(readFileSync(romZip)))) if (!k.includes('__MACOSX')) files.set(k.split('/').pop()!, v);
const p1 = await buildP1(files, readFileSync('public/data/fantasy-zone/p1-patch.bin'));
const prog = await buildCdProgram(p1, readFileSync('public/data/fantasy-zone/prog-patch.bin'));
checkCdtab(prog);
console.log('CD program built from the ROMs; its track table matches the track plan');

// 2. the disc from the release's cartridge files
const cart = unzipSync(readFileSync(cartZip));
const t0 = Date.now();
const disc = buildDisc({ prog, s1: cart['fz-s1.s1'], m1: cart['fz-m1.m1'], v1: cart['fz-v1.v1'], c1: cart['fz-c1.c1'], c2: cart['fz-c2.c2'] });
console.log(`disc built in ${Date.now() - t0} ms`);
report('fz.bin', sha(disc.bin) === sha(readFileSync(join(discDir, 'fz.bin'))) && sha(disc.bin) === SOUND.cd.disc_sha1, `${disc.bin.length} bytes`);
report('fz.cue', disc.cue === readFileSync(join(discDir, 'fz.cue'), 'utf8'));

// 3. the music tracks from the recordings
if (outDir) mkdirSync(outDir, { recursive: true });
const t1 = Date.now();
for (const t of TRACKS) {
  const p = [`${recDir}/cap/c${t.cmd}.wav`, `${recDir}/cap20/c${t.cmd}.wav`, `${recDir}/c${t.cmd}.wav`].find((f) => existsSync(f));
  if (!p) throw new Error(`no recording for ${t.cmd}`);
  const w = trackWav(t.n, readWav(readFileSync(p)));
  if (outDir) writeFileSync(join(outDir, trackName(t.n)), w);
  const ref = readFileSync(join(discDir, trackName(t.n)));
  if (sha(w) === SOUND.cd.tracks[t.n - 2] && sha(ref) === SOUND.cd.tracks[t.n - 2]) { report(`${trackName(t.n)} (${t.cmd})`, true); continue; }
  if (w.length !== ref.length) { report(`${trackName(t.n)} (${t.cmd})`, false, `LENGTH ${w.length} != ${ref.length}`); continue; }
  const a = new Int16Array(w.buffer, w.byteOffset + 44, (w.length - 44) >> 1);
  const b = new Int16Array(ref.buffer.slice(ref.byteOffset + 44, ref.byteOffset + ref.length));
  let n = 0, max = 0, err = 0, sig = 0;
  for (let i = 0; i < a.length; i += 2) {
    const d = a[i] - b[i];
    if (d) { n++; max = Math.max(max, Math.abs(d)); }
    err += d * d; sig += b[i] * b[i];
  }
  report(`${trackName(t.n)} (${t.cmd})`, false,
    `${n} of ${a.length / 2} samples (${(100 * n / (a.length / 2)).toFixed(2)} %), largest ${max}, difference ${(10 * Math.log10(err / sig)).toFixed(1)} dB below the music`);
}
console.log(`tracks built in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
console.log(bad ? `${bad} file(s) differ` : 'all identical to the release');
process.exitCode = bad ? 1 : 0;
