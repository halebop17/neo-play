// The two WebAssembly modules (tools/monster-world-iv/wasm/build.py; their source: public/monster-world-iv/source.zip)
export interface MwModule {
  HEAPU8: Uint8Array; HEAP16: Int16Array; HEAPU16: Uint16Array; HEAPU32: Uint32Array; HEAPF64: Float64Array;
  _malloc(n: number): number;
  _free(p: number): void;
  [name: string]: unknown;
}

export async function wasmFile(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`could not load ${url.split('/').pop()}: ${r.status}`);
  return r.arrayBuffer();
}
