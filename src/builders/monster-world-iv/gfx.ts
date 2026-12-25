// Monster World IV graphics: the Neo Geo C-ROM pair and S-ROM from the player's ROM, as neo-monster4 recomp/tools/conv.py makes them. The backgrounds follow a plan
// (gfx-plan.bin: numbers only, made by tools/monster-world-iv/export.py); figures, letters and the effects that the original draws in software are made as in conv.py.
import { inflateSync } from 'fflate';
import type { Machine } from './machine';

export interface GfxLists {
  /** how many graphics pieces the ROM has, and which of them are figures, in the order of the figure tiles */
  pieces: number;
  figures: number[];
  /** first tile of each group: tilted story text, genie, the picture that comes closer, lamp; and the end */
  crawl: number; genie: number; zoom: number; lamp: number; tiles: number;
}

const OBJ = 0x8000;
/** 8x8 pictures, one byte per pixel (colour number 0-15) */
type Pix = Uint8Array;

/** Mega Drive tiles (32 bytes each, two pixels per byte) */
function pix(raw: Uint8Array): Pix {
  const o = new Uint8Array(raw.length * 2);
  for (let i = 0; i < raw.length; i++) { o[2 * i] = raw[i] >> 4; o[2 * i + 1] = raw[i] & 15; }
  return o;
}

class Cart {
  c1 = new Uint8Array(16 << 20);
  c2 = new Uint8Array(16 << 20);
  /** one quarter (0 left, 1 right, + 2 lower) of tile t: 8x8 pixels from px at o, step pixels per line */
  quarter(t: number, q: number, px: Uint8Array, o: number, step = 8): void {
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
  /** a 16x16 picture inside a larger one, w pixels per line */
  tile(t: number, px: Uint8Array, o: number, w: number): void {
    for (let q = 0; q < 4; q++) this.quarter(t, q, px, o + (q & 1) * 8 + (q >> 1) * 8 * w, w);
  }
}

export interface GfxResult { c1: Uint8Array; c2: Uint8Array; s1: Uint8Array }

export function buildGfx(m: Machine, packed: Uint8Array, L: GfxLists, progress?: (f: number) => void): GfxResult {
  const rom = m.rom, c = new Cart();
  const u16 = (a: number) => (rom[a] << 8) | rom[a + 1];
  const u32 = (a: number) => ((u16(a) << 16) | u16(a + 2)) >>> 0;
  // every piece of graphics, unpacked by the game's own routine: 32 tiles each
  const raw = new Uint8Array(L.pieces * 1024);
  for (let n = 0; n < L.pieces; n++) {
    if (u32(0xc0000 + 4 * n) >>> 31) continue;
    m.call(0x18ca2, { d0: n, a1: 0xffff9b0a });
    raw.set(m.ram(0x9b0a, 1024), n * 1024);
  }
  const pool = pix(raw);
  const piece = (n: number) => pool.subarray(n * 2048, n * 2048 + 2048);
  progress?.(0.2);

  // ---- backgrounds and pictures: quarters, each a tile of the original, perhaps mirrored, with new colour numbers
  const plan = inflateSync(packed.subarray(4), { out: new Uint8Array(new DataView(packed.buffer, packed.byteOffset).getUint32(0, true)) });
  const dv = new DataView(plan.buffer, plan.byteOffset, plan.byteLength);
  if (String.fromCharCode(...plan.subarray(0, 4)) !== 'MWGP' || dv.getUint32(4, true) !== 1) throw new Error('graphics plan: unknown format');
  const tiles = dv.getUint32(8, true), quarters = dv.getUint32(12, true), luts = dv.getUint32(16, true), lamps = dv.getUint32(20, true);
  const oL = 24, oS = oL + luts * 16, oI = oS + quarters * 4, oM = oI + quarters * 2, oN = oM + tiles * 16;
  if (tiles !== L.crawl || oN + lamps * 2 !== plan.length) throw new Error('graphics plan: wrong size');
  const made = new Uint8Array(quarters * 64);
  for (let i = 0; i < quarters; i++) {
    const s = dv.getUint32(oS + 4 * i, true), n = s & 0x3fffffff, flip = s >>> 30, lut = oL + 16 * dv.getUint16(oI + 2 * i, true);
    let t: Pix, o = 0;
    if (n < 16) t = new Uint8Array(64).fill(n);
    else if (n < 1 << 21) { t = pool; o = (n - 16) * 64; }
    else { const a = (n - (1 << 21)) * 2; t = pix(rom.subarray(a, a + 32)); }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) made[i * 64 + y * 8 + x] = plan[lut + t[o + (flip & 2 ? 7 - y : y) * 8 + (flip & 1 ? 7 - x : x)]];
  }
  for (let t = 0; t < tiles; t++) for (let q = 0; q < 4; q++) c.quarter(t, q, made, dv.getUint32(oM + 16 * t + 4 * q, true) * 64);
  progress?.(0.4);

  // ---- the tilted story text of the intro: every step is a finished picture of 16 x 6 tiles, empty ones left out
  let at = L.crawl;
  m.clearRam(); m.clearVram(); m.setReg(15, 2); m.call(0x2daba);
  for (let s = 0; ; s += 2) {
    m.ww(0xdf18, s); m.ww(0xdf1c, 0); m.call(0x2d9be);
    const v = pix(m.vram(0, 0x3000)), g = new Uint8Array(96 * 256);
    for (let k = 0; k < 384; k++) for (let y = 0; y < 8; y++) g.set(v.subarray(k * 64 + y * 8, k * 64 + y * 8 + 8), ((k >> 5) * 8 + y) * 256 + (k & 31) * 8);
    if (s && !g.some((x) => x)) break;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 16; x++) {
      const o = y * 16 * 256 + x * 16;
      let any = false;
      for (let l = 0; l < 16 && !any; l++) for (let i = 0; i < 16; i++) if (g[o + l * 256 + i]) { any = true; break; }
      if (any) c.tile(at++, g, o, 256);
    }
  }
  if (at !== L.genie) throw new Error('graphics: the story text came out different');
  // ---- ending: the genie, 3 x 6 tiles, each with 1-15 lines missing at the top
  const block = (p: Pix, a: number, b: number, d: number, e: number) => {       // four 8x8 tiles -> 16x16
    const o = new Uint8Array(256);
    [a, b, d, e].forEach((k, q) => { for (let y = 0; y < 8; y++) o.set(p.subarray(k * 64 + y * 8, k * 64 + y * 8 + 8), ((q >> 1) * 8 + y) * 16 + (q & 1) * 8); });
    return o;
  };
  for (const n of [0x4b4, 0x4b5, 0x4b6]) for (const y of [0, 2]) for (const x of [0, 8, 16]) {
    const q = block(piece(n), x + y, x + y + 4, x + y + 1, x + y + 5);
    for (let k = 1; k < 16; k++) { q.fill(0, (k - 1) * 16, k * 16); c.tile(at++, q, 0, 16); }
  }
  // ---- the picture that comes closer: 64 x 96 pixels, 3 and 6 times as big, column by column
  const small = new Uint8Array(96 * 64);
  for (let i = 0; i < 3; i++) {
    const p = piece(u16(0x2f708 + 2 * i));
    for (let k = 0; k < 32; k++) for (let y = 0; y < 8; y++) small.set(p.subarray(k * 64 + y * 8, k * 64 + y * 8 + 8), (i * 32 + (k >> 3) * 8 + y) * 64 + (k & 7) * 8);
  }
  for (const [k, y0, y1] of [[3, 0, 18], [6, 2, 34]]) {
    const w = 64 * k, h = 96 * k, big = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      if (k === 6 && y === 287) continue;                   // a smaller sprite repeats its last line: that has to be empty in the upper half
      const from = Math.floor((k === 6 && y > 287 ? y - 1 : y) / k) * 64;
      for (let x = 0; x < w; x++) big[y * w + x] = small[from + Math.floor(x / k)];
    }
    for (let x = 0; x < 4 * k; x++) for (let y = y0; y < y1; y++) c.tile(at++, big, y * 16 * w + x * 16, w);
  }
  if (at !== L.lamp) throw new Error('graphics: the effects came out different');
  // ---- use of the lamp: the genie grows out of it, drawn line by line in software; the plan says which pictures are new
  m.clearRam(); m.clearVram(); m.setReg(15, 2);
  let next = 0;
  for (let s = -23, call = 0; s < 0x59; s++) {
    if (s === 0x58) { m.clearVram(); m.ww(0xdd40, 0); m.ww(0xdd46, 0x58); m.call(0x265dc, { a2: 0xc00008 }); }
    else { m.ww(0xdd40, s & 0xffff); m.call(0x2669a); }
    const g = pix(m.vram(0xb400, 0xc00));
    for (let y = 0; y < 6; y++) for (let x = 0; x < 3; x++, call++) {
      if (next >= lamps || dv.getUint16(oN + 2 * next, true) !== call) continue;
      const k = (y >> 1) * 32 + (y & 1) * 2 + x * 8;
      c.tile(at++, block(g, k, k + 4, k + 1, k + 5), 0, 16);
      next++;
    }
  }
  if (at !== L.tiles) throw new Error('graphics: the lamp came out different');
  progress?.(0.6);

  // ---- figures: seven versions of every 8x8 tile, one for each way it can stand in a sprite
  const n = L.figures.length * 32 + 0x28000 / 32, fig = new Uint8Array((n + 16) * 64);
  L.figures.forEach((f, i) => fig.set(piece(f), i * 2048));
  fig.set(pix(rom.subarray(0x40000, 0x68000)), L.figures.length * 2048);
  const V = [[0, -1, -1, -1], [0, 1, -1, -1], [0, -1, 1, -1], [0, 2, 1, 3], [0, 3, 1, 4], [0, 3, -1, -1], [0, 4, 1, 5]];
  V.forEach((v, k) => {
    for (let i = 0; i < n; i++) v.forEach((d, q) => { if (d >= 0) c.quarter(OBJ + k * OBJ + i, q, fig, (i + d) * 64); });
    progress?.(0.6 + 0.05 * (k + 1));
  });
  return { c1: c.c1, c2: c.c2, s1: textLayer(m, piece, u16, u32) };
}

// ---- text layer: 0-15 one colour, then the pieces that the text window uses (normal, mirrored left-right, up-down, both), from 2048 the letters, from 4072 the menu's cursor
const FULL = [0x43, 0x44, 0x45, 0x46, 0x18d, 0x18e, 0x18f, 0x39, 0x3a, 0x3c, 0x41, 0x42, 0x47];
const PART: [number, number][] = [[0x5c, 4], [0x5d, 2], [0x57, 2], [0x56, 2], [0x55, 1], [0x54, 1], [0x53, 1], [0x39f, 4], [0x2df, 4], [0x2de, 4], [0x38, 1], [0x3d, 1], [0x3e, 1],
  [0x3f, 1], [0x384, 1]];
const LETTERS = 2048, CURSOR = 4072, COUNT = 176;

function textLayer(m: Machine, piece: (n: number) => Pix, u16: (a: number) => number, u32: (a: number) => number): Uint8Array {
  const s = new Uint8Array(0x20000);
  let at = 0;
  const put = (px: Uint8Array, o = 0, w = 8, flip = 0) => {
    const p = (y: number, x: number) => px[o + (flip & 2 ? 7 - y : y) * w + (flip & 1 ? 7 - x : x)];
    let i = 32 * at++;
    for (const x of [4, 6, 0, 2]) for (let y = 0; y < 8; y++) s[i++] = p(y, x) | (p(y, x + 1) << 4);
  };
  const mirrored = (n: number, k: number) => { for (let f = 0; f < k; f++) for (let t = 0; t < 32; t++) put(piece(n), t * 64, 8, f); };
  for (let i = 0; i < 16; i++) put(new Uint8Array(64).fill(i));
  for (const n of FULL) mirrored(n, 4);
  let lettersDone = false;
  const letters = () => {
    lettersDone = true;
    at = LETTERS;
    const f = u32(0x154f14), all: Uint8Array[] = [];
    for (let i = 0; i < COUNT; i++) {
      m.clearRam(0xd97e, 0x44);
      m.call(0x1a2e4, { a0: f + u16(f + 2 * i), a1: 0xffffd982 });
      const b = m.ram(0xd982, 16), g = new Uint8Array(128);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) g[y * 8 + x] = (b[y] >> (7 - x)) & 1;
      all.push(g);
    }
    for (let v = 0; v < 4; v++) for (const g of all) {      // colour 15 on 1; with outline 2; the same two without background
      const on = (y: number, x: number) => (y >= 0 && y < 16 && x >= 0 && x < 8 ? g[y * 8 + x] : 0), px = new Uint8Array(128);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
        const line = y === 0 ? on(1, x) : on(y - 1, x) | on(y + 1, x) | on(y, x - 1) | on(y, x + 1);
        px[y * 8 + x] = on(y, x) ? 15 : v & 1 && line ? 2 : v & 2 ? 0 : 1;
      }
      put(px); put(px, 64);
    }
  };
  for (const [n, k] of PART) {
    if (!lettersDone && at + 32 * k > LETTERS) letters();
    mirrored(n, k);
  }
  if (!lettersDone) letters();
  if (at > CURSOR) throw new Error('text layer: too many tiles');
  // the frame around the chosen thing in the menu, one pixel larger to each side, on three backgrounds
  at = CURSOR;
  const c = new Uint8Array(256), b = piece(0x43), corner = piece(0x38).subarray(15 * 64);
  for (let y = 0; y < 8; y++) c.set(corner.subarray(y * 8, y * 8 + 8), (y + 4) * 16 + 4);
  const backs: [Uint8Array, number[], number][] = [[new Uint8Array(64).fill(3), [0, 1, 2, 3], 3], [b.subarray(128, 192), [0, 1], 2], [b.subarray(0x12 * 64, 0x13 * 64), [2, 3], 2]];
  for (const [back, qs, k] of backs) for (const q of qs) for (const [y0, x0] of [[0, 0], [0, 8], [8, 0]].slice(0, k)) {
    const px = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[y * 8 + x] = c[(y0 + (q & 2 ? 7 - y : y)) * 16 + x0 + (q & 1 ? 7 - x : x)] || back[y * 8 + x];
    put(px);
  }
  return s;
}
