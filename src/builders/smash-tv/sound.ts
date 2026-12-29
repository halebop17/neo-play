// Smash TV's sound for the Neo Geo CD, from MAME recordings of the player's ROMs (public/mame/stv_sndcap.lua): what to record, and the CD
// tracks. The same arithmetic as the port's recomp/neocd/snd_build.py; the effects are made by snd_build.py itself (driver.py sound).
import { toInt16 } from '../core/resample';

const RATE = 48000, CD_RATE = 44100;
/** a CD track's length; the game starts it again after 350 s */
const TRACK_S = 360;
/** MAME's neocdz plays the ADPCM-A samples at 0.456 of the arcade's level and CD audio at 0.5: this keeps the arcade's balance */
const MUSIC_GAIN = 0.91;

/** the CD tracks from track 2: the sound board's command, and whether it fades in as at a game's start */
export const TRACKS: { cmd: string; fade?: boolean }[] = [
  { cmd: '01' }, { cmd: '02' }, { cmd: '03', fade: true }, { cmd: '04' }, { cmd: '05' }, { cmd: '06', fade: true }, { cmd: '09' },
  { cmd: '0a' }, { cmd: '0d' }, { cmd: '0e' }, { cmd: '0e', fade: true }, { cmd: '0f' },
];
export const trackName = (i: number) => `track_${String(i + 2).padStart(2, '0')}.wav`;

const EFFECTS = ('30 31 32 33 34 35 36 37 38 39 3a 3b 3c 3d 3e 3f 50 51 52 53 54 55 56 57 58 59 5a 5b 80 81 82 83 84 85 8a 91 92 95 9a 9c 9d 9e 9f '
  + 'a0 a2 a3 a4 a6 a8 aa ad ae af b0 b3 b5 c0 c2 c3 c4 c5 c9 ca cb cf').split(' ');

export interface RecordJob { env: Record<string, string>; /** effects: snd_build.py's name for it */ name?: 'sfx' | 'sus'; /** index in TRACKS */ track?: number; seconds: number }

export function recordJobs(): RecordJob[] {
  return [
    { name: 'sfx', env: { SND_LIST: EFFECTS.map((c) => `${c}:6`).join(), SND_DEV: '1', SND_YMLOG: '/ym.txt' }, seconds: 460 },
    { name: 'sus', env: { SND_LIST: '8b:30,b2:40', SND_YMLOG: '/ym.txt' }, seconds: 100 },
    ...TRACKS.map(({ cmd, fade }, track): RecordJob => ({
      track, seconds: 395, env: fade ? { SND_LIST: `a0:5,9f:8,${cmd}:${TRACK_S + 2}`, SND_FADE: '1' } : { SND_LIST: `${cmd}:${TRACK_S + 2}` },
    })),
  ];
}

/** when the recording's last command was sent (seconds) */
export function commandTime(log: string[]): number {
  const t = log.map((l) => /^SND code=\w+ t=([\d.]+)/.exec(l)).filter(Boolean).pop();
  if (!t) throw new Error('the arcade\'s sound board did not start');
  return parseFloat(t[1]);
}

function i0(x: number): number {
  let s = 1, t = 1;
  for (let k = 1; t > 1e-17 * s; k++) { t *= (x / (2 * k)) ** 2; s += t; }
  return s;
}

/** 48 -> 44.1 kHz as ffmpeg's aresample=filter_size=64:cutoff=0.97 (libswresample: windowed sinc, Kaiser 9, 147 phases, each summing to 1) */
export function to44k(x: Float64Array): Float64Array {
  const P = CD_RATE / 300, STEP = RATE / 300;
  const factor = (CD_RATE * 0.97) / RATE, taps = Math.ceil(Math.ceil(64 / factor) / 2) * 2, centre = (taps - 1) >> 1;
  const h = Array.from({ length: P }, (_, ph) => {
    const row = new Float64Array(taps);
    let sum = 0;
    for (let i = 0; i < taps; i++) {
      const v = Math.PI * (i - centre - ph / P) * factor, w = (2 * v) / (factor * taps * Math.PI);
      sum += row[i] = (v === 0 ? 1 : Math.sin(v) / v) * i0(9 * Math.sqrt(Math.max(1 - w * w, 0)));
    }
    return row.map((v) => v / sum);
  });
  const out = new Float64Array(Math.floor((x.length * P) / STEP));
  for (let n = 0; n < out.length; n++) {
    const at = n * STEP, from = Math.floor(at / P) - centre, row = h[at % P];
    let s = 0;
    for (let i = Math.max(0, -from); i < taps && from + i < x.length; i++) s += x[from + i] * row[i];
    out[n] = s;
  }
  return out;
}

/** a tune's recording (48 kHz mono) and the time of its command -> the CD track's samples (stereo) */
export function musicTrack(pcm: Int16Array, t: number): Int16Array {
  const at = Math.floor(t * RATE), n = TRACK_S * RATE;
  if (pcm.length < at + n) throw new Error('a recording is too short');
  const quiet = pcm.slice(at - RATE / 2, at).sort(), rest = (quiet[RATE / 4 - 1] + quiet[RATE / 4]) / 2;     // the board's level at rest
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = (pcm[at + i] - rest) * MUSIC_GAIN;
  const y = toInt16(to44k(x)), st = new Int16Array(2 * y.length);
  for (let i = 0; i < y.length; i++) st[2 * i] = st[2 * i + 1] = y[i];
  return st;
}
