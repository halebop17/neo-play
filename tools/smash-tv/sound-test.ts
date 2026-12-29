// The CD tracks under Node: the release's own recordings through sound.ts, compared with the release's tracks (ffmpeg's resampler).
//   npx esbuild tools/smash-tv/sound-test.ts --bundle --platform=node --format=esm --outfile=<dir>/s.mjs
//   node <dir>/s.mjs <smash-tv>/recomp/build/snd
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { musicTrack } from '../../src/builders/smash-tv/sound';

const dir = process.argv[2];
for (const [track, wav, log, cmd] of [['02', 'tunes', 'tunes', '01'], ['04', 'gs03', 'gs03', '03']]) {
  const text = readFileSync(`${dir}/rec/${log}.log`, 'latin1');
  const t = parseFloat((wav === 'tunes' ? new RegExp(`SND code=${cmd} t=([\\d.]+)`) : new RegExp(`t=([\\d.]+) cmd=${cmd}`)).exec(text)![1]);
  const at = Math.floor((t - 1) * 48000), buf = Buffer.alloc(2 * 48000 * 362), f = openSync(`${dir}/rec/${wav}.wav`, 'r');
  readSync(f, buf, 0, buf.length, 44 + 2 * at); closeSync(f);
  const t0 = performance.now(), ours = musicTrack(new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2), t - at / 48000);
  const ref = readFileSync(`${dir}/out/track_${track}.wav`), at0 = ref.indexOf('data') + 8, b = new Int16Array(ref.buffer.slice(ref.byteOffset + at0, ref.byteOffset + ref.length));
  let max = 0, sum = 0;
  for (let i = 0; i < Math.min(b.length, ours.length); i++) { const d = Math.abs(b[i] - ours[i]); if (d > max) max = d; sum += d; }
  console.log(`track ${track}: ${ours.length / 2} samples (release ${b.length / 2}), largest difference ${max}, average ${(sum / b.length).toFixed(3)}; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
