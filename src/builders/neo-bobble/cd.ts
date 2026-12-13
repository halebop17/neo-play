// Neo Bobble's Neo Geo CD disc, as neo-bobble recomp/tools/x68k_neocd_build.py writes it: the data track x68.bin (the files below on an
// ISO 9660 disc, in this order), x68.cue and README.txt; the music tracks music_02.wav .. come from the sound step.
import { cueSheet, iplText, isoImage, mode1Raw, SNK_FILES, type DiscFile } from '../core/neocd';

export const CD_FOLDER = 'NeoBobble_NeoGeoCD';

export interface DiscParts {
  prog: Uint8Array;
  fix: Uint8Array;
  pcm: Uint8Array;
  z80: Uint8Array;
  big: Uint8Array;
  spr: Uint8Array;
  intro: Uint8Array;
}

/** ipl: bobble.json "ipl" ([name, bank, hex offset]) */
export function buildDisc(c: DiscParts, ipl: [string, string, string][], tracks: number): { bin: Uint8Array; cue: string } {
  const game: DiscFile[] = [
    { name: 'X68PROG.PRG', data: c.prog },
    { name: 'X68FIX.FIX', data: c.fix },
    { name: 'X68PCM.PCM', data: c.pcm },
    { name: 'X68Z80.Z80', data: c.z80 },
    { name: 'X68BIG.PRG', data: c.big },
    { name: 'X68SPR0.SPR', data: c.spr },
    { name: 'X68INTRO.PRG', data: c.intro },
  ];
  const iplTxt = iplText(ipl.map(([n, b, o]) => [n, parseInt(b, 10), parseInt(o, 16)]));
  const iso = isoImage([...SNK_FILES, { name: 'IPL.TXT', data: iplTxt }, ...game],
    { volume: 'X68BUBBLE', recordDate: [126, 10, 10, 12, 0, 0, 0], volumeDate: '2026101100000000' });
  const wavs = Array.from({ length: tracks }, (_, i) => trackName(i + 2));
  return { bin: mode1Raw(iso), cue: cueSheet('x68.bin', wavs) };
}

export const trackName = (n: number) => `music_${String(n).padStart(2, '0')}.wav`;

/** the intro's tiles (cartridge C1 / C2 layout) -> the CD's .SPR layout (per 4 bytes: C1 odd, C1 even, C2 odd, C2 even) */
export function sprOf(c1: Uint8Array, c2: Uint8Array): Uint8Array {
  const t = new Uint8Array(2 * c1.length);
  for (let i = 0, o = 0; i < c1.length; i += 2, o += 4) { t[o] = c1[i + 1]; t[o + 1] = c1[i]; t[o + 2] = c2[i + 1]; t[o + 3] = c2[i]; }
  return t;
}

export function readme(version: string, status: string): Uint8Array {
  return new TextEncoder().encode(`BUBBLE BOBBLE (X68000) for Neo Geo CD   -   VERSION ${version}
=========================================================================

${status}
CHANGES
  0.5:    a short "halebop presents" intro after loading (about 3 seconds, with sound). Press A, B, C, D or START to skip it.
  Beta 3: characters, bubbles and items were invisible in the FBNeo emulator (only the walls and text showed). Fixed.
  Beta 2: on a Neo Geo CD top loader with an SD Loader, the game went back to the loader menu during the loading screen. Fixed.

An unofficial port of the X68000 version of Bubble Bobble to the Neo Geo CD. It runs the original X68000 68000 program on the Neo Geo CD and
converts its video every frame (playfield, sprites, text, palettes). The music is the X68000's own FM music, recorded and played as CD audio;
the sound effects are the X68000's effects, played through the Neo Geo's ADPCM-A.

HOW TO RUN
  * Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, ...): copy this whole folder and mount x68.cue.
  * Burn it as a disc: open x68.cue in the burning program (data track x68.bin, MODE1/2352, plus the audio tracks music_02.wav ... music_27.wav).
  * Emulator: MAME "neocdz" with your own Neo Geo CD BIOS:   mame neocdz -cdrom x68.cue
  * The Neo Geo CD BIOS is NOT included.
  * Loading takes a while (the BIOS reads the whole game into RAM).

CONTROLS (Neo Geo CD pad)
  D-pad = move      A = blow bubble (also coin / start)      B = jump      START = pause
  The X68000's start menu is skipped (1 PLAYER is chosen by itself).
  Two players: pad 2 works the same way; press START (or A) on pad 2 to join (untested).

KNOWN ISSUES
  * A short sprite flicker on Bub can happen now and then.
  * Music loops restart through the CD drive, so a loop can have a tiny gap or jump at its restart point. Stop cues cut the music instead of fading it.
  * The game's second sound set (some special moments) plays the normal sounds instead; sound effects longer than 4 seconds are cut short.
  * The game runs at the X68000's speed (55.5 frames per second): one Neo Geo frame in 16 is skipped on purpose.
  * High scores are not saved.

FEEDBACK WANTED (please include)
  Hardware (original Neo Geo CD front/top loader, CDZ, ...), loader or drive (e.g. NeoSD / SD Loader and its version), BIOS version, what happened
  and where (level number, scene), whether it boots at all, whether the game runs too slow, glitches, sound problems (also any strange extra sounds), dots or "snow" on
  the screen. A phone video is very helpful; a photo of the red crash screen if you see one.

CREDITS / NOTES
  Bubble Bobble is (c) Taito. The X68000 version was developed by Dempa. This is an unofficial fan project; it is not endorsed by Taito, Dempa or SNK.
`);
}
