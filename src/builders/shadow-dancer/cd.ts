// Shadow Dancer's Neo Geo CD disc, as neo-shadow-dancer recomp/tools/neocd_build.py writes it: the data track sd.bin (the files in the release's
// order), README.txt; sd.cue is the release's; the CD tracks come from the sound step.
import { iplText, isoImage, mode1Raw, SNK_FILES } from '../core/neocd';

export const CD_FOLDER = 'ShadowDancer_NeoGeoCD';

/** C1 / C2 -> the CD's .SPR layout (per 4 bytes: C1 odd, C1 even, C2 odd, C2 even) */
export function sprOf(c1: Uint8Array, c2: Uint8Array): Uint8Array {
  const t = new Uint8Array(2 * c1.length);
  for (let i = 0, o = 0; i < c1.length; i += 2, o += 4) { t[o] = c1[i + 1]; t[o + 1] = c1[i]; t[o + 2] = c2[i + 1]; t[o + 3] = c2[i]; }
  return t;
}

/** files: every disc file but the three SNK texts and IPL.TXT, by name; order, ipl: sdn.json */
export function buildDisc(files: Map<string, Uint8Array>, order: string[], ipl: [string, string, string][]): Uint8Array {
  const all = new Map([...SNK_FILES.map((f) => [f.name, f.data] as const),
    ['IPL.TXT', iplText(ipl.map(([n, b, o]) => [n, parseInt(b, 10), parseInt(o, 16)]))] as const, ...files]);
  const missing = order.filter((n) => !all.has(n));
  if (missing.length) throw new Error(`disc: no ${missing.join(', ')}`);
  return mode1Raw(isoImage(order.map((name) => ({ name, data: all.get(name)! })), { volume: 'SDNEOCD' }));
}

export function readme(version: string): Uint8Array {
  return new TextEncoder().encode(`SHADOW DANCER for Neo Geo CD   -   ${version}
=========================================================

An unofficial port of the 1989 Sega arcade game to the Neo Geo CD, built in your browser from your own ROMs by the Neo Play ROM builder.
The original arcade program runs on the Neo Geo CD's 68000, so the game itself is the arcade's. New code redraws the picture with the Neo Geo's
hardware. The music plays as CD audio, the effects through the Neo Geo's sound chip.
It starts with a short "halebop presents" intro; press A, B, C, D or START to skip it.

HOW TO RUN
  * Emulator: MAME "neocdz" with your own Neo Geo CD BIOS:   mame neocdz -cdrom sd.cue
  * Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, ...): copy this whole folder and mount sd.cue.
  * Burn it as a disc: open sd.cue in the burning program (one data track plus 22 audio tracks).
  * The Neo Geo CD BIOS is NOT included.
  * Loading takes about a minute on a CDZ before the title.
  * Not yet tested on a real console. If you try it, please tell us how it went.

CONTROLS (Neo Geo CD pad)
  D-pad = move      A = attack      B = jump      C = ninja magic
  SELECT = insert coin      START = start
  Player 2: the same on pad 2 (the players take turns, as on the arcade).

KNOWN ISSUES
  * Not yet tested on a real Neo Geo CD, only in MAME.
  * Nobody has played the whole game by hand yet. A test script finished 3-4 to the ending, but never found the exits of the stages from
    1-1 to 3-3: their later parts and exits are the least tested.
  * In busy scenes the picture is redrawn less often than on the arcade. The game itself keeps its speed.
  * Some scene changes show a mixed picture for up to 0.3 seconds.
  * About 6 seconds of loading when Mission 3 and Mission 4 replace each other.
  * A few backgrounds have slightly different colours, and some objects can be in front of scenery that should hide them.
  * A looping tune starts again from its beginning, with a short gap.
  * High scores are not saved.

FEEDBACK WANTED (please include)
  Console (front or top loader, CDZ), loader or drive and its version, BIOS version, what happened and where. A phone video helps a lot.

CREDITS / NOTES
  Shadow Dancer is (c) 1989 Sega. This is an unofficial fan project, not endorsed by Sega or SNK.
`);
}
