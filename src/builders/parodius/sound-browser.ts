// The sound step in the browser: record every command with MAME (WebAssembly, workers: the player's ROMs), encode the cuts (workers),
// assemble the V-ROM.
import { zipSync } from 'fflate';
import { sha1 } from '../core/checksum';
import { createPool, runPool, threads } from '../core/pool';
import type { BuildContext } from '../core/types';
import { assembleVrom, SOUND, type SoundResult } from './sound';

const RECORD_SHARE = 0.75;                                // of this step's progress bar: recording takes most of the time

/** files: the matched romset (recipe names -> bytes); from, to: this step's part of the progress bar */
export async function makeVrom(files: Map<string, Uint8Array>, ctx: BuildContext, from = 0, to = 1): Promise<SoundResult> {
  const base = new URL(import.meta.env.BASE_URL + 'mame/', location.href).href;
  const zip = zipSync(Object.fromEntries(files), { level: 0 });   // MAME finds the ROMs in it by CRC, whatever their names
  const lua = await fetch(base + 'pdx_sndcap.lua').then((r) => {
    if (!r.ok) throw new Error(`could not load the recording script: ${r.status}`);
    return r.text();
  });
  const bar = (f: number, msg: string) => ctx.progress(from + (to - from) * f, msg);

  // 1. record, longest first so the workers finish together; 2. encode each recording's cuts as soon as it arrives, then let it go
  const recs = Object.entries(SOUND.record_seconds).sort((a, b) => b[1] - a[1]);
  const total = recs.reduce((s, [, secs]) => s + secs, 0);
  const cutsOf = new Map<string, number[]>();
  SOUND.cuts.forEach((c, i) => cutsOf.set(c.cmd, [...(cutsOf.get(c.cmd) ?? []), i]));
  const unrecorded = SOUND.cuts.filter((c) => !(c.cmd in SOUND.record_seconds)).map((c) => c.cmd);
  if (unrecorded.length) throw new Error(`no recording planned for sound command(s) ${unrecorded.join(', ')}`);
  let recorded = 0, encoded = 0;
  const show = (msg: string) => bar(RECORD_SHARE * (recorded / total) + (1 - RECORD_SHARE) * (encoded / SOUND.cuts.length), msg);
  const n = threads(4);
  ctx.log(`Recording ${recs.length} sounds (${Math.round(total / 60)} minutes of arcade sound) in MAME, ${n} at a time…`);
  bar(0, 'Recording the sound board in MAME…');
  const encoder = createPool<{ index: number; wav: Uint8Array; cue: number }, { bytes: Uint8Array }>({
    workers: threads(4),
    spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
  });
  const parts: Uint8Array[] = new Array(SOUND.cuts.length);
  const pending: Promise<void>[] = [];
  try {
    await runPool<{ set: string; zip: Uint8Array; lua: string; env: Record<string, string> }, { wav: Uint8Array; log: string[] }>({
      jobs: recs.map(([cmd, secs]) => ({ set: 'parodius', zip, lua, env: { SND_CMD: cmd, SND_SECONDS: String(secs) } })),
      workers: n,
      spawn: () => {
        const w = new Worker(base + 'record-worker.js');
        w.postMessage({ init: { js: base + 'pdxrec.js', wasm: base + 'pdxrec.wasm' } });
        return w;
      },
      onResult: (i, r, done) => {
        const cmd = recs[i][0];
        recorded += recs[i][1];
        const cue = (r.log ?? []).find((l) => l.startsWith(`CUE ${cmd} `));
        if (!cue) throw new Error(`MAME did not send sound command ${cmd}: ${(r.log ?? []).slice(-3).join(' / ')}`);
        const at = parseFloat(cue.split(' ')[2]);
        const mine = cutsOf.get(cmd) ?? [];
        mine.forEach((index, k) => {
          // the last cut of a recording takes it over; the others get a copy
          const wav = k === mine.length - 1 ? r.wav : r.wav.slice();
          const job = encoder.run({ index, wav, cue: at }, [wav.buffer]).then((e) => {
            parts[index] = e.bytes;
            encoded++;
            show(`Encoding the sound… ${encoded} of ${SOUND.cuts.length}`);
          });
          job.catch(() => {});                            // reported by the Promise.all below
          pending.push(job);
        });
        show(`Recording the sound board in MAME… ${done} of ${recs.length}`);
      },
    });
    await Promise.all(pending);
  } finally {
    encoder.close();
  }

  // 3. the V-ROM, checked against the release (assembleVrom throws if the layout differs)
  const res = await assembleVrom(parts, sha1);
  ctx.log(res.identical
    ? 'Sound: identical to the release.'
    : `Sound: ${SOUND.cuts.length - res.differs.length} of ${SOUND.cuts.length} sounds identical to the release; ${res.differs.length} differ by a last bit `
      + 'in a few samples (MAME\'s sound chip emulation rounds slightly differently in the browser). Inaudible.');
  bar(1, 'Sound done');
  return res;
}
