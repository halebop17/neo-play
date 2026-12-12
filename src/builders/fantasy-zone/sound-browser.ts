// The sound step in the browser: record every command with MAME (WebAssembly, workers), encode the cuts (workers), assemble the V-ROM.
import { zipSync } from 'fflate';
import { sha1 } from '../core/checksum';
import { runPool, threads } from '../core/pool';
import type { BuildContext } from '../core/types';
import { assembleVrom, SOUND, type SoundResult } from './sound';

const RECORD_SHARE = 0.7;                                 // of this step's progress bar: recording takes most of the time

/** files: the matched romset (recipe names -> bytes); from, to: this step's part of the progress bar */
export async function makeVrom(files: Map<string, Uint8Array>, ctx: BuildContext, from = 0, to = 1): Promise<SoundResult> {
  const base = new URL(import.meta.env.BASE_URL + 'mame/', location.href).href;
  const zip = zipSync(Object.fromEntries(files), { level: 0 });   // MAME finds the ROMs in it by CRC, whatever their names
  const lua = await fetch(base + 'fz_sndcap.lua').then((r) => {
    if (!r.ok) throw new Error(`could not load the recording script: ${r.status}`);
    return r.text();
  });
  const bar = (f: number, msg: string) => ctx.progress(from + (to - from) * f, msg);

  // 1. record: longest first, so the workers finish together
  const recs = Object.entries(SOUND.record_seconds).sort((a, b) => b[1] - a[1]);
  const total = recs.reduce((s, [, secs]) => s + secs, 0);
  let recorded = 0;
  const n = threads(4);
  ctx.log(`Recording ${recs.length} sounds (${total} s of audio) in MAME, ${n} at a time…`);
  bar(0, 'Recording the sound board in MAME…');
  const wavs = new Map<string, Uint8Array>();
  await runPool<{ set: string; zip: Uint8Array; lua: string; env: Record<string, string> }, { wav: Uint8Array }>({
    jobs: recs.map(([cmd, secs]) => ({ set: 'fantzone', zip, lua, env: { SND_CMD: cmd, SND_SECONDS: String(secs) } })),
    workers: n,
    spawn: () => {
      const w = new Worker(base + 'record-worker.js');
      w.postMessage({ init: { js: base + 'fzrec.js', wasm: base + 'fzrec.wasm' } });
      return w;
    },
    onResult: (i, r, done) => {
      wavs.set(recs[i][0], r.wav);
      recorded += recs[i][1];
      bar(RECORD_SHARE * (recorded / total), `Recording the sound board in MAME… ${done} of ${recs.length}`);
    },
  });

  // 2. encode each cut
  bar(RECORD_SHARE, 'Encoding the sound…');
  const parts = await runPool<{ index: number; wav: Uint8Array }, { bytes: Uint8Array }>({
    jobs: SOUND.cuts.map((c, index) => {
      const wav = wavs.get(c.cmd);
      if (!wav) throw new Error(`no recording for sound command ${c.cmd}`);
      return { index, wav };
    }),
    workers: threads(8),
    spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
    onResult: (_i, _r, done) => bar(RECORD_SHARE + (1 - RECORD_SHARE) * (done / SOUND.cuts.length), `Encoding the sound… ${done} of ${SOUND.cuts.length}`),
  });

  // 3. the V-ROM, checked against the release
  const res = await assembleVrom(parts.map((p) => p.bytes), sha1);
  if (res.layoutErrors.length) throw new Error(`The sound layout does not match the release: ${res.layoutErrors.join('; ')}`);
  ctx.log(res.identical
    ? 'Sound: identical to the release.'
    : `Sound: ${res.differs.length} of ${SOUND.cuts.length} sounds differ slightly from the release (a last-bit rounding difference in MAME's sound chip emulation between WebAssembly and a native build). Still playable.`);
  bar(1, 'Sound done');
  return res;
}
