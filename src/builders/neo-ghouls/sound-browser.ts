// The sound step in the browser: record the arcade's sound board with MAME (WebAssembly, workers: the player's ROMs), then encode each
// recording as soon as it arrives (workers): the effects for the Z80's sample memory, the music as CD tracks (handed over one by one).
import { zipSync } from 'fflate';
import { createPool, runPool, threads } from '../core/pool';
import type { BuildContext } from '../core/types';
import { recordJobs, type SoundPlan } from './sound';

const RECORD_SHARE = 0.8;                                 // of this step's progress bar: recording takes most of the time
// MAME's ghouls set also lists the boards' PAL chips; their contents do not matter for the sound, and many romsets lack them:
// blank stand-ins under their MAME names (MAME warns about the checksum and runs)
const PLDS = ['buf1', 'ioa1', 'prg1', 'rom1', 'sou1', 'dm620.2a', 'lwio.8i'];

export interface SoundOut {
  /** effect command (hex) -> its ADPCM-A bytes */
  effects: Map<string, Uint8Array>;
  /** track 27 (the credit jingle) as 44.1 kHz stereo samples */
  track27: Int16Array;
}

/** roms: the matched ROM files (recipe names -> bytes); onTrack: takes each CD track (file name, WAV file) */
export async function makeSound(plan: SoundPlan, roms: Map<string, Uint8Array>, ctx: BuildContext, from: number, to: number,
  onTrack: (name: string, wav: Uint8Array) => Promise<void>): Promise<SoundOut> {
  const base = new URL(import.meta.env.BASE_URL + 'mame/', location.href).href;
  const zip = zipSync({ ...Object.fromEntries(roms), ...Object.fromEntries(PLDS.map((n) => [n, new Uint8Array(0x117)])) }, { level: 0 });
  const lua = await fetch(base + 'gng_sndcap.lua').then((r) => {
    if (!r.ok) throw new Error(`could not load the recording script: ${r.status}`);
    return r.text();
  });
  const bar = (f: number, msg: string) => ctx.progress(from + (to - from) * f, msg);
  const jobs = recordJobs(plan);
  const total = jobs.reduce((s, j) => s + j.seconds, 0);
  let recorded = 0, made = 0, tracks = 0;
  const show = (msg: string) => bar(RECORD_SHARE * (recorded / total) + (1 - RECORD_SHARE) * (made / jobs.length), msg);
  const n = threads(4);
  ctx.log(`Recording the arcade's sound in MAME: ${jobs.length} recordings (${Math.round(total)} s of arcade time), ${n} at a time…`);
  bar(0, 'Starting the arcade board in MAME…');

  const encoder = createPool<object, { data?: Uint8Array; wav?: Uint8Array; st?: Int16Array }>({
    workers: threads(4),
    spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
  });
  const effects = new Map<string, Uint8Array>();
  let track27: Int16Array | undefined;
  const fx = new Map(plan.effects.map((e) => [`fx${e.cmd}`, e]));
  const mu = new Map(plan.music.map((m) => [`mu${m.track}`, m]));
  const pending: Promise<void>[] = [];
  try {
    await runPool<object, { pcm: Int16Array; log: string[] }>({
      jobs: jobs.map((j) => ({ set: 'ghouls', zip, lua, env: { SND_SEQ: j.seq, SND_END: String(j.end) }, channel: 0 })),
      workers: n,
      spawn: () => {
        const w = new Worker(base + 'record-worker.js');
        w.postMessage({ init: { js: base + 'cps1rec.js', wasm: base + 'cps1rec.wasm' } });
        return w;
      },
      onResult: (i, r, done) => {
        const j = jobs[i];
        recorded += j.seconds;
        const e = fx.get(j.id), m = mu.get(j.id);
        const job = encoder.run({ plan, effect: e, music: m, pcm: r.pcm }, [r.pcm.buffer]).then(async (out) => {
          if (e) effects.set(e.cmd, out.data!);
          if (m) {
            if (out.st) track27 = out.st;
            await onTrack(`track${m.track}.wav`, out.wav!);
            tracks++;
          }
          made++;
          show(m ? `Making the CD music… ${tracks} of ${plan.music.length} tracks` : 'Encoding the sound effects…');
        });
        job.catch(() => {});                              // reported by the Promise.all below
        pending.push(job);
        show(`Recording the arcade's sound in MAME… ${done} of ${jobs.length}`);
      },
    });
    await Promise.all(pending);
  } finally {
    encoder.close();
  }
  const missing = plan.effects.filter((e) => !effects.has(e.cmd)).map((e) => e.cmd);
  if (missing.length) throw new Error(`no recording of the effect(s) ${missing.join(', ')}`);
  if (!track27) throw new Error('no recording of the credit jingle (track 27)');
  bar(1, 'Sound done');
  return { effects, track27 };
}
