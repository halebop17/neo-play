// Fantasy Zone P-ROM: the release's P1 from the arcade ROMs and the patch (p1-patch.bin, made by tools/fantasy-zone/export_p1_patch.py).
// The patch copies what the arcade ROMs hold and carries the port's own bytes; see that script for the format.
// The Neo Geo CD program (FZPROG.PRG) comes the same way from P1 and prog-patch.bin (export_p1_patch.py --base).
import { inflateSync } from 'fflate';
import { sha1 } from '../core/checksum';

const PAIRS: [string, string][] = [['epr-7385a.43', 'epr-7382a.26'], ['epr-7386a.42', 'epr-7383a.25'], ['epr-7387.41', 'epr-7384.24']];
const SOURCES = ['epr-7388.95', 'epr-7389.94', 'epr-7390.93', 'epr-7396.11', 'epr-7392.10', 'epr-7397.18', 'epr-7393.17',
  'epr-7398.24', 'epr-7394.23', 'epr-7535a.12'];

/** The patch's source: the merged 68000 program (even / odd ROMs interleaved), then the other ROMs in SOURCES order. */
function source(files: Map<string, Uint8Array>): Uint8Array {
  const get = (n: string) => {
    const b = files.get(n);
    if (!b) throw new Error(`missing ${n}`);
    return b;
  };
  const size = PAIRS.reduce((s, [h, l]) => s + get(h).length + get(l).length, 0) + SOURCES.reduce((s, n) => s + get(n).length, 0);
  const out = new Uint8Array(size);
  let o = 0;
  for (const [hi, lo] of PAIRS) {
    const h = get(hi), l = get(lo);
    if (h.length !== l.length) throw new Error(`${hi} and ${lo} differ in size`);
    for (let i = 0; i < h.length; i++) { out[o++] = h[i]; out[o++] = l[i]; }
  }
  for (const n of SOURCES) { out.set(get(n), o); o += get(n).length; }
  return out;
}

/** P1 in plain 68000 byte order (the MAME zip stores it word-swapped: see swap16). Throws unless it matches the patch's SHA-1. */
export async function buildP1(files: Map<string, Uint8Array>, patch: Uint8Array): Promise<Uint8Array> {
  return applyPatch(source(files), patch, 'p1-patch.bin', 'P1');
}

/** The Neo Geo CD program (1 MB, loaded at 0): P1 (plain byte order) with the CD's vectors and glue. Throws unless it matches the patch's SHA-1. */
export async function buildCdProgram(p1: Uint8Array, patch: Uint8Array): Promise<Uint8Array> {
  return applyPatch(p1, patch, 'prog-patch.bin', 'The Neo Geo CD program');
}

/** An FZPP patch applied to its source; file and what name them in errors (also used by the Parodius builder) */
export async function applyPatch(src: Uint8Array, patch: Uint8Array, file: string, what: string): Promise<Uint8Array> {
  const dv = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  if (patch.length < 36 || String.fromCharCode(...patch.subarray(0, 4)) !== 'FZPP' || dv.getUint32(4, true) !== 1) throw new Error(`${file}: not a version 1 patch`);
  const size = dv.getUint32(8, true);
  const want = [...patch.subarray(12, 32)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const ops = inflateSync(patch.subarray(36), { out: new Uint8Array(dv.getUint32(32, true)) });
  const out = new Uint8Array(size);
  let p = 0, o = 0, last = 0;
  const varint = () => {
    let v = 0, s = 0, b;
    do {
      if (p >= ops.length || s > 49) throw new Error(`${file}: damaged (bad number)`);
      b = ops[p++]; v += (b & 0x7f) * 2 ** s; s += 7;
    } while (b & 0x80);
    return v;
  };
  const room = (n: number) => { if (o + n > size) throw new Error(`${file}: writes past the end`); };
  while (p < ops.length) {
    const op = ops[p++];
    if (op === 0) {
      const n = varint(); room(n);
      if (p + n > ops.length) throw new Error(`${file}: damaged (short literal)`);
      out.set(ops.subarray(p, p + n), o); p += n; o += n;
    } else if (op === 1) {
      const z = varint(), n = varint();
      const from = last + (z % 2 ? -(z + 1) / 2 : z / 2);
      if (from < 0 || from + n > src.length) throw new Error(`${file}: copy outside its source`);
      room(n);
      out.set(src.subarray(from, from + n), o); o += n; last = from + n;
    } else if (op === 2) {
      if (p >= ops.length) throw new Error(`${file}: damaged (short fill)`);
      const b = ops[p++], n = varint(); room(n);
      out.fill(b, o, o + n); o += n;
    } else throw new Error(`${file}: unknown op ${op}`);
  }
  if (o !== size) throw new Error(`${file}: ${what} is incomplete`);
  const got = await sha1(out);
  if (got !== want) throw new Error(`${what} came out different from the release (SHA-1 ${got}); the ROMs or the patch do not match`);
  return out;
}

/** Bytes swapped in each 16-bit word: the P-ROM layout of MAME's Neo Geo sets (load16_word_swap), NeoSD and Darksoft. */
export function swap16(b: Uint8Array): Uint8Array {
  const o = new Uint8Array(b.length);
  for (let i = 0; i + 1 < b.length; i += 2) { o[i] = b[i + 1]; o[i + 1] = b[i]; }
  return o;
}
