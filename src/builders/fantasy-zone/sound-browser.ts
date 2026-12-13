// The sound step in the browser: record every command with MAME (WebAssembly, workers), encode the cuts (workers), assemble the V-ROM;
// for the Neo Geo CD, also make the music tracks from the same recordings (workers) and hand each one over as soon as it is ready.
import { zipSync } from 'fflate';
import { sha1 } from '../core/checksum';
import { createPool, runPool, threads } from '../core/pool';
import type { BuildContext } from '../core/types';
import { tracksOf, TRACKS } from './cd-tracks';
import { assembleVrom, SOUND, type SoundResult } from './sound';

const RECORD_SHARE = 0.7;                                 // of this step's progress bar: recording takes most of the time

/** files: the matched romset (recipe names -> bytes); from, to: this step's part of the progress bar;
 *  onTrack: make the Neo Geo CD music tracks too, and take each one (track number, WAV file) */
export async function makeVrom(files: Map<string, Uint8Array>, ctx: BuildContext, from = 0, to = 1,
  onTrack?: (n: number, wav: Uint8Array) => Promise<void>): Promise<SoundResult> {
  const base = new URL(import.meta.env.BASE_URL + 'mame/', location.href).href;
  const zip = zipSync(Object.fromEntries(files), { level: 0 });   // MAME finds the ROMs in it by CRC, whatever their names
  const lua = await fetch(base + 'fz_sndcap.lua').then((r) => {
    if (!r.ok) throw new Error(`could not load the recording script: ${r.status}`);
    return r.text();
  });
  const bar = (f: number, msg: string) => ctx.progress(from + (to - from) * f, msg);

  // 1. record, longest first so the workers finish together; 2. encode each recording's cuts as soon as it arrives, then let it go
  //    (all the recordings at once would be 150 MB)
  const recs = Object.entries(SOUND.record_seconds).sort((a, b) => b[1] - a[1]);
  const total = recs.reduce((s, [, secs]) => s + secs, 0);
  const cutsOf = new Map<string, number[]>();
  SOUND.cuts.forEach((c, i) => cutsOf.set(c.cmd, [...(cutsOf.get(c.cmd) ?? []), i]));
  const unrecorded = SOUND.cuts.filter((c) => !(c.cmd in SOUND.record_seconds)).map((c) => c.cmd);
  if (unrecorded.length) throw new Error(`no recording planned for sound command(s) ${unrecorded.join(', ')}`);
  let recorded = 0, encoded = 0, tracked = 0;
  const jobs = SOUND.cuts.length + (onTrack ? TRACKS.length : 0);
  const show = (msg: string) => bar(RECORD_SHARE * (recorded / total) + (1 - RECORD_SHARE) * ((encoded + tracked) / jobs), msg);
  const n = threads(4);
  ctx.log(`Recording ${recs.length} sounds (${total} s of audio) in MAME, ${n} at a time…`);
  bar(0, 'Recording the sound board in MAME…');
  const encoder = createPool<{ index?: number; track?: number; wav: Uint8Array }, { bytes: Uint8Array }>({
    workers: threads(4),
    spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
  });
  const parts: Uint8Array[] = new Array(SOUND.cuts.length);
  const pending: Promise<void>[] = [];
  try {
    await runPool<{ set: string; zip: Uint8Array; lua: string; env: Record<string, string> }, { wav: Uint8Array }>({
      jobs: recs.map(([cmd, secs]) => ({ set: 'fantzone', zip, lua, env: { SND_CMD: cmd, SND_SECONDS: String(secs) } })),
      workers: n,
      spawn: () => {
        const w = new Worker(base + 'record-worker.js');
        w.postMessage({ init: { js: base + 'fzrec.js', wasm: base + 'fzrec.wasm' } });
        return w;
      },
      onResult: (i, r, done) => {
        recorded += recs[i][1];
        for (const index of cutsOf.get(recs[i][0]) ?? []) {
          const job = encoder.run({ index, wav: r.wav }).then((e) => {
            parts[index] = e.bytes;
            encoded++;
            show(`Encoding the sound… ${encoded} of ${SOUND.cuts.length}`);
          });
          job.catch(() => {});                            // reported by the Promise.all below
          pending.push(job);
        }
        for (const t of onTrack ? tracksOf(recs[i][0]) : []) {
          const job = encoder.run({ track: t.n, wav: r.wav }).then(async (e) => {
            await onTrack!(t.n, e.bytes);
            tracked++;
            show(`Making the CD music… ${tracked} of ${TRACKS.length} tracks`);
          });
          job.catch(() => {});
          pending.push(job);
        }
        show(`Recording the sound board in MAME… ${done} of ${recs.length}`);
      },
    });
    await Promise.all(pending);
  } finally {
    encoder.close();
  }

  // 3. the V-ROM, checked against the release
  const res = await assembleVrom(parts, sha1);
  if (res.layoutErrors.length) throw new Error(`The sound layout does not match the release: ${res.layoutErrors.join('; ')}`);
  ctx.log(res.identical
    ? 'Sound: identical to the release.'
    : `Sound: ${res.differs.length} of ${SOUND.cuts.length} sounds differ slightly from the release (a last-bit rounding difference in MAME's sound chip emulation between WebAssembly and a native build). Still playable.`);
  bar(1, 'Sound done');
  return res;
}
