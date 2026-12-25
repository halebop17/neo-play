/* The original's sound program, recorded piece by piece in the browser: Genesis Plus GX without picture (as neo-landstalker recomp/tools/mdsound.c does on the desktop; the samples are the same).
 * boot(rom, bytes): the game starts until its sound program is loaded, then the main processor is parked in an endless loop. The page keeps a copy of the memory after that and puts it
 * back before every record(). record(command, samples): the command goes to the sound program's mailbox (1FFF, level at 1FFC); returns the samples (16 bit, stereo, 44,100 Hz). */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <emscripten.h>
#include "shared.h"
#include "libretro.h"
#undef FILE
extern unsigned char zram[]; void mdrun_dma(unsigned src,unsigned bytes){}
static int16_t*out; static int pos,want;
static struct retro_game_info_ext gx; static struct retro_game_info g;
static bool env(unsigned c,void*d){ switch(c){
  case RETRO_ENVIRONMENT_GET_GAME_INFO_EXT: *(const struct retro_game_info_ext**)d=&gx; return 1;      /* the ROM is in memory, there is no file */
  case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY: case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY: *(const char**)d="."; return 1;
  case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: return *(enum retro_pixel_format*)d==RETRO_PIXEL_FORMAT_RGB565;
  case RETRO_ENVIRONMENT_GET_VARIABLE: ((struct retro_variable*)d)->value=0; return 0; } return 0; }
static void vcb(const void*d,unsigned w,unsigned h,size_t p){} static void pcb(void){} static int16_t icb(unsigned p,unsigned dev,unsigned i,unsigned id){ return 0; }
static size_t abcb(const int16_t*d,size_t n){ if(out&&pos<want){ int k=want-pos<(int)n?want-pos:(int)n; memcpy(out+2*pos,d,4*k); pos+=k; } return n; } static void acb(int16_t l,int16_t r){ int16_t s[2]={l,r}; abcb(s,1); }
EMSCRIPTEN_KEEPALIVE int boot(void*rom,int size){
  retro_set_environment(env);retro_set_video_refresh(vcb);retro_set_audio_sample(acb);retro_set_audio_sample_batch(abcb);retro_set_input_poll(pcb);retro_set_input_state(icb);
  gx.full_path="./rom.gen"; gx.dir="."; gx.name="rom"; gx.ext="gen"; gx.data=rom; gx.size=size;
  retro_init(); g.path="./rom.gen"; g.data=rom; g.size=size; if(!retro_load_game(&g)) return 0;
  for(int i=0;i<300;i++) retro_run();
  *(uint16_t*)(work_ram+0x8000)=0x60FE; m68k.pc=0xFF8000; m68k.int_mask=7<<8;
  for(int i=0;i<10;i++) retro_run();
  zram[0x1FFC]=0x0F; zram[0x1FFF]=0xFE; for(int i=0;i<90;i++) retro_run();
  return 1; }
EMSCRIPTEN_KEEPALIVE int record(int cmd,int16_t*to,int samples){ out=to; pos=0; want=samples; zram[0x1FFC]=0x0F; zram[0x1FFF]=cmd; for(int i=0;i<samples/700+30&&pos<want;i++) retro_run(); out=0; return pos; }
