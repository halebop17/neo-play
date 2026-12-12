// Fantasy Zone graphics: the Neo Geo C-ROM pair and S-ROM from the arcade's tile and sprite ROMs, following the plan
// (gfx-plan.bin: numbers only, made by tools/fantasy-zone/export_gfx_plan.py from neofantzone's gfx_build.py outputs).
// Decoding as neofantzone recomp/tools/render_s16a.py (Gfx, sprite_image), encoding as gfx_build.py (encode_crom_tile, encode_srom_tile).

const TILE_ROMS = ['epr-7388.95', 'epr-7389.94', 'epr-7390.93'];
const SPRITE_ROMS: [string, string][] = [['epr-7396.11', 'epr-7392.10'], ['epr-7397.18', 'epr-7393.17'], ['epr-7398.24', 'epr-7394.23']];

interface Arcade {
  /** 4096 tiles x 64 pens (0-7), row by row */
  tiles: Uint8Array;
  /** per bank 0x8000 words */
  spr: Uint16Array[];
}

function arcade(files: Map<string, Uint8Array>): Arcade {
  const get = (n: string) => {
    const b = files.get(n);
    if (!b) throw new Error(`missing ${n}`);
    return b;
  };
  const [p0, p1, p2] = TILE_ROMS.map(get);
  const tiles = new Uint8Array(4096 * 64);
  for (let t = 0; t < 4096; t++)
    for (let y = 0; y < 8; y++) {
      const o = t * 8 + y;
      for (let x = 0; x < 8; x++) {
        const s = 7 - x;                                  // the leftmost pixel is the top bit
        tiles[t * 64 + y * 8 + x] = (((p2[o] >> s) & 1) << 2) | (((p1[o] >> s) & 1) << 1) | ((p0[o] >> s) & 1);
      }
    }
  const spr = SPRITE_ROMS.map(([hi, lo]) => {
    const h = get(hi), l = get(lo), w = new Uint16Array(0x8000);
    for (let i = 0; i < 0x8000; i++) w[i] = (h[i] << 8) | l[i];
    return w;
  });
  return { tiles, spr };
}

interface Img { w: number; h: number; px: Uint8Array; }

/** render_s16a.sprite_image: the pixels one System 16A sprite entry draws (pens 1-14, 0 = nothing; a word ending in pen 15 ends the line) */
function spriteImage(a: Arcade, bank: number, addr: number, pitch: number, lines: number): Img {
  const data = a.spr[bank % 3];
  const rows: number[][] = [];
  let a16 = addr & 0xffff;
  for (let l = 0; l < lines; l++) {
    a16 = (a16 + pitch) & 0xffff;
    const row: number[] = [];
    const fwd = !(a16 & 0x8000);
    let p = fwd ? (a16 - 1) & 0xffff : (a16 + 1) & 0xffff;
    const step = fwd ? 1 : -1;
    const shifts = fwd ? [12, 8, 4, 0] : [0, 4, 8, 12];
    let n = 0;
    while (n < 512) {
      p = (p + step) & 0xffff;
      const word = data[p & 0x7fff];
      let pix = 0;
      for (const sh of shifts) {
        pix = (word >> sh) & 15;
        row.push(pix === 0 || pix === 15 ? 0 : pix);
        n++;
      }
      if (pix === 15) break;
    }
    rows.push(row.slice(0, 512));
  }
  const w = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const px = new Uint8Array(lines * w);
  rows.forEach((r, y) => px.set(r, y * w));
  return { w, h: lines, px };
}

/** gfx_build.encode_crom_tile: 16x16 indices -> 64 bytes into c1 and c2 at o (quarters: upper right, lower right, upper left, lower left) */
function encodeCrom(px: Uint8Array, c1: Uint8Array, c2: Uint8Array, o: number): void {
  let pos = o;
  for (const start of [8, 136, 0, 128]) {
    let s = start;
    for (let y = 0; y < 8; y++) {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
      for (let x = 0; x < 8; x++) {
        const c = px[s++];
        b0 |= (c & 1) << x; b1 |= ((c >> 1) & 1) << x; b2 |= ((c >> 2) & 1) << x; b3 |= ((c >> 3) & 1) << x;
      }
      c1[pos] = b0; c1[pos + 1] = b1; c2[pos] = b2; c2[pos + 1] = b3;
      pos += 2;
      s += 8;
    }
  }
}

/** gfx_build.py: S-ROM tiles 0-255 = the arcade's text tiles (8x8, pens as indices) */
function buildSrom(a: Arcade): Uint8Array {
  const s1 = new Uint8Array(0x20000);
  for (let code = 0; code < 256; code++) {
    const px = a.tiles.subarray(code * 64, code * 64 + 64);
    let i = code * 32;
    for (const [xa, xb] of [[4, 5], [6, 7], [0, 1], [2, 3]])
      for (let y = 0; y < 8; y++) s1[i++] = (px[8 * y + xb] << 4) | px[8 * y + xa];
  }
  return s1;
}

export interface GfxResult { c1: Uint8Array; c2: Uint8Array; s1: Uint8Array; }

/** files: the matched romset; plan: gfx-plan.bin */
export function buildGfx(files: Map<string, Uint8Array>, plan: Uint8Array, progress?: (f: number) => void): GfxResult {
  const a = arcade(files);
  const dv = new DataView(plan.buffer, plan.byteOffset, plan.byteLength);
  if (String.fromCharCode(...plan.subarray(0, 4)) !== 'FZGP' || dv.getUint32(4, true) !== 1) throw new Error('graphics plan: unknown format');
  const ntiles = dv.getUint32(8, true), nimages = dv.getUint32(12, true), size = dv.getUint32(16, true);
  let o = 20;
  const u8 = () => dv.getUint8(o++);
  const u16 = () => { const v = dv.getUint16(o, true); o += 2; return v; };
  const i16 = () => { const v = dv.getInt16(o, true); o += 2; return v; };
  const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v; };

  // images, made when first needed
  type Def = { kind: 0; bank: number; addr: number; pitch: number; lines: number } | { kind: 1; lines: [number, number, number, number][] };
  const defs: Def[] = [];
  for (let i = 0; i < nimages; i++) {
    if (u8() === 0) defs.push({ kind: 0, bank: u8(), addr: u16(), pitch: i16(), lines: u16() });
    else {
      const n = u16(), lines: [number, number, number, number][] = [];
      if (!n) throw new Error(`graphics plan: logo image ${i} has no lines`);
      for (let k = 0; k < n; k++) lines.push([u16(), u8(), u16(), i16()]);
      defs.push({ kind: 1, lines });
    }
  }
  const cache = new Map<number, Img>();
  const image = (i: number): Img => {
    let img = cache.get(i);
    if (img) return img;
    const d = defs[i];
    if (!d) throw new Error(`graphics plan: no image ${i}`);
    if (d.kind === 0) {
      img = spriteImage(a, d.bank & 0x7f, d.addr, d.pitch, d.lines);
      if (d.bank & 0x80) {                                // shadow: a 50 % dither of the shape, index 1
        for (let y = 0; y < img.h; y++)
          for (let x = 0; x < img.w; x++) img.px[y * img.w + x] = img.px[y * img.w + x] > 0 && (x + y) % 2 === 0 ? 1 : 0;
      }
    } else {                                              // the logo: one-line strips, each at its row, later ones on top
      const rows = d.lines.map(([row, bank, addr, pitch]) => [row, spriteImage(a, bank, addr, pitch, 1)] as const);
      const h = Math.max(...rows.map(([r]) => r)) + 1, w = Math.max(...rows.map(([, im]) => im.w));
      const px = new Uint8Array(h * w);
      for (const [r, im] of rows) for (let x = 0; x < im.w; x++) if (im.px[x]) px[r * w + x] = im.px[x];
      img = { w, h, px };
    }
    cache.set(i, img);
    return img;
  };

  const c1 = new Uint8Array(size), c2 = new Uint8Array(size);
  if (ntiles * 64 > size) throw new Error('graphics plan: more tiles than the C-ROM holds');
  const px = new Uint8Array(256);
  // tile 0 empty (zeros already); tile 1 the fallback checker
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px[y * 16 + x] = (Math.floor((x + y) / 4) % 2) + 1;
  encodeCrom(px, c1, c2, 64);
  for (let t = 2; t < ntiles; t++) {
    if (u8() === 0) {                                     // a block: four arcade tiles through their luts
      for (let cell = 0; cell < 4; cell++) {
        const code = u16(), lut = u32();
        const cy = (cell >> 1) * 8, cx = (cell & 1) * 8;
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) px[(cy + y) * 16 + cx + x] = (lut >>> (4 * a.tiles[code * 64 + y * 8 + x])) & 15;
      }
    } else {                                              // a 16x16 region of an image, flipped
      const img = image(u16()), col = u8(), row = u8(), fl = u8();
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const sx = col * 16 + (fl & 1 ? 15 - x : x), sy = row * 16 + (fl & 2 ? 15 - y : y);
          px[y * 16 + x] = sx < img.w && sy < img.h ? img.px[sy * img.w + sx] : 0;
        }
    }
    encodeCrom(px, c1, c2, t * 64);
    if (progress && t % 2048 === 0) progress(t / ntiles);
  }
  if (o !== plan.length) throw new Error('graphics plan: trailing data');
  return { c1, c2, s1: buildSrom(a) };
}
