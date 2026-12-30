import { readFileSync } from 'node:fs';
// Node test of the Lady Killer builder's sound step, against the release's files (neo-lady-killer recomp/work):
//   * the effects from the release's own recordings (work/snd/cmd*.npy, saved as raw float32 <fx dir>/<cmd>.f32 by tools/lady-killer/README.md's
//     one-liner): LKPCM.PCM must come out byte for byte as work/sfx/sfx.pcm
//   * the music from recordings made like the browser's (tools/mame-wasm/record-test.mjs with public/mame/lk_sndcap.lua, <mu dir>/rec-<cmd>.wav):
//     each CD track and each cartridge sample compared with the release's by similarity (the release's recordings are older runs: 01 and 10
//     start 68 ms apart, so allow for a lag), and the cartridge's V-ROM laid out exactly as the release's
//   npx esbuild tools/lady-killer/sound-test.ts --bundle --platform=node --format=esm --outfile=<dir>/sound-test.mjs
//   node sound-test.mjs <fx dir> <mu dir> <public/data/lady-killer> <neo-lady-killer/recomp/work>
import { cartSamples, cdTracks, effectsPcm, encodeEffect, fromCommand, fromOnset, makeV1, trackName } from '../../src/builders/lady-killer/sound';
const [fxDir, muDir, dir, work] = process.argv.slice(2), json = `${dir}/lk.json`;
const info = JSON.parse(readFileSync(json, 'utf8')), s = info.sound;
{
  const fx = new Map<string, Uint8Array>();
  for (const e of s.effects) {
    const b = readFileSync(`${fxDir}/${e.cmd}.f32`);
    fx.set(e.cmd, encodeEffect(s, e, Float64Array.from(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)))));
  }
  const pcm = effectsPcm(s, fx), ref = new Uint8Array(readFileSync(`${work}/sfx/sfx.pcm`));
  const same = pcm.length === ref.length && pcm.every((v, i) => v === ref[i]);
  console.log(`LKPCM.PCM from the release's recordings: ${same ? 'IDENTICAL' : 'DIFFERENT'}`);
  if (!same) process.exitCode = 1;
}
function wav(p: string) {
  const b = readFileSync(p), dv = new DataView(b.buffer, b.byteOffset, b.length);
  let o = 12, ch = 1, data: Int16Array | undefined;
  while (o < b.length) {
    const id = b.toString('latin1', o, o + 4), n = dv.getUint32(o + 4, true);
    if (id === 'fmt ') ch = dv.getUint16(o + 10, true);
    if (id === 'data') data = new Int16Array(b.buffer.slice(b.byteOffset + o + 8, b.byteOffset + o + 8 + n));
    o += 8 + n + (n & 1);
  }
  return { ch, data: data! };
}
function decB(d: Uint8Array): Float64Array {
  const SC = [57, 57, 57, 57, 77, 102, 128, 153], out = new Float64Array(d.length * 2);
  let prev = 0, step = 127;
  for (let i = 0; i < out.length; i++) {
    const nib = i & 1 ? d[i >> 1] & 15 : d[i >> 1] >> 4, mag = nib & 7;
    let q = ((2 * mag + 1) * step) >> 3; if (nib & 8) q = -q;
    prev = Math.max(-32768, Math.min(prev + q, 32767)); step = Math.max(127, Math.min((step * SC[mag]) >> 6, 24576));
    out[i] = prev;
  }
  return out;
}
const sim = (a: ArrayLike<number>, b: ArrayLike<number>, maxLag = 3600) => {
  // over the first 20 s (enough to see a lag), every 7th sample
  const n = Math.min(a.length, b.length, 20 * 44100) - maxLag; let best = -1, lag = 0;
  for (let l = -maxLag; l <= maxLag; l += 1) {
    let ab = 0, aa = 0, bb = 0;
    for (let i = maxLag; i < n; i += 7) { const x = a[i], y = b[i + l]; ab += x * y; aa += x * x; bb += y * y; }
    const c = ab / Math.sqrt(aa * bb + 1e-9); if (c > best) { best = c; lag = l; }
  }
  return [best, lag];
};
const music = new Map<string, Uint8Array[]>();
let worst = 1;
for (const m of s.music) {
  const w = wav(`${muDir}/rec-${m.cmd}.wav`);
  const mono = w.ch === 1 ? w.data : Int16Array.from({ length: w.data.length / w.ch }, (_, i) => w.data[i * w.ch]);
  const x = fromOnset(fromCommand(mono, info.cmd_frame, info.fps));
  music.set(m.cmd, cartSamples(s, m, x));
  for (const [n, st] of cdTracks(m, x)) {
    const ref = wav(`${work}/neocd/${trackName(n)}`).data;
    const L = Int16Array.from({ length: st.length / 2 }, (_, i) => st[2 * i]), R = Int16Array.from({ length: ref.length / 2 }, (_, i) => ref[2 * i]);
    const [c, lag] = sim(L, R);
    worst = Math.min(worst, c);
    console.log(`${m.cmd} ${trackName(n)} frames ${L.length} vs ${R.length}  similarity ${c.toFixed(4)} lag ${lag}`);
  }
}
const sfx = new Uint8Array(readFileSync(`${work}/sfx/sfx.pcm`)), intro = new Uint8Array(readFileSync(`${dir}/intro.pcm`));
const v = makeV1(s, sfx, music, intro, info.cart);
const ref = new Uint8Array(readFileSync(`${work}/cart/roms/lkneo/lk-v1.v1`));
let sameA = true; for (let i = 0; i < info.cart.vrom_b_at; i++) if (v[i] !== ref[i]) { sameA = false; break; }
let sameI = true; for (let i = info.cart.intro_at; i < v.length; i++) if (v[i] !== ref[i]) { sameI = false; break; }
console.log(`V1 ${v.length} bytes; effects region same: ${sameA}; intro + tail same: ${sameI}`);
// the ADPCM-B samples, decoded, against the release's, one by one
let o = info.cart.vrom_b_at;
for (const m of [...s.music].sort((a: any, b: any) => (a.cmd < b.cmd ? -1 : 1))) for (const d of music.get(m.cmd)!) {
  const [c, lag] = sim(decB(d), decB(ref.subarray(o, o + d.length)));
  worst = Math.min(worst, c);
  console.log(`cart ${m.cmd} sample at ${o.toString(16)} (${d.length} bytes) similarity ${c.toFixed(4)} lag ${lag}`);
  o += d.length;
}
console.log(`worst similarity ${worst.toFixed(4)}`);
if (worst < 0.9) process.exitCode = 1;
