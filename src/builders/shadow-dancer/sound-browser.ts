// The sound step in the browser: MAME (WebAssembly, workers) records the arcade's sound board, other workers encode each recording as it comes.
import { zipSync } from 'fflate';
import { createPool, runPool, threads } from '../core/pool';
import { recordJobs, trackName, type SdnSound } from './sound';

/** -> the effects' ADPCM-A bytes by command; onTrack takes each CD track (file name, WAV file); show: how much is done (0..1) */
export async function makeSound(plan: SdnSound, roms: Map<string, Uint8Array>, show: (f: number) => void,
  onTrack: (name: string, wav: Uint8Array) => Promise<void>): Promise<Map<string, Uint8Array>> {
  const base = new URL(import.meta.env.BASE_URL + 'mame/', location.href).href;
  const lua = await fetch(base + 'sdn_sndcap.lua').then((r) => {
    if (!r.ok) throw new Error(`could not load the recording script: ${r.status}`);
    return r.text();
  });
  const zip = zipSync(Object.fromEntries(roms), { level: 0 });
  const jobs = recordJobs(plan), total = jobs.reduce((s, j) => s + j.seconds, 0);
  const effects = new Map<string, Uint8Array>(), pending: Promise<void>[] = [];
  let done = 0;
  const encoder = createPool<object, { data: Uint8Array }>({
    workers: 2, spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
  });
  try {
    await runPool<object, { pcm: Int16Array }>({
      jobs: jobs.map((j) => ({ set: 'shdancer', zip, lua, env: j.env, channel: 0 })),
      workers: threads(4),
      spawn: () => {
        const w = new Worker(base + 'record-worker.js');
        w.postMessage({ init: { js: base + 's18rec.js', wasm: base + 's18rec.wasm' } });
        return w;
      },
      onResult: (i, { pcm }) => {
        const { effect, music, seconds } = jobs[i];
        const p = encoder.run({ plan, effect, music, pcm }, [pcm.buffer]).then(async ({ data }) => {
          if (music) await onTrack(trackName(music.track), data);
          else effects.set(effect!.cmd, data);
          show((done += seconds) / total);
        });
        p.catch(() => {});                                  // reported by the Promise.all below
        pending.push(p);
      },
    });
    await Promise.all(pending);
  } finally {
    encoder.close();
  }
  return effects;
}
