# Neo Bobble builder tools

The builder (`src/builders/neo-bobble/recipe.ts`) makes the 0.5 Neo Geo CD disc from the player's Bubble Bobble X68000 disk image
(`.dim`) and X68000 BIOS (`x68000.zip`: only `iplromxv.dat` and `cgrom.dat` are used), all in the browser.

## What is made how

| Disc file | Made from | Code | Result vs 0.5 |
|---|---|---|---|
| `X68PROG.PRG` | glue + file directory (hosted `prog-head.bin`), the game's files from the disk, converter code (hosted `conv-code.bin`) and its tables (made from the disk), `b.x` relocated + 802 patched bytes (hosted `img-patch.bin`) | `disk.ts`, `playfield.ts`, `prog.ts` | identical |
| `X68FIX.FIX` | the game's font (stage.dat) | `playfield.ts` | identical |
| `X68SPR0.SPR` | every level drawn (port of the playfield model) as 16x16 tiles, band tile, the intro's tiles | `playfield.ts` | identical |
| `X68BIG.PRG` | `pls.dt` from the disk | | identical |
| `X68INTRO.PRG` | hosted (the intro player + script) | | identical |
| `X68PCM.PCM`, `X68Z80.Z80` | 31 effects recorded from the game in MAME, cut, resampled, ADPCM-A; the port's driver (hosted `z80.bin`) with their table | `sound.ts` | same layout; 2 effects one volume step (0.75 dB) apart |
| `music_02..26.wav` | 16 music cues recorded from the game in MAME, cut at the 0.5 release's points | `sound.ts` | 0.973-1.000 correlation, same level |
| `music_27.wav` | 3 s silence | | identical |

`bobble.json` holds the numbers (file layout, IPL, the sound plan: effect lengths, music cut points, gains) and the release's checksums.

## Recording

`public/mame/x68rec.{js,wasm}` is MAME 0.289 with only the X68000 driver (`../mame-wasm/build.sh x68rec src/mame/sharp/x68k.cpp`), run as
`x68000 -bios ipl11 -flop1 disk.dim` (plain X68000 with IPL-ROM 1.1: needs only the two common BIOS files; its recordings match the
X68000 Super's that 0.5 was made from). `public/mame/bb_sndcap.lua` silences the game's own sound calls and plays cues through the game's
sound driver at given frames (`X68K_PLAN`), stopping at `X68K_END`.

- Effects: two runs (16 + 15 effects, each after a stop cue, 600 frames apart). Played one after the other they match the separate 0.5
  recordings (27 of 31 at 0.99+; 0B, 13, 3C, 3D are noise-like and match in level and spectrum, not sample for sample).
- Music: one run per cue from a fresh boot. A tune played after another one comes out different, so they are not chained.
- The X68000's sound in MAME is not exactly the same from run to run, native or WebAssembly (0.997 correlation between two runs), so
  the release's recordings cannot be reproduced bit for bit.
- bb_sndcap.lua starts a cue 16 samples later in the recording than the release's capture script did; `sound.ts` moves the cuts by as much.

Speed under Node: 18 runs, 4 at a time, 137 s; processing 2 s.

## Leak check

`node tools/leak-check.mjs --roms <the disk's root files> public/data/neo-bobble public/mame/bb_sndcap.lua`: clean except two 16-byte
runs in `conv-code.bin` (0x844, 0x854). They are the port's own code (conv.s `text_str`: eight `move.b (a1)+,d(a0)` that draw a letter into
the four text planes), which assembles to the same bytes as the game's letter routine. No game data. The directory's file names are
blank in `prog-head.bin` and written from `bobble.json`.

## Tools

- `export.py`: writes `public/data/neo-bobble/` from a neo-bobble release build (`x68k_neocd_build.py ... --sound --conv`):
  `neo-bobble/recomp/work/venv/bin/python export.py ../../../neo-bobble/recomp <build dir> ../../public/data/neo-bobble`
- `prog-test.ts`: disk image -> program, font, tables, big file, compared with 0.5 (all identical, 150 ms).
- `build-test.ts`: the whole build under Node (records with `x68run.mjs`, then the builder's code), compared with 0.5.
- `x68run.mjs`: runs the wasm MAME under Node, off-screen (`X68K_SET`, `X68K_BIOS`, `X68K_*` for the Lua script).

Bundle a test first: `npx esbuild tools/neo-bobble/<test>.ts --bundle --platform=node --format=esm --outfile=<dir>/<test>.mjs`.
