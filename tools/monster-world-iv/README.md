# Monster World IV builder tools

The web builder (`src/builders/monster-world-iv`) makes the beta1 cartridge release (MAME, NeoSD / MiSTer, Darksoft) from the player's
Monster World IV ROM (USA, Europe, Virtual Console, 2 MB). These scripts export its data from the neo-monster4 repo and test it.
Nothing they write holds ROM data. After an export, run the leak check (last line of the table).

| Command | Makes / does |
|---|---|
| `export.py <neo-monster4/recomp>` | `p-patch.bin` (program: copies from the ROM + the port's own bytes, FZPP format), `gfx-plan.bin` (which graphics go where, numbers only), `m1.bin` (the port's own sound program), `build.json` (sound cuts, SHA-1 of the release's files). Use the Python of `neo-monster4/recomp/work/venv` |
| `python3 wasm/build.py <Genesis Plus GX folder> <Musashi folder>` | the two WebAssembly modules and `public/monster-world-iv/source.zip` (needs emscripten; which versions: see the file's header) |
| `npm run build && node tools/monster-world-iv/browser-test.mjs <rom or zip> <folder>` | the whole builder in headless Chrome; saves the packages in the folder |
| `node tools/leak-check.mjs --roms <rom.zip> public/data/monster-world-iv public/monster-world-iv src/builders/monster-world-iv dist` | looks for ROM data in what gets published |

After a new release in neo-monster4: `export.py`, leak check, browser test. `wasm/build.py` only if a file in `wasm/` changed.

## How the build works

| Part | From |
|---|---|
| Program | `p-patch.bin` applied to the ROM |
| Graphics | the original's own unpacking routines run on a 68000 emulator (`mwgfx`), then `gfx-plan.bin` places the pieces |
| Music and effects | the original's sound program runs on Genesis Plus GX (`mwsound`), is recorded, cut as in `build.json` and converted by `mwconv.c` |
| Sound program, logo | the port's own files |

`wasm/mwconv.c` is a copy of `neo-monster4/recomp/sound/mwconv.c`. Keep both the same: that is why the browser's sound equals the release's.

**Licence:** Genesis Plus GX may not be used commercially, and its source must be offered. So the builder stays free, and `source.zip` stays
linked on the game's page.

## Checked for beta1

- Headless Chrome, all three packages in 24 s: program, graphics, sound program and sound identical to the release.
- The MAME package built in the browser ran for 100 s in MAME: title, new game, village, conversations.
- Leak check: the only hits are the ROM's file name, which the page shows as text.
- Not checked: other browsers than Chrome.
