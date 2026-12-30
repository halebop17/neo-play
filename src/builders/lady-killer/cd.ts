// Lady Killer's Neo Geo CD disc, as neo-lady-killer recomp/tools/lk_neocd_build.py writes it: the data track lk.bin (the files in the release's
// order), README.txt; lk.cue is the release's; the CD tracks come from the sound step.
import { iplText, isoImage, mode1Raw, SNK_FILES } from '../core/neocd';

export const CD_FOLDER = 'LadyKiller_NeoGeoCD';

/** files: every disc file but the three SNK texts and IPL.TXT, by name; order, ipl: lk.json */
export function buildDisc(files: Map<string, Uint8Array>, order: string[], ipl: [string, string, string][]): { bin: Uint8Array; all: Map<string, Uint8Array> } {
  const all = new Map([...SNK_FILES.map((f) => [f.name, f.data] as const),
    ['IPL.TXT', iplText(ipl.map(([n, b, o]) => [n, parseInt(b, 10), parseInt(o, 16)]))] as const, ...files]);
  const missing = order.filter((n) => !all.has(n));
  if (missing.length) throw new Error(`disc: no ${missing.join(', ')}`);
  const bin = mode1Raw(isoImage(order.map((name) => ({ name, data: all.get(name)! })),
    { system: 'NEOGEO', volume: 'LADYKILLER', recordDate: [126, 11, 30, 12, 0, 0, 0], volumeDate: '2026113000000000' }));
  return { bin, all };
}

export function readme(status: string): Uint8Array {
  return new TextEncoder().encode(`LADY KILLER for Neo Geo - Neo Geo CD
====================================

${status}
HOW TO RUN
  * Neo Geo CD / CDZ with an optical drive emulator: copy this folder and mount lk.cue.
  * Burn a CD-R: open lk.cue in the burning program (data track lk.bin, MODE1/2352, plus 33 audio tracks trackNN.wav);
    burning only lk.bin gives a disc without music. Burn slowly (4x-8x); the CDZ is picky about CD-Rs.
  * Emulator: MAME neocdz with your own Neo Geo CD BIOS:   mame neocdz -cdrom lk.cue -ror
  * The BIOS loads the whole game first: about 50 seconds before the title appears.
  * Music is CD audio; a loop restarts through the drive, so a loop may have a tiny gap at its restart point.

CONTROLS
  D-pad = move      A = button      START = start      SELECT (or an MVS coin slot) = insert coin

Lady Killer is (c) 1993 Yanyaka / Mitchell. This is an unofficial fan recompilation for the Neo Geo; it is not
endorsed by the rights holders or by SNK. No Neo Geo BIOS is included.
`);
}
