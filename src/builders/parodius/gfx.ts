// Parodius graphics: the Neo Geo C-ROM pair and S-ROM from the arcade's K052109 tile and K053245 sprite ROMs, following the plan
// (gfx-plan.bin: numbers only, made by tools/parodius/export_gfx_plan.py from parodiusaes's gfx_build.py outputs).
// Decoding as parodiusaes recomp/tools/render_k.py (load_gfx), encoding and scaling as gfx_build.py (encode_crom_tile,
// encode_srom_tile, enl_render).

export interface Arcade {
  /** 32,768 tiles x 64 pens, row by row */
  tiles: Uint8Array;
  /** 8,192 sprite tiles x 256 pens, row by row */
  sprites: Uint8Array;
}

const get = (files: Map<string, Uint8Array>, n: string) => {
  const b = files.get(n);
  if (!b) throw new Error(`missing ${n}`);
  return b;
};

/** render_k.load_gfx's words32: a and b one 16-bit word each in turn (ROM_LOAD32_WORD) */
function words32(a: Uint8Array, b: Uint8Array): Uint8Array {
  const o = new Uint8Array(a.length + b.length);
  for (let i = 0; i < a.length; i += 2) {
    o[2 * i] = a[i]; o[2 * i + 1] = a[i + 1]; o[2 * i + 2] = b[i]; o[2 * i + 3] = b[i + 1];
  }
  return o;
}

/** four plane bytes -> 8 pens (leftmost pixel = top bit; byte k = pen bit k) */
function row8(d: Uint8Array, o: number, out: Uint8Array, at: number): void {
  for (let x = 0; x < 8; x++) {
    const s = 7 - x;
    out[at + x] = (((d[o + 3] >> s) & 1) << 3) | (((d[o + 2] >> s) & 1) << 2) | (((d[o + 1] >> s) & 1) << 1) | ((d[o] >> s) & 1);
  }
}

export function arcade(files: Map<string, Uint8Array>): Arcade {
  const t = words32(get(files, '955d07.bin'), get(files, '955d08.bin'));
  const tiles = new Uint8Array((t.length / 32) * 64);
  for (let n = 0; n < t.length / 32; n++) for (let y = 0; y < 8; y++) row8(t, n * 32 + y * 4, tiles, n * 64 + y * 8);
  const s = words32(get(files, '955d05.bin'), get(files, '955d06.bin'));
  const sprites = new Uint8Array((s.length / 128) * 256);
  for (let n = 0; n < s.length / 128; n++)
    for (let q = 0; q < 4; q++)                          // quadrants upper left, upper right, lower left, lower right
      for (let y = 0; y < 8; y++) row8(s, n * 128 + (q * 8 + y) * 4, sprites, n * 256 + ((q >> 1) * 8 + y) * 16 + (q & 1) * 8);
  return { tiles, sprites };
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

/** gfx_build.encode_srom_tile: 8x8 indices -> 32 bytes at o */
function encodeSrom(px: Uint8Array, s1: Uint8Array, o: number): void {
  let i = o;
  for (const [xa, xb] of [[4, 5], [6, 7], [0, 1], [2, 3]])
    for (let y = 0; y < 8; y++) s1[i++] = (px[8 * y + xb] << 4) | px[8 * y + xa];
}

export interface GfxResult { c1: Uint8Array; c2: Uint8Array; s1: Uint8Array; }

/** files: the matched romset; plan: gfx-plan.bin */
export function buildGfx(files: Map<string, Uint8Array>, plan: Uint8Array, progress?: (f: number) => void): GfxResult {
  const a = arcade(files);
  const dv = new DataView(plan.buffer, plan.byteOffset, plan.byteLength);
  if (String.fromCharCode(...plan.subarray(0, 4)) !== 'PDGP' || dv.getUint32(4, true) !== 1) throw new Error('graphics plan: unknown format');
  const size = dv.getUint32(8, true), nspr = dv.getUint32(12, true), nblk = dv.getUint32(16, true);
  const nimg = dv.getUint32(20, true), nfix = dv.getUint32(24, true);
  if (nspr * 256 > a.sprites.length) throw new Error('graphics plan: more sprites than the ROMs hold');
  let o = 28;
  const u8 = () => dv.getUint8(o++);
  const u16 = () => { const v = dv.getUint16(o, true); o += 2; return v; };
  const i16 = () => { const v = dv.getInt16(o, true); o += 2; return v; };
  const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v; };
  const c1 = new Uint8Array(size), c2 = new Uint8Array(size);
  const room = (t: number) => { if ((t + 1) * 64 > size) throw new Error('graphics plan: more tiles than the C-ROM holds'); };
  const total = nspr + nblk;
  let t = 1;
  // the sprite tiles as they are (pixel = pen)
  for (let c = 0; c < nspr; c++, t++) { room(t); encodeCrom(a.sprites.subarray(c * 256, c * 256 + 256), c1, c2, t * 64); }
  // the blocks: four cells through their pen -> index tables
  const px = new Uint8Array(256), lut = new Uint8Array(16);
  for (let b = 0; b < nblk; b++, t++) {
    for (let cell = 0; cell < 4; cell++) {
      const ck = u16(), lo = u32(), hi = u32();
      for (let p = 0; p < 8; p++) { lut[p] = (lo >>> (4 * p)) & 15; lut[p + 8] = (hi >>> (4 * p)) & 15; }
      const code = ck & 0x7fff, fy = ck >> 15, cy = (cell >> 1) * 8, cx = (cell & 1) * 8;
      for (let y = 0; y < 8; y++) {
        const sr = code * 64 + (fy ? 7 - y : y) * 8;
        for (let x = 0; x < 8; x++) px[(cy + y) * 16 + cx + x] = lut[a.tiles[sr + x]];
      }
    }
    room(t); encodeCrom(px, c1, c2, t * 64);
    if (progress && b % 4096 === 0) progress(b / total);
  }
  // the enlarged sprites, pre-scaled (gfx_build.enl_render), stored column by column
  for (let i = 0; i < nimg; i++) {
    const ncol = u8(), nrow = u8(), nd = u8(), W = ncol * 16, H = nrow * 16;
    const img = new Uint8Array(W * H);
    for (let d = 0; d < nd; d++) {
      const c = u16(), f = u8(), sx = i16(), sy = i16(), zw = u16(), zh = u16();
      if (c >= nspr || !zw || !zh || sx < 0 || sy < 0 || sx + zw > W || sy + zh > H) throw new Error(`graphics plan: bad draw in image ${i}`);
      const dx = Math.floor((16 << 16) / zw), dy = Math.floor((16 << 16) / zh);
      let srcx = 0, ddx = dx, srcy = 0, ddy = dy;
      if (f & 1) { srcx = (zw - 1) * dx; ddx = -dx; }
      if (f & 2) { srcy = (zh - 1) * dy; ddy = -dy; }
      for (let y = 0; y < zh; y++) {
        const ys = (srcy + ddy * y) >> 16;
        for (let x = 0; x < zw; x++) {
          const pen = a.sprites[c * 256 + ys * 16 + ((srcx + ddx * x) >> 16)];
          if (pen) img[(sy + y) * W + sx + x] = pen;
        }
      }
    }
    for (let cx = 0; cx < ncol; cx++)
      for (let ry = 0; ry < nrow; ry++, t++) {
        for (let y = 0; y < 16; y++) px.set(img.subarray((ry * 16 + y) * W + cx * 16, (ry * 16 + y) * W + cx * 16 + 16), y * 16);
        room(t); encodeCrom(px, c1, c2, t * 64);
      }
  }
  // S-ROM: tile 0 empty, tile 1 solid pen 1 (the black side bars), then the FIX tiles the game shows
  const s1 = new Uint8Array(0x20000);
  encodeSrom(new Uint8Array(64).fill(1), s1, 32);
  if ((nfix + 2) * 32 > s1.length) throw new Error('graphics plan: more FIX tiles than the S-ROM holds');
  for (let i = 0; i < nfix; i++) {
    const code = u16();
    if ((code + 1) * 64 > a.tiles.length) throw new Error('graphics plan: FIX code outside the ROMs');
    encodeSrom(a.tiles.subarray(code * 64, code * 64 + 64), s1, (2 + i) * 32);
  }
  if (o !== plan.length) throw new Error('graphics plan: trailing data');
  return { c1, c2, s1 };
}
