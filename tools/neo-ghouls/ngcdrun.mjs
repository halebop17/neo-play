// Run the batch MAME wasm build with the Neo Geo CD driver (ngcdrec) under Node, off-screen: boot a disc (.cue + its files) with a Lua script.
//   node ngcdrun.mjs <ngcdrec.js> <bios dir> <disc dir> <cue name> <script.lua> <out dir> [seconds]
// Every file of <disc dir> is put in MAME's memory file system. Environment variables NGCD_* are passed to the Lua script; the script writes
// into /out (its files are copied to <out dir>, with the recording rec.wav). Prints the script's lines that start with LOG.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const [mameJs, biosDir, discDir, cue, luaPath, outDir, secs] = process.argv.slice(2);
const MameModule = createRequire(import.meta.url)(mameJs);
const log = [];
const t0 = performance.now();
const M = await MameModule({
  print: (t) => { log.push(t); if (/^LOG/.test(t)) console.log(t); },
  printErr: (t) => log.push(t),
  preRun: [(m) => {
    for (const [k, v] of Object.entries(process.env)) if (k.startsWith('NGCD_')) m.ENV[k] = v;
    for (const d of ['/roms', '/roms/neocdz', '/cd', '/out']) m.FS.mkdir(d);
    for (const f of readdirSync(biosDir)) m.FS.writeFile(`/roms/neocdz/${f}`, readFileSync(`${biosDir}/${f}`));
    for (const f of readdirSync(discDir)) m.FS.writeFile(`/cd/${f}`, readFileSync(`${discDir}/${f}`));
    m.FS.writeFile('/run.lua', readFileSync(luaPath));
  }],
});
const args = [process.env.NGCD_SET ?? 'neocdz', '-noreadconfig', '-rompath', '/roms', '-cdrom', `/cd/${cue}`, '-video', 'none', '-sound', 'none', '-nothrottle', '-skip_gameinfo',
  '-keyboardprovider', 'none', '-mouseprovider', 'none', '-joystickprovider', 'none', '-lightgunprovider', 'none',
  '-snapshot_directory', '/out', '-samplerate', '48000', '-wavwrite', '/out/rec.wav', '-autoboot_script', '/run.lua'];
if (secs) args.push('-seconds_to_run', secs);
let code = 0;
try { code = M.callMain(args); } catch (e) { if (e?.name === 'ExitStatus') code = e.status; else throw e; }
console.log(`exit ${code}, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
mkdirSync(outDir, { recursive: true });
const walk = (d) => { for (const f of M.FS.readdir(d)) { if (f === '.' || f === '..') continue; const p = `${d}/${f}`; if (M.FS.isDir(M.FS.stat(p).mode)) walk(p); else writeFileSync(`${outDir}/${p.slice(5).replaceAll('/', '_')}`, M.FS.readFile(p)); } };
walk('/out');
if (code) console.log(log.slice(-25).join('\n'));
