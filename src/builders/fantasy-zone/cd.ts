// Fantasy Zone's Neo Geo CD disc, as neofantzone recomp/tools/neocd_build.py and fz_release.py make it: the data track fz.bin (the game's
// files on an ISO 9660 disc), fz.cue, README.txt; the music tracks come from cd-tracks.ts. The disc writer is the shared core/neocd.ts.
import { cueSheet, iplText, isoImage, mode1Raw, SNK_FILES, sprFiles, type DiscFile } from '../core/neocd';
import { trackName, TRACKS } from './cd-tracks';
import { readmeText } from './package';
import { SOUND } from './sound';

export const CD_FOLDER = 'FantasyZone_NeoGeoCD';

export interface CdParts {
  /** the CD program (buildCdProgram) */
  prog: Uint8Array;
  s1: Uint8Array;
  /** the cartridge's M1: the disc holds its first 64 KB (the Z80's RAM) */
  m1: Uint8Array;
  /** the cartridge's V-ROM: the disc holds its ADPCM-A effects (the music is CD audio) */
  v1: Uint8Array;
  c1: Uint8Array;
  c2: Uint8Array;
}

/** fz.bin (raw MODE1/2352) and fz.cue */
export function buildDisc(c: CdParts): { bin: Uint8Array; cue: string } {
  if (c.prog.length !== 0x100000 || String.fromCharCode(...c.prog.subarray(0x100, 0x107)) !== 'NEO-GEO') throw new Error('the CD program is not a Neo Geo program');
  const spr = sprFiles(c.c1, c.c2);
  const game: DiscFile[] = [
    { name: 'FZFIX.FIX', data: c.s1 },
    { name: 'FZPROG.PRG', data: c.prog },
    { name: 'FZPCM.PCM', data: c.v1.subarray(0, SOUND.cd.pcm_bytes) },
    { name: 'FZZ80.Z80', data: c.m1.subarray(0, 0x10000) },
    ...spr.map((data, b) => ({ name: `FZSPR${b}.SPR`, data })),
  ];
  const ipl = iplText(game.map((f, i) => [f.name, i < 4 ? 0 : i - 4, 0]));
  const iso = isoImage([...SNK_FILES, { name: 'IPL.TXT', data: ipl }, ...game], { volume: 'FANTZONE' });
  return { bin: mode1Raw(iso), cue: cueSheet('fz.bin', TRACKS.map((t) => trackName(t.n))) };
}

export function cdReadme(status: string): Uint8Array {
  return readmeText('Neo Geo CD', 'HOW TO RUN\n'
    + '  * Neo Geo CD / CDZ with an optical drive emulator: copy this folder and mount fz.cue.\n'
    + '  * Burn a CD-R: open fz.cue in the burning program (data track fz.bin, MODE1/2352, plus 29 audio tracks trackNN.wav);\n'
    + '    burning only fz.bin gives a disc without music. Burn slowly (4x-8x); the CDZ is picky about CD-Rs.\n'
    + '  * Emulator: MAME neocdz with your own Neo Geo CD BIOS:   mame neocdz -cdrom fz.cue\n'
    + '  * The BIOS loads the whole game first: about 45 seconds before the title appears; no loading after that.\n'
    + '  * Music is CD audio (the arcade\'s music at full quality). A looping tune restarts its track through the drive every\n'
    + '    2 minutes or more, so a loop may have a tiny gap there. The game\'s music fades are not done on the CD.\n', status);
}
