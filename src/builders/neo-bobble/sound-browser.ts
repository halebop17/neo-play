// The sound step in the browser: record the X68000 game with MAME (WebAssembly, workers: the player's disk image and BIOS), then cut and
// encode each recording as soon as it arrives (workers): the effects for the Z80, the music as CD tracks (handed over one by one).
import { zipSync } from 'fflate';
import { createPool, runPool, threads } from '../core/pool';
import type { BuildContext } from '../core/types';
import { makeEffects, recordJobs, type Effects, type SoundPlan } from './sound';

const RECORD_SHARE = 0.85;                                // of this step's progress bar: recording takes most of the time

/** dim: the disk image; bios: the X68000 files (recipe names -> bytes); onTrack: takes each CD track (number, WAV file) */
export async function makeSound(plan: SoundPlan, dim: Uint8Array, bios: Map<string, Uint8Array>, ctx: BuildContext, from: number, to: number,
  onTrack: (n: number, wav: Uint8Array) => Promise<void>): Promise<Effects> {
  const base = new URL(import.meta.env.BASE_URL + 'mame/', location.href).href;
  const zip = zipSync(Object.fromEntries(bios), { level: 0 });   // MAME finds the ROMs in it by CRC, whatever their names
  const lua = await fetch(base + 'bb_sndcap.lua').then((r) => {
    if (!r.ok) throw new Error(`could not load the recording script: ${r.status}`);
    return r.text();
  });
  const bar = (f: number, msg: string) => ctx.progress(from + (to - from) * f, msg);
  const jobs = recordJobs(plan);
  const total = jobs.reduce((s, j) => s + j.seconds, 0);
  const nTracks = Object.values(plan.music).reduce((n, m) => n + (m.a ? 1 : 0) + (m.b ? 1 : 0), 0);
  let recorded = 0, made = 0;
  const show = (msg: string) => bar(RECORD_SHARE * (recorded / total) + (1 - RECORD_SHARE) * (made / (jobs.length)), msg);
  const n = threads(4);
  ctx.log(`Recording the X68000's sound in MAME: ${jobs.length} recordings (${Math.round(total)} s of X68000 time), ${n} at a time…`);
  bar(0, 'Starting the X68000 in MAME…');

  const encoder = createPool<object, { encoded?: [string, { data: Uint8Array; lvl: number } | null][]; tracks?: [number, Uint8Array][] }>({
    workers: threads(4),
    spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
  });
  const encoded = new Map<string, { data: Uint8Array; lvl: number } | null>();
  const pending: Promise<void>[] = [];
  let tracks = 0;
  try {
    await runPool<object, { pcm: Int16Array; log: string[] }>({
      jobs: jobs.map((j) => ({
        set: 'x68000', zip, lua, env: { X68K_PLAN: j.plan, X68K_END: String(j.end) },
        files: { '/disk.dim': dim }, args: ['-bios', 'ipl11', '-flop1', '/disk.dim'], channel: 0,
      })),
      workers: n,
      spawn: () => {
        const w = new Worker(base + 'record-worker.js');
        w.postMessage({ init: { js: base + 'x68rec.js', wasm: base + 'x68rec.wasm' } });
        return w;
      },
      onResult: (i, r, done) => {
        const j = jobs[i];
        recorded += j.seconds;
        const music = j.id.startsWith('effects') ? undefined : j.id;
        const effects = music ? undefined : j.plan.split(',').map((p) => p.split(':')[1]).filter((c) => c !== '00');
        const job = encoder.run({ plan, music, effects, pcm: r.pcm, log: r.log }, [r.pcm.buffer]).then(async (e) => {
          for (const [c, x] of e.encoded ?? []) encoded.set(c, x);
          for (const [t, wav] of e.tracks ?? []) {
            await onTrack(t, wav);
            tracks++;
          }
          made++;
          show(music ? `Making the CD music… ${tracks} of ${nTracks} tracks` : 'Encoding the sound effects…');
        });
        job.catch(() => {});                              // reported by the Promise.all below
        pending.push(job);
        show(`Recording the X68000's sound in MAME… ${done} of ${jobs.length}`);
      },
    });
    await Promise.all(pending);
  } finally {
    encoder.close();
  }
  const missing = Object.keys(plan.effects).filter((c) => !encoded.has(c));
  if (missing.length) throw new Error(`no recording of the effect(s) ${missing.join(', ')}`);
  bar(1, 'Sound done');
  return makeEffects(encoded);
}
