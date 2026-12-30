// Shadow Dancer's sound for the Neo Geo CD, made from MAME recordings of the player's ROMs (public/mame/sdn_sndcap.lua: one command each). The
// plan (sdn.json "sound") comes from tools/shadow-dancer/export.py; the arithmetic is the Ghouls'n Ghosts builder's.
import { endTrack, type EffectPlan, type MusicPlan, type SoundPlan } from '../neo-ghouls/sound';
import { wavFile } from '../core/neocd';

type Timed = { /** how long to record after the command */ seconds: number };
export type SdnSound = SoundPlan & { effects: (EffectPlan & Timed)[]; music: (MusicPlan & Timed)[] };

export const trackName = (track: number) => `track${String(track).padStart(2, '0')}.wav`;
export const lastTrack = () => wavFile(endTrack());

export interface RecordJob { env: Record<string, string>; seconds: number; effect?: EffectPlan; music?: MusicPlan }

/** what to record, the longest first */
export function recordJobs(s: SdnSound): RecordJob[] {
  const job = (p: { cmd: string } & Timed) => ({ env: { SND_CMD: p.cmd, SND_SECONDS: String(p.seconds) }, seconds: p.seconds + 7.5 });
  return [...s.music.map((music) => ({ ...job(music), music })), ...s.effects.map((effect) => ({ ...job(effect), effect }))]
    .sort((a, b) => b.seconds - a.seconds);
}

/** the effects in command order -> SDPCM.PCM; checks that each one lands where the driver's table (z80.bin at 0x300) says */
export function makePcm(parts: Map<string, Uint8Array>, z80: Uint8Array): Uint8Array {
  const cmds = [...parts.keys()].sort(), pcm = new Uint8Array(cmds.reduce((n, c) => n + parts.get(c)!.length, 0));
  let at = 0;
  for (const c of cmds) {
    const d = parts.get(c)!, e = 0x300 + 8 * (parseInt(c, 16) - 0x80);
    if ((z80[e + 1] | (z80[e + 2] << 8)) !== at >> 8 || (z80[e + 3] | (z80[e + 4] << 8)) !== ((at + d.length) >> 8) - 1) throw new Error(`effect ${c} does not fit the driver's table`);
    pcm.set(d, at);
    at += d.length;
  }
  return pcm;
}
