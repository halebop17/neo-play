// Record every Fantasy Zone sound command the V-ROM needs with the MAME wasm build, under Node (the builder does the same in workers).
//   node record-all.mjs <fzrec.js> <fantzone.zip> <fz_sndcap.lua> <out dir>      -> <out dir>/cXX.wav
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const [mameJs, zipPath, luaPath, outDir] = process.argv.slice(2);
const cuts = JSON.parse(readFileSync(fileURLToPath(new URL('../../src/builders/fantasy-zone/sound-cuts.json', import.meta.url))));
const MameModule = createRequire(import.meta.url)(mameJs);
const zip = readFileSync(zipPath), lua = readFileSync(luaPath);
mkdirSync(outDir, { recursive: true });

const t0 = performance.now();
for (const [cmd, secs] of Object.entries(cuts.record_seconds)) {
  const log = [];
  const M = await MameModule({
    print: (t) => log.push(t), printErr: (t) => log.push(t),
    preRun: [(m) => {
      m.ENV.SND_CMD = cmd; m.ENV.SND_SECONDS = String(secs);
      m.FS.mkdir('/roms'); m.FS.writeFile('/roms/fantzone.zip', zip); m.FS.writeFile('/rec.lua', lua);
    }],
  });
  try {
    M.callMain(['fantzone', '-noreadconfig', '-rompath', '/roms', '-video', 'none', '-sound', 'none', '-nothrottle', '-skip_gameinfo',
      '-keyboardprovider', 'none', '-mouseprovider', 'none', '-joystickprovider', 'none', '-lightgunprovider', 'none',
      '-samplerate', '48000', '-wavwrite', '/rec.wav', '-autoboot_script', '/rec.lua']);
  } catch (e) { if (e?.name !== 'ExitStatus') throw e; }
  let wav;
  try { wav = M.FS.readFile('/rec.wav'); } catch { console.log(log.slice(-20).join('\n')); throw new Error(`${cmd}: no recording`); }
  writeFileSync(`${outDir}/c${cmd}.wav`, wav);
  process.stdout.write(`${cmd} `);
}
console.log(`\n${Object.keys(cuts.record_seconds).length} recordings in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
