// Sound work off the page's thread: {id, index, wav, cue} -> {id, bytes}: one cut resampled and ADPCM-encoded (the cartridge's V-ROM)
import { encodeCut, fromCue } from './sound';

onmessage = ({ data }: MessageEvent<{ id: number; index: number; wav: Uint8Array; cue: number }>) => {
  try {
    const bytes = encodeCut(data.index, fromCue(data.wav, data.cue));
    postMessage({ id: data.id, bytes }, { transfer: [bytes.buffer] });
  } catch (e) {
    postMessage({ id: data.id, error: String((e as Error)?.message ?? e) });
  }
};
