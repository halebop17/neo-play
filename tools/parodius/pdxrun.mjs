// Run the batch MAME wasm build (pdxrec) under Node, off-screen: the parodius set (from a folder of ROM files) with a Lua script; saves the recording.
//   node pdxrun.mjs <pdxrec.js> <rom dir> <script.lua> <out.wav>      env SND_* is passed to the script
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { zipSync } from '../../node_modules/fflate/esm/index.mjs';

const [mameJs, romDir, luaPath, outWav] = process.argv.slice(2);
const MameModule = createRequire(import.meta.url)(mameJs);
const log = [];
const t0 = performance.now();
const zip = zipSync(Object.fromEntries(readdirSync(romDir).map((f) => [f, readFileSync(`${romDir}/${f}`)])), { level: 0 });
const M = await MameModule({
  print: (t) => { log.push(t); if (/^(CUE|LOG)/.test(t)) console.log(t); },
  printErr: (t) => log.push(t),
  preRun: [(m) => {
    for (const [k, v] of Object.entries(process.env)) if (k.startsWith('SND_')) m.ENV[k] = v;
    m.FS.mkdir('/roms');
    m.FS.writeFile('/roms/parodius.zip', zip);
    m.FS.writeFile('/rec.lua', readFileSync(luaPath));
  }],
});
let code = 0;
try {
  code = M.callMain(['parodius', '-noreadconfig', '-rompath', '/roms', '-video', 'none', '-sound', 'none', '-nothrottle', '-skip_gameinfo',
    '-keyboardprovider', 'none', '-mouseprovider', 'none', '-joystickprovider', 'none', '-lightgunprovider', 'none',
    '-samplerate', '48000', '-wavwrite', '/rec.wav', '-autoboot_script', '/rec.lua']);
} catch (e) { if (e?.name === 'ExitStatus') code = e.status; else throw e; }
let wav = null;
try { wav = M.FS.readFile('/rec.wav'); } catch {}
console.log(`exit ${code}, ${((performance.now() - t0) / 1000).toFixed(1)} s, wav ${wav ? wav.length : 'missing'} bytes`);
if (!wav) { console.log(log.slice(-20).join('\n')); process.exit(1); }
writeFileSync(outWav, wav);
