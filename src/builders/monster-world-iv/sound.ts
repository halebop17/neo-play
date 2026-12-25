// Monster World IV sound: every piece and effect recorded from the original's own sound program (mdrec.c, the Mega Drive's sound chips), cut, resampled and encoded as
// neo-monster4 recomp/sound/build.py does. The conversion is the same C code (mwconv.c); the cuts come from the release (build.json, numbers only).
import type { MwModule } from './wasm';

export type Cut = { cmd: string } & (
  | { how: 'endless'; s: number; L: number; e: number; na: number; nb: number }      // goes on until it is stopped: its beginning, then once around
  | { how: 'loop'; s: number; L: number; more: number; have: number; N: number; n: number }
  | { how: 'once'; have: number; n: number; gain: number; cut: number });

export interface SoundLists {
  gain: number;
  cuts: Cut[];
  /** name -> ADPCM-A / B, place and size in blocks of 256 bytes, SHA-1 */
  place: Record<string, ['a' | 'b', number, number, string]>;
  logo: number;
  size: number;
}

/** samples of the recording that a cut needs: also a measure of the work */
export const samples = (c: Cut) => (c.how === 'once' ? c.have : c.how === 'loop' ? Math.max(c.have, c.s + c.L) : c.s + c.L);

export class Recorder {
  private after: Uint8Array;
  constructor(private m: MwModule, rom: Uint8Array) {
    const p = m._malloc(rom.length);
    m.HEAPU8.set(rom, p);
    if (!(m._boot as (p: number, n: number) => number)(p, rom.length)) throw new Error('the sound program did not start');
    this.after = m.HEAPU8.slice();
  }
  /** one command from silence on: both channels averaged */
  private record(cmd: number, n: number): Float64Array {
    const m = this.m;
    m.HEAPU8.set(this.after); m.HEAPU8.fill(0, this.after.length);      // the machine as it was right after its start
    const p = m._malloc(4 * n);
    if ((m._record as (c: number, p: number, n: number) => number)(cmd, p, n) !== n) throw new Error(`sound ${cmd.toString(16)}: the recording is too short`);
    const o = new Float64Array(n), h = m.HEAP16;
    for (let i = 0, k = p >> 1; i < n; i++, k += 2) o[i] = (h[k] + h[k + 1]) / 2;
    m._free(p);
    return o;
  }
  private resample(x: Float64Array, n: number, gain: number): Int16Array {
    const m = this.m, p = m._malloc(8 * x.length), q = m._malloc(2 * n);
    m.HEAPF64.set(x, p >> 3);
    if (!(m._resample as (p: number, l: number, n: number, g: number, q: number) => number)(p, x.length, n, gain, q)) throw new Error('not enough memory for the sound');
    const o = m.HEAP16.slice(q >> 1, (q >> 1) + n);
    m._free(p); m._free(q);
    return o;
  }
  private encode(kind: 'a' | 'b', x: Int16Array): Uint8Array {
    const m = this.m, bytes = Math.ceil(x.length / 512) * 256, p = m._malloc(2 * x.length), r = m._malloc(bytes), db = m._malloc(8);
    m.HEAP16.set(x, p >> 1);
    if ((m._encode as (b: number, p: number, n: number, r: number, d: number) => number)(kind === 'b' ? 1 : 0, p, x.length, r, db) !== bytes) throw new Error('not enough memory for the sound');
    const o = m.HEAPU8.slice(r, r + bytes);
    m._free(p); m._free(r); m._free(db);
    if (kind === 'b') o[bytes - 1] &= 0xf0;                 // at the jump the chip starts anew and only then uses the last value of the old pass
    return o;
  }
  /** the encoded parts of one sound, by name as in SoundLists.place */
  make(c: Cut, gain: number): Record<string, Uint8Array> {
    const m = this.record(parseInt(c.cmd, 16), samples(c)), step = (i: number, n: number) => (i === n - 1 ? 1 : i * (1 / (n - 1)));
    const padded = (x: Int16Array) => { const o = new Int16Array(Math.ceil(x.length / 512) * 512); o.set(x, o.length - x.length); return o; };
    if (c.how === 'endless') {
      const { s, L, e } = c, x = m.slice(s, s + L);
      for (let i = 0; i < e; i++) { const r = step(i, e); x[L - e + i] = m[s + L - e + i] * (1 - r) + m[s - e + i] * r; }     // the end changes over to what comes before the start
      return { [`${c.cmd}<`]: this.encode('a', this.resample(m.subarray(0, s), c.na, gain)), [c.cmd]: this.encode('a', this.resample(x, c.nb, gain)) };
    }
    if (c.how === 'loop') {
      const { s, L, N, n } = c, e = 1323, x = new Float64Array(s + L), at = N - n;
      for (let i = 0; i < x.length; i++) x[i] = i < c.have ? m[i] : m[c.more + i - c.have];
      const before = x.slice(s - e, s);
      for (let i = 0; i < e; i++) { const r = step(i, e); x[s + L - e + i] = x[s + L - e + i] * (1 - r) + before[i] * r; }
      const y = this.resample(x, N, gain);
      return { [`${c.cmd}<`]: this.encode('b', padded(y.slice(0, at))), [c.cmd]: this.encode('b', y.slice(at)) };
    }
    const f = Math.min(220, c.have);
    for (let i = 0; i < f; i++) m[c.have - f + i] *= i === f - 1 ? 0 : 1 + i * (-1 / (f - 1));
    const y = this.resample(m, c.n, gain * c.gain);
    if (!c.cut) return { [c.cmd]: this.encode('a', y) };
    return { [`${c.cmd}+`]: this.encode('a', y.slice(c.cut)), [c.cmd]: this.encode('a', padded(y.slice(0, c.cut))) };
  }
}
