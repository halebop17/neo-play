// The converter off the page's thread. in: {start: {base (the site's URL), input}}, then {recordings}; out: {step} as it goes, {files}, or {error}
import { createConverter, type ConverterInput, type Engine } from './convert';

/* eslint-disable @typescript-eslint/no-explicit-any */
let converter: Promise<ReturnType<typeof createConverter>>;

async function start(base: string, input: ConverterInput) {
  const load = (path: string) => import(/* @vite-ignore */ new URL(path, base).href);
  const tool = async (n: string): Promise<[string, Engine['tools'][string]]> => {
    const [m, wasm] = await Promise.all([load(`smash-tv/${n}.js`), fetch(new URL(`smash-tv/${n}.wasm`, base))]);
    if (!wasm.ok) throw new Error(`could not load ${n}: ${wasm.status}`);
    return [n, { factory: m.default, module: await WebAssembly.compile(await wasm.arrayBuffer()) }];
  };
  const [{ loadPyodide }, ...tools] = await Promise.all([load('pyodide/pyodide.mjs'), ...['as', 'ld', 'objcopy', 'objdump', 'nm', 'dis'].map(tool)]);
  const py = await (loadPyodide as any)({ indexURL: new URL('pyodide/', base).href });
  await py.loadPackage('numpy', { messageCallback() {} });
  const c = createConverter({ py, tools: Object.fromEntries(tools as any) }, input, (step) => postMessage({ step }));
  c.graphics();
  return c;
}

onmessage = async ({ data }) => {
  try {
    if (data.start) await (converter = start(data.start.base, data.start.input));
    if (data.recordings) {
      const files = (await converter).program(data.recordings);
      postMessage({ files }, { transfer: files.map((f) => f.data.buffer) });
    }
  } catch (e) {
    postMessage({ error: String((e as Error)?.message ?? e) });
  }
};
