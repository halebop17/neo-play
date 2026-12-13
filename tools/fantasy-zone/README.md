# Fantasy Zone builder tools

The builder (`src/builders/fantasy-zone/recipe.ts`) makes the 1.0.1 release from the player's `fantzone` romset, all in the browser.

**1.0.1 (2026-12-13): the halebop intro.** 1.0.1 is 1.0 plus the "halebop presents" intro (neofantzone `recomp/docs/INTRO.md`). Its tiles and
sound are our own and ship as they are in `public/data/intro/` (shared by every game; `src/builders/core/intro.ts` puts them in: tiles from
tile 0x6B00, sound at V-ROM 0x60000). Its script is in P1 and its driver command in M1, so `p1-patch.bin`, `prog-patch.bin`, `fz-m1.m1` and
`sound-cuts.json` were made again from the 1.0.1 build; `gfx-plan.bin` is unchanged. Checked: graphics, program, CD disc and all 29 tracks,
and the three cartridge packages identical to 1.0.1 (gfx-test, p1-test, cd-test, package-test); in headless Chrome the page builds the three
zips in 17.8 s, all files identical to 1.0.1 except V1 (the same 13 slightly different sounds as before; the intro's sound is identical), and
the MAME zip boots into the intro.

Steps:

1. **P1** from `p1-patch.bin`
2. **C1, C2, S1** from `gfx-plan.bin`
3. **M1** as hosted (`fz-m1.m1`: the port's own Z80 driver and sound table, no ROM data)
4. **V1**, recorded with MAME and encoded
5. **Packages** (`package.ts`, a port of `fz_release.py`): `FantasyZone_MAME_1.0.zip`, `FantasyZone_NeoSD_1.0.zip`, `FantasyZone_Darksoft_1.0.zip`

`package-test.ts` packs the release's own cartridge files and compares every file in the three zips with the release's: all identical, READMEs and `neogeo.xml` included. Run it with `node package-test.mjs <release fzneo.zip> <neofantzone/recomp/build/release>`.

**Full test (2026-12-13), headless Chrome on the Fantasy Zone page:**
- From dropping `fantzone.zip` to three zips: 18.6 s.
- Every cartridge file is identical to the release, except V1 (the 13 slightly different sounds; see Sound below).
- The MAME zip boots in MAME 0.289 to the title screen.

The Neo Geo CD package is built too (Chrome and Edge only); see Neo Geo CD below.

## Graphics (C1, C2, S1)

`export_gfx_plan.py` writes `public/data/fantasy-zone/gfx-plan.bin`, the "plan". For every tile of the release's C-ROM it says how to make it from the arcade ROMs:
- a background block: four arcade tile codes, each with a pen → colour-index table
- a sprite or logo tile: a 16×16 region of a sprite image (sprite ROM offset, pitch, line count; for the logo, its one-line strips), and its flip

The plan holds numbers only, no pixels (439 KB). Before writing it, the exporter rebuilds C1/C2 from the plan and the ROMs and checks they are byte for byte the built ones. Run it after a new release build: `neofantzone/recomp/build/venv/bin/python export_gfx_plan.py ../../../neofantzone/recomp ../../public/data/fantasy-zone/gfx-plan.bin`

`gfx-test.ts` runs the JS port (`src/builders/fantasy-zone/gfx.ts`): `node gfx-test.mjs fantzone.zip gfx-plan.bin`. Result (2026-12-12): C1, C2 and S1 are **identical to the 1.0 release**, in 54 ms.

## Program (P1)

`export_p1_patch.py` writes `public/data/fantasy-zone/p1-patch.bin`, a patch that makes the release's P1 from the arcade ROMs. The P1 is the arcade program, relocated, plus the port's own glue code and tables. The patch:
- copies every stretch of 6 or more bytes the ROMs hold (277 KB)
- fills runs of one byte (271 KB)
- carries the rest as literals: the port's own code, colour table, hashes and layouts (500 KB)

Before writing, the exporter applies the patch and checks it gives the release's P1 byte for byte. It also checks that no literal run holds 6 or more bytes in a row from the ROMs. The file is 335 KB, deflated. Run it after a new release build: `python3 export_p1_patch.py <folder with the recipe ROMs> <fz-p1.p1 from the release's fzneo.zip> ../../public/data/fantasy-zone/p1-patch.bin`

`p1-test.ts` runs the JS port (`src/builders/fantasy-zone/prom.ts`): `node p1-test.mjs fantzone.zip p1-patch.bin`. Result (2026-12-13): `fz-p1.p1` is **identical to the 1.0 release**, in 16 ms. A 16-byte scan of the patch, both as stored and decompressed, finds nothing from the ROMs.

## Sound (V-ROM)

The builder's sound step makes the Neo Geo V-ROM in the browser. It records every sound command from the player's own `fantzone` romset with MAME, compiled to WebAssembly ([../mame-wasm](../mame-wasm)). Then it resamples and ADPCM-encodes the recordings as `neofantzone/recomp/tools/snd_build.py` does.

| File | What it is |
|---|---|
| `export_sound_cuts.py` | Writes `src/builders/fantasy-zone/sound-cuts.json`: the cut points, gain, rates, the release's sound table and a SHA-1 for each sound. Numbers only, no audio. Run it after a new release build: `neofantzone/recomp/build/venv/bin/python export_sound_cuts.py ../../../neofantzone/recomp ../../src/builders/fantasy-zone/sound-cuts.json` |
| `record-all.mjs` | Records every command the V-ROM needs with the wasm MAME under Node: `node record-all.mjs ~/mame-wasm/fzrec.js fantzone.zip fz_sndcap.lua out/` |
| `sound-test.ts` | Builds the V-ROM from a folder of recordings and compares it with a reference. Bundle it first: `npx esbuild sound-test.ts --bundle --platform=node --format=esm --outfile=sound-test.mjs`, then `node sound-test.mjs <recordings> <vrom.bin>` |

## Results (2026-12-12)

- **Desktop MAME recordings, run through the JS port:** byte-identical to the 1.0 release's V-ROM (`c94bbc85…`), in 31 s on one core.
- **WebAssembly MAME recordings** (Node and Chrome give the same result): same layout as the release (the M1 table matches). 13 of 79 sounds differ slightly, because the recordings differ by ±1 LSB here and there (float rounding: native arm64 uses FMA, WebAssembly doesn't). Decoded, the difference sits 40–100 dB below the signal, while ADPCM's own noise sits at 19–28 dB SNR, so nobody can hear it.
- **In Chrome:** recording plus encoding takes 23 s (4 MAME workers, then the encode workers).

The port matches scipy's `resample_poly` (Kaiser FIR, polyphase) and `resample` (FFT). The ADPCM encoders are ports of ngdevkit's `adpcmtool.py` (LGPL-3.0+).

## Neo Geo CD

The CD version is about 640 MB (29 CD-audio tracks), too big for one download. The builder writes it straight into a folder the player picks
(`FantasyZone_NeoGeoCD/`: `fz.bin`, `fz.cue`, `track02.wav`–`track30.wav`, `README.txt`). That needs the File System Access API, so Chrome or Edge
on a computer; in other browsers the format is greyed out with a note.

| File | What it is |
|---|---|
| `public/data/fantasy-zone/prog-patch.bin` | The CD program (`FZPROG.PRG`) as a patch on P1 (882 bytes: other interrupt vectors, the CD glue, the track table). `python3 export_p1_patch.py <rom dir> <FZPROG.PRG> ../../public/data/fantasy-zone/prog-patch.bin --base <release fz-p1.p1>` |
| `export_sound_cuts.py` | Also writes the CD numbers into `sound-cuts.json` (`cd`): where the track table sits in the CD program, and a SHA-1 of each release track and of `fz.bin` |
| `src/builders/core/neocd.ts` | The disc writer, shared with the other builders: ISO 9660, raw MODE1/2352 sectors with EDC, CUE, WAV, .SPR, IPL.TXT |
| `src/builders/fantasy-zone/cd-tracks.ts`, `cd.ts` | The music tracks (port of `snd_cd.py`) and the disc layout and README (`neocd_build.py`, `fz_release.py`) |
| `cd-test.ts` | Node test: builds the CD program from the ROMs and checks its track table, the disc from the release's cartridge files, and every track from a folder of recordings, each compared with the release. Run from the repo root: `node cd-test.mjs <fantzone.zip> <release fzneo.zip> <neofantzone/recomp/build/neocd/disc> <recordings>` |

**Results (2026-12-13):**
- From the desktop MAME recordings: the CD program, `fz.bin`, `fz.cue` and all 29 tracks are **identical to the 1.0 release**.
- In Chrome (WebAssembly MAME recordings), 20 s for the whole build: the CD program is identical. `fz.bin` differs only in the 3 sectors holding sound effect AC, the same last-bit difference as on the cartridge. 27 of the 29 tracks differ in about 1 sample in 20,000, by 1 (the smallest step), 99–113 dB below the music.
- The Chrome-built disc boots in MAME neocdz and plays round 1 with its CD music (checked against the same disc without music tracks).
