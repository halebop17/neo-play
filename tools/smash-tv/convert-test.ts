// The converter under Node: ROM set + recordings of the effects (sfx, sus: .wav, .log, _ym.txt) -> the disc's files, compared with the
// release: the program and the graphics must be the same, the sound samples are as long as the recordings make them.
//   npx esbuild tools/smash-tv/convert-test.ts --bundle --platform=node --format=esm --outfile=<dir>/t.mjs
//   node <dir>/t.mjs <smashtv5.zip> <recordings: the release's are in <smash-tv>/recomp/build/snd/rec> public [out dir]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';
import { createConverter, type Engine } from '../../src/builders/smash-tv/convert';

const [romZip, rec, pub, outDir] = process.argv.slice(2);
const rd = (p: string) => new Uint8Array(readFileSync(p));
Object.assign(globalThis, { require: createRequire(import.meta.url), __dirname: '' });             // the tools' loaders want it under Node
const t0 = performance.now(), at = () => ((performance.now() - t0) / 1000).toFixed(1) + ' s';
const roms: Record<string, Uint8Array> = {};
for (const [n, d] of Object.entries(unzipSync(rd(romZip)))) roms[n.split('.').pop()!] = d;
const { loadPyodide } = await import(pathToFileURL(resolve(pub, 'pyodide/pyodide.mjs')).href);
const py = await loadPyodide({ indexURL: resolve(pub, 'pyodide') + '/', env: { PYTHONHASHSEED: '0' } });
await py.loadPackage('numpy', { messageCallback() {} });
console.log('python', at());
const tools: Engine['tools'] = {};
for (const n of ['as', 'ld', 'objcopy', 'objdump', 'nm', 'dis']) tools[n] = { factory: (await import(pathToFileURL(resolve(pub, `smash-tv/${n}.js`)).href)).default, module: new WebAssembly.Module(rd(`${pub}/smash-tv/${n}.wasm`)) };
const plan = JSON.parse(readFileSync(`${pub}/data/smash-tv/smash.json`, 'utf8'));
const intro = Object.fromEntries(['c1', 'c2', 'adpcma'].map((n) => [n, rd(`${pub}/data/intro/${n}.bin`)]));
const c = createConverter({ py, tools }, { converter: rd(`${pub}/data/smash-tv/converter.zip`), plan, roms, intro }, (s) => console.log(s, at()));
c.graphics();
const files = c.program(Object.fromEntries(['sfx.wav', 'sfx.log', 'sfx_ym.txt', 'sus.wav', 'sus.log', 'sus_ym.txt'].map((n) => [n, rd(`${rec}/${n}`)])));
let bad = 0;
for (const f of files) {
  const same = createHash('sha1').update(f.data).digest('hex') === plan.release[f.name], sound = /\.(PCM|Z80)$/.test(f.name);
  if (!same) { console.log(sound ? 'other sound' : 'DIFFERENT', f.name, f.data.length); if (!sound) bad++; }
  if (outDir) writeFileSync(`${outDir}/${f.name}`, f.data);
}
console.log(`${files.length} files, ${bad} different; ${at()}, memory ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
process.exit(bad ? 1 : 0);
