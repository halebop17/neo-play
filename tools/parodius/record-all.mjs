// Record every Parodius sound command the V-ROM needs with the MAME wasm build (pdxrec), under Node (the builder does the same in workers).
//   node record-all.mjs <pdxrec.js> <parodius.zip> <pdx_sndcap.lua> <out dir> [k n]   -> <out dir>/cXX.wav and cXX.cue (the CUE line)
//   k n: record only every n-th command from the k-th (run n of these at once)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const [mameJs, zipPath, luaPath, outDir, k = '0', n = '1'] = process.argv.slice(2);
const cuts = JSON.parse(readFileSync(fileURLToPath(new URL('../../src/builders/parodius/sound-cuts.json', import.meta.url))));
const MameModule = createRequire(import.meta.url)(mameJs);
const zip = readFileSync(zipPath), lua = readFileSync(luaPath);
mkdirSync(outDir, { recursive: true });

const t0 = performance.now();
const todo = Object.entries(cuts.record_seconds).filter((_, i) => i % +n === +k);
for (const [cmd, secs] of todo) {
  const log = [];
  const M = await MameModule({
    print: (t) => log.push(t), printErr: (t) => log.push(t),
    preRun: [(m) => {
      m.ENV.SND_CMD = cmd; m.ENV.SND_SECONDS = String(secs);
      m.FS.mkdir('/roms'); m.FS.writeFile('/roms/parodius.zip', zip); m.FS.writeFile('/rec.lua', lua);
    }],
  });
  try {
    M.callMain(['parodius', '-noreadconfig', '-rompath', '/roms', '-video', 'none', '-sound', 'none', '-nothrottle', '-skip_gameinfo',
      '-keyboardprovider', 'none', '-mouseprovider', 'none', '-joystickprovider', 'none', '-lightgunprovider', 'none',
      '-samplerate', '48000', '-wavwrite', '/rec.wav', '-autoboot_script', '/rec.lua']);
  } catch (e) { if (e?.name !== 'ExitStatus') throw e; }
  let wav;
  try { wav = M.FS.readFile('/rec.wav'); } catch { console.log(log.slice(-20).join('\n')); throw new Error(`${cmd}: no recording`); }
  const cue = log.find((l) => l.startsWith('CUE '));
  if (!cue) throw new Error(`${cmd}: no CUE line`);
  writeFileSync(`${outDir}/c${cmd}.wav`, wav);
  writeFileSync(`${outDir}/c${cmd}.cue`, cue + '\n');
  process.stdout.write(`${cmd} `);
}
console.log(`\n${todo.length} recordings in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
