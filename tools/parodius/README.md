# Parodius builder tools

The web builder (`src/builders/parodius`) makes the 0.9 cartridge release (MAME, NeoSD / MiSTer, Darksoft) from the player's
`parodius.zip`. These scripts export its data from the parodiusaes repo (`recomp/build`: the release packages, `gfx`, `snd`) and test it.
Nothing they write holds ROM data: run `node tools/leak-check.mjs --roms <parodius.zip> public/data/parodius` after an export.

| Script | Makes / does |
|---|---|
| `export_patch.py <rom dir> <pdx-p1.p1 from the release MAME zip> public/data/parodius/p1-patch.bin` | P1 patch (FZPP, Fantasy Zone's format): copies from the arcade ROMs + the port's own bytes; checks the rebuild and the literals |
| `export_patch.py <rom dir> <pdx-m1.m1> public/data/parodius/m1-patch.bin --plain` | the same for M1 |
| `export_gfx_plan.py <parodiusaes/recomp> <rom dir> public/data/parodius/gfx-plan.bin` | C1 / C2 / S1 plan (numbers only); checks the rebuild |
| `export_sound_cuts.py <parodiusaes/recomp> src/builders/parodius/sound-cuts.json` | the V-ROM cut list (numbers only); checks it rebuilds the release V-ROM from the release's recordings |
| `cart-test.ts` | Node: P1, M1, C1, C2, S1 from parodius.zip, SHA-1 against 0.9 |
| `record-all.mjs` | Node: every sound command recorded with `pdxrec` (browser MAME), as the builder does (`[k n]` to run n at once) |
| `sound-test.ts` | Node: the V-ROM from those recordings (or the release's own: `cXX.wav` + a `cXX.cue` "CUE <cmd> <time>" line) |
| `pdxrun.mjs` | Node: one `pdxrec` run with a Lua script |

Python: numpy and scipy (the parodiusaes venv or neo-bobble's); the exporters import parodiusaes's `gfx_build.py`, `render_k.py`,
`snd_build.py` and `snd_loops.py`. Bundle the .ts tests with esbuild (see their headers).

Checked for beta1: P1, M1, C1, C2, S1 identical; the V-ROM layout identical and 147 of 164 sounds byte for byte, the other 17 from
recordings that differ by 1 LSB in a few hundred samples (MAME's float rounding in WebAssembly). From the release's own recordings the
JS sound build gives the release's V-ROM byte for byte. Headless Chrome: the whole build in about 66 s.

Update for beta2 (parodiusaes 2dfb54f): only P1 changed (new `p1-patch.bin`; M1, C1, C2, S1 and V1 are beta1's). cart-test: all five
identical; headless Chrome on a local preview: all three packages in 74 s, P1, M1, C1, C2, S1 identical inside, sound as for beta1
(147 of 164). The built MAME package boots. leak-check on `dist` reports `mame/*.wasm` against 955d08.bin: a powers-of-two table and an
FF run, not game data.

Update for 0.9 (parodiusaes b8f1925; no more "beta" in the names): only P1 changed again (new `p1-patch.bin`). cart-test: all five identical. Headless Chrome
on the built page: all three packages in 66 s, P1, M1, C1, C2, S1 identical inside, sound as before (147 of 164); the leak-check hits are
the same two patterns in `*.wasm`. (`astro preview` does not start a second server next to a running one: a test then gets the old page.)
