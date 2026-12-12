# Fantasy Zone builder tools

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
