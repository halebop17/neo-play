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

## License

MAME is distributed under the GPL-2.0-or-later. Source: https://github.com/mamedev/mame/tree/mame0289 plus
`mame0289-batch.patch` in this folder. The `.wasm` files are built from exactly that source with `build.sh`.
