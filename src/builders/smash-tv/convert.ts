// Smash TV's program and graphics: the port's own build tools (Python: public/data/smash-tv/converter.zip, tools/smash-tv/driver.py) run in
// Pyodide on the player's ROMs, with the GNU assembler and MAME's TMS34010 disassembler as WebAssembly. So the arcade program is translated
// here, on the player's computer, and the result is the release's, byte for byte. Runs in a worker (convert.worker.ts) and under Node (the test).
import { unzipSync } from 'fflate';
import { encodeAdpcmA } from '../core/adpcm';

/** a file of the disc: where the console's BIOS loads it */
export interface Loaded { name: string; bank: number; offset: number; data: Uint8Array }

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Engine {
  /** Pyodide, started, with numpy loaded */
  py: any;
  /** the assembler tools and the disassembler: emscripten factories (synchronous: tools/smash-tv/wasm/sync.py) and their compiled modules */
  tools: Record<string, { factory: (o: object) => any; module: WebAssembly.Module }>;
}

export type Step = 'graphics' | 'effects' | 'convert' | 'assemble';

function runTool({ factory, module }: Engine['tools'][string], fs: any, args: string[], cwd: string) {
  const out: string[] = [], err: string[] = [];
  const m = factory({
    print: (t: string) => out.push(t), printErr: (t: string) => err.push(t),
    instantiateWasm: (imports: WebAssembly.Imports) => new WebAssembly.Instance(module, imports),
  });
  m.FS.mkdir('/stv');
  m.FS.mount(m.PROXYFS, { root: '/stv', fs }, '/stv');            // the tool works on the converter's own files
  m.FS.chdir(cwd);
  let code = 0;
  try { code = m.callMain(args); } catch (e) { if ((e as any)?.name !== 'ExitStatus') throw e; code = (e as any).status; }
  const text = (l: string[]) => (l.length ? l.join('\n') + '\n' : '');
  return { code, stdout: text(out), stderr: text(err) };
}

export interface ConverterInput {
  /** public/data/smash-tv: converter.zip, smash.json */
  converter: Uint8Array;
  plan: object;
  /** by chip: u105, u89, u111 ... */
  roms: Record<string, Uint8Array>;
  /** the shared intro's c1, c2, adpcma */
  intro: Record<string, Uint8Array>;
}

/** the graphics first; then, with MAME's recordings of the effects (sfx, sus: .wav, .log, _ym.txt), the samples and the program */
export function createConverter(e: Engine, input: ConverterInput, step: (s: Step) => void) {
  const { py } = e, fs = py.FS, g = globalThis as any;
  const put = (path: string, data: Uint8Array) => { fs.mkdirTree(path.slice(0, path.lastIndexOf('/'))); fs.writeFile(path, data); };
  for (const [n, d] of Object.entries(unzipSync(input.converter))) if (!n.endsWith('/')) put(`/stv/${n}`, d);
  for (const [n, d] of Object.entries(input.intro)) put(`/stv/recomp/build/intro/${n}.bin`, d);
  g.stvProgress = step;
  g.stvEncode = (pcm: any) => {
    const b: Uint8Array = pcm.toJs();
    return encodeAdpcmA(new Int16Array(b.slice().buffer));
  };
  g.stvTool = (name: string, args: any, cwd: string) => {
    if (!e.tools[name]) throw new Error(`no tool ${name}`);
    return runTool(e.tools[name], fs, args.toJs(), cwd);
  };
  const dis = e.tools.dis.factory({ instantiateWasm: (imports: WebAssembly.Imports) => new WebAssembly.Instance(e.tools.dis.module, imports) });
  g.stvDisassemble = (rom: any, base: number) => {
    const b: Uint8Array = rom.toJs(), p = dis._malloc(b.length);
    dis.HEAPU8.set(b, p);
    const s = dis._dis(p, b.length, base), t = dis.UTF8ToString(s);
    dis._free(p); dis._free(s);
    return t;
  };
  py.runPython('import sys; sys.path.insert(0, "/stv"); import driver');
  const driver = py.pyimport('driver');
  const give = (f: any, ...objects: object[]) => {
    const p = objects.map((o) => py.toPy(o));
    try { f(...p); } finally { for (const o of p) o.destroy(); }
  };
  return {
    graphics() {
      give(driver.prepare, input.roms, input.plan);
      driver.graphics();
    },
    program(recordings: Record<string, Uint8Array>): Loaded[] {
      give(driver.sound, recordings);
      const files = driver.program();
      const out = files.toJs().map(([name, bank, offset, data]: [string, number, number, Uint8Array]) => ({ name, bank, offset, data: data.slice() }));
      files.destroy();
      return out;
    },
  };
}
