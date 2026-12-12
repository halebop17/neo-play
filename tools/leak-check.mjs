#!/usr/bin/env node
// Leak check: is any original game data in what the site hosts? Scans files for 16-byte runs found in the given ROMs.
//
//   node tools/leak-check.mjs --roms <romset.zip | folder> [--pair even,odd ...] <file or folder to scan> ...
//   before a deploy: npm run build, then npm run leak-check -- --roms <your fantzone.zip>   (scans dist/ with the Fantasy Zone pairs)
//
// Each ROM is indexed as it is and with its 16-bit words byte-swapped; --pair adds two ROMs interleaved byte by byte (68000 programs
// split into even / odd chips). Builder patches ("FZPP") are scanned decompressed as well: deflate would hide their literals.
// Runs that say nothing are skipped: 4 or fewer distinct bytes (fills, zeros), or counting sequences in 8, 16 or 32 bits (tables
// any program has, hex digit strings). Exit code 1 if anything else is found.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { unzipSync } from 'fflate';

const W = 16;
const args = process.argv.slice(2);
const romArgs = [], pairs = [], scan = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--roms') romArgs.push(args[++i]);
  else if (args[i] === '--pair') pairs.push(args[++i].split(','));
  else scan.push(args[i]);
}
if (!romArgs.length || !scan.length) {
  console.error('usage: leak-check.mjs --roms <zip|folder> [--pair even,odd ...] <file|folder> ...');
  process.exit(2);
}

for (const p of [...romArgs, ...scan]) {
  try { statSync(p); } catch { console.error(`not found: ${p}`); process.exit(2); }
}
const roms = new Map();
for (const r of romArgs) {
  if (statSync(r).isDirectory()) for (const n of readdirSync(r)) roms.set(n, new Uint8Array(readFileSync(join(r, n))));
  else for (const [n, d] of Object.entries(unzipSync(readFileSync(r)))) if (!n.endsWith('/')) roms.set(basename(n), d);
}
const swap = (b) => { const o = new Uint8Array(b.length); for (let i = 0; i + 1 < b.length; i += 2) { o[i] = b[i + 1]; o[i + 1] = b[i]; } return o; };
const sources = [];
for (const [n, d] of roms) sources.push([n, d], [`${n} (swapped)`, swap(d)]);
for (const [a, b] of pairs) {
  const x = roms.get(a), y = roms.get(b);
  if (!x || !y) { console.error(`--pair ${a},${b}: not in the ROMs`); process.exit(2); }
  const o = new Uint8Array(x.length * 2);
  for (let i = 0; i < x.length; i++) { o[2 * i] = x[i]; o[2 * i + 1] = y[i]; }
  sources.push([`${a}+${b}`, o], [`${a}+${b} (swapped)`, swap(o)]);
}

// index: 32-bit FNV hash of each window -> positions (hits are then compared byte for byte)
const hash = (b, i) => { let h = 0x811c9dc5; for (let k = 0; k < W; k++) h = Math.imul(h ^ b[i + k], 0x01000193); return h >>> 0; };
const index = new Map();
for (let s = 0; s < sources.length; s++) {
  const d = sources[s][1];
  for (let i = 0; i + W <= d.length; i++) {
    const h = hash(d, i), e = index.get(h);
    if (e) e.push(s, i); else index.set(h, [s, i]);
  }
}

function boring(b, i) {
  if (new Set(b.subarray(i, i + W)).size <= 4) return true;
  const d8 = new Set(), d16 = new Set(), d32 = new Set();
  const be = (k, n) => { let v = 0; for (let j = 0; j < n; j++) v = v * 256 + b[i + k + j]; return v; };
  for (let k = 0; k + 1 < W; k++) d8.add((b[i + k + 1] - b[i + k]) & 0xff);
  const d16odd = new Set();
  for (let k = 0; k + 3 < W; k += 2) d16.add((be(k + 2, 2) - be(k, 2)) & 0xffff);
  for (let k = 1; k + 3 < W; k += 2) d16odd.add((be(k + 2, 2) - be(k, 2)) & 0xffff);
  for (let k = 0; k + 7 < W; k += 4) d32.add(be(k + 4, 4) - be(k, 4));
  // <= 2: a count with one jump, as "0123456789ABCDEF" (either 16-bit alignment: little-endian tables start one byte off)
  return d8.size <= 2 || d16.size <= 2 || d16odd.size <= 2 || d32.size <= 1;
}

function check(name, b) {
  let found = 0, trivial = 0;
  const examples = [];
  for (let i = 0; i + W <= b.length; i++) {
    const e = index.get(hash(b, i));
    if (!e) continue;
    let hit = null;
    for (let k = 0; k < e.length && !hit; k += 2) {
      const d = sources[e[k]][1], p = e[k + 1];
      let same = true;
      for (let j = 0; j < W && same; j++) same = d[p + j] === b[i + j];
      if (same) hit = `${sources[e[k]][0]} @${p.toString(16)}`;
    }
    if (!hit) continue;
    if (boring(b, i)) { trivial++; continue; }
    found++;
    if (examples.length < 3) examples.push(`@${i.toString(16)} = ${hit}`);
    i += W - 1;                                            // count runs, not every overlapping window
  }
  if (found) console.log(`LEAK  ${name}: ${found} run(s) from the ROMs, e.g. ${examples.join(', ')}`);
  else if (trivial) console.log(`ok    ${name} (${trivial} trivial window(s): fills / counting sequences)`);
  return found;
}

const files = [];
const walk = (p) => statSync(p).isDirectory() ? readdirSync(p).forEach((n) => walk(join(p, n))) : files.push(p);
scan.forEach(walk);
let leaks = 0;
const t0 = Date.now();
for (const f of files) {
  const b = new Uint8Array(readFileSync(f));
  leaks += check(f, b);
  if (b.length > 36 && String.fromCharCode(...b.subarray(0, 4)) === 'FZPP') leaks += check(`${f} (decompressed)`, new Uint8Array(inflateRawSync(b.subarray(36))));
}
console.log(`${files.length} file(s), ${sources.length} ROM image(s) indexed, ${((Date.now() - t0) / 1000).toFixed(1)} s: ${leaks ? `${leaks} LEAK(S)` : 'no ROM data found'}`);
process.exitCode = leaks ? 1 : 0;
