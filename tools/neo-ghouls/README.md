# Ghouls'n Ghosts builder: tools

The builder (`src/builders/neo-ghouls/`) makes the Neo Geo CD release of Ghouls'n Ghosts Neo from the player's `ghouls.zip` (MAME, World set):

- **Game program**: the arcade's 68000 program plus the port's changes (`prog-patch.bin`: 442 runs, 825 bytes).
- **Graphics**: a port of `gfx_convert.py`, covering sprite tiles, fix tiles with mirrored copies, and the fix map. Also the front-layer variant tiles
  of `prio_build.py` (the list is in `gng.json`), the rain and Stage 2's ground fire as sprite tiles, and the shared halebop intro tiles. All of it is identical to the release.
- **Our own files**: the converter, the intro player, the colour table, the priority tables, the two
  invincibility beeps and the Z80 driver with its table. They are
  hosted as they are.
- **Sound**: recorded from the player's ROM in MAME (`public/mame/cps1rec.*`, `gng_sndcap.lua`, one run per effect and per CD track), as follows:
  - Effects are cut and levelled as the release's (`sfx_pack.py`), in the release's sample-memory layout, so the driver's table fits.
  - Music is cut to the album tracks' lengths, at their loudness, with their fade-outs. It is followed by 10 s of silence, as `neocd_build.py`
    adds. The release itself used the arcade soundtrack album.
  - The credit jingle (track 27) becomes an ADPCM-A sample after the intro's: from its onset, through a soft limiter, as `neocd_build.py` does.

## Files

- `export.py`: writes `public/data/neo-ghouls/` from a neo-ghouls release build. It also records every sound with the wasm MAME under Node
  (`arcrun.mjs`) and works out the sound plan. Run it with a Python that has numpy and scipy, and ngdevkit's `adpcmtool` next to the
  neo-ghouls repo:
  `python export.py <neo-ghouls> <neo-ghouls>/recomp/build/dist/GnG-NeoGeoCD-0.6.3 <neo-ghouls>/recomp/build/music public/data/neo-ghouls <recordings dir>`.
  The reference outputs go to `<recordings dir>/reference`, outside this repo, because they are recorded game sound.
- `gfx-test.ts`: ROM folder → program, fix, fix map and sprite banks, compared with the release. All identical, under 0.1 s.
- `sound-test.ts`: the recordings → GNGPCM.PCM, the 27 CD tracks and GNGINTRO.PCM, compared with export.py's reference. All identical.
  An optional last argument writes the CD tracks to a folder.
- `arcrun.mjs`: runs the arcade set under Node, off-screen (`SND_SEQ`, `SND_END` for the Lua script).
- `ngcdrun.mjs` and `intro_check.lua`: run a built Neo Geo CD disc under Node, off-screen. They use MAME's `neocdz` built for WebAssembly
  (`tools/mame-wasm/build.sh ngcdrec src/mame/snk/neogeocd.cpp`; not on the site), and take pictures and record the sound.

Bundle a test first: `npx esbuild tools/neo-ghouls/<test>.ts --bundle --platform=node --format=esm --outfile=<dir>/<test>.mjs`.

## Checks done (0.6.3)

- gfx-test and sound-test: all identical. Headless Chrome on the built site: 23 s; on the disc, every file is identical to 0.6.3 except
  GNGPCM.PCM and GNGINTRO.PCM (recorded, same size and layout). Leak check: no ROM data.
- The built disc in MAME (`neocdz`, off-screen): intro, attract mode, coin, stage select (Stage 4), start, pause and resume.

## Checks done (0.5.4)

- **Headless Chrome on a local preview with ghouls.zip**: the build is done in 20 s, including 114 recordings and 27 CD tracks.
  - On the disc, every file is identical to 0.5.4 except GNGPCM.PCM and GNGINTRO.PCM, which are recorded (same size and layout).
  - Every CD track is identical to export.py's reference.
- **Effects vs the release's cuts**: the loudness envelope over time matches at 0.954 or better, with the same peak level (one short effect is 1.27× louder).
  The recordings are the same from run to run. They differ from the desktop captures in fine detail, because the command's sub-frame timing differs.
- **The disc booted in neocdz under Node**: intro, attract mode, coin, start, then Stage 1 for 6,000 frames. The loudness matches 0.5.4
  (album music) within about 2% in every 5 s of the run.
- **Leak check** (`node tools/leak-check.mjs --roms <ghouls> --pair dme_29.10h,dme_30.10j --pair dme_27.9h,dme_28.9j public/data/neo-ghouls
  public/mame/gng_sndcap.lua`): no ROM data.
- MAME needs the set's PAL files: the builder adds blank stand-ins, and the sound comes out the same.
