// The sound step in the browser: MAME (WebAssembly, workers) records the arcade's sound board one command at a time, other workers cut and
// encode each recording as it comes.
import { zipSync } from 'fflate';
import { createPool, runPool, threads } from '../core/pool';
import type { EffectPlan, MusicPlan, SoundPlan } from './sound';

export interface Made {
  /** the effects' ADPCM-A bytes by command */
  effects: Map<string, Uint8Array>;
  /** the cartridge's ADPCM-B samples by command (when cart) */
  music: Map<string, Uint8Array[]>;
}

/** what to record, the longest first; seconds: how long after the command (the plan's), plus the boot before it */
interface Job { env: Record<string, string>; seconds: number; effect?: EffectPlan; music?: MusicPlan }
function jobs(s: SoundPlan): Job[] {
  const job = (p: { cmd: string; seconds: number }) => ({ env: { SND_CMD: p.cmd, SND_SECONDS: String(p.seconds) }, seconds: p.seconds + 7.5 });
  return [...s.music.map((music): Job => ({ ...job(music), music })), ...s.effects.map((effect): Job => ({ ...job(effect), effect }))]
    .sort((a, b) => b.seconds - a.seconds);
}

/** onTrack takes each CD track (file name, WAV file) when cd; show: how much is done (0..1) */
export async function makeSound(plan: SoundPlan, at: { cmd_frame: number; fps: number }, roms: Map<string, Uint8Array>, want: { cart: boolean; cd: boolean },
  show: (f: number) => void, onTrack: (name: string, wav: Uint8Array) => Promise<void>): Promise<Made> {
  const base = new URL(import.meta.env.BASE_URL + 'mame/', location.href).href;
  const lua = await fetch(base + 'lk_sndcap.lua').then((r) => {
    if (!r.ok) throw new Error(`could not load the recording script: ${r.status}`);
    return r.text();
  });
  const zip = zipSync(Object.fromEntries(roms), { level: 0 });
  const list = jobs(plan), total = list.reduce((n, j) => n + j.seconds, 0);
  const made: Made = { effects: new Map(), music: new Map() }, pending: Promise<void>[] = [];
  let done = 0;
  const encoder = createPool<object, { data?: Uint8Array; samples?: Uint8Array[]; tracks?: [string, Uint8Array][] }>({
    workers: 2, spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
  });
  try {
    await runPool<object, { pcm: Int16Array }>({
      jobs: list.map((j) => ({ set: 'ladykill', zip, lua, env: j.env, channel: 0 })),
      workers: threads(4),
      spawn: () => {
        const w = new Worker(base + 'record-worker.js');
        w.postMessage({ init: { js: base + 'lkrec.js', wasm: base + 'lkrec.wasm' } });
        return w;
      },
      onResult: (i, { pcm }) => {
        const { effect, music, seconds } = list[i];
        const p = encoder.run({ plan, at, effect, music, pcm, ...want }, [pcm.buffer]).then(async (r) => {
          if (effect) made.effects.set(effect.cmd, r.data!);
          else {
            if (want.cart) made.music.set(music!.cmd, r.samples!);
            for (const [name, wav] of r.tracks ?? []) await onTrack(name, wav);
          }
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
  return made;
}
