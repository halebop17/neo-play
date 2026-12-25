# Landstalker builder tools

The web builder (`src/builders/landstalker`) makes the beta1 cartridge release (MAME, NeoSD / MiSTer, Darksoft) from the player's
Landstalker ROM (USA, 2 MB). These scripts export its data from the neo-landstalker repo and test it.
Nothing they write holds ROM data. After an export, run the leak check (last line of the table).

| Command | Makes / does |
|---|---|
| `export.py <neo-landstalker/recomp>` | `p-patch.bin` (program: copies from the ROM + the port's own bytes, FZPP format), `gfx-plan.bin` (which graphics go where, numbers only), `m1.bin` (the port's own sound program), `build.json` (sound cuts, graphics lists, SHA-1 of the release's files). Needs `port/release.py` run before. Use the Python of `neo-landstalker/recomp/work/venv` |
| `gfx-test.ts <rom or zip>` | the graphics part alone in Node, compared with the release |
| `python3 wasm/build.py <Genesis Plus GX folder>` | the sound recorder (WebAssembly) and `public/landstalker/source.zip` (needs emscripten; which version: see the file's header) |
| `npm run build && node tools/landstalker/browser-test.mjs <rom or zip> <folder>` | the whole builder in headless Chrome; saves the packages in the folder. `DIST=<folder>` tests a site built elsewhere |
| `node tools/leak-check.mjs --roms <rom.zip> public/data/landstalker public/landstalker src/builders/landstalker` | looks for ROM data in what gets published |

After a new release in neo-landstalker: `export.py`, leak check, browser test. `wasm/build.py` only if a file in `wasm/` changed.

## How the build works

| Part | From |
|---|---|
| Program | `p-patch.bin` applied to the ROM |
| Graphics | `gfx.ts` unpacks the original's graphics; `gfx-plan.bin` places the pieces; figures, letters, town names and credits are put together in code |
| Music and effects | the original's sound program runs on Genesis Plus GX (`lssound`), is recorded, cut as in `build.json` and converted by `lsconv.c`. `sound.ts` and `wasm.ts` of Monster World IV are used as they are |
| Sound program, logo | our own files |

`wasm/lsconv.c` is a copy of `neo-landstalker/recomp/sound/mwconv.c`. Keep both the same: that is why the browser's sound equals the release's.

**Licence:** Genesis Plus GX may not be used commercially, and its source must be offered. So the builder stays free, and `source.zip` stays
linked on the game's page.

## Checked for beta1

- Headless Chrome, all three packages in 26 s: program, graphics, sound program and sound identical to the release. The packages differ from
  it only in one sentence of the README (built in the browser).
- The MAME package built in the browser ran for 70 s in MAME: halebop logo, Sega, Climax, title.
- Leak check: no hit in Landstalker's files. In the whole site it reports 16 bytes of Monster World IV's `p-patch.bin` against the Landstalker
  ROM: a common loop that fills memory, by chance the same.
- Not checked: other browsers than Chrome.
