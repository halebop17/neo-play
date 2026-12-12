// Encodes one sound cut (resample + ADPCM) off the page's thread: {id, index, wav} -> {id, bytes}
import { encodeCut, readWav } from './sound';

onmessage = ({ data }: MessageEvent<{ id: number; index: number; wav: Uint8Array }>) => {
  try {
    const bytes = encodeCut(data.index, readWav(data.wav));
    postMessage({ id: data.id, bytes }, { transfer: [bytes.buffer] });
  } catch (e) {
    postMessage({ id: data.id, error: String((e as Error)?.message ?? e) });
  }
};
