// Neo Geo CD disc writer, shared by the builders: the data track (ISO 9660, one root directory, as raw MODE1/2352 sectors), the CUE sheet,
// CD-audio WAV files, and the CD's file formats (.SPR sprites, IPL.TXT). A port of neofantzone recomp/tools/neocd_build.py (itself adapted
// from neo-lady-killer's lk_neocd_build.py); with the same files in the same order it gives the same bytes.

const SECTOR = 2048;
const RAW = 2352;
const ROOT = 20, PT_L = 18, PT_M = 19;                  // sectors: path tables, root directory; files from 21

export interface DiscFile {
  /** ISO name without the ";1" version, e.g. "FZPROG.PRG" */
  name: string;
  data: Uint8Array;
}

export interface IsoOptions {
  /** system identifier, padded to 32 characters */
  system?: string;
  /** volume identifier, padded to 32 characters, e.g. "FANTZONE" */
  volume: string;
  /** directory record date: years since 1900, month, day, hour, minute, second, GMT offset */
  recordDate?: number[];
  /** the volume descriptor's dates, "YYYYMMDDHHMMSScc" */
  volumeDate?: string;
}

/** the three text files every Neo Geo CD disc carries */
export const SNK_FILES: DiscFile[] = [
  { name: 'ABS.TXT', data: ascii('Abstracted by SNK corporation\x1a') },
  { name: 'BIB.TXT', data: ascii('Bibliographiced by SNK corporation\x1a') },
  { name: 'CPY.TXT', data: ascii('Copyright by SNK corporation\x1a') },
];

function ascii(s: string): Uint8Array {
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}

/** IPL.TXT: what the BIOS loads, in order: [file, bank, offset] */
export function iplText(entries: [string, number, number][]): Uint8Array {
  return ascii(entries.map(([n, b, o]) => `${n},${b},${o.toString(16)}\r\n`).join('') + '\x1a');
}

/** C1 / C2 (cartridge sprite ROMs) -> the CD's .SPR layout (per 4 bytes: C1 odd, C1 even, C2 odd, C2 even), only up to the last used
 *  tile, in files of 1 MB (bank n = file n). */
export function sprFiles(c1: Uint8Array, c2: Uint8Array): Uint8Array[] {
  if (c1.length !== c2.length || c1.length % 128) throw new Error('C1 and C2 must be the same size, whole tiles');
  let used = 0;
  for (let i = c1.length - 128; i >= 0 && !used; i -= 128) {
    for (let k = i; k < i + 128; k++) if (c1[k] || c2[k]) { used = i + 128; break; }
  }
  const spr = new Uint8Array(2 * used);
  for (let i = 0, o = 0; i < used; i += 2, o += 4) {
    spr[o] = c1[i + 1]; spr[o + 1] = c1[i]; spr[o + 2] = c2[i + 1]; spr[o + 3] = c2[i];
  }
  if (spr.length > 0x400000) throw new Error('sprite tiles exceed the CD\'s 4 MB sprite RAM');
  const out: Uint8Array[] = [];
  for (let o = 0; o < spr.length; o += 0x100000) out.push(spr.subarray(o, Math.min(spr.length, o + 0x100000)));
  return out;
}

const le32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
const be32 = (v: number) => le32(v).reverse();
const both32 = (v: number) => [...le32(v), ...be32(v)];
const both16 = (v: number) => [v & 255, v >> 8, v >> 8, v & 255];

function dirRecord(name: Uint8Array, lba: number, size: number, flags: number, date: number[]): Uint8Array {
  const len = 33 + name.length + ((33 + name.length) & 1);
  const r = new Uint8Array(len);
  r[0] = len;
  r.set(both32(lba), 2);
  r.set(both32(size), 10);
  r.set(date, 18);
  r[25] = flags;
  r.set(both16(1), 28);
  r[32] = name.length;
  r.set(name, 33);
  return r;
}

/** The ISO 9660 image (2048-byte sectors): files placed from sector 21 in the given order, the root directory sorted by name. */
export function isoImage(files: DiscFile[], opt: IsoOptions): Uint8Array {
  const date = opt.recordDate ?? [126, 12, 1, 12, 0, 0, 0];
  const vdate = ascii((opt.volumeDate ?? '2026120100000000') + '\0');
  if (date.length !== 7 || vdate.length !== 17) throw new Error('isoImage: bad date');
  const seen = new Set<string>();
  const ext = new Map<string, [number, number]>();
  let lba = 21;
  for (const f of files) {
    if (seen.has(f.name) || !/^[A-Z0-9_]{1,8}\.[A-Z0-9_]{0,3}$/.test(f.name)) throw new Error(`isoImage: bad or repeated file name ${f.name}`);
    seen.add(f.name);
    ext.set(f.name, [lba, f.data.length]);
    lba += Math.ceil(f.data.length / SECTOR);
  }
  const total = lba;
  const recs = [dirRecord(new Uint8Array([0]), ROOT, SECTOR, 2, date), dirRecord(new Uint8Array([1]), ROOT, SECTOR, 2, date)];
  for (const name of [...seen].sort()) recs.push(dirRecord(ascii(name + ';1'), ...ext.get(name)!, 0, date));
  const rootLen = recs.reduce((s, r) => s + r.length, 0);
  if (rootLen > SECTOR) throw new Error('isoImage: too many files for one directory sector');

  const img = new Uint8Array(total * SECTOR);
  const pvd = img.subarray(16 * SECTOR, 17 * SECTOR);
  pvd[0] = 1; pvd.set(ascii('CD001'), 1); pvd[6] = 1;
  pvd.set(ascii((opt.system ?? 'NEOGEO').padEnd(32).slice(0, 32)), 8);
  pvd.set(ascii(opt.volume.padEnd(32).slice(0, 32)), 40);
  pvd.set(both32(total), 80);
  pvd.set(both16(1), 120); pvd.set(both16(1), 124); pvd.set(both16(SECTOR), 128);
  pvd.set(both32(10), 132);                              // path table size: one 10-byte entry
  pvd.set(le32(PT_L), 140); pvd.set(be32(PT_M), 148);
  pvd.set(recs[0].subarray(0, 34), 156);
  for (const o of [190, 318, 446, 574]) pvd.fill(0x20, o, o + 128);
  for (const o of [813, 830, 847, 864]) pvd.set(vdate, o);
  pvd[881] = 1;
  const term = 17 * SECTOR;
  img[term] = 255; img.set(ascii('CD001'), term + 1); img[term + 6] = 1;
  img.set([1, 0, ...le32(ROOT), 1, 0, 0, 0], PT_L * SECTOR);
  img.set([1, 0, ...be32(ROOT), 0, 1, 0, 0], PT_M * SECTOR);
  let o = ROOT * SECTOR;
  for (const r of recs) { img.set(r, o); o += r.length; }
  for (const f of files) img.set(f.data, ext.get(f.name)![0] * SECTOR);
  return img;
}

const EDC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let x = i;
    for (let k = 0; k < 8; k++) x = (x >>> 1) ^ (x & 1 ? 0xd8018001 : 0);
    t[i] = x >>> 0;
  }
  return t;
})();

const bcd = (v: number) => ((v / 10) | 0) * 16 + (v % 10);

/** 2048-byte sectors -> raw MODE1/2352 (sync, MSF header from 00:02:00, data, EDC; ECC left zero: MAME and ODEs do not check it) */
export function mode1Raw(iso: Uint8Array): Uint8Array {
  if (iso.length % SECTOR) throw new Error('mode1Raw: not whole sectors');
  const n = iso.length / SECTOR;
  const out = new Uint8Array(n * RAW);
  for (let s = 0; s < n; s++) {
    const o = s * RAW, f = s + 150;
    out.fill(0xff, o + 1, o + 11);
    out[o + 12] = bcd((f / 4500) | 0); out[o + 13] = bcd(((f / 75) | 0) % 60); out[o + 14] = bcd(f % 75); out[o + 15] = 1;
    out.set(iso.subarray(s * SECTOR, (s + 1) * SECTOR), o + 16);
    let c = 0;
    for (let i = o; i < o + 16 + SECTOR; i++) c = (c >>> 8) ^ EDC[(c ^ out[i]) & 0xff];
    out.set(le32(c >>> 0), o + 16 + SECTOR);
  }
  return out;
}

/** The CUE sheet: the data track, then one WAV file per audio track (numbered from 02, 2-second pregaps) */
export function cueSheet(bin: string, wavs: string[]): string {
  return `FILE "${bin}" BINARY\n  TRACK 01 MODE1/2352\n    INDEX 01 00:00:00\n`
    + wavs.map((w, i) => `FILE "${w}" WAVE\n  TRACK ${String(i + 2).padStart(2, '0')} AUDIO\n    PREGAP 00:02:00\n    INDEX 01 00:00:00\n`).join('');
}

/** A 16-bit stereo WAV (CD audio: 44.1 kHz) from interleaved samples, with the plain 44-byte header Python's wave module writes */
export function wavFile(stereo: Int16Array, rate = 44100): Uint8Array {
  const bytes = stereo.length * 2;
  const out = new Uint8Array(44 + bytes);
  const dv = new DataView(out.buffer);
  out.set(ascii('RIFF'), 0); dv.setUint32(4, 36 + bytes, true); out.set(ascii('WAVEfmt '), 8);
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
  out.set(ascii('data'), 36); dv.setUint32(40, bytes, true);
  for (let i = 0; i < stereo.length; i++) dv.setInt16(44 + 2 * i, stereo[i], true);
  return out;
}
