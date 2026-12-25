import type { MwModule } from '../wasm';
declare const init: (o: { wasmBinary: ArrayBuffer }) => Promise<MwModule>;
export default init;
