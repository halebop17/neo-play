# Shadow Dancer builder tools

The web builder (`src/builders/shadow-dancer`) makes the Neo Geo CD disc of the neo-shadow-dancer repo (branch `recomp`) from the player's
`shdancer.zip`. The program is the player's with the port's changes; the graphics are converted from the ROMs by a plan (numbers only). Everything
but the sound is the release's, byte for byte. The sound is recorded from the player's ROMs (the release has the soundtrack album's music).

| File | Makes / does |
|---|---|
| `export.py <neo-shadow-dancer> <s18rec.js> public/data/shadow-dancer <recordings dir>` | all data files of the builder, from the release build in `recomp/build` (`build_disc.sh`, `gfx_convert.py`). Run it with that repo's `recomp/build/venv/bin/python`. The recordings stay outside this repo |
| `arcrun.mjs` | the recorder under Node (export.py runs it) |
| `gfx-test.ts` | Node: every file of the disc but the sound, compared with the release |
| `sound-test.ts` | Node: the effects and the CD tracks from export.py's recordings, compared with its own |
| `browser-test.mjs` | headless Chrome: the whole builder on the built site, the disc copied out |

The recorder `public/mame/s18rec` is built with `tools/mame-wasm/build.sh s18rec src/mame/sega/segas18.cpp`.

After every new release of the port: `build_disc.sh`, `export.py`, `gfx-test.ts`, `sound-test.ts`, then the browser test. Leak check of
`public/data/shadow-dancer`: `tools/leak-check.mjs` with the pairs a6,a5 a11,b11 a10,b10 a9,b9 a8,b8.
