// Fantasy Zone's Neo Geo CD music: a port of neofantzone recomp/tools/snd_cd.py. Everything the cartridge plays on ADPCM-B becomes a CD-audio
// track, from the same recordings and cuts (sound-cuts.json), with the same gain:
//   once           one track, played once
//   loop + intro   track 1 = intro + one pass of the loop, track 2 = the loop repeated to >= loop_min seconds
//   loop           the loop track only
// then pad seconds of silence after each. Tracks are numbered from 02 in command order. The CD program's cdtab (compiled into it from
// snd_cd.py's cdtab.inc) holds each track's length in vblanks: checkCdtab makes sure this plan gives the same table.
// No page APIs here: the encode workers run trackWav.
import { wavFile } from '../core/neocd';
import { resamplePoly, toInt16 } from '../core/resample';
import { cutSamples, SOUND } from './sound';

const NEO_FPS = 24e6 / 4 / (384 * 264);                  // the Neo's vblank rate (59.1856 Hz)

export interface Track {
  /** CD track number, from 2 (track 1 is the data track) */
  n: number;
  cmd: string;
  /** indices into SOUND.cuts, played one after the other (intro + loop, or one cut) */
  cuts: number[];
  /** how many times that is repeated (loop tracks) */
  reps: number;
}

/** Python's round(): halves go to the even neighbour */
function roundEven(v: number): number {
  const r = Math.round(v);
  return r - v === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

const frames = (n48: number) => roundEven((n48 / SOUND.sr) * NEO_FPS);
const len = (i: number) => SOUND.cuts[i].to - SOUND.cuts[i].from;

/** the tracks and, per command, [first track, loop track or 0, first track's frames, loop track's frames] */
function plan(): { tracks: Track[]; table: Map<string, [number, number, number, number]> } {
  const parts = new Map<string, Record<string, number>>();
  SOUND.cuts.forEach((c, i) => {
    if (c.ch === 'B') parts.set(c.cmd, { ...parts.get(c.cmd), [c.part]: i });
  });
  const tracks: Track[] = [];
  const table = new Map<string, [number, number, number, number]>();
  const add = (cmd: string, cuts: number[], reps: number) => {
    tracks.push({ n: tracks.length + 2, cmd, cuts, reps });
    return tracks.length + 1;
  };
  for (const cmd of [...parts.keys()].sort()) {
    const p = parts.get(cmd)!;
    if (p.once !== undefined) {
      table.set(cmd, [add(cmd, [p.once], 1), 0, frames(len(p.once)), 0]);
      continue;
    }
    if (p.loop === undefined) throw new Error(`sound ${cmd}: no loop part`);
    const reps = Math.max(1, Math.ceil((SOUND.cd.loop_min * SOUND.sr) / len(p.loop)));
    if (p.intro !== undefined) {
      const t1 = add(cmd, [p.intro, p.loop], 1);
      const t2 = add(cmd, [p.loop], reps);
      table.set(cmd, [t1, t2, frames(len(p.intro) + len(p.loop)), frames(len(p.loop) * reps)]);
    } else {
      table.set(cmd, [0, add(cmd, [p.loop], reps), 0, frames(len(p.loop) * reps)]);
    }
  }
  return { tracks, table };
}

const PLAN = plan();
export const TRACKS = PLAN.tracks;
/** the release's CD numbers (sound-cuts.json): track and disc SHA-1s */
export const SOUND_CD = SOUND.cd;

/** cdtab as snd_cd.py writes it: per command 0x81-0xC6, 8 bytes: kind (0 Z80, 1 CD audio), first track (BCD), loop track (BCD, 0 = plays
 *  once), 0, first track's length in vblanks (.w), loop track's length (.w); big-endian as the 68000 reads it */
function cdtab(): Uint8Array {
  const out = new Uint8Array((0xc7 - 0x81) * 8);
  const bcd = (t: number) => ((t / 10) | 0) * 16 + (t % 10);
  for (let c = 0x81; c < 0xc7; c++) {
    const e = PLAN.table.get(c.toString(16).toUpperCase());
    if (!e) continue;
    const [t1, t2, f1, f2] = e, o = (c - 0x81) * 8, w = t1 ? f1 : f2;
    out.set([1, bcd(t1 || t2), t2 ? bcd(t2) : 0, 0, w >> 8, w & 255, f2 >> 8, f2 & 255], o);
  }
  return out;
}

/** Throws unless the CD program's track table matches these tracks (numbers and lengths): the game would cut tunes short or play silence. */
export function checkCdtab(prog: Uint8Array): void {
  const want = cdtab(), at = SOUND.cd.cdtab;
  const got = prog.subarray(at, at + want.length);
  for (let i = 0; i < want.length; i++) {
    if (got[i] !== want[i]) throw new Error(`The CD music tracks do not match the CD program (command ${(0x81 + (i >> 3)).toString(16)}): please report this`);
  }
  if (TRACKS.length !== SOUND.cd.tracks.length) throw new Error(`${TRACKS.length} CD music tracks, the release has ${SOUND.cd.tracks.length}`);
}

/** The recording commands each track needs (a track uses one recording) */
export function tracksOf(cmd: string): Track[] {
  return TRACKS.filter((t) => t.cmd === cmd);
}

/** One track as a CD-audio WAV (44.1 kHz, 16-bit stereo) from its command's recording (48 kHz mono, before the gain) */
export function trackWav(n: number, x: Float64Array): Uint8Array {
  const t = TRACKS[n - 2];
  if (!t || t.n !== n) throw new Error(`no CD track ${n}`);
  const segs = t.cuts.map((i) => cutSamples(SOUND.cuts[i], x));
  const one = segs.reduce((s, a) => s + a.length, 0);
  const x48 = new Float64Array(one * t.reps);
  let o = 0;
  for (let r = 0; r < t.reps; r++) for (const s of segs) { x48.set(s, o); o += s.length; }
  for (let i = 0; i < x48.length; i++) x48[i] *= SOUND.gain;
  const y = resamplePoly(x48, SOUND.cd.rate, SOUND.sr);
  const mono = toInt16(y);
  const stereo = new Int16Array(2 * (mono.length + SOUND.cd.pad * SOUND.cd.rate));   // then the silence pad
  for (let i = 0; i < mono.length; i++) stereo[2 * i] = stereo[2 * i + 1] = mono[i];
  return wavFile(stereo, SOUND.cd.rate);
}

export const trackName = (n: number) => `track${String(n).padStart(2, '0')}.wav`;
