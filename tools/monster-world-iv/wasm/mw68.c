/* mw68.c : library for the converter (mw68.py): runs single routines of the original program, so all graphics, maps and screens are unpacked by the game's
 * own code. Musashi 68000 core (copy in work/obj-neo/m68k), 2 MB ROM, 64 KB RAM, a model of the picture chip (as in neorun.c). No sound, no interrupts:
 * the program's "wait for the next picture" routine at WAIT returns at once and is counted. */
#include <stdint.h>
#include <string.h>
#include "m68k.h"
uint8_t rom[0x200000],ram[65536]; uint16_t vram[32768],cram[64],vsram[64]; uint8_t vreg[32]; uint32_t trapa[64]; int ntrap; int trapped; long steps,waits,maxwaits; uint32_t WAITPC; int mode;
/* optional log of picture memory writes: address, value, program address */
uint32_t wlog[400000][3]; int nlog,logon; static int pend,code,fill; static uint16_t vaddr,latch; static uint32_t cur; static int pass;
unsigned m68k_read_memory_8(unsigned a){ a&=0xffffff; if(a<0x200000) return rom[a]; if(a>=0xe00000) return ram[a&0xffff]; return a==0xa10001?0xa0:a>=0xc00000&&a<0xc00020?0x02:0; }
unsigned vread(void){ pend=0; unsigned d=(code&31)==0?vram[vaddr>>1]:(code&31)==4?vsram[vaddr>>1&63]:0; vaddr+=vreg[15]; return d; }
unsigned m68k_read_memory_16(unsigned a){ a&=0xffffff; if(a>=0xc00000&&a<0xc00004) return vread(); if(a>=0xc00004&&a<0xc00008){ pend=0; return 0x3608; } return m68k_read_memory_8(a)<<8|m68k_read_memory_8(a+1); }
unsigned m68k_read_memory_32(unsigned a){ unsigned h=m68k_read_memory_16(a)<<16; return h|m68k_read_memory_16(a+2); }
unsigned m68k_read_immediate_16(unsigned a){ return m68k_read_memory_16(a); } unsigned m68k_read_immediate_32(unsigned a){ return m68k_read_memory_32(a); }
unsigned m68k_read_pcrelative_8(unsigned a){ return m68k_read_memory_8(a); } unsigned m68k_read_pcrelative_16(unsigned a){ return m68k_read_memory_16(a); } unsigned m68k_read_pcrelative_32(unsigned a){ return m68k_read_memory_32(a); }
unsigned m68k_read_disassembler_8(unsigned a){ return 0; } unsigned m68k_read_disassembler_16(unsigned a){ return 0; } unsigned m68k_read_disassembler_32(unsigned a){ return 0; }
static void vput(uint16_t d){ int x=vaddr; switch(code&15){ case 1: if(x&1)d=d>>8|d<<8; vram[x>>1]=d; if(logon&&nlog<400000){ wlog[nlog][0]=x&~1; wlog[nlog][1]=d; wlog[nlog++][2]=cur; } break; case 3: cram[x>>1&63]=d; break; case 5: vsram[x>>1&63]=d; } vaddr+=vreg[15]; }
static void vdone(void){ unsigned e=vreg[21]+(vreg[22]<<8)+vreg[19]+(vreg[20]<<8); vreg[21]=e; vreg[22]=e>>8; vreg[19]=vreg[20]=0; }
static void vctrl(uint16_t d){ if(!pend){ if((d&0xC000)==0x8000){ vreg[d>>8&31]=d; return; } pend=1; vaddr=latch|(d&0x3fff); code=(code&0x3c)|d>>14; return; }
  pend=0; latch=(d&3)<<14; vaddr=latch|(vaddr&0x3fff); code=(code&3)|(d>>2&0x3c); if(!(code&0x20)||!(vreg[1]&0x10)) return;
  int n=vreg[20]<<8|vreg[19]; if(!n)n=65536; switch(vreg[23]>>6){ case 2: fill=1; break; case 3: { uint8_t*b=(uint8_t*)vram; uint16_t s=vreg[22]<<8|vreg[21]; while(n--){ b[vaddr^1]=b[s^1]; s++; vaddr+=vreg[15]; } vdone(); break; }
    default: { uint32_t s=vreg[23]<<17; uint16_t lo=vreg[22]<<8|vreg[21]; while(n--){ vput(m68k_read_memory_16(s|(uint32_t)lo<<1)); lo++; } vdone(); } } }
static void vdata(uint16_t d){ pend=0; vput(d); if(fill){ fill=0; int n=vreg[20]<<8|vreg[19]; if(!n)n=65536; uint8_t*b=(uint8_t*)vram; if((code&15)==1) while(n--){ b[vaddr^1]=d>>8; vaddr+=vreg[15]; } else while(n--) vput(d); vdone(); } }
void m68k_write_memory_8(unsigned a,unsigned v){ a&=0xffffff; if(a>=0xe00000) ram[a&0xffff]=v; else if(a>=0xc00000&&a<0xc00004) vdata((v&255)*0x101); else if(a>=0xc00004&&a<0xc00008) vctrl((v&255)*0x101); }
void m68k_write_memory_16(unsigned a,unsigned v){ a&=0xffffff; v&=0xffff; if(a>=0xe00000){ ram[a&0xffff]=v>>8; ram[(a+1)&0xffff]=v; } else if(a>=0xc00000&&a<0xc00004) vdata(v); else if(a>=0xc00004&&a<0xc00008) vctrl(v); }
void m68k_write_memory_32(unsigned a,unsigned v){ m68k_write_memory_16(a,v>>16); m68k_write_memory_16(a+2,v); }
int geo_m68k_int_ack(int l){ return -1; }
#define ENDPC 0xfffff0
static void hook(unsigned pc){ cur=pc&0xffffff; steps++; if(cur==ENDPC){ trapped=1; m68k_end_timeslice(); return; } if(pass){ pass=0; return; } for(int i=0;i<ntrap;i++) if(trapa[i]==cur){ trapped=2+i; m68k_end_timeslice(); return; } }
void init(void){ m68k_init(); m68k_set_cpu_type(M68K_CPU_TYPE_68000); m68k_set_instr_hook_callback(hook); *(uint32_t*)(ram+0xfff0)=0xfe60714e; ram[0xfff0]=0x60; ram[0xfff1]=0xfe; m68k_pulse_reset(); memcpy(vreg,rom+0x2a8,24); }
/* r = d0-d7 a0-a7; runs from pc until it returns, or a trap address is reached (result 2+index: go on with resume). 0 = too long */
int go(uint32_t*r,long max){ trapped=0; steps=0; while(!trapped&&steps<max) m68k_execute(100000); for(int i=0;i<16;i++) r[i]=m68k_get_reg(0,M68K_REG_D0+i); return trapped; }
int call(uint32_t pc,uint32_t*r,long max){ m68k_set_reg(M68K_REG_SR,0x2700); for(int i=0;i<15;i++) m68k_set_reg(M68K_REG_D0+i,r[i]); uint32_t sp=0xffff8f00; if(r[15]) sp=r[15]; sp-=4; m68k_write_memory_32(sp,ENDPC); m68k_set_reg(M68K_REG_SP,sp); m68k_set_reg(M68K_REG_PC,pc); return go(r,max); }
/* after a trap: act as if the routine at the trap address had returned */
int skip(uint32_t*r,long max){ uint32_t sp=m68k_get_reg(0,M68K_REG_SP); uint32_t pc=m68k_read_memory_32(sp); for(int i=0;i<15;i++) m68k_set_reg(M68K_REG_D0+i,r[i]); m68k_set_reg(M68K_REG_SP,sp+4); m68k_set_reg(M68K_REG_PC,pc); return go(r,max); }
/* after a trap: go on with the routine itself */
int cont(uint32_t*r,long max){ for(int i=0;i<16;i++) m68k_set_reg(M68K_REG_D0+i,r[i]); m68k_set_reg(M68K_REG_PC,cur); pass=1; return go(r,max); }
