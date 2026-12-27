#!/bin/zsh
# Build a headless, batch-mode MAME 0.289 for WebAssembly with one driver, used by the ROM builders
# to record the original game's sound in the player's browser.
#   ./build.sh <subtarget> <driver source> [mame dir]
#   e.g. ./build.sh fzrec src/mame/sega/segas16a.cpp
# Needs emscripten (brew install emscripten). MAME's build does not work in a path with spaces,
# so the source lives in ~/mame-wasm by default; if that is a link to such a path, pass another [mame dir] (README.md). Output: <mame dir>/<subtarget>.js + .wasm
set -e
SUB=$1; SRC=$2; MAME=${3:-$HOME/mame-wasm}
HERE=${0:A:h}
if [[ ! -d $MAME ]]; then
  git clone --depth 1 --branch mame0289 https://github.com/mamedev/mame.git $MAME
fi
cd $MAME
# apply our patch unless it is already applied; any other failure stops the build
if ! git apply --reverse --check $HERE/mame0289-batch.patch 2>/dev/null; then
  git apply $HERE/mame0289-batch.patch
fi
export EMSCRIPTEN="$(em-config EMSCRIPTEN_ROOT)"
# Newer emscripten libc++ no longer includes these headers transitively; MAME 0.289 relies on it.
emmake make SUBTARGET=$SUB SOURCES=$SRC BATCH=1 REGENIE=1 OPTIMIZE=3 NOWERROR=1 PRECOMPILE=0 \
  ARCHOPTS_CXX="-include cstdlib -include cmath -include vector -include algorithm -include cstring -include string" \
  -j$(( $(sysctl -n hw.ncpu) - 2 ))
ls -la $MAME/$SUB.js $MAME/$SUB.wasm
