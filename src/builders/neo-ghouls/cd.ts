// Ghouls'n Ghosts' Neo Geo CD disc, as neo-ghouls recomp/tools/neocd_build.py writes it: the data track gng.bin (the files in the release's
// order, gng.json "order"), gng.cue, README.txt; the CD tracks track27.wav .. track52.wav and trackend.wav come from the sound step.
import { iplText, isoImage, mode1Raw, SNK_FILES } from '../core/neocd';

export const CD_FOLDER = 'GhoulsNGhosts_NeoGeoCD';

/** the CD's .SPR layout of the intro's tiles (per 4 bytes: C1 odd, C1 even, C2 odd, C2 even) */
function sprOf(c1: Uint8Array, c2: Uint8Array): Uint8Array {
  const t = new Uint8Array(2 * c1.length);
  for (let i = 0, o = 0; i < c1.length; i += 2, o += 4) { t[o] = c1[i + 1]; t[o + 1] = c1[i]; t[o + 2] = c2[i + 1]; t[o + 3] = c2[i]; }
  return t;
}

/** GNGSPR3.SPR: bank 3's own tiles (scroll3 code 0, the blank tile) and the front-layer variants, then the rain's, the intro's and the
 *  fire's tiles at their places (gng.json), and a blank tile */
export function sprBank3(own: Uint8Array, variants: Uint8Array, rain: Uint8Array, intro: { c1: Uint8Array; c2: Uint8Array }, fire: Uint8Array,
  at: { rain_tile: number; intro_tile: number; fire_tile: number }): Uint8Array {
  const out = new Uint8Array((at.fire_tile - 0x6000 + 1) * 128 + fire.length);
  let end = 0;
  const put = (d: Uint8Array, o: number) => {
    if (o < end) throw new Error('sprite bank 3: tiles overlap');
    out.set(d, o); end = o + d.length;
  };
  put(own, 0); put(variants, own.length);
  put(rain, (at.rain_tile - 0x6000) * 128);
  put(sprOf(intro.c1, intro.c2), (at.intro_tile - 0x6000) * 128);
  put(fire, (at.fire_tile - 0x6000) * 128);
  return out;
}

/** files: every disc file but the three SNK texts and IPL.TXT, by name; order, ipl: gng.json */
export function buildDisc(files: Map<string, Uint8Array>, order: string[], ipl: [string, string, string][]): Uint8Array {
  const iplTxt = iplText(ipl.map(([n, b, o]) => [n, parseInt(b, 10), parseInt(o, 16)]));
  const all = new Map([...SNK_FILES.map((f) => [f.name, f.data] as const), ['IPL.TXT', iplTxt] as const, ...files]);
  const missing = order.filter((n) => !all.has(n));
  if (missing.length) throw new Error(`disc: no ${missing.join(', ')}`);
  const iso = isoImage(order.map((name) => ({ name, data: all.get(name)! })),
    { volume: 'GNGNEOCD', recordDate: [126, 10, 10, 12, 0, 0, 0], volumeDate: '2026101000000000' });
  return mode1Raw(iso);
}

export function readme(version: string, status: string): Uint8Array {
  return new TextEncoder().encode(`GHOULS'N GHOSTS for Neo Geo CD   -   VERSION ${version}
=========================================================

${status}
An unofficial port of the arcade game to the Neo Geo CD. It runs the original arcade 68000 program on the Neo Geo CD and converts the arcade's video every frame
(backgrounds, sprites, text, palettes); the music plays as CD audio, the sound effects through the Neo Geo's ADPCM-A.
It starts with a short "halebop presents" intro (about 3 seconds); press A, B, C, D or START to skip it.

HOW TO RUN
  * Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, ...): copy this whole folder and mount gng.cue.
  * Burn it as a disc: open gng.cue in the burning program (data track gng.bin, MODE1/2352, plus 27 audio tracks: track27.wav ... track52.wav, trackend.wav).
  * Emulator: MAME "neocdz" with your own Neo Geo CD BIOS:   mame neocdz -cdrom gng.cue
  * The Neo Geo CD BIOS is NOT included.
  * Loading takes a while (the BIOS reads the whole game into RAM).

CONTROLS (Neo Geo CD pad)
  D-pad = move      A = attack      B = jump
  SELECT = insert coin      START = start
  C = pause / go on (during the game)
  C, then D = reset: back to the title screen
  D = invincibility on / off (during the game; rising beep = on, falling beep = off). Pits, water and the timer still kill.
  D = choose the starting stage (title screen, after a coin; shown on screen)
  Two players: pad 2 works the same way (untested).

KNOWN ISSUES
  * Very busy scenes show fewer pictures per second (about 30 to 50 instead of 59); the game keeps its speed.
  * Stage 2, burning part: the score line and the TIME box are cut off at the left and right edges.
  * The Neo screen is 320 pixels wide, the arcade's 384: the HUD is squeezed inward and a few text screens are shrunk.
  * Some sound effects the game was never seen to use are shortened (512 KB sample memory); music loops restart from the beginning of the track with a short gap.
  * HUD digits and colour changes (fades) can appear a frame or more late; the top ~24 rows of the picture can show last frame's sprites for a frame.
  * A few foreground pieces of the arcade that never appeared in our play-throughs are not drawn in front of sprites. Row scroll is not implemented.
  * High scores are not saved. Stages 4-5, the loop, Lucifer and the ending have not been play-tested by a person.

FEEDBACK WANTED (please include)
  Hardware (original Neo Geo CD front/top loader, CDZ, ...), loader or drive (e.g. NeoSD / SD Loader and its version), BIOS version, what happened and where (stage, scene),
  whether it boots at all, whether the game runs too slow, glitches, sound problems. A phone video of a failed start is very helpful.

CREDITS / NOTES
  Ghouls'n Ghosts is (c) Capcom. This is an unofficial fan project; it is not endorsed by Capcom or SNK.
  Method inspired by Teo Tormo's recompilation ports of arcade games to Neo Geo.
`);
}
