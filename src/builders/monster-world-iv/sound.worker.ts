// Sound work off the page's thread: first {rom, gain}, then {cut} -> the encoded parts of one sound
import init from './wasm/mwsound.js';
import url from './wasm/mwsound.wasm?url';
import { Recorder, type Cut } from './sound';
import { wasmFile } from './wasm';

let recorder: Promise<Recorder> | undefined;
onmessage = async ({ data }: MessageEvent<{ id: number; rom: Uint8Array; gain: number; cut: Cut }>) => {
  try {
    recorder ??= wasmFile(url).then((wasmBinary) => init({ wasmBinary })).then((m) => new Recorder(m, data.rom));
    postMessage({ id: data.id, parts: (await recorder).make(data.cut, data.gain) });
  } catch (e) {
    postMessage({ id: data.id, error: String((e as Error)?.message ?? e) });
  }
};
