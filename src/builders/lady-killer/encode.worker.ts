// Sound work off the page's thread. {id, plan, at, effect, pcm} -> {id, data}: an effect's ADPCM-A bytes.
// {id, plan, at, music, pcm, cart, cd} -> {id, samples?, tracks?}: the cartridge's ADPCM-B samples of one piece and its CD tracks (WAV files).
import { wavFile } from '../core/neocd';
import { cartSamples, cdTracks, encodeEffect, fromCommand, fromOnset, trackName, type EffectPlan, type MusicPlan, type SoundPlan } from './sound';

interface Job { id: number; plan: SoundPlan; at: { cmd_frame: number; fps: number }; effect?: EffectPlan; music?: MusicPlan; pcm: Int16Array; cart?: boolean; cd?: boolean }

onmessage = ({ data: j }: MessageEvent<Job>) => {
  try {
    const x = fromCommand(j.pcm, j.at.cmd_frame, j.at.fps);
    if (j.effect) {
      const data = encodeEffect(j.plan, j.effect, x);
      postMessage({ id: j.id, data }, { transfer: [data.buffer] });
      return;
    }
    const m = fromOnset(x);
    const samples = j.cart ? cartSamples(j.plan, j.music!, m) : [];
    const tracks = j.cd ? cdTracks(j.music!, m).map(([n, st]) => [trackName(n), wavFile(st)] as [string, Uint8Array]) : [];
    postMessage({ id: j.id, samples, tracks }, { transfer: [...samples.map((s) => s.buffer), ...tracks.map(([, w]) => w.buffer)] });
  } catch (e) {
    postMessage({ id: j.id, error: String((e as Error)?.message ?? e) });
  }
};
