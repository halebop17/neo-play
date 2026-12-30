# Lady Killer builder tools

The web builder (`src/builders/lady-killer`) makes beta 1 of the neo-lady-killer port (branch `recomp`) from the player's `ladykill.zip`:
the Neo Geo cartridge (MAME, NeoSD / MiSTer, Darksoft) and the Neo Geo CD. The program is the player's with the port's changes; the sprite
tiles are cut from the player's graphics ROMs by the release's group list (numbers only). Everything but the sound is the release's, byte for
byte, and checked by SHA-1 during the build. The sound is recorded from the player's ROMs in MAME (WebAssembly) and cut and encoded as the
release's tools do it (`lk_sfx_pack.py`, `snd_music.py`, `cart_audio.py`), to the release's sample lengths, so the Z80 drivers' tables fit.

MAME 0.289 needs the YM2413's instrument table (`ym2413_instruments.bin`) for this set: a non-merged `ladykill.zip` has it, split sets keep
it in `ym2413.zip` (the page takes both).

| File | Makes / does |
|---|---|
| `export.py <ladykill rom dir> <neo-lady-killer> public/data/lady-killer` | all data files of the builder, from the release build in `recomp/work` (`cart`, `neocd`, `gfx_fl`, `cov`, `sfx`, `music`, `cart_audio`, `intro`). Run it with that repo's `recomp/.venv/bin/python -I` |
| `gfx-test.ts` | Node: every cartridge and CD file but the recorded sound, compared with the release |
| `sound-test.ts` | Node: LKPCM.PCM from the release's own effect recordings (must be identical), and the music from browser-like recordings against the release's CD tracks and cartridge samples |
| `browser-test.mjs` | headless Chrome: the whole builder on the built site, all four formats; the downloads and the CD folder are copied out |

The recorder `public/mame/lkrec` is built with `tools/mame-wasm/build.sh lkrec src/mame/metro/metro.cpp`; `public/mame/lk_sndcap.lua`
sends one sound command with the game's protocol (as neo-lady-killer `recomp/tools/snd_probe.lua`), written at frame 416.

Inputs of `sound-test.ts`:

    # the release's effect recordings as raw float32
    recomp/.venv/bin/python -I -c "import numpy as np, json, sys; [np.load(f'recomp/work/snd/cmd{e[\"cmd\"]}.npy').astype('<f4').tofile(f'{sys.argv[2]}/{e[\"cmd\"]}.f32') for e in json.load(open(sys.argv[1]))['sound']['effects']]" <public/data/lady-killer/lk.json> <fx dir>
    # the music, recorded like the browser does (cd tools/mame-wasm; lkrec.js copied as lkrec.cjs next to lkrec.wasm, for require)
    OUT_DIR=<mu dir> node record-test.mjs <lkrec.cjs> <ladykill.zip> ladykill ../../public/mame/lk_sndcap.lua <cmd> <seconds>   # for each lk.json music entry

The music recordings from today's MAME (desktop and WebAssembly agree, 52 samples off by rounding in piece 10) match the release's within
0.98-1.0 similarity. Pieces 01 and 10 start 68 ms later than in the release's (older) recordings; each build cuts its intro and loop from its
own start, so the tracks stay consistent.

After every new release of the port: `lk_release.py` there, `export.py`, `gfx-test.ts`, `sound-test.ts`, then the browser test. Leak check of
`public/data/lady-killer`: `tools/leak-check.mjs --roms <the ROM files only> --pair e2.8g,e3.10g public/data/lady-killer`.
