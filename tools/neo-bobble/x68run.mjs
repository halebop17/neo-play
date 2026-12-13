// Run the batch MAME wasm build (x68rec) under Node, off-screen: boot the X68000 with a disk image and a Lua script, save the recording.
//   node x68run.mjs <x68rec.js> <rom dir> <disk.dim> <script.lua> <out.wav> [seconds] [-- extra mame args]
// Environment variables are passed through to the Lua script (X68K_*). Prints the script's output lines that start with INJ / CUE / OUT.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const [mameJs, romDir, dim, luaPath, outWav, secs] = process.argv.slice(2);
const MameModule = createRequire(import.meta.url)(mameJs);
const log = [];
const t0 = performance.now();
const M = await MameModule({
  print: (t) => { log.push(t); if (/^(INJ|CUE|OUT)/.test(t)) console.log(t); },
  printErr: (t) => log.push(t),
  preRun: [(m) => {
    for (const [k, v] of Object.entries(process.env)) if (k.startsWith('X68K_')) m.ENV[k] = v;
    m.FS.mkdir('/roms');
    for (const f of readdirSync(romDir)) m.FS.writeFile(`/roms/${f}`, readFileSync(`${romDir}/${f}`));
    m.FS.writeFile('/disk.dim', readFileSync(dim));
    m.FS.writeFile('/rec.lua', readFileSync(luaPath));
  }],
});
const args = [process.env.X68K_SET ?? 'x68ksupr', ...(process.env.X68K_BIOS ? ['-bios', process.env.X68K_BIOS] : []), '-noreadconfig', '-rompath', '/roms', '-flop1', '/disk.dim', '-video', 'none', '-sound', 'none', '-nothrottle', '-skip_gameinfo',
  '-keyboardprovider', 'none', '-mouseprovider', 'none', '-joystickprovider', 'none', '-lightgunprovider', 'none',
  '-samplerate', '48000', '-wavwrite', '/rec.wav', '-autoboot_script', '/rec.lua'];
if (secs) args.push('-seconds_to_run', secs);
let code = 0;
try { code = M.callMain(args); } catch (e) { if (e?.name === 'ExitStatus') code = e.status; else throw e; }
const ms = performance.now() - t0;
let wav = null;
try { wav = M.FS.readFile('/rec.wav'); } catch {}
console.log(`exit ${code}, ${(ms / 1000).toFixed(1)} s, wav ${wav ? wav.length : 'missing'} bytes`);
if (!wav) { console.log(log.slice(-25).join('\n')); process.exit(1); }
writeFileSync(outWav, wav);
