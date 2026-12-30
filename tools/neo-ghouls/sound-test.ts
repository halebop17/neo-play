// Node test of the Ghouls'n Ghosts builder's sound step on recordings made by export.py (the same MAME, so the same samples as the browser's):
// GNGPCM.PCM, the CD tracks and GNGINTRO.PCM against export.py's reference (gng.json "reference"); reports the largest sample difference.
//   npx esbuild tools/neo-ghouls/sound-test.ts --bundle --platform=node --format=esm --outfile=<dir>/sound-test.mjs
//   node sound-test.mjs <recordings dir> <public/data/neo-ghouls> <public/data/intro> <tools/neo-ghouls/reference> [out dir for the tracks]
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { wavFile } from '../../src/builders/core/neocd';
import { encodeEffect, introPcm, makePcm, musicTrack, withSilence, endTrack } from '../../src/builders/neo-ghouls/sound';

const [recDir, dir, introDir, refDir, outDir] = process.argv.slice(2);   // outDir (optional): write the CD tracks there
const info = JSON.parse(readFileSync(`${dir}/gng.json`, 'utf8'));
const s = info.sound;
const sha = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
const mono = (p: string) => { const b = readFileSync(p); return new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length - ((b.length - 44) & 1))); };
const verdict = (name: string, b: Uint8Array, want: string, ref?: Uint8Array) => {
  const same = sha(b) === want;
  let extra = '';
  if (!same && ref) { let d = 0; for (let i = 0; i < Math.min(b.length, ref.length); i++) if (b[i] !== ref[i]) d++; extra = ` (${d} of ${ref.length} bytes differ)`; }
  console.log(`${name.padEnd(14)} ${same ? 'SAME AS REFERENCE' : 'DIFFERENT' + extra}`);
  if (!same) process.exitCode = 1;
};
let t = Date.now();
const parts = new Map<string, Uint8Array>();
for (const e of s.effects) parts.set(e.cmd, encodeEffect(s, e, mono(`${recDir}/fx${e.cmd}.wav`)));
const z80 = new Uint8Array(readFileSync(`${dir}/z80.bin`));
verdict('GNGPCM.PCM', makePcm(parts, z80), info.reference['GNGPCM.PCM'], new Uint8Array(readFileSync(`${refDir}/GNGPCM.PCM`)));
console.log(`  effects: ${Date.now() - t} ms`); t = Date.now();
let t27: Int16Array | undefined;
for (const m of s.music) {
  const st = musicTrack(s, m, mono(`${recDir}/mu${m.track}.wav`));
  if (m.track === 27) t27 = st;
  const w = wavFile(withSilence(st));
  if (outDir) writeFileSync(`${outDir}/track${m.track}.wav`, w);
  const name = `track${m.track}.wav`;
  if (sha(w) !== info.reference.tracks[name]) {
    let worst = 0;
    try { const r = readFileSync(`${refDir}/${name}`); const rv = new Int16Array(r.buffer.slice(r.byteOffset + 44)); for (let i = 0; i < rv.length; i++) worst = Math.max(worst, Math.abs(rv[i] - st[i])); } catch { worst = -1; }
    console.log(`${name.padEnd(14)} DIFFERENT${worst >= 0 ? ` (largest sample difference ${worst})` : ''}`); process.exitCode = 1;
  } else console.log(`${name.padEnd(14)} SAME AS REFERENCE`);
}
verdict('trackend.wav', wavFile(endTrack()), info.reference.tracks['trackend.wav']);
if (outDir) writeFileSync(`${outDir}/trackend.wav`, wavFile(endTrack()));
console.log(`  music: ${Date.now() - t} ms`); t = Date.now();
verdict('GNGINTRO.PCM', introPcm(s, new Uint8Array(readFileSync(`${introDir}/adpcma.bin`)), t27!, new Uint8Array(readFileSync(`${dir}/beeps.bin`))), info.reference['GNGINTRO.PCM'], new Uint8Array(readFileSync(`${refDir}/GNGINTRO.PCM`)));
console.log(`  jingle: ${Date.now() - t} ms`);
