// Sound work off the page's thread:
//   {id, plan, effects: [cues], pcm, log}  -> {id, encoded: [[cue, {data, lvl} | null], ...]}   (effects cut from one recording)
//   {id, plan, music: cue, pcm, log}       -> {id, tracks: [[n, wav bytes], ...]}             (that cue's CD tracks)
import { wavFile } from '../core/neocd';
import { cdAudio, encodeEffect, musicParts, type SoundPlan } from './sound';

type Job = { id: number; plan: SoundPlan; effects?: string[]; music?: string; pcm: Int16Array; log: string[] };

onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    const rec = { pcm: data.pcm, log: data.log };
    if (data.music) {
      const tracks = musicParts(data.plan, data.music, rec.pcm, rec.log).map((p) => [p.track, wavFile(cdAudio(p.samples))] as const);
      postMessage({ id: data.id, tracks }, { transfer: tracks.map(([, w]) => w.buffer) });
    } else {
      const encoded = data.effects!.map((c) => [c, encodeEffect(data.plan, c, rec)] as const);
      postMessage({ id: data.id, encoded });
    }
  } catch (e) {
    postMessage({ id: data.id, error: String((e as Error)?.message ?? e) });
  }
};
