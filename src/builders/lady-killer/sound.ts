// Lady Killer's sound for the Neo Geo, made from MAME recordings of the player's ladykill.zip (public/mame/lk_sndcap.lua: one command each,
// written at frame cmd_frame, as the release's own recordings). The arithmetic follows neo-lady-killer recomp/tools step by step; the plan
// (lk.json "sound", from tools/lady-killer/export.py) holds the release's cut lengths, so every sample is exactly as long as the drivers'
// tables say (the M-ROM's and the CD's Z80 tables are the release's):
//   effects:  lk_sfx_pack.py: resampled to 18,518 Hz, cut from where the envelope rises, faded, stored at the release's level (ADPCM-A)
//   music:    snd_music.py (CD tracks: 44.1 kHz stereo, each with 10 s of what follows) and cart_audio.py (ADPCM-B at 22,050 Hz: an intro
//             sample and a loop sample cut to whole 512-sample blocks, or one sample for a piece that plays once)
import { encodeAdpcmA, encodeAdpcmB } from '../core/adpcm';
import { resampleFFT, resamplePoly } from '../core/resample';

export interface EffectPlan { cmd: string; len: number; stored: number; at: number; bytes: number; seconds: number }
export interface MusicPlan {
  cmd: string; seconds: number;
  once?: number; track?: number;                                     // a piece that plays once: its length (48 kHz samples), its CD track
  s0?: number; p?: number; n_loop?: number; intro_track?: number; loop_track?: number;   // intro length, loop length, loop at the cart's rate
}
export interface SoundPlan { rate_a: number; rate_b: number; effects: EffectPlan[]; music: MusicPlan[] }

const R = 48000, PAD = 10 * R;

/** a recording (mono 16-bit, 48 kHz) from the command on, as the release's tools load it: / 32768, the median taken off */
export function fromCommand(pcm: Int16Array, cmdFrame: number, fps: number): Float64Array {
  const hist = new Uint32Array(65536);
  for (const v of pcm) hist[v + 32768]++;
  const mid = (k: number) => { let n = 0; for (let i = 0; i < 65536; i++) { n += hist[i]; if (n > k) return i - 32768; } return 0; };
  const n = pcm.length;
  const median = (n & 1 ? mid(n >> 1) : (mid(n / 2 - 1) + mid(n / 2)) / 2) / 32768;
  const t0 = Math.floor((cmdFrame / fps) * R);
  if (t0 >= n) throw new Error('a recording is too short');
  const x = new Float64Array(n - t0);
  for (let i = 0; i < x.length; i++) x[i] = pcm[t0 + i] / 32768 - median;
  return x;
}

const trunc16 = (v: number) => Math.max(-32768, Math.min(32767, Math.trunc(v)));

/** numpy.linspace(1, 0, n) applied to the end of v */
function fadeOut(v: Float64Array, n: number): void {
  for (let i = 0; i < n; i++) v[v.length - n + i] *= n === 1 ? 1 : 1 - i / (n - 1);
}

/** one effect's recording (fromCommand) -> its ADPCM-A bytes, e.bytes long */
export function encodeEffect(s: SoundPlan, e: EffectPlan, x: Float64Array): Uint8Array {
  const y = resamplePoly(x, s.rate_a, R);
  const win = Math.floor(0.01 * s.rate_a), h = (win - 1) >> 1;
  let peak = 0;
  for (const a of y) peak = Math.max(peak, Math.abs(a));
  const th = Math.max(0.002, 0.03 * peak);
  // the first sample whose moving RMS passes the threshold: numpy.convolve(y², ones(win) / win, 'same') sums
  // y²[i + h - win + 1 .. i + h] with h = (win - 1) // 2
  let sum = 0, on = -1;
  const sq = (i: number) => (i >= 0 && i < y.length ? y[i] * y[i] : 0);
  for (let j = h - win + 1; j < h; j++) sum += sq(j);
  for (let i = 0; i < y.length; i++) {
    sum += sq(i + h);
    if (Math.sqrt(Math.max(0, sum / win)) > th) { on = i; break; }
    sum -= sq(i + h - win + 1);
  }
  if (on < 0) throw new Error(`effect ${e.cmd}: the recording is silent`);
  const v = new Float64Array(e.len);
  for (let i = 0; i < e.len; i++) v[i] = on + i < y.length ? y[on + i] : 0;
  fadeOut(v, Math.min(e.len, Math.floor(0.02 * s.rate_a)));
  let pk = 0;
  for (const a of v) pk = Math.max(pk, Math.abs(a));
  pk = Math.max(1e-6, pk);
  const pcm = new Int16Array(Math.ceil(e.len / 512) * 512);
  for (let i = 0; i < e.len; i++) pcm[i] = trunc16((v[i] / pk) * e.stored * 32767);
  const out = encodeAdpcmA(pcm);
  if (out.length !== e.bytes) throw new Error(`effect ${e.cmd}: ${out.length} bytes, the driver's table has ${e.bytes}`);
  return out;
}

/** a piece of music's recording (fromCommand) -> from its first sound on (as snd_music.py / cart_audio.py) */
export function fromOnset(x: Float64Array): Float64Array {
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > 0.003) return x.subarray(i);
  throw new Error('a piece of music came out silent');
}

function part(x: Float64Array, from: number, n: number): Float64Array {
  const o = new Float64Array(n);
  o.set(x.subarray(from, Math.min(x.length, from + n)));
  return o;
}

/** cart_audio.py enc_b: ADPCM-B at full scale (the M-ROM's table holds each sample's volume) */
function encB(y: Float64Array): Uint8Array {
  const n = Math.ceil(y.length / 512) * 512;
  let peak = 0;
  for (const a of y) peak = Math.max(peak, Math.abs(a));
  peak = Math.max(1e-6, peak);
  const pcm = new Int16Array(n);
  for (let i = 0; i < y.length; i++) pcm[i] = trunc16((y[i] / peak) * 0.9 * 32767);
  return encodeAdpcmB(pcm);
}

/** the cartridge's samples of one piece, in the M-ROM table's order: [once] or [intro?, loop] */
export function cartSamples(s: SoundPlan, m: MusicPlan, x: Float64Array): Uint8Array[] {
  const toRate = (y: Float64Array) => resamplePoly(y, s.rate_b, R);
  if (m.once) return [encB(toRate(part(x, 0, m.once)))];
  const out: Uint8Array[] = [];
  if (m.s0! > 0) out.push(encB(toRate(part(x, 0, m.s0!))));
  out.push(encB(resampleFFT(part(x, m.s0!, m.p!), m.n_loop!)));
  return out;
}

/** snd_music.py write_cd: 48 kHz -> 44.1 kHz, 16-bit (truncated, as numpy's astype), the same on both channels */
function cdTrack(y: Float64Array): Int16Array {
  const r = resamplePoly(y, 147, 160), st = new Int16Array(2 * r.length);
  for (let i = 0; i < r.length; i++) st[2 * i] = st[2 * i + 1] = trunc16(r[i] * 32767);
  return st;
}

/** the CD tracks of one piece: [track number, 44.1 kHz stereo] */
export function cdTracks(m: MusicPlan, x: Float64Array): [number, Int16Array][] {
  if (m.once) {
    const y = new Float64Array(m.once + PAD);
    y.set(x.subarray(0, m.once));
    return [[m.track!, cdTrack(y)]];
  }
  const out: [number, Int16Array][] = [];
  if (m.intro_track) out.push([m.intro_track, cdTrack(part(x, 0, m.s0! + PAD))]);
  out.push([m.loop_track!, cdTrack(part(x, m.s0!, m.p! + PAD))]);
  return out;
}

/** track 02: 2 s of silence (the CD's "stop") */
export const silentTrack = () => new Int16Array(2 * Math.ceil((2 * R * 147) / 160));

export const trackName = (n: number) => `track${String(n).padStart(2, '0')}.wav`;

/** the effects in command order -> LKPCM.PCM (also the start of the cartridge's V-ROM) */
export function effectsPcm(s: SoundPlan, fx: Map<string, Uint8Array>): Uint8Array {
  const total = s.effects.reduce((n, e) => n + e.bytes, 0), out = new Uint8Array(total);
  for (const e of s.effects) out.set(fx.get(e.cmd)!, e.at);
  return out;
}

/** the cartridge's V-ROM: effects, the music from bAt (pieces in command order), the intro's sample at introAt, zeros to len */
export function makeV1(s: SoundPlan, pcm: Uint8Array, music: Map<string, Uint8Array[]>, intro: Uint8Array,
  at: { vrom_b_at: number; vrom_b_len: number; intro_at: number; v1_len: number }): Uint8Array {
  const v = new Uint8Array(at.v1_len);
  v.set(pcm, 0);
  let o = at.vrom_b_at;
  for (const m of [...s.music].sort((a, b) => (a.cmd < b.cmd ? -1 : 1))) for (const d of music.get(m.cmd)!) { v.set(d, o); o += d.length; }
  if (o - at.vrom_b_at !== at.vrom_b_len) throw new Error(`the music came out ${o - at.vrom_b_at} bytes, the M-ROM's table has ${at.vrom_b_len}`);
  v.set(intro, at.intro_at);
  return v;
}
