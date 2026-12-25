#!/usr/bin/env python3
"""build.py <Genesis Plus GX folder, commit 6f6d34f, with gpgx.patch> <folder with Musashi 4.60 (m68kcpu.c, m68kops.c, m68k.h ...)>
Makes the two WebAssembly modules of the Monster World IV builder in src/builders/monster-world-iv/wasm (needs emscripten):
  mwsound.js/.wasm   mdrec.c + Genesis Plus GX + mwconv.c      records the original's sound program and converts the recordings
  mwgfx.js/.wasm     mw68.c + Musashi                          runs the original's own routines that unpack its graphics
  public/monster-world-iv/source.zip   everything both are made of, with the licences"""
import glob,os,shutil,subprocess,sys,tempfile,zipfile
from concurrent.futures import ThreadPoolExecutor
here=os.path.dirname(os.path.abspath(__file__)); out=os.path.normpath(here+'/../../../public/monster-world-iv'); mod=os.path.normpath(here+'/../../../src/builders/monster-world-iv/wasm'); G,M=(os.path.abspath(x) for x in sys.argv[1:3]); tmp=tempfile.mkdtemp(); [os.makedirs(d,exist_ok=True) for d in (out,mod)]; os.chdir(G)
CK='core/cd_hw/libchdr'; Z=CK+'/deps/zlib-1.3.1'; LC='libretro/libretro-common'
inc=['core','core/z80','core/m68k','core/ntsc','core/sound','core/sound/minimp3','core/input_hw','core/cd_hw','core/cart_hw','core/cart_hw/svp','core/debug','libretro',LC+'/include',CK+'/src',CK+'/include',Z]
defs=['HOOK_CPU','__LIBRETRO__','LSB_FIRST','BYTE_ORDER=LITTLE_ENDIAN','HAVE_ZLIB','MAXROMSIZE=33554432','USE_LIBRETRO_VFS','USE_16BPP_RENDERING','INLINE=static inline','M68K_OVERCLOCK_SHIFT=20','Z80_OVERCLOCK_SHIFT=20','HAVE_YM3438_CORE','HAVE_OPLL_CORE']
src=[f for d in ('core','core/z80','core/m68k','core/ntsc','core/sound','core/input_hw','core/cd_hw','core/cart_hw','core/cart_hw/svp','core/debug') for f in sorted(glob.glob(d+'/*.c'))]
src+=['libretro/libretro.c','libretro/scrc32.c']+[LC+x for x in ('/streams/file_stream.c','/streams/file_stream_transforms.c','/compat/fopen_utf8.c','/compat/compat_strl.c','/encodings/encoding_utf.c','/vfs/vfs_implementation.c')]+[Z+'/'+x+'.c' for x in ('adler32','inffast','inflate','inftrees','zutil')]+[here+'/mdrec.c']
def run(*a):
    r=subprocess.run(['nice','-n','19','emcc',*a],capture_output=True,text=True)
    if r.returncode: sys.exit(' '.join(a)[-300:]+'\n'+r.stderr[:3000])
def cc(s):
    o=tmp+'/'+s.replace('/','_').replace(' ','_')[-90:]+'.o'; run('-O2','-w','-fcommon','-ffp-contract=off',*['-I'+i for i in inc],*['-D'+d for d in defs],*(['-Dpsg_write=mdrun_psg_write'] if s.endswith('memz80.c') else []),'-c',s,'-o',o); return o
with ThreadPoolExecutor(3) as ex: obj=list(ex.map(cc,src))
run('-O3','-msimd128','-ffp-contract=off','-c',here+'/mwconv.c','-o',tmp+'/mwconv.o')
link=['-sMODULARIZE=1','-sEXPORT_ES6=1','-sENVIRONMENT=worker,web','-sALLOW_MEMORY_GROWTH=1','-sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP16,HEAPF64,HEAPU32,HEAPU16','-sSTACK_SIZE=1048576']
run('-O2',*obj,tmp+'/mwconv.o','-o',mod+'/mwsound.js',*link,'-sEXPORT_NAME=MwSound','-sINITIAL_MEMORY=100663296','-sEXPORTED_FUNCTIONS=_boot,_record,_resample,_encode,_malloc,_free')
run('-O2','-w','-I'+M,here+'/mw68.c',M+'/m68kcpu.c',M+'/m68kops.c','-o',mod+'/mwgfx.js',*link,'-sEXPORT_NAME=MwGfx','-sFILESYSTEM=0','-sEXPORTED_FUNCTIONS=_init,_call,_cont,_skip,_rom,_ram,_vram,_vreg,_malloc,_free')
with zipfile.ZipFile(out+'/source.zip','w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for top in ('core','libretro','LICENSE.txt','README.md'):
        for f in ([top] if os.path.isfile(top) else sorted(glob.glob(top+'/**/*',recursive=True))):
            if os.path.isfile(f) and not f.endswith('.o'): z.write(f,'genesis-plus-gx/'+f)
    for f in sorted(glob.glob(M+'/*.[ch]')): z.write(f,'musashi/'+os.path.basename(f))
    for f in sorted(glob.glob(here+'/*.*')): z.write(f,'neo-play/'+os.path.basename(f))
shutil.rmtree(tmp); print({f:os.path.getsize(d+'/'+f) for d in (out,mod) for f in os.listdir(d)})
