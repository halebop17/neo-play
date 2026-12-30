// Sound work off the page's thread: {id, plan, effect, pcm} -> {id, data} (an effect's ADPCM-A bytes); {id, plan, music, pcm} -> {id, data} (a CD track's WAV)
import { wavFile } from '../core/neocd';
import { encodeEffect, musicTrack, withSilence, type EffectPlan, type MusicPlan, type SoundPlan } from '../neo-ghouls/sound';

onmessage = ({ data: j }: MessageEvent<{ id: number; plan: SoundPlan; effect?: EffectPlan; music?: MusicPlan; pcm: Int16Array }>) => {
  try {
    const data = j.music ? wavFile(withSilence(musicTrack(j.plan, j.music, j.pcm))) : encodeEffect(j.plan, j.effect!, j.pcm);
    postMessage({ id: j.id, data }, { transfer: [data.buffer] });
  } catch (e) {
    postMessage({ id: j.id, error: String((e as Error)?.message ?? e) });
  }
};
