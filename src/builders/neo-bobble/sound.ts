// Neo Bobble's sound, made from MAME recordings of the X68000 game (the player's disk image and X68000 BIOS): a port of neo-bobble
// recomp/tools/x68k_sound_build.py --x68k-music, with the cut points and lengths of the 0.5 release (bobble.json "sound").
//   effects: one recording with every effect cue in turn -> ADPCM-A samples (X68PCM.PCM) and the Z80 driver's table (X68Z80.Z80)
//   music:   one recording per music cue (from a fresh boot: a tune played after another one comes out slightly different) -> CD tracks
// The recordings are channel 0 of MAME's -wavwrite at 48 kHz. Python resampled with ffmpeg; here resample_poly (as scipy) is used.
import { encodeAdpcmA } from '../core/adpcm';
import { resamplePoly } from '../core/resample';

const SR = 48000;
// bb_sndcap.lua starts a cue 16 samples (0.33 ms) later in the recording than the release's capture script did (a few instructions more
// before the driver runs): the cuts move by as much, so they fall on the same points of the music as the release's
const LATE = 16;
const X68_FPS = 240 / (51.994678 - 47.761137);          // the X68000's frame rate in MAME (frames per emulated second)

export interface SoundPlan {
  effects: Record<string, number>;                        // cue (hex) -> its length in the release's recordings (seconds)
  music: Record<string, { type: 'loop' | 'oneshot'; a: [number, number] | null; b: [number, number] | null }>;
  gain: number;
  music_gain: number;
  cap: number;
  rate_a: number;
  boot_frame: number;
  cue_frame: number;
}

export interface RecordJob {
  /** 'effects' or the music cue (hex) */
  id: string;
  /** X68K_PLAN for bb_sndcap.lua: frame:cue,... */
  plan: string;
  /** X68K_END: the frame the run stops at */
  end: number;
  /** emulated seconds (for the progress bar) */
  seconds: number;
}

/** what to record: the effects in two runs (each with half of them, one after the other), each music cue in its own run */
export function recordJobs(s: SoundPlan): RecordJob[] {
  const jobs: RecordJob[] = [];
  const fx = Object.keys(s.effects).sort();
  const half = Math.ceil(fx.length / 2);
  [fx.slice(0, half), fx.slice(half)].forEach((group, g) => {
    let f = s.boot_frame;
    const plan: string[] = [];
    for (const c of group) {
      plan.push(`${f}:00`, `${f + s.cue_frame - s.boot_frame}:${c}`);
      f += 600;
    }
    jobs.push({ id: `effects${g + 1}`, plan: plan.join(','), end: f + 100, seconds: (f + 100) / X68_FPS });
  });
  for (const [cue, m] of Object.entries(s.music)) {
    const last = Math.max(...[m.a, m.b].filter((p): p is [number, number] => !!p).map((p) => p[1]));
    const need = last / SR + (m.type === 'loop' ? 10 : 0) + 1;
    const end = s.cue_frame + Math.ceil(need * X68_FPS) + 30;
    jobs.push({ id: cue, plan: `${s.boot_frame}:00,${s.cue_frame}:${cue}`, end, seconds: end / X68_FPS });
  }
  return jobs.sort((a, b) => b.seconds - a.seconds);
}

/** the emulated time of each injected cue, from the script's "INJ t=… vf=… cue=…" lines (the last time a cue was played) */
export function injections(log: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of log) {
    const r = /^INJ t=([\d.]+) vf=\d+ cue=([0-9A-F]{2})/.exec(l);
    if (r) m.set(r[2], parseFloat(r[1]));
  }
  return m;
}

function median(x: Int16Array, from: number, to: number): number {
  const s = Float64Array.from(x.subarray(Math.max(0, from), to)).sort();
  const n = s.length;
  if (!n) return 0;
  return n & 1 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** Python's round(): halves to even */
function roundHalfEven(v: number): number {
  const f = Math.floor(v), d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

// ------------------------------------------------------------------------------------------------------------------------ effects

export interface Effects {
  /** ADPCM-A samples, one after the other from address 0 */
  pcm: Uint8Array;
  /** the Z80 driver's cue table: 64 entries of 8 bytes (type, start lo/hi, end lo/hi, level, 0, 0), addresses in 256-byte units */
  table: Uint8Array;
}

export interface Recording {
  /** channel 0 of the recording, 48 kHz */
  pcm: Int16Array;
  /** the Lua script's printed lines */
  log: string[];
}

/** one effect cue, cut from the recording it is in -> ADPCM-A bytes and its volume level (or null: silent) */
export function encodeEffect(s: SoundPlan, c: string, rec: Recording): { data: Uint8Array; lvl: number } | null {
  const ch0 = rec.pcm;
  const RATE_A = s.rate_a;
  const t2 = injections(rec.log).get(c);
  if (t2 === undefined) throw new Error(`the recording has no effect ${c}`);
  const from = Math.trunc(t2 * SR) + LATE, to = Math.trunc((t2 + Math.min(s.cap, s.effects[c] + 0.1)) * SR) + LATE;
  const dc = median(ch0, Math.trunc((t2 - 1.5) * SR), Math.trunc(t2 * SR));
  const seg = new Float64Array(to - from);
  for (let i = 0; i < seg.length; i++) seg[i] = Math.max(-32768, Math.min(32767, Math.trunc(ch0[from + i] - dc)));
  const r = resamplePoly(seg, RATE_A, SR);
  let a = new Float64Array(r.length);
  for (let i = 0; i < r.length; i++) a[i] = Math.max(-32768, Math.min(32767, Math.round(r[i]))) / 32768;
  // trim the silence after the sound: 10 ms RMS envelope, end 30 ms after it last passes 0.0015, then a 30 ms fade
  const win = Math.trunc(0.01 * RATE_A), half = (win - 1) >> 1;
  const sq = new Float64Array(a.length + 1);
  for (let i = 0; i < a.length; i++) sq[i + 1] = sq[i] + a[i] * a[i];
  let lastOn = -1;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - half), hi = Math.min(a.length, i - half + win);
    if (Math.sqrt((sq[hi] - sq[lo]) / win) > 0.0015) lastOn = i;
  }
  if (lastOn < 0) return null;
  a = a.slice(0, lastOn + Math.trunc(0.03 * RATE_A));
  const f = Math.min(a.length, Math.trunc(0.03 * RATE_A));
  for (let i = 0; i < f; i++) a[a.length - f + i] *= f > 1 ? 1 - i / (f - 1) : 1;
  let peak = 0;
  for (const v of a) peak = Math.max(peak, Math.abs(v));
  const want = Math.min(0.95, s.gain * peak), stored = Math.min(0.95, want * 14);
  const k = stored / Math.max(1e-6, peak);
  const pcm16 = new Int16Array(Math.ceil(a.length / 512) * 512);
  for (let i = 0; i < a.length; i++) pcm16[i] = Math.trunc(a[i] * k * 32767);
  const lvl = Math.max(0, Math.min(31, 31 + roundHalfEven((20 * Math.log10(want / stored)) / 0.75)));
  return { data: encodeAdpcmA(pcm16), lvl };
}

/** the effects in cue order -> one block of samples from address 0 and the driver's table */
export function makeEffects(encoded: Map<string, { data: Uint8Array; lvl: number } | null>): Effects {
  const parts = [...encoded].filter(([, e]) => e).sort(([a], [b]) => parseInt(a, 16) - parseInt(b, 16))
    .map(([c, e]) => ({ cue: parseInt(c, 16), ...e! }));
  const pcm = new Uint8Array(parts.reduce((n, p) => n + p.data.length, 0));
  const table = new Uint8Array(64 * 8);
  let at = 0;
  for (const p of parts) {
    pcm.set(p.data, at);
    const start = at >> 8, end = start + (p.data.length >> 8) - 1;
    table.set([1, start & 255, start >> 8, end & 255, end >> 8, 0xc0 | p.lvl, 0, 0], p.cue * 8);
    at += p.data.length;
  }
  return { pcm, table };
}

/** X68PCM.PCM: the effects, then 0x80 (ADPCM-A silence) to 512 KB, with the intro's sound at its address */
export function makePcm(effects: Uint8Array, intro: Uint8Array, introAt: number): Uint8Array {
  if (effects.length > introAt) throw new Error(`the effects (${effects.length} bytes) run into the intro's sound`);
  const pcm = new Uint8Array(0x80000).fill(0x80);
  pcm.set(effects);
  pcm.set(intro, introAt);
  return pcm;
}

/** X68Z80.Z80: the port's driver with the effect table filled in, padded to the Z80's 64 KB */
export function makeZ80(driver: Uint8Array, table: Uint8Array): Uint8Array {
  const z = new Uint8Array(0x10000);
  z.set(driver);
  if (z.subarray(0x300, 0x500).some((v) => v)) throw new Error('z80.bin: the table area is not empty');
  z.set(table, 0x300);
  return z;
}

// ------------------------------------------------------------------------------------------------------------------------ music

export interface MusicPart {
  /** CD track number (2..) */
  track: number;
  /** 48 kHz mono samples (gain applied, clipped) */
  samples: Int16Array;
}

/** the CD track numbers of each music cue's parts: in cue order, part a then b, from track 2 */
export function trackNumbers(s: SoundPlan): Map<string, number> {
  const m = new Map<string, number>();
  let n = 2;
  for (const cue of Object.keys(s.music).sort()) for (const k of ['a', 'b'] as const) if (s.music[cue][k]) m.set(cue + k, n++);
  return m;
}

/** one music cue's recording -> its parts (10 s more after each nominal end: what follows when looping, silence after a one-shot) */
export function musicParts(s: SoundPlan, cue: string, ch0: Int16Array, log: string[]): MusicPart[] {
  const t = injections(log).get(cue);
  if (t === undefined) throw new Error(`the recording has no music cue ${cue}`);
  const m = s.music[cue], tracks = trackNumbers(s);
  const at = Math.trunc(t * SR) + LATE;
  const dc = median(ch0, Math.trunc((t - 3) * SR), Math.trunc(t * SR));
  const out: MusicPart[] = [];
  for (const k of ['a', 'b'] as const) {
    const p = m[k];
    if (!p) continue;
    const [a, b] = p;
    const len = b - a + 10 * SR;
    const samples = new Int16Array(len);
    for (let i = 0; i < len; i++) {
      const j = a + i;
      const tail = i >= b - a;
      if (tail && m.type !== 'loop') break;
      const v = at + j < ch0.length ? (ch0[at + j] - dc) * s.music_gain : 0;
      samples[i] = Math.trunc(Math.max(-32768, Math.min(32767, v)));
    }
    out.push({ track: tracks.get(cue + k)!, samples });
  }
  return out;
}

/** a 48 kHz mono part -> 44.1 kHz stereo (interleaved) for wavFile; mono goes to both channels at -3 dB, as ffmpeg's -ac 2 does */
export function cdAudio(samples: Int16Array): Int16Array {
  const r = resamplePoly(Float64Array.from(samples), 147, 160);
  const st = new Int16Array(2 * r.length);
  for (let i = 0; i < r.length; i++) st[2 * i] = st[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(r[i] * Math.SQRT1_2)));
  return st;
}

/** the last track: 3 s of silence ('stop' plays it) */
export function silentTrack(): Int16Array {
  return new Int16Array(44100 * 2 * 3);
}
