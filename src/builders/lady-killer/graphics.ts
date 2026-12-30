// Lady Killer's program and graphics for the Neo Geo, from the player's ladykill.zip: the same bytes as the beta1 release
// (neo-lady-killer recomp/tools/lk_cart_build.py, lk_neocd_build.py, gfx_build.py). The port's own parts come from public/data/lady-killer
// (tools/lady-killer/export.py): patches that hold only our bytes, our tables, and the order of the layer groups.

export const MB = 1 << 20;
const GDATA = 0x080000, GDIR = 0x0c6000, GDATA_SRC = 0x36b000, GDATA_END = 0x3b0000, TILEEMPTY = 0x0f0000;

/** e2.8g / e3.10g -> the 68000 program (512 KB) */
export function program(files: Map<string, Uint8Array>): Uint8Array {
  const ev = files.get('e2.8g')!, od = files.get('e3.10g')!;
  const p = new Uint8Array(2 * ev.length);
  for (let i = 0; i < ev.length; i++) { p[2 * i] = ev[i]; p[2 * i + 1] = od[i]; }
  return p;
}

/** the four graphics ROMs as MAME loads them (ROM_LOAD64_WORD): 4 MB */
export function gfxRom(files: Map<string, Uint8Array>): Uint8Array {
  const g = new Uint8Array(4 * MB);
  ['ladyj-4.15f', 'ladyj-7.17d', 'ladyj-5.17f', 'ladyj-6.15d'].forEach((n, k) => {
    const d = files.get(n)!;
    for (let i = 0; i < d.length; i += 2) { const o = (i >> 1) * 8 + 2 * k; g[o] = d[i]; g[o + 1] = d[i + 1]; }
  });
  return g;
}

/** pens of the graphics ROM, one per byte (low nibble = left pixel) */
function pixels(g: Uint8Array): Uint8Array {
  const pix = new Uint8Array(2 * g.length);
  for (let i = 0; i < g.length; i++) { pix[2 * i] = g[i] & 15; pix[2 * i + 1] = g[i] >> 4; }
  return pix;
}

/** bit (7 - t % 8) of byte t / 8: arcade tile t (8x8, 32 bytes) is fully transparent (all pens 15) */
export function tileEmpty(g: Uint8Array): Uint8Array {
  const n = g.length / 32, out = new Uint8Array(n / 8);
  for (let t = 0; t < n; t++) {
    let empty = true;
    for (let i = 32 * t; i < 32 * t + 32 && empty; i++) empty = g[i] === 0xff;
    if (empty) out[t >> 3] |= 0x80 >> (t & 7);
  }
  return out;
}

/** apply a patch (records: offset.l, length.l, bytes) in place */
export function applyPatch(base: Uint8Array, patch: Uint8Array): Uint8Array {
  const dv = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  for (let p = 0; p < patch.length;) {
    const at = dv.getUint32(p), n = dv.getUint32(p + 4);
    if (at + n > base.length) throw new Error('a program patch does not fit');
    base.set(patch.subarray(p + 8, p + 8 + n), at);
    p += 8 + n;
  }
  return base;
}

/** the parts every program image takes from the ROMs: the program, the graphics ROM's data area and directory */
function romBase(size: number, fill: number, prog: Uint8Array, g: Uint8Array): Uint8Array {
  const b = new Uint8Array(size).fill(fill);
  b.set(prog, 0);
  b.set(g.subarray(GDATA_SRC, GDATA_END), GDATA);
  b.set(g.subarray(0, 0x20), GDIR);
  return b;
}

/** the cartridge's P1 (1 MB) */
export function makeP1(prog: Uint8Array, g: Uint8Array, tem: Uint8Array, patch: Uint8Array): Uint8Array {
  const b = romBase(MB, 0xff, prog, g);
  b.set(tem, TILEEMPTY);
  return applyPatch(b, patch);
}

/** the CD's LKPROG.PRG */
export function makePrg(prog: Uint8Array, g: Uint8Array, patch: Uint8Array): Uint8Array {
  const dv = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  let end = 0;
  for (let p = 0; p < patch.length; p += 8 + dv.getUint32(p + 4)) end = Math.max(end, dv.getUint32(p) + dv.getUint32(p + 4));
  return applyPatch(romBase(end, 0, prog, g), patch);
}

// ---------------------------------------------------------------- tiles (gfx_build.py)

/** 16x16 Neo pens -> 128 bytes in the CD's .spr format (blocks top right, bottom right, top left, bottom left; bytes of planes 1 0 3 2) */
function encodeTile(px: Uint8Array, out: Uint8Array): void {
  out.fill(0);
  const blocks = [[0, 8], [8, 8], [0, 0], [8, 0]], planes = [1, 0, 3, 2];
  for (let bi = 0; bi < 4; bi++) {
    const [y0, x0] = blocks[bi];
    for (let y = 0; y < 8; y++) {
      for (let k = 0; k < 4; k++) {
        let v = 0;
        for (let x = 0; x < 8; x++) v |= ((px[(y0 + y) * 16 + x0 + x] >> planes[k]) & 1) << x;
        out[bi * 32 + y * 4 + k] = v;
      }
    }
  }
}

/** arcade pens -> Neo pens: 15 (transparent) -> 0, 0 -> 15 */
const swapPen = (p: number) => (p === 15 ? 0 : p === 0 ? 15 : p);

class TileSet {
  index = new Map<string, number>();
  tiles: Uint8Array[] = [];
  private enc = new Uint8Array(128);
  constructor() { this.add16(new Uint8Array(256).fill(15)); }     // tile 0: empty
  /** 16x16 arcade pens -> the tile's number (a new one if no tile so far is the same) */
  add16(px: Uint8Array): number {
    const neo = px.map(swapPen);
    encodeTile(neo, this.enc);
    const key = String.fromCharCode(...this.enc);
    let i = this.index.get(key);
    if (i === undefined) { i = this.tiles.length; this.index.set(key, i); this.tiles.push(this.enc.slice()); }
    return i;
  }
}

/** the sprite pieces of the game's frame table (program 0x40000: 16,384 frame pointers), sorted as gfx_build.py sorts them */
function framePieces(prog: Uint8Array): [number, number][] {
  const dv = new DataView(prog.buffer, prog.byteOffset, prog.byteLength);
  const seen = new Set<number>();
  for (let i = 0; i < 0x4000; i++) {
    const a = dv.getUint32(0x40000 + 4 * i);
    if (!(a >= 0x40000 && a < 0x7ff00)) continue;
    const n = dv.getUint16(a);
    if (n === 0 || n > 512 || a + 2 + 6 * n > prog.length) continue;
    for (let k = 0; k < n; k++) {
      const at = dv.getUint16(a + 2 + 6 * k + 2), code = dv.getUint16(a + 2 + 6 * k + 4);
      const full = ((at & 15) * 65536 + code + 2) & 0xfffff;
      seen.add(full * 64 + ((at >> 8) & 0x3f));
    }
  }
  return [...seen].sort((a, b) => a - b).map((k) => [Math.floor(k / 64), k % 64]);
}

/** every Neo tile, in the release's order: the sprite pieces' tiles, then the layer groups' (groups.bin) -> tiles (.spr, 128 bytes each) */
export function makeTiles(prog: Uint8Array, g: Uint8Array, groups: Uint8Array): Uint8Array[] {
  const pix = pixels(g), ts = new TileSet(), t16 = new Uint8Array(256);
  for (const [code, sz] of framePieces(prog)) {
    const w = ((sz >> 3) & 7) * 8 + 8, h = (sz & 7) * 8 + 8, start = 64 * code;
    if (start + w * h > pix.length) continue;
    const cols = (w + 15) >> 4, rows = (h + 15) >> 4;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const py = 16 * r + y, px = 16 * c + x;
            t16[16 * y + x] = py < h && px < w ? pix[start + py * w + px] : 15;
          }
        }
        ts.add16(t16);
      }
    }
  }
  // layer groups: 2x2 cells (32-bit values: 0 none, 0x80000000 | pen12 a solid colour, 0x40000000 | pal << 22 | flip << 20 | tile20),
  // one Neo tile per palette used, palettes in ascending order
  const dv = new DataView(groups.buffer, groups.byteOffset, groups.byteLength);
  for (let o = 0; o < groups.length; o += 16) {
    const byp = new Map<number, Uint8Array>();
    for (let q = 0; q < 4; q++) {
      const v = dv.getUint32(o + 4 * q);
      if (!v) continue;
      let pal: number;
      const cell = new Uint8Array(64);
      if (v >>> 31) {
        const pen = v & 0xfff;
        cell.fill(pen & 15); pal = pen >> 4;
      } else {
        const tile = v & 0xfffff, flip = (v >>> 20) & 3;
        pal = (v >>> 22) & 0xff;
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            const sy = flip & 1 ? 7 - y : y, sx = flip & 2 ? 7 - x : x;
            cell[8 * y + x] = pix[64 * tile + 8 * sy + sx];
          }
        }
      }
      let t = byp.get(pal);
      if (!t) { t = new Uint8Array(256).fill(15); byp.set(pal, t); }
      const y0 = 8 * (q >> 1), x0 = 8 * (q & 1);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) t[(y0 + y) * 16 + x0 + x] = cell[8 * y + x];
    }
    for (const p of [...byp.keys()].sort((a, b) => a - b)) ts.add16(byp.get(p)!);
  }
  return ts.tiles;
}

/** tiles (.spr) + the intro's (C1 / C2, from its tile base) -> the cartridge's C1 / C2 (2 MB each) */
export function cromPair(tiles: Uint8Array[], introC1: Uint8Array, introC2: Uint8Array, introTile: number): [Uint8Array, Uint8Array] {
  const c1 = new Uint8Array(2 * MB), c2 = new Uint8Array(2 * MB);
  if (tiles.length > introTile) throw new Error('the game\'s tiles reach into the intro\'s');
  tiles.forEach((t, n) => {
    const o = 64 * n;
    for (let k = 0, j = 0; k < 128; k += 4, j += 2) { c1[o + j] = t[k + 1]; c1[o + j + 1] = t[k]; c2[o + j] = t[k + 3]; c2[o + j + 1] = t[k + 2]; }
  });
  c1.set(introC1, 64 * introTile); c2.set(introC2, 64 * introTile);
  return [c1, c2];
}

/** tiles (.spr) + the intro's -> the CD's LKSPR0..3.SPR (1 MB each, the last one as long as it needs) */
export function sprFiles(tiles: Uint8Array[], introC1: Uint8Array, introC2: Uint8Array, introTile: number): Uint8Array[] {
  const all = new Uint8Array(128 * introTile + 2 * introC1.length);
  tiles.forEach((t, n) => all.set(t, 128 * n));
  for (let i = 0, o = 128 * introTile; i < introC1.length; i += 2, o += 4) {
    all[o] = introC1[i + 1]; all[o + 1] = introC1[i]; all[o + 2] = introC2[i + 1]; all[o + 3] = introC2[i];
  }
  const out: Uint8Array[] = [];
  for (let o = 0; o < all.length; o += MB) out.push(all.subarray(o, Math.min(all.length, o + MB)));
  return out;
}
