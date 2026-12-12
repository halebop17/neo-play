// Run the batch MAME wasm build under Node: record one sound command and compare with a reference WAV.
//   node record-test.mjs <mame.js> <set.zip> <set> <script.lua> <cmd hex> <seconds> [reference.wav]
// The Lua script reads SND_CMD / SND_SECONDS from the environment (as fz_sndcap.lua does).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [mameJs, zipPath, set, luaPath, cmd, secs, refPath] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const MameModule = require(mameJs);

const log = [];
const t0 = performance.now();
const M = await MameModule({
  print: (t) => log.push(t),
  printErr: (t) => log.push(t),
  preRun: [(m) => {
    m.ENV.SND_CMD = cmd;
    m.ENV.SND_SECONDS = secs;
    m.FS.mkdir('/roms');
    m.FS.writeFile(`/roms/${set}.zip`, readFileSync(zipPath));
    m.FS.writeFile('/rec.lua', readFileSync(luaPath));
  }],
});
let code = 0;
try {
  code = M.callMain([set, '-noreadconfig', '-rompath', '/roms', '-video', 'none', '-sound', 'none',
    '-nothrottle', '-skip_gameinfo', '-keyboardprovider', 'none', '-mouseprovider', 'none',
    '-joystickprovider', 'none', '-lightgunprovider', 'none', '-samplerate', '48000',
    '-wavwrite', '/rec.wav', '-autoboot_script', '/rec.lua']);
} catch (e) {
  if (e?.name === 'ExitStatus') code = e.status; else throw e;
}
const ms = performance.now() - t0;
let wav;
try { wav = M.FS.readFile('/rec.wav'); } catch { wav = null; }
console.log(`exit ${code}, ${(ms / 1000).toFixed(1)} s, wav ${wav ? wav.length : 'missing'} bytes`);
if (!wav) { console.log(log.slice(-20).join('\n')); process.exit(1); }
writeFileSync(`${process.env.OUT_DIR ?? '.'}/rec-${cmd}.wav`, wav);

function pcm(buf) {
  // minimal RIFF reader: returns {channels, rate, samples Int16Array}
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 12, fmt, data;
  while (p < buf.length) {
    const id = String.fromCharCode(...buf.subarray(p, p + 4)), n = dv.getUint32(p + 4, true);
    if (id === 'fmt ') fmt = { channels: dv.getUint16(p + 10, true), rate: dv.getUint32(p + 12, true) };
    if (id === 'data') data = new Int16Array(buf.buffer.slice(buf.byteOffset + p + 8, buf.byteOffset + p + 8 + n));
    p += 8 + n + (n & 1);
  }
  return { ...fmt, samples: data };
}
const a = pcm(wav);
console.log(`ours: ${a.channels} ch, ${a.rate} Hz, ${a.samples.length / a.channels} frames`);
if (refPath) {
  const b = pcm(readFileSync(refPath));
  console.log(`ref:  ${b.channels} ch, ${b.rate} Hz, ${b.samples.length / b.channels} frames`);
  const n = Math.min(a.samples.length, b.samples.length);
  let diff = 0, first = -1, maxd = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(a.samples[i] - b.samples[i]);
    if (d) { diff++; if (first < 0) first = i; if (d > maxd) maxd = d; }
  }
  const same = diff === 0 && a.samples.length === b.samples.length;
  console.log(same
    ? 'IDENTICAL to the reference'
    : `${diff} of ${n} samples differ (first at ${first}, max |d| ${maxd}); lengths ${a.samples.length} vs ${b.samples.length}`);
  if (!same) process.exitCode = 2;
}
