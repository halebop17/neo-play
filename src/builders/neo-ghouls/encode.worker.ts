// Sound work off the page's thread:
//   {id, plan, effect, pcm}  -> {id, data}            (one effect's ADPCM-A bytes)
//   {id, plan, music, pcm}   -> {id, wav, st?}        (a CD track as a WAV file; for track 27 also its samples, for the credit jingle)
import { wavFile } from '../core/neocd';
import { encodeEffect, musicTrack, withSilence, type EffectPlan, type MusicPlan, type SoundPlan } from './sound';

type Job = { id: number; plan: SoundPlan; effect?: EffectPlan; music?: MusicPlan; pcm: Int16Array };

onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    if (data.music) {
      const st = musicTrack(data.plan, data.music, data.pcm);
      const wav = wavFile(withSilence(st));
      const keep = data.music.track === 27 ? st : undefined;
      postMessage({ id: data.id, wav, st: keep }, { transfer: [wav.buffer, ...(keep ? [keep.buffer] : [])] });
    } else {
      const d = encodeEffect(data.plan, data.effect!, data.pcm);
      postMessage({ id: data.id, data: d }, { transfer: [d.buffer] });
    }
  } catch (e) {
    postMessage({ id: data.id, error: String((e as Error)?.message ?? e) });
  }
};
