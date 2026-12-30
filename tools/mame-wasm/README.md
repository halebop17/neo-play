# MAME for the ROM builders (WebAssembly)

The builders record the original game's music and effects in the player's browser by running the original sound
program in MAME, exactly as the release tools do with `mame -wavwrite` on the desktop.

- `build.sh`: builds MAME 0.289 for WebAssembly with a single driver, in batch mode (`PRECOMPILE=0`: with the extra `-include`s, the precompiled emu.h is not used and the build fails).
- `mame0289-batch.patch`: our changes to MAME 0.289 (`BATCH=1` build option):
  - the emulation runs in MAME's normal blocking loop until the Lua script exits, instead of one frame per
    browser animation frame (so a 300 s recording takes seconds, inside a Web Worker);
  - the output is a modular `MameModule` with `callMain`, `FS` and `ENV`, for workers and Node.
- `record-test.mjs`: runs a recording under Node and compares it with a reference WAV.

  - SDL uses its dummy video driver, so MAME never touches `window`/`document` (works in workers and Node).

| Game | Subtarget | Driver | Check against the desktop captures |
|---|---|---|---|
| Fantasy Zone | `fzrec` | `src/mame/sega/segas16a.cpp` | c81 identical; c90, c8F: a few samples differ by 1 LSB (float rounding, native FMA) |
| Neo Bobble | `x68rec` | `src/mame/sharp/x68k.cpp` | `x68000 -bios ipl11` (needs only cgrom.dat + iplromxv.dat); runs ~4.5x real time under Node. The X68000's sound is not sample-exact from run to run (here or native): music 0.997 correlation with the 0.5 release's recordings; see tools/neo-bobble |
| Ghouls'n Ghosts | `cps1rec` | `src/mame/capcom/cps1.cpp` | the recordings are the same from run to run (here and in the browser); compared with the desktop MAME captures of the release: same loudness and envelope, ~10 ms timing offset and small waveform differences (sub-frame timing of the command). The set's PAL files can be blank stand-ins |
| Parodius | `pdxrec` | `src/mame/konami/parodius.cpp` | the same from run to run; against the desktop captures of the beta1 release: 123 of 140 recordings identical, the rest differ by 1 LSB in a few hundred samples (float rounding). The release mixes both channels (the music is stereo) |
| Smash TV | `stvrec` | `src/mame/williams/midyunit.cpp` | `smashtv5`, about 20x real time; the script halts the main CPU, so only the sound board plays. The recordings are the same from run to run. Against the desktop captures: same chips used, same loudness; the waves differ where the board's own noise and timers run freely. Lua's `emu.wait` does not work in this build. The set's PAL files can be blank stand-ins |
| Shadow Dancer | `s18rec` | `src/mame/sega/segas18.cpp` | `shdancer`, about 10x real time, mono. Against the desktop captures of the beta1 release: the effects have the same envelopes (correlation above 0.9999) and the same peaks within 4 % |
| Lady Killer | `lkrec` | `src/mame/metro/metro.cpp` | `ladykill` (needs `ym2413_instruments.bin`), well over 10x real time under Node, mono. The same from run to run; against desktop MAME 0.289 with the same script: identical but for 52 samples (rounding) in a 46 s piece. The release's effects come out byte for byte from the release's own recordings; see tools/lady-killer |
| (tests) | `ngcdrec` | `src/mame/snk/neogeocd.cpp` | not on the site: runs built Neo Geo CD discs off-screen under Node (tools/neo-ghouls/ngcdrun.mjs) |

## Building a new recorder

MAME's build fails in a path with spaces, also through a link. The finished `.js`/`.wasm` recorders run from anywhere, so
`~/mame-wasm` may be a link to another drive. If that drive has spaces in its name, build in a temporary folder:

1. `./build.sh <subtarget> <driver source> ~/mame-build-tmp` (it downloads MAME into that folder first)
2. copy the new `.js` and `.wasm` from `~/mame-build-tmp` to `~/mame-wasm`
3. delete `~/mame-build-tmp`

## License

MAME is distributed under the GPL-2.0-or-later. Source: https://github.com/mamedev/mame/tree/mame0289 plus
`mame0289-batch.patch` in this folder. The `.wasm` files are built from exactly that source with `build.sh`.
