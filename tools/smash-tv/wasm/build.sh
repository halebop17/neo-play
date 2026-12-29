#!/bin/zsh
# The Smash TV builder's native tools as WebAssembly (public/smash-tv): the GNU assembler tools (binutils 2.44, m68k ELF) and MAME's TMS34010
# disassembler. Needs emscripten (made with 7.0.5) and Xcode's cc. binutils does not build in a path with spaces.
#   ./build.sh <work folder without spaces>
set -e
HERE=${0:A:h}; OUT=$HERE/../../../public/smash-tv; W=${1:?work folder}
mkdir -p $W $OUT; cd $W
[[ -d binutils-2.44 ]] || curl -L https://ftp.gnu.org/gnu/binutils/binutils-2.44.tar.xz | tar xJ
mkdir -p bu; cd bu
export CC_FOR_BUILD=cc
nice emconfigure ../binutils-2.44/configure --build=$(../binutils-2.44/config.guess) --host=wasm32-unknown-emscripten --target=m68k-neogeo-elf \
  --disable-nls --disable-gdb --disable-gprof --disable-gprofng --disable-werror --disable-plugins --without-zstd --disable-shared --enable-static \
  CFLAGS="-O2 -g0 -DHAVE_PSIGNAL=1"
nice emmake make -j3 -k configure-host MAKEINFO=true
nice emmake make -j3 -k all-gas all-ld all-binutils MAKEINFO=true LDFLAGS="-sMODULARIZE=1 -sEXPORT_NAME=BuModule -sALLOW_MEMORY_GROWTH=1 \
  -sFORCE_FILESYSTEM=1 -sEXPORTED_RUNTIME_METHODS=FS,PROXYFS,callMain -sINVOKE_RUN=0 -sSTACK_SIZE=4194304 -sWASM_ASYNC_COMPILATION=0 \
  -sENVIRONMENT=node,worker -lproxyfs.js" || true                    # (programs we do not use may fail)
for p in as:gas/as-new ld:ld/ld-new nm:binutils/nm-new objcopy:binutils/objcopy objdump:binutils/objdump; do
  n=${p%%:*} f=${p#*:}
  for x in $f.js $f; do [[ -f $x ]] && { cp $x $OUT/$n.js; break; }; done
  cp $f.wasm $OUT/$n.wasm
  python3 $HERE/sync.py $OUT/$n.js BuModule
done
cd $HERE
em++ -O2 -std=c++17 -I. dis.cpp 34010dsm.cpp -o $OUT/dis.js -sMODULARIZE=1 -sEXPORT_NAME=DisModule -sWASM_ASYNC_COMPILATION=0 \
  -sALLOW_MEMORY_GROWTH=1 -sENVIRONMENT=node,worker -sEXPORTED_FUNCTIONS=_dis,_malloc,_free -sEXPORTED_RUNTIME_METHODS=UTF8ToString,HEAPU8 -Wno-format-security
python3 $HERE/sync.py $OUT/dis.js DisModule
chmod 644 $OUT/*
