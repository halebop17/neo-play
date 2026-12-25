// Landstalker graphics: the Neo Geo C-ROM pair and S-ROM from the player's ROM, as neo-landstalker recomp/port/build_neo.py makes them. Rooms, menus and pictures follow a plan
// (gfx-plan.bin: numbers only, made by tools/landstalker/export.py): which 8x8 piece of the original goes where. Figures, letters, town names and credits are put together here.
import { inflateSync } from 'fflate';

export interface GfxLists {
  /** every graphics file: address in the ROM, kind (0 = 4 bit tiles, 1 = packed, 2 = tiles of a figure, 3 = 1 bit, 4 = 2 bit), bytes */
  sources: [number, number, number][];
  /** addresses of the figures, in the order of their tiles, and the first tile */
  figures: number[]; figureTile: number;
  /** the letters' font and widths; first tile of the pairs of letters */
  font: number; advance: number[]; textTile: number;
  /** names of the towns: address, letters */
  towns: [number, number][]; townTile: number;
  star: number;
  /** first tile, number of tiles that consist of four pieces each */
  runs: [number, number][];
  credits: { font: number; rows: number; tile: number };
  arrows: { at: number; tiles: [number, number[], number][] };
}

/** pictures, one byte per dot (colour number 0-15) */
type Pix = Uint8Array;

function nibbles(b: Uint8Array): Pix {
  const o = new Uint8Array(b.length * 2);
  for (let i = 0; i < b.length; i++) { o[2 * i] = b[i] >> 4; o[2 * i + 1] = b[i] & 15; }
  return o;
}

/** the game's packing (LZ77) */
function unpack(rom: Uint8Array, p: number): Uint8Array {
  let o = new Uint8Array(0x10000), n = 0;
  const put = (v: number) => { if (n === o.length) { const q = new Uint8Array(2 * n); q.set(o); o = q; } o[n++] = v; };
  for (;;) {
    for (let c = rom[p++], k = 0; k < 8; k++, c <<= 1) {
      if (c & 0x80) { put(rom[p++]); continue; }
      const x = rom[p], d = ((x & 0xf0) << 4) | rom[p + 1];
      p += 2;
      if (!d) return o.slice(0, n);
      if (d > n) throw new Error('graphics: damaged data');
      for (let i = 18 - (x & 15); i > 0; i--) put(o[n - d]);
    }
  }
}

const s8 = (v: number) => (v & 128 ? v - 256 : v);

/** a figure: its pieces (y, x, height and width in tiles) and its tiles */
function figure(rom: Uint8Array, p: number): { pieces: number[][]; tiles: Uint8Array } {
  const pieces: number[][] = [], t: Uint8Array[] = [];
  for (;;) {
    const y = rom[p++], x = rom[p++];
    pieces.push([s8((y * 2) & 0xf8), s8((x * 2) & 0xf8), (x & 3) + 1, (y & 3) + 1]);
    if (x & 128 || pieces.length === 8) break;
  }
  for (;;) {
    const c = (rom[p] << 8) | rom[p + 1], n = (c & 0xfff) * 2;
    p += 2;
    if (c & 0x8000) t.push(new Uint8Array(n));
    else if (c & 0x2000) { t.push(unpack(rom, p)); break; }
    else { t.push(rom.subarray(p, p + n)); p += n; }
    if (c & 0x4000) break;
  }
  const tiles = new Uint8Array(t.reduce((s, x) => s + x.length, 0));
  t.reduce((o, x) => (tiles.set(x, o), o + x.length), 0);
  return { pieces, tiles };
}

class Cart {
  c1 = new Uint8Array(4 << 20);
  c2 = new Uint8Array(4 << 20);
  /** one quarter (0 left, 1 right, + 2 lower) of tile t: 8x8 dots from px at o, step dots per line */
  quarter(t: number, q: number, px: Pix, o: number, step = 8): void {
    let a = t * 64 + [32, 0, 48, 16][q];
    for (let y = 0; y < 8; y++, o += step, a += 2) {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
      for (let x = 0; x < 8; x++) {
        const c = px[o + x];
        b0 |= (c & 1) << x; b1 |= ((c >> 1) & 1) << x; b2 |= ((c >> 2) & 1) << x; b3 |= (c >> 3) << x;
      }
      this.c1[a] = b0; this.c1[a + 1] = b1; this.c2[a] = b2; this.c2[a + 1] = b3;
    }
  }
  /** a 16x16 picture inside a larger one, w dots per line */
  tile(t: number, px: Pix, o = 0, w = 16): void {
    for (let q = 0; q < 4; q++) this.quarter(t, q, px, o + (q & 1) * 8 + (q >> 1) * 8 * w, w);
  }
}

export interface GfxResult { c1: Uint8Array; c2: Uint8Array; s1: Uint8Array }

export function buildGfx(rom: Uint8Array, packed: Uint8Array, L: GfxLists, progress?: (f: number) => void): GfxResult {
  const c = new Cart(), u16 = (a: number) => (rom[a] << 8) | rom[a + 1];
  // ---- all pieces of the original: 16 of one colour, then every graphics file
  const parts: Pix[] = [new Uint8Array(1024).map((_, i) => i >> 6)];
  for (const [at, kind, n] of L.sources) {
    let p: Pix;
    if (kind === 1) p = nibbles(unpack(rom, at));
    else if (kind === 2) p = nibbles(figure(rom, at).tiles);
    else if (kind === 0) p = nibbles(rom.subarray(at, at + n));
    else {
      const bits = kind === 3 ? 1 : 2;
      p = new Uint8Array((n * 8) / bits);
      for (let i = 0; i < p.length; i++) p[i] = (rom[at + ((i * bits) >> 3)] >> (8 - bits - ((i * bits) & 7))) & (bits === 1 ? 1 : 3);
    }
    parts.push(p.subarray(0, p.length & ~63));
  }
  const pool = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  parts.reduce((o, x) => (pool.set(x, o), o + x.length), 0);
  progress?.(0.3);

  // ---- the plan
  const plan = inflateSync(packed.subarray(4), { out: new Uint8Array(new DataView(packed.buffer, packed.byteOffset).getUint32(0, true)) });
  const dv = new DataView(plan.buffer, plan.byteOffset, plan.byteLength), u32 = (o: number) => dv.getUint32(o, true);
  if (String.fromCharCode(...plan.subarray(0, 4)) !== 'LSGP' || u32(4) !== 1) throw new Error('graphics plan: unknown format');
  const [quarters, luts, tiles, canvases, crops, lines, logos] = [8, 12, 16, 20, 24, 28, 32].map(u32);
  const oS = 36 + luts * 16, oI = oS + quarters * 4, oT = oI + quarters * 2, oF = oT + tiles * 16, oC = oF + 4096 * 4, oX = oC + canvases * 1260 * 4, oG = oX + crops * 16, oL = oG + logos * 12;
  const made = new Uint8Array(quarters * 64);
  for (let i = 0; i < quarters; i++) {
    const s = u32(oS + 4 * i), o = (s & 0x3fffffff) * 64, flip = s >>> 30, lut = 36 + 16 * dv.getUint16(oI + 2 * i, true);
    if (o >= pool.length) throw new Error('graphics plan: does not fit this ROM');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) made[i * 64 + y * 8 + x] = plan[lut + pool[o + (flip & 2 ? 7 - y : y) * 8 + (flip & 1 ? 7 - x : x)]];
  }
  let at = 0;
  for (const [first, n] of L.runs) for (let t = first; t < first + n; t++, at++) for (let q = 0; q < 4; q++) c.quarter(t, q, made, u32(oT + 16 * at + 4 * q) * 64);
  if (at !== tiles) throw new Error('graphics plan: wrong size');
  progress?.(0.5);

  // ---- figures: up to 8 pieces, the first one in front, cut into columns of 16 dots from the left edge of the picture on
  at = L.figureTile;
  for (const f of L.figures) {
    const { pieces, tiles: t } = figure(rom, f), W = 512, px = new Uint8Array(W * W), set: number[] = [];
    let n = 0;
    for (const [y, x, h, w] of pieces) for (let cc = 0; cc < w; cc++) for (let r = 0; r < h; r++, n += 32) for (let i = 0; i < 64; i++) {
      const b = t[n + (i >> 1)] ?? 0, v = i & 1 ? b & 15 : b >> 4, o = (y + r * 8 + (i >> 3) + 256) * W + x + cc * 8 + (i & 7) + 256;
      if (v && !px[o]) { px[o] = v; set.push(o); }
    }
    if (!set.length) continue;
    let x0 = W, x1 = 0;
    for (const o of set) { x0 = Math.min(x0, o % W); x1 = Math.max(x1, o % W); }
    for (let x = x0; x <= x1; x += 16) {
      let y0 = W, y1 = -1;
      for (const o of set) if (o % W >= x && o % W < x + 16) { const y = Math.floor(o / W); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      for (let y = y0; y <= y1; y += 16) c.tile(at++, px, y * W + x, W);
    }
  }
  progress?.(0.6);

  // ---- letters: all pairs, then their lower halves; colour 11
  const glyph = (k: number, y: number) => u16(L.font + 30 * k + 2 * y);
  for (let half = 0; half < 2; half++) for (let a = 1; a < 85; a++) for (let b = 0; b < 85; b++) {
    const p = new Uint8Array(256), both = b > 0 && L.advance[a] + L.advance[b] <= 18;
    for (let y = half ? 7 : 0; y < 15; y++) {
      const v = (glyph(a, y) & 0xfff0) | (both ? (glyph(b, y) & 0xfff0) >> L.advance[a] : 0);
      for (let x = 0; x < 16; x++) if ((v >> (15 - x)) & 1) p[(y + 1) * 16 + x] = 11;
    }
    c.tile(L.textTile + (half * 84 + a - 1) * 85 + b, p);
  }
  // ---- names of the towns: drawn with the font, outlined the odd way the game does it
  L.towns.forEach(([s, n], k) => {
    const a = new Uint8Array(0x400), o = new Uint8Array(0x500), Z = 64;
    let x = 1;
    for (let i = 0; i < n; i++) {
      const g = rom[s + i];
      for (let y = 0; y < 15; y++) for (let j = 0; j < 12; j++) if ((glyph(g, y) >> (15 - j)) & 1) {
        const p = ((x + j) >> 3) * 64 + y * 4 + (((x + j) & 7) >> 1);
        if (p < a.length) a[p] = (x + j) & 1 ? (a[p] & 0xf0) | 1 : 0x1a;
      }
      x += L.advance[g];
    }
    for (let p = 0; p < 512; p++) {
      if (a[p] & 0xf0) { o[Z + p - ((p & 3) === 0 ? 0x3d : 1)] |= 15; o[Z + p] |= 15; o[Z + p - 4] |= 0xf0; o[Z + p + 4] |= 0xf0; }
      if (a[p] & 15) { o[Z + p] |= 0xf0; o[Z + p + ((p & 3) === 3 ? 0x3d : 1)] |= 0xf0; o[Z + p - 4] |= 0xf0; o[Z + p + 4] |= 0xf0; }
    }
    for (let p = 0; p < 512; p++) {
      if (a[p] & 0xf0) o[Z + p] = (o[Z + p] & 15) | (a[p] & 0xf0);
      if (a[p] & 15) o[Z + p] = (o[Z + p] & 0xf0) | (a[p] & 15);
    }
    const t = nibbles(o.subarray(Z, Z + 512));              // columns of two pieces
    for (let i = 0; i < 4; i++) for (let q = 0; q < 4; q++) c.quarter(L.townTile + 4 * k + i, q, t, (i * 4 + (q & 1) * 2 + (q >> 1)) * 64);
  });
  // ---- sparkle of the warp
  const star = new Uint8Array(256);
  star.fill(13, 1, 4); star.fill(13, 33, 36); star.set([13, 14, 14, 14, 13], 16);
  c.tile(L.star, star);

  // ---- full pictures: canvases of 42 x 30 pieces; a tile is a window of 16x16 dots at any place
  const canvas = Array.from({ length: canvases }, (_, k) => {
    const p = new Uint8Array(352 * 272);
    for (let i = 0; i < 1260; i++) {
      const q = u32(oC + 4 * (1260 * k + i)) * 64, o = Math.floor(i / 42) * 8 * 352 + (i % 42) * 8;
      for (let y = 0; y < 8; y++) p.set(made.subarray(q + y * 8, q + y * 8 + 8), o + y * 352);
    }
    return p;
  });
  for (let i = 0, o = oX; i < crops; i++, o += 16) c.tile(u32(o), canvas[u32(o + 4)], u32(o + 12) * 352 + u32(o + 8), 352);

  // ---- credits: one long picture; columns of its font (2 bits per dot, 16 dots high), perhaps underlined, and logos
  const font = unpack(rom, L.credits.font), roll = new Uint8Array(L.credits.rows * 320);
  let o = oL;
  for (let i = 0; i < lines; i++) {
    const y = dv.getUint16(o, true), n = dv.getUint16(o + 2, true);
    o += 4;
    for (let k = 0; k < n; k++, o += 4) {
      const x = dv.getUint16(o, true), v = dv.getUint16(o + 2, true), a = v & 0x3fff, under = v >> 14;
      for (let r = 0; r < 16; r++) {
        let s = (font[a + (r >> 2)] >> (6 - 2 * (r & 3))) & 3;
        if (under && r === 15) s = 2;
        if (under === 2 && r === 14) s = 3;
        roll[(y + r) * 320 + x] |= s;
      }
    }
  }
  if (o !== plan.length) throw new Error('graphics plan: wrong size');
  for (let i = 0, g = oG; i < logos; i++, g += 12) {
    const y = u32(g), x = u32(g + 4) * 8, q = u32(g + 8) * 64;
    for (let k = 0; k < 64; k++) roll[(y + (k >> 3)) * 320 + x + (k & 7)] |= made[q + k];
  }
  const seen = new Set<string>();
  at = L.credits.tile;
  for (let y = 0; y < L.credits.rows; y += 16) for (let x = 0; x < 320; x += 16) {
    const q = new Uint8Array(256);
    for (let r = 0; r < 16; r++) q.set(roll.subarray((y + r) * 320 + x, (y + r) * 320 + x + 16), r * 16);
    const key = String.fromCharCode(...q);
    if (!q.some((v) => v) || seen.has(key)) continue;
    seen.add(key); c.tile(at++, q);
  }
  progress?.(0.9);

  // ---- text layer: pieces, some without their first line; the menu's scroll arrows over their ground
  const s1 = new Uint8Array(0x20000);
  const put = (t: number, px: Pix, a: number, w: number, from = 0) => {
    let i = 32 * t;
    for (const x of [4, 6, 0, 2]) for (let y = 0; y < 8; y++) s1[i++] = y < from ? 0 : px[a + y * w + x] | (px[a + y * w + x + 1] << 4);
  };
  for (let i = 0; i < 4096; i++) { const v = u32(oF + 4 * i); put(i, made, (v & 0x7fffffff) * 64, 8, v >>> 31); }
  for (const [first, ground, down] of L.arrows.tiles) {
    const q = new Uint8Array(24 * 16);
    ground.forEach((g, k) => { for (let i = 0; i < 64; i++) q[(Math.floor(k / 3) * 8 + (i >> 3)) * 24 + (k % 3) * 8 + (i & 7)] = made[g * 64 + i]; });
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const l = down ? 15 - y : y, d = ((x >> 3) * 2 + (l >> 3)) * 64 + (l & 7) * 8 + (x & 7), v = [0, 11, 14, 15][(rom[L.arrows.at + (d >> 2)] >> (6 - 2 * (d & 3))) & 3];
      if (v) q[y * 24 + 6 + x] = v;
    }
    for (let k = 0; k < 6; k++) put(first + k, q, (k & 1) * 8 * 24 + (k >> 1) * 8, 24);
  }
  return { c1: c.c1, c2: c.c2, s1 };
}
