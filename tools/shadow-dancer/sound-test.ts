// Node test of the Shadow Dancer builder's sound step on export.py's recordings (the same MAME, so the same samples as the browser's): SDPCM.PCM and
// the CD tracks against export.py's own (sdn.json "reference").
//   npx esbuild tools/shadow-dancer/sound-test.ts --bundle --platform=node --format=esm --outfile=<dir>/sound-test.mjs
//   node sound-test.mjs <recordings dir> <public/data/shadow-dancer>
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { wavFile } from '../../src/builders/core/neocd';
import { encodeEffect, musicTrack, withSilence } from '../../src/builders/neo-ghouls/sound';
import { makePcm, trackName, type SdnSound } from '../../src/builders/shadow-dancer/sound';

const [recDir, dir] = process.argv.slice(2), info = JSON.parse(readFileSync(`${dir}/sdn.json`, 'utf8')), s: SdnSound = info.sound;
const mono = (n: string) => { const b = readFileSync(`${recDir}/${n}.wav`); return new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length - ((b.length - 44) & 1))); };
const verdict = (name: string, b: Uint8Array, want: string) => {
  const same = createHash('sha1').update(b).digest('hex') === want;
  console.log(`${name.padEnd(12)} ${same ? 'SAME' : 'DIFFERENT'}`);
  if (!same) process.exitCode = 1;
};
verdict('SDPCM.PCM', makePcm(new Map(s.effects.map((e) => [e.cmd, encodeEffect(s, e, mono(`fx${e.cmd}`))])), new Uint8Array(readFileSync(`${dir}/z80.bin`))), info.reference['SDPCM.PCM']);
for (const m of s.music) verdict(trackName(m.track), wavFile(withSilence(musicTrack(s, m, mono(`mu${String(m.track).padStart(2, '0')}`)))), info.reference.tracks[trackName(m.track)]);
