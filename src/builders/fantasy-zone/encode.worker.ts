// Sound work off the page's thread: {id, index, wav} -> {id, bytes}: one cut resampled and ADPCM-encoded (the cartridge's V-ROM);
// {id, track, wav} -> {id, bytes}: one Neo Geo CD music track as a WAV file (cd-tracks.ts)
import { trackWav } from './cd-tracks';
import { encodeCut, readWav } from './sound';

onmessage = ({ data }: MessageEvent<{ id: number; index?: number; track?: number; wav: Uint8Array }>) => {
  try {
    const x = readWav(data.wav);
    const bytes = data.track !== undefined ? trackWav(data.track, x) : encodeCut(data.index!, x);
    postMessage({ id: data.id, bytes }, { transfer: [bytes.buffer] });
  } catch (e) {
    postMessage({ id: data.id, error: String((e as Error)?.message ?? e) });
  }
};
