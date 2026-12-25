import type { MwModule } from '../../monster-world-iv/wasm';
declare const init: (o: { wasmBinary: ArrayBuffer }) => Promise<MwModule>;
export default init;
