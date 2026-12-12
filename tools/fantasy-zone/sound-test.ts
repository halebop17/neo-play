// Node test of the JS sound build: recordings (a folder of cXX.wav) -> V-ROM, compared with a reference V-ROM.
//   esbuild-bundled by sound-test.sh; usage: node sound-test.mjs <dir with cap/ and cap20/ or flat cXX.wav> <reference vrom.bin> [out.bin]
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildVrom, readWav, SOUND } from '../../src/builders/fantasy-zone/sound';

const [dir, ref, out] = process.argv.slice(2);
const recs = new Map<string, Float64Array>();
for (const cmd of Object.keys(SOUND.record_seconds)) {
  const p = [`${dir}/cap/c${cmd}.wav`, `${dir}/cap20/c${cmd}.wav`, `${dir}/c${cmd}.wav`].find((f) => existsSync(f));
  if (!p) throw new Error(`no recording for ${cmd}`);
  recs.set(cmd, readWav(readFileSync(p)));
}
const t0 = Date.now();
const sha1 = async (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
const { vrom, identical, differs, layoutErrors } = await buildVrom(recs, sha1);
console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)} s, sha1 ${createHash('sha1').update(vrom).digest('hex')}`);
console.log(layoutErrors.length ? `LAYOUT ERRORS:\n  ${layoutErrors.join('\n  ')}` : 'layout matches the release table');
console.log(identical ? 'builder check: identical to the release' : `builder check: ${differs.length} of ${SOUND.cuts.length} sounds differ slightly (${differs.join(', ')})`);
if (out) writeFileSync(out, vrom);
if (ref) {
  const r = readFileSync(ref);
  let diff = 0, first = -1;
  for (let i = 0; i < r.length; i++) if (r[i] !== vrom[i]) { diff++; if (first < 0) first = i; }
  console.log(diff ? `${diff} of ${r.length} bytes differ (first at 0x${first.toString(16)})` : 'IDENTICAL to the reference');
  // per cut: which ones differ
  for (const [cmd, parts] of Object.entries(SOUND.table))
    for (const [part, [s, e]] of Object.entries(parts)) {
      let d = 0;
      for (let i = s << 8; i < (e + 1) << 8; i++) if (r[i] !== vrom[i]) d++;
      if (d) console.log(`  ${cmd} ${part}: ${d} of ${(e - s + 1) << 8} bytes differ`);
    }
  process.exitCode = diff ? 2 : 0;
}
