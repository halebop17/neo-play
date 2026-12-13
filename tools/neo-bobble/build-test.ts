// Node test of the whole Neo Bobble build, off-screen: records with the wasm MAME (x68run.mjs, 4 at a time), then runs the builder's own
// code (disk, playfield, prog, sound, cd) and writes the disc into <out>; compares with the 0.5 release build.
//   npx esbuild tools/neo-bobble/build-test.ts --bundle --platform=node --format=esm --outfile=<dir>/build-test.mjs
//   node build-test.mjs <x68rec.js> <bios dir with x68000.zip> <disk.dim> <public dir> <release build dir> <out dir>
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { cueSheet, wavFile } from '../../src/builders/core/neocd';
import { buildDisc, sprOf, trackName } from '../../src/builders/neo-bobble/cd';
import { diskFiles } from '../../src/builders/neo-bobble/disk';
import { bandTile, makeFix, makePlayfield } from '../../src/builders/neo-bobble/playfield';
import { makeProg } from '../../src/builders/neo-bobble/prog';
import { cdAudio, encodeEffect, makeEffects, makePcm, makeZ80, musicParts, recordJobs, silentTrack } from '../../src/builders/neo-bobble/sound';

const run = promisify(execFile);
const [mameJs, biosDir, dimPath, pub, rel, out] = process.argv.slice(2);
const here = new URL('.', import.meta.url).pathname;
const x68run = process.env.X68RUN ?? `${here}x68run.mjs`;
mkdirSync(`${out}/rec`, { recursive: true });
const info = JSON.parse(readFileSync(`${pub}/data/neo-bobble/bobble.json`, 'utf8'));
const sha = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
const t0 = Date.now();

// ---- recordings (kept in <out>/rec, so a second run only processes)
const jobs = recordJobs(info.sound);
let next = 0;
async function worker() {
  while (next < jobs.length) {
    const j = jobs[next++];
    const wav = `${out}/rec/${j.id}.wav`, log = `${out}/rec/${j.id}.log`;
    if (existsSync(log)) continue;
    const r = await run('nice', ['-n', '10', 'node', x68run, mameJs, biosDir, dimPath, `${pub}/mame/bb_sndcap.lua`, wav], {
      env: { ...process.env, X68K_SET: 'x68000', X68K_BIOS: 'ipl11', X68K_PLAN: j.plan, X68K_END: String(j.end) }, maxBuffer: 1 << 26,
    });
    writeFileSync(log, r.stdout);
    console.log(`recorded ${j.id} (${j.seconds.toFixed(0)} s): ${r.stdout.trim().split('\n').pop()}`);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
console.log(`recordings done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

function channel0(wav: Uint8Array): Int16Array {
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let p = 12, ch = 0;
  while (p + 8 <= wav.length) {
    const id = String.fromCharCode(...wav.subarray(p, p + 4)), n = dv.getUint32(p + 4, true);
    if (id === 'fmt ') ch = dv.getUint16(p + 10, true);
    if (id === 'data') {
      const frames = Math.floor(Math.min(n, wav.length - p - 8) / (2 * ch));
      const o = new Int16Array(frames);
      for (let i = 0; i < frames; i++) o[i] = dv.getInt16(p + 8 + 2 * i * ch, true);
      return o;
    }
    p += 8 + n + (n & 1);
  }
  throw new Error('not a wav');
}

// ---- the build, as recipe.ts does it
const t1 = Date.now();
const disk = diskFiles(readFileSync(dimPath));
const field = makePlayfield(disk);
const d = (n: string) => readFileSync(`${pub}/data/neo-bobble/${n}`);
const prog = makeProg(disk, field.tables, { head: d('prog-head.bin'), conv: d('conv-code.bin'), patch: d('img-patch.bin') }, info);
const fix = makeFix(disk.get('stage.dat')!);
const big = disk.get(info.big)!;
const ic1 = readFileSync(`${pub}/data/intro/c1.bin`), ic2 = readFileSync(`${pub}/data/intro/c2.bin`), iad = readFileSync(`${pub}/data/intro/adpcma.bin`);
const it = sprOf(ic1, ic2);
const spr = new Uint8Array(info.intro_tile * 128 + it.length);
spr.set(field.spr); spr.set(bandTile(), field.spr.length); spr.set(it, info.intro_tile * 128);

const encoded = new Map();
const tracks = new Map<number, Int16Array>();
for (const j of jobs) {
  const rec = { pcm: channel0(readFileSync(`${out}/rec/${j.id}.wav`)), log: readFileSync(`${out}/rec/${j.id}.log`, 'utf8').split('\n') };
  if (j.id.startsWith('effects')) {
    for (const c of j.plan.split(',').map((p) => p.split(':')[1]).filter((c) => c !== '00')) encoded.set(c, encodeEffect(info.sound, c, rec));
  } else {
    for (const p of musicParts(info.sound, j.id, rec.pcm, rec.log)) tracks.set(p.track, cdAudio(p.samples));
  }
}
const fx = makeEffects(encoded);
const pcm = makePcm(fx.pcm, iad, info.intro_pcm);
const z80 = makeZ80(d('z80.bin'), fx.table);
const last = tracks.size + 2;
tracks.set(last, silentTrack());
const disc = buildDisc({ prog, fix, pcm, z80, big, spr, intro: d('intro.prg') }, info.ipl, last - 1);
console.log(`processing ${((Date.now() - t1) / 1000).toFixed(1)} s`);
writeFileSync(`${out}/x68.bin`, disc.bin);
writeFileSync(`${out}/x68.cue`, disc.cue);
for (const [n, st] of tracks) writeFileSync(`${out}/${trackName(n)}`, wavFile(st));

// ---- compare
const R = info.release;
for (const [n, b] of [['X68PROG.PRG', prog], ['X68FIX.FIX', fix], ['X68BIG.PRG', big], ['X68SPR0.SPR', spr], ['X68PCM.PCM', pcm], ['X68Z80.Z80', z80]] as const) {
  console.log(`${n.padEnd(12)} ${sha(b) === R[n] ? 'IDENTICAL' : 'different'}`);
}
console.log(`x68.bin      ${sha(disc.bin) === R['x68.bin'] ? 'IDENTICAL' : 'different'}; cue ${disc.cue === readFileSync(`${rel}/x68.cue`, 'utf8') ? 'IDENTICAL' : 'different'}`);
const relZ = readFileSync(`${rel}/z80/bbz80.bin`);
const rows: string[] = [];
for (let c = 0; c < 64; c++) {
  const a = [...fx.table.subarray(c * 8, c * 8 + 8)], b = [...relZ.subarray(0x300 + c * 8, 0x308 + c * 8)];
  if (a.some((v, i) => v !== b[i])) rows.push(`${c.toString(16).padStart(2, '0')}: ours ${a.join(',')} release ${b.join(',')}`);
}
console.log(`effect table: ${rows.length ? `${rows.length} entries differ\n  ${rows.join('\n  ')}` : 'IDENTICAL'}; effects ${fx.pcm.length} bytes`);
writeFileSync(`${out}/compare-cue.txt`, cueSheet('x68.bin', [...tracks.keys()].sort((a, b) => a - b).map(trackName)));
console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
