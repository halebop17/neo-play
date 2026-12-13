// Fantasy Zone V-ROM from the arcade sound board's recordings: a port of neofantzone recomp/tools/snd_build.py.
// The cuts (sample offsets), the gain and the rates come from the release build (sound-cuts.json, numbers only, made by
// tools/fantasy-zone/export_sound_cuts.py), so the layout matches the table compiled into the release's M1.
import { encodeAdpcmA, encodeAdpcmB } from '../core/adpcm';
import { resampleFFT, resamplePoly, toInt16 } from '../core/resample';
import cutsData from './sound-cuts.json';

export interface Cut {
  cmd: string;
  part: 'intro' | 'loop' | 'once' | 'fx';
  ch: 'A' | 'B';
  from: number;
  to: number;
  blocks?: number;
  xfade?: number;
  /** SHA-1 of its bytes in the release */
  sha1: string;
}

interface CutsFile {
  vrom_sha1: string;
  sr: number;
  gain: number;
  rate_a: number;
  rate_b: number;
  b_base: number;
  vrom_size: number;
  /** seconds of recording each command needs */
  record_seconds: Record<string, number>;
  cuts: Cut[];
  /** the release's table: per command and part, [start, end] in 256-byte units */
  table: Record<string, Record<string, [number, number]>>;
  /** the Neo Geo CD (cd-tracks.ts): cdtab's address in the CD program, the release's tracks and disc (SHA-1), the ADPCM-A bytes on the disc */
  cd: { cdtab: number; loop_min: number; pad: number; rate: number; pcm_bytes: number; tracks: string[]; disc_sha1: string };
}

export const SOUND = cutsData as unknown as CutsFile;

/** A 16-bit mono WAV -> samples as float64 (MAME -wavwrite, 48 kHz) */
export function readWav(data: Uint8Array, rate = SOUND.sr): Float64Array {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tag = (o: number) => String.fromCharCode(data[o], data[o + 1], data[o + 2], data[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file');
  let o = 12, fmt = false;
  while (o + 8 <= data.length) {
    const id = tag(o), size = dv.getUint32(o + 4, true);
    if (id === 'fmt ') {
      const ch = dv.getUint16(o + 10, true), sr = dv.getUint32(o + 12, true), bits = dv.getUint16(o + 22, true);
      if (ch !== 1 || sr !== rate || bits !== 16) throw new Error(`WAV is ${ch} ch ${sr} Hz ${bits} bit, expected mono ${rate} Hz 16 bit`);
      fmt = true;
    } else if (id === 'data' && fmt) {
      const n = Math.min(size, data.length - o - 8) >> 1;
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = dv.getInt16(o + 8 + 2 * i, true);
      return x;
    }
    o += 8 + size + (size & 1);
  }
  throw new Error('WAV has no data');
}

/** the 48 kHz samples of one cut, before the gain (snd_build.py segments()) */
export function cutSamples(c: Cut, x: Float64Array): Float64Array {
  if (c.to > x.length) throw new Error(`${c.cmd}: the recording is too short (${x.length} samples, need ${c.to})`);
  const a = x.slice(c.from, c.to);
  if (c.xfade) {
    if (c.from < c.xfade || c.xfade < 2) throw new Error(`${c.cmd}: bad crossfade in the cut list`);                                          // noise loop: the tail crossfades into what comes before the start
    const xf = c.xfade, step = 1 / (xf - 1);
    for (let i = 0; i < xf; i++) {
      const r = i === xf - 1 ? 1 : i * step;               // numpy linspace(0, 1, xf)
      const j = a.length - xf + i;
      a[j] = a[j] * (1 - r) + x[c.from - xf + i] * r;
    }
  }
  return a;
}

export interface SoundResult {
  vrom: Uint8Array;
  /** the V-ROM is byte for byte the release's */
  identical: boolean;
  /** cuts whose bytes differ from the release (MAME's float rounding differs by a last bit here and there): still playable */
  differs: string[];
  /** cuts whose position or length differs from the release's table: the M1 driver would play them wrong */
  layoutErrors: string[];
}

/** one cut (index into SOUND.cuts) from its command's recording -> its ADPCM bytes (snd_build.py main(), per segment) */
export function encodeCut(index: number, x: Float64Array): Uint8Array {
  const S = SOUND, c = S.cuts[index];
  const seg = cutSamples(c, x);
  for (let k = 0; k < seg.length; k++) seg[k] *= S.gain;
  const rate = c.ch === 'A' ? S.rate_a : S.rate_b;
  let y = resamplePoly(seg, Math.round(rate * 10), S.sr * 10);
  if (c.part === 'intro') {                                // exactly the aligned number of blocks
    const n = c.blocks! * 512, z = new Float64Array(n);
    z.set(y.subarray(0, Math.min(n, y.length)));
    y = z;
  } else if (c.part === 'loop') {                          // a whole number of blocks
    y = resampleFFT(y, Math.max(1, Math.round(y.length / 512)) * 512);
  }
  const pcm = toInt16(y);
  return c.ch === 'A' ? encodeAdpcmA(pcm) : encodeAdpcmB(pcm);
}

/** the encoded cuts, in SOUND.cuts order -> the 16 MB V-ROM: ADPCM-A effects at 0, ADPCM-B music from b_base */
export async function assembleVrom(parts: Uint8Array[], sha1: (b: Uint8Array) => Promise<string>): Promise<SoundResult> {
  const S = SOUND;
  const vrom = new Uint8Array(S.vrom_size);
  const at = { A: 0, B: S.b_base };
  const layoutErrors: string[] = [], differs: string[] = [];
  for (let i = 0; i < S.cuts.length; i++) {
    const c = S.cuts[i], b = parts[i], o = at[c.ch];
    if (c.ch === 'A' && o + b.length > S.b_base) throw new Error(`ADPCM-A: more than the ${S.b_base} bytes before the music`);
    if (o + b.length > S.vrom_size) throw new Error('V-ROM: more than 16 MB');
    vrom.set(b, o);
    at[c.ch] += b.length;
    const want = S.table[c.cmd]?.[c.part], got = [o >> 8, (o + b.length - 1) >> 8];
    if (!want || want[0] !== got[0] || want[1] !== got[1]) layoutErrors.push(`${c.cmd} ${c.part}: ${got} != ${want}`);
    else if ((await sha1(b)) !== c.sha1) differs.push(`${c.cmd} ${c.part}`);
  }
  vrom.fill(0x80, at.A, S.b_base);
  const identical = !layoutErrors.length && (await sha1(vrom)) === S.vrom_sha1;
  return { vrom, identical, differs, layoutErrors };
}

/** everything in one thread (the Node test; the builder spreads encodeCut over workers) */
export async function buildVrom(recordings: Map<string, Float64Array>, sha1: (b: Uint8Array) => Promise<string>): Promise<SoundResult> {
  const parts = SOUND.cuts.map((c, i) => {
    const x = recordings.get(c.cmd);
    if (!x) throw new Error(`no recording for sound command ${c.cmd}`);
    return encodeCut(i, x);
  });
  return assembleVrom(parts, sha1);
}
