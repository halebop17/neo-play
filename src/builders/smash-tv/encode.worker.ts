// A CD track off the page's thread: {id, pcm (48 kHz mono), t (the command's time in it)} -> {id, wav}
import { wavFile } from '../core/neocd';
import { musicTrack } from './sound';

onmessage = ({ data }: MessageEvent<{ id: number; pcm: Int16Array; t: number }>) => {
  try {
    const wav = wavFile(musicTrack(data.pcm, data.t));
    postMessage({ id: data.id, wav }, { transfer: [wav.buffer] });
  } catch (e) {
    postMessage({ id: data.id, error: String((e as Error)?.message ?? e) });
  }
};
