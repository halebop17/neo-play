// Node test of the JS sound build: recordings (record-all.mjs: cXX.wav + cXX.cue) -> V-ROM, compared with the release's V-ROM (the same in beta1, beta2 and 0.9).
//   bundle: npx esbuild tools/parodius/sound-test.ts --bundle --platform=node --format=esm --outfile=<scratch>/sound-test.mjs
//   run: node <scratch>/sound-test.mjs <recordings dir> [release pdx-v1.v1] [out.bin]
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { assembleVrom, encodeCut, fromCue, SOUND } from '../../src/builders/parodius/sound';

const [dir, ref, out] = process.argv.slice(2);
const t0 = Date.now();
const recs = new Map<string, Float64Array>();
const parts = SOUND.cuts.map((c, i) => {
  let x = recs.get(c.cmd);
  if (!x) {
    const cue = readFileSync(`${dir}/c${c.cmd}.cue`, 'utf8').split(' ');
    x = fromCue(new Uint8Array(readFileSync(`${dir}/c${c.cmd}.wav`)), parseFloat(cue[2]));
    recs.clear(); recs.set(c.cmd, x);
  }
  return encodeCut(i, x);
});
const sha1 = async (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
const r = await assembleVrom(parts, sha1);
console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)} s; layout matches the release; ${r.identical ? 'IDENTICAL to the release'
  : `${r.differs.length} of ${SOUND.cuts.length} sounds differ: ${r.differs.join(', ')}`}`);
if (out) writeFileSync(out, r.vrom);
if (ref) {
  const v = readFileSync(ref);
  let d = 0;
  for (let i = 0; i < v.length; i++) if (v[i] !== r.vrom[i]) d++;
  console.log(`${d} of ${v.length} bytes differ from ${ref}`);
}
