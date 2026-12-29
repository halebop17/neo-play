// Smash TV's Neo Geo CD disc, as the port's recomp/neocd/neocd_build.py (write_disc) writes it: smash.bin, smash.cue, README.txt; the CD
// tracks track_02.wav .. track_14.wav come from the sound step.
import { cueSheet, iplText, isoImage, mode1Raw, SNK_FILES } from '../core/neocd';
import type { Loaded } from './convert';
import { TRACKS, trackName } from './sound';

export const CD_FOLDER = 'SmashTV_NeoGeoCD';

/** files in the converter's order */
export function buildDisc(files: Loaded[]): Uint8Array {
  const is = (ext: string) => files.filter((f) => f.name.endsWith(ext));
  const ipl = [...is('.PRG').sort((a, b) => a.offset - b.offset), ...is('.SPR'), ...is('.FIX'), ...is('.Z80'), ...is('.PCM')];
  if (ipl.length !== files.length) throw new Error('disc: a file of an unknown kind');
  const iso = isoImage([...SNK_FILES, { name: 'IPL.TXT', data: iplText(ipl.map((f) => [f.name, f.bank, f.offset])) }, ...files],
    { volume: 'SMASHTV', recordDate: [126, 12, 2, 12, 0, 0, 0], volumeDate: '2026120200000000' });
  return mode1Raw(iso);
}

/** the tunes, then 3 s of silence (what the game plays to stop the music) */
export const cue = () => cueSheet('smash.bin', [...TRACKS, 0].map((_, i) => trackName(i)));

export function readme(version: string): Uint8Array {
  return new TextEncoder().encode(`SMASH TV for Neo Geo CD   -   ${version}
=========================================================

An unofficial port of the 1990 Williams arcade game to the Neo Geo CD, built in your browser from your own ROMs by the Neo Play ROM builder.
The arcade program is translated into Neo Geo code, so the game itself is the arcade's (revision 5). The graphics are the arcade's, fitted
to the Neo Geo's smaller screen. The music plays as CD audio, the effects and the speech through the Neo Geo's sound chip.
It starts with a short "halebop presents" intro; press A, B, C, D or START to skip it.

HOW TO RUN
  * Emulator: MAME "neocdz" with your own Neo Geo CD BIOS:   mame neocdz -cdrom smash.cue
  * Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, ...): copy this whole folder and mount smash.cue.
  * Burn it as a disc: open smash.cue in the burning program (one data track plus 13 audio tracks, 72 minutes).
  * The Neo Geo CD BIOS is NOT included.
  * Not yet tested on a real console. If you try it, please tell us how it went.

CONTROLS (Neo Geo CD pad)
  D-pad = move
  Fire with the four buttons, in the direction where each one is on the pad:
      D = up      A = down      C = left      B = right      two together = diagonal
  SELECT = insert coin      START = start
  Player 2: the same on pad 2.
  Operator's menu (difficulty, coins, statistics): hold A and D and press START while no game is running.

KNOWN ISSUES
  * Not yet tested on a real Neo Geo CD, only in MAME.
  * In the fullest fights, parts of some enemies flicker or are missing: the Neo Geo can only show 96 sprites on a line.
  * The game runs at about 98 % of the arcade's speed with one player and 95 % with two; the fullest moments dip lower for a short time.
  * This is revision 5 of the arcade game. The Pleasure Domes came with revision 8 and are not in it.
  * A tune starts again after about 6 minutes, with a short gap.

FEEDBACK WANTED (please include)
  Console (front or top loader, CDZ), loader or drive and its version, BIOS version, what happened and where. A phone video helps a lot.

CREDITS / NOTES
  Smash TV is (c) 1990 Williams Electronics. This is an unofficial fan project, not endorsed by Williams or SNK.
`);
}
