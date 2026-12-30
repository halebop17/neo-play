// Ghouls'n Ghosts' sound for the Neo Geo CD, made from MAME recordings of the player's ROM (the arcade's sound board: Z80, YM2151, OKI).
// The plan (gng.json "sound") is made by tools/neo-ghouls/export.py from the same recordings and the release's own sounds:
//   effects: one recording per sound (command at frame 150): resampled to the ADPCM-A rate, cut where the release's cut is, faded as
//            neo-ghouls recomp/tools/sfx_pack.py fades it, at the release's level -> GNGPCM.PCM (the release's layout: the driver's table fits)
//   music:   one recording per CD track, cut to the album track's length, at its loudness, with its fade (looping tunes), 10 s of silence after
//   jingle:  the credit jingle (track 27) as an ADPCM-A sample after the intro's, then the port's two beeps (GNGINTRO.PCM)
// The recordings are 48 kHz mono (MAME's -wavwrite of the ghouls set). The arithmetic follows export.py step by step (numpy / scipy).
import { encodeAdpcmA } from '../core/adpcm';
import { resampleFFT, resamplePoly, toInt16 } from '../core/resample';

export interface EffectPlan { cmd: string; n48: number; at: number; len: number; fin: number; fout: number; xf: number; peak: number }
export interface MusicPlan { track: number; cmd: string; end: number; at: number; n48: number; len: number; gain: number; fade_at: number; fade: number[] }
export interface SoundPlan {
  cmd_frame: number;
  rec_end: number;
  a48: number;
  rate_a: number;
  fade_win: number;
  /** the credit jingle's start in track 27 (44.1 kHz samples) and its length as ADPCM-A */
  jingle_at: number;
  jingle_len: number;
  effects: EffectPlan[];
  music: MusicPlan[];
}

const CPS1_FPS = 59.637;                                   // MAME's frames per emulated second for the ghouls set

export interface RecordJob { id: string; seq: string; end: number; seconds: number }

/** what to record: one run per effect (just long enough), one per CD track */
export function recordJobs(s: SoundPlan): RecordJob[] {
  const jobs: RecordJob[] = [];
  for (const e of s.effects) {
    const end = Math.min(s.rec_end, Math.ceil(((s.a48 + e.n48) / 48000) * CPS1_FPS) + 30);
    jobs.push({ id: `fx${e.cmd}`, seq: `${s.cmd_frame}:${e.cmd}`, end, seconds: end / CPS1_FPS });
  }
  for (const m of s.music) jobs.push({ id: `mu${m.track}`, seq: `${s.cmd_frame}:${m.cmd}`, end: m.end, seconds: m.end / CPS1_FPS });
  return jobs.sort((a, b) => b.seconds - a.seconds);
}

/** numpy.linspace(a, b, n) */
function linspace(a: number, b: number, n: number): Float64Array {
  const y = new Float64Array(n);
  if (n === 1) { y[0] = a; return y; }
  const step = (b - a) / (n - 1);
  for (let i = 0; i < n; i++) y[i] = i * step + a;
  y[n - 1] = b;
  return y;
}

function slice48(x: Int16Array, from: number, n: number): Float64Array {
  if (from + n > x.length) throw new Error('a recording is too short');
  return Float64Array.from(x.subarray(from, from + n));
}

/** one effect's recording -> its ADPCM-A bytes (a whole number of 256-byte blocks) */
export function encodeEffect(s: SoundPlan, e: EffectPlan, x: Int16Array): Uint8Array {
  const y = resamplePoly(slice48(x, s.a48, e.n48), 9259, 24000);
  const v = new Float64Array(e.len);
  for (let i = 0; i < e.len; i++) v[i] = y[e.at + i] / 32768;
  const mul = (from: number, w: Float64Array) => { for (let i = 0; i < w.length; i++) v[from + i] *= w[i]; };
  if (e.xf) { const n = Math.min(e.xf, e.len); mul(e.len - n, linspace(1, 0, n)); }
  mul(e.len - e.fout, linspace(1, 0, e.fout));
  if (e.fin) mul(0, linspace(0, 1, e.fin));
  let peak = 0;
  for (const a of v) peak = Math.max(peak, Math.abs(a));
  peak = Math.max(1e-6, peak);
  const pcm = new Int16Array(Math.ceil(e.len / 512) * 512);
  for (let i = 0; i < e.len; i++) pcm[i] = Math.trunc((v[i] / peak) * e.peak * 32767);
  return encodeAdpcmA(pcm);
}

/** the effects in command order -> GNGPCM.PCM; checks each one lands where the driver's table (z80.bin at 0x300) says */
export function makePcm(parts: Map<string, Uint8Array>, z80: Uint8Array): Uint8Array {
  const cmds = [...parts.keys()].sort();
  const pcm = new Uint8Array(cmds.reduce((n, c) => n + parts.get(c)!.length, 0));
  let at = 0;
  for (const c of cmds) {
    const d = parts.get(c)!, e = 0x300 + 8 * (parseInt(c, 16) - 0x20);
    const start = z80[e + 1] | (z80[e + 2] << 8), end = z80[e + 3] | (z80[e + 4] << 8);
    if (start !== at >> 8 || end !== (at + d.length >> 8) - 1) throw new Error(`effect ${c} does not fit the driver's table`);
    pcm.set(d, at);
    at += d.length;
  }
  return pcm;
}

/** one CD track's recording -> 44.1 kHz stereo (interleaved), without the silence after it */
export function musicTrack(s: SoundPlan, m: MusicPlan, x: Int16Array): Int16Array {
  const r = resamplePoly(slice48(x, m.at, m.n48), 147, 160);
  const z = new Float64Array(m.len);
  for (let i = 0; i < m.len; i++) z[i] = r[i] * m.gain;
  if (m.fade.length) {
    const f = [...m.fade, 0], last = f.length - 1;
    for (let i = m.fade_at; i < m.len; i++) {
      const pos = (i - m.fade_at) / s.fade_win;
      let g: number;
      if (pos >= last) g = f[last];
      else { const j = Math.floor(pos); g = (f[j + 1] - f[j]) * (pos - j) + f[j]; }
      z[i] *= g;
    }
  }
  const v = toInt16(z);
  const st = new Int16Array(2 * m.len);
  for (let i = 0; i < m.len; i++) st[2 * i] = st[2 * i + 1] = v[i];
  return st;
}

/** a CD track: the music, then 10 s of silence (the BIOS's track timer must outlast the music: neocd_build.py) */
export function withSilence(st: Int16Array): Int16Array {
  const o = new Int16Array(st.length + 2 * 10 * 44100);
  o.set(st);
  return o;
}

/** trackend.wav: 2 s of silence after the last music track */
export const endTrack = () => new Int16Array(2 * 2 * 44100);

/** GNGINTRO.PCM: the intro's sample; the credit jingle (track 27 from jingle_at, its left channel) as ADPCM-A, FFT-resampled, through a soft
 *  limiter, peak -2 dB; the invincibility beeps (beeps.bin) */
export function introPcm(s: SoundPlan, intro: Uint8Array, track27: Int16Array, beeps: Uint8Array): Uint8Array {
  const n = (track27.length >> 1) - s.jingle_at;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = track27[2 * (s.jingle_at + i)] / 32768;
  const r = resampleFFT(y, s.jingle_len);
  let peak = 0;
  for (const a of r) peak = Math.max(peak, Math.abs(a));
  const K = 0.7943282347242815;                            // 10 ** (-2 / 20), as Python has it
  const q = new Float64Array(r.length);
  for (let i = 0; i < r.length; i++) q[i] = ((Math.tanh((3 * r[i]) / peak) / Math.tanh(3)) * K) * 32767;
  const j = encodeAdpcmA(toInt16(q));
  const out = new Uint8Array(intro.length + j.length + beeps.length);
  out.set(intro); out.set(j, intro.length); out.set(beeps, intro.length + j.length);
  return out;
}
