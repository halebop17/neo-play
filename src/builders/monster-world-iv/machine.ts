// Runs single routines of the original program (mw68.c: a 68000 with the original's ROM, its memory and a model of the picture chip), so its graphics are unpacked by the
// game's own code. As neo-monster4 recomp/tools/mw68.py.
import type { MwModule } from './wasm';

type Reg = `${'d' | 'a'}${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`;

export class Machine {
  private r: number;
  constructor(private m: MwModule, readonly rom: Uint8Array) {
    m.HEAPU8.set(rom, m._rom as number);
    (m._init as () => void)();
    this.r = m._malloc(64);
  }
  /** a copy of the memory from a (0-0xFFFF) */
  ram(a: number, n: number): Uint8Array { const p = (this.m._ram as number) + a; return this.m.HEAPU8.slice(p, p + n); }
  clearRam(a = 0, n = 65536): void { const p = (this.m._ram as number) + a; this.m.HEAPU8.fill(0, p, p + n); }
  ww(a: number, v: number): void { const p = (this.m._ram as number) + a; this.m.HEAPU8[p] = (v >> 8) & 255; this.m.HEAPU8[p + 1] = v & 255; }
  rw(a: number): number { const p = (this.m._ram as number) + a; return (this.m.HEAPU8[p] << 8) | this.m.HEAPU8[p + 1]; }
  clearVram(): void { const p = this.m._vram as number; this.m.HEAPU8.fill(0, p, p + 65536); }
  setReg(n: number, v: number): void { this.m.HEAPU8[(this.m._vreg as number) + n] = v; }
  /** picture memory, in the console's byte order */
  vram(a: number, n: number): Uint8Array {
    const p = (this.m._vram as number) + a, h = this.m.HEAPU8, o = new Uint8Array(n);
    for (let i = 0; i < n; i += 2) { o[i] = h[p + i + 1]; o[i + 1] = h[p + i]; }
    return o;
  }
  call(pc: number, reg: Partial<Record<Reg, number>> = {}): void {
    const h = this.m.HEAPU32, o = this.r >> 2;
    h.fill(0, o, o + 16);
    for (const [k, v] of Object.entries(reg)) h[o + (k[0] === 'a' ? 8 : 0) + Number(k[1])] = v! >>> 0;
    if ((this.m._call as (pc: number, r: number, max: number) => number)(pc, this.r, 20000000) !== 1) throw new Error(`a routine of the original did not end (${pc.toString(16)})`);
  }
}
