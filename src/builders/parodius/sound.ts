// Parodius V-ROM from the arcade sound board's recordings: a port of parodiusaes recomp/tools/snd_build.py (sounds, to_rate, main) and
// snd_loops.py (loop_part). The cuts (sample offsets), the gain and the rates come from the release build (sound-cuts.json, numbers only,
// made by tools/parodius/export_sound_cuts.py), so the layout matches the table compiled into the release's M1.
import { encodeAdpcmA, encodeAdpcmB } from '../core/adpcm';
import { resampleFFT, resamplePoly, toInt16 } from '../core/resample';
import cutsData from './sound-cuts.json';

export interface Cut {
  cmd: string;
  part: 'fx' | 'once' | 'intro' | 'loop';
  ch: 'A' | 'B';
  /** samples at 48 kHz from the command */
  from: number;
  to: number;
  /** loop: samples after the FFT resample; the crossfade into the stretch before `from` (equal power if pow) */
  n?: number;
  xfade?: number;
  pow?: number;
  /** the others: resample_poly's factors, and where the padding to whole 512-sample blocks goes */
  up?: number;
  down?: number;
  pad?: 'start' | 'end';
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
  /** seconds of recording each command needs after it is sent */
  record_seconds: Record<string, number>;
  cuts: Cut[];
  /** the release's table: per command and part, [start in its channel's part of the V-ROM, bytes] */
  table: Record<string, Record<string, [number, number]>>;
}

export const SOUND = cutsData as unknown as CutsFile;

/** a recording (MAME's -wavwrite: 16-bit stereo, 48 kHz) from the command on, its two channels averaged as snd_loops.py load() does;
 *  cueSeconds: the command's machine time (pdx_sndcap.lua's CUE line) */
export function fromCue(wav: Uint8Array, cueSeconds: number): Float64Array {
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (o: number) => String.fromCharCode(wav[o], wav[o + 1], wav[o + 2], wav[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('the recording is not a WAV file');
  let o = 12, ch = 0;
  while (o + 8 <= wav.length) {
    const id = tag(o), size = dv.getUint32(o + 4, true);
    if (id === 'fmt ') {
      ch = dv.getUint16(o + 10, true);
      const sr = dv.getUint32(o + 12, true), bits = dv.getUint16(o + 22, true);
      if (sr !== SOUND.sr || bits !== 16 || ch < 1 || ch > 2) throw new Error(`the recording is ${ch} ch ${sr} Hz ${bits} bit`);
    } else if (id === 'data' && ch) {
      const frames = Math.floor(Math.min(size, wav.length - o - 8) / (2 * ch)), at = Math.round(cueSeconds * SOUND.sr);
      if (at >= frames) throw new Error('the recording ends before its sound command');
      const x = new Float64Array(frames - at);
      for (let i = 0; i < x.length; i++) {
        const p = o + 8 + 2 * ch * (at + i);
        x[i] = ch === 2 ? (dv.getInt16(p, true) + dv.getInt16(p + 2, true)) / 2 : dv.getInt16(p, true);
      }
      return x;
    }
    o += 8 + size + (size & 1);
  }
  throw new Error('the recording has no samples');
}

/** the 48 kHz samples of one cut, before the gain (snd_build.py sounds(), snd_loops.py loop_part) */
export function cutSamples(c: Cut, x: Float64Array): Float64Array {
  if (c.to > x.length) throw new Error(`${c.cmd}: the recording is too short (${x.length} samples, need ${c.to})`);
  const a = x.slice(c.from, c.to);
  if (c.xfade) {
    const n = c.xfade;
    if (c.from < n || n < 2 || n > a.length) throw new Error(`${c.cmd}: bad crossfade in the cut list`);
    const step = 1 / (n - 1);
    for (let i = 0; i < n; i++) {
      const t = i === n - 1 ? 1 : i * step;               // numpy linspace(0, 1, n)
      const fo = c.pow ? Math.cos((t * Math.PI) / 2) : 1 - t, fi = c.pow ? Math.sin((t * Math.PI) / 2) : t;
      const j = a.length - n + i;
      a[j] = a[j] * fo + x[c.from - n + i] * fi;
    }
  }
  return a;
}

/** one cut (index into SOUND.cuts) from its command's recording (from the command on) -> its ADPCM bytes (snd_build.py to_rate, encode) */
export function encodeCut(index: number, x: Float64Array): Uint8Array {
  const S = SOUND, c = S.cuts[index];
  const seg = cutSamples(c, x);
  for (let k = 0; k < seg.length; k++) seg[k] *= S.gain;
  let y: Float64Array;
  if (c.part === 'loop') y = resampleFFT(seg, c.n!);
  else {
    const r = resamplePoly(seg, c.up!, c.down!), pad = (512 - (r.length % 512)) % 512;
    y = new Float64Array(r.length + pad);
    y.set(r, c.pad === 'start' ? pad : 0);
  }
  const pcm = toInt16(y);
  return c.ch === 'A' ? encodeAdpcmA(pcm) : encodeAdpcmB(pcm);
}

export interface SoundResult {
  vrom: Uint8Array;
  /** the V-ROM is byte for byte the release's */
  identical: boolean;
  /** cuts whose bytes differ from the release (MAME's float rounding differs by a last bit here and there): still playable */
  differs: string[];
}

/** the encoded cuts, in SOUND.cuts order -> the 16 MB V-ROM: ADPCM-A effects at 0, ADPCM-B music from b_base; throws if the layout
 *  differs from the release's (the M1 driver's table points into it) */
export async function assembleVrom(parts: Uint8Array[], sha1: (b: Uint8Array) => Promise<string>): Promise<SoundResult> {
  const S = SOUND;
  const vrom = new Uint8Array(S.vrom_size);
  const at = { A: 0, B: 0 };
  const layout: string[] = [], differs: string[] = [];
  for (let i = 0; i < S.cuts.length; i++) {
    const c = S.cuts[i], b = parts[i];
    if (!b) throw new Error(`sound ${c.cmd} ${c.part} was not made`);
    const o = at[c.ch], want = S.table[c.cmd]?.[c.part];
    if (!want || want[0] !== o || want[1] !== b.length) layout.push(`${c.cmd} ${c.part}`);
    const base = c.ch === 'A' ? 0 : S.b_base;
    if (base + o + b.length > (c.ch === 'A' ? S.b_base : S.vrom_size)) throw new Error('the sound does not fit the V-ROM');
    vrom.set(b, base + o);
    at[c.ch] += b.length;
    if ((await sha1(b)) !== c.sha1) differs.push(`${c.cmd} ${c.part}`);
  }
  if (layout.length) throw new Error(`The sound layout does not match the release (${layout.join(', ')}): please report this`);
  return { vrom, identical: (await sha1(vrom)) === S.vrom_sha1, differs };
}
