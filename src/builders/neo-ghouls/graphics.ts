// Ghouls'n Ghosts graphics for the Neo Geo CD, made from the player's ROM: a port of neo-ghouls recomp/tools/gfx_convert.py (sprite tiles,
// fix tiles with mirrored copies, the fix map) and of the variant tiles of prio_build.py (which ones: gng.json "variants").
// The CPS-1 side (ROM layout, bank mapper, tile decoding) is recomp/tools/cps1_gfx.py, itself from MAME's cps1 driver.

/** the 3 MB "gfx" region: [file, byte offset, W = 16-bit words with a stride of 8 / B = bytes with a stride of 8] (ROM_LOAD64_*) */
const GFX_FILES: [string, number, 'W' | 'B'][] = [
  ['dm-05.3a', 0x000000, 'W'], ['dm-07.3f', 0x000002, 'W'], ['dm-06.3c', 0x000004, 'W'], ['dm-08.3g', 0x000006, 'W'],
  ['09.4a', 0x200000, 'B'], ['18.7a', 0x200001, 'B'], ['13.4e', 0x200002, 'B'], ['22.7e', 0x200003, 'B'],
  ['11.4c', 0x200004, 'B'], ['20.7c', 0x200005, 'B'], ['15.4g', 0x200006, 'B'], ['24.7g', 0x200007, 'B'],
  ['10.4b', 0x280000, 'B'], ['19.7b', 0x280001, 'B'], ['14.4f', 0x280002, 'B'], ['23.7f', 0x280003, 'B'],
  ['12.4d', 0x280004, 'B'], ['21.7d', 0x280005, 'B'], ['16.4h', 0x280006, 'B'], ['25.7h', 0x280007, 'B'],
];
export const GFX_NAMES = GFX_FILES.map(([n]) => n);

export function loadRegion(files: Map<string, Uint8Array>): Uint8Array {
  const reg = new Uint8Array(0x300000);
  for (const [name, base, kind] of GFX_FILES) {
    const d = files.get(name)!;
    if (kind === 'W') for (let i = 0; i < d.length >> 1; i++) { reg[base + 8 * i] = d[2 * i]; reg[base + 8 * i + 1] = d[2 * i + 1]; }
    else for (let i = 0; i < d.length; i++) reg[base + 8 * i] = d[i];
  }
  return reg;
}

/** mapper_DM620: byte offset of a scroll3 / scroll1 tile code in the region (the only two the conversion asks for) */
function bankMap(layer: 'scroll1' | 'scroll3', code: number): number {
  const c = code << (layer === 'scroll3' ? 3 : 0);
  if (layer === 'scroll3' && c >= 0x8000 && c <= 0xbfff) return (0x8000 + (c & 0x1fff)) * 64;
  if (c <= 0x1ffff) return (c & 0x7fff) * 64;
  throw new Error(`unmapped ${layer} code ${code}`);
}

/** 4 bytes at o -> 8 pixels (0..15), leftmost first, into px at p */
function group(reg: Uint8Array, o: number, px: Uint8Array, p: number): void {
  const g0 = reg[o], g1 = reg[o + 1], g2 = reg[o + 2], g3 = reg[o + 3];
  for (let x = 0; x < 8; x++) {
    const b = 7 - x;
    px[p + x] = (((g3 >> b) & 1) << 3) | (((g2 >> b) & 1) << 2) | (((g1 >> b) & 1) << 1) | ((g0 >> b) & 1);
  }
}

function decode16(reg: Uint8Array, off: number): Uint8Array {
  const px = new Uint8Array(256);
  for (let y = 0; y < 16; y++) { group(reg, off + y * 8, px, y * 16); group(reg, off + y * 8 + 4, px, y * 16 + 8); }
  return px;
}

function decode8(reg: Uint8Array, unit: number, right: number): Uint8Array {
  const px = new Uint8Array(64);
  for (let y = 0; y < 8; y++) group(reg, unit + y * 8 + (right ? 4 : 0), px, y * 8);
  return px;
}

function decode32(reg: Uint8Array, off: number): Uint8Array {
  const px = new Uint8Array(1024);
  for (let y = 0; y < 32; y++) for (let q = 0; q < 4; q++) group(reg, off + y * 16 + 4 * q, px, y * 32 + 8 * q);
  return px;
}

/** the arcade's transparent pen is 15, the Neo's 0: swap them */
function sw(px: Uint8Array): Uint8Array {
  const o = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i++) { const v = px[i]; o[i] = v === 0 ? 15 : v === 15 ? 0 : v; }
  return o;
}

/** 256 pixels (16 wide) -> 128 bytes of the .spr format, at out[o] */
export function encodeSpr(px: Uint8Array, out: Uint8Array, o: number): void {
  for (const base of [8, 136, 0, 128]) {                 // blocks: top right, bottom right, top left, bottom left
    for (let y = 0; y < 8; y++) {
      let p0 = 0, p1 = 0, p2 = 0, p3 = 0;
      for (let x = 0; x < 8; x++) {
        const v = px[base + y * 16 + x];
        p0 |= (v & 1) << x; p1 |= ((v >> 1) & 1) << x; p2 |= ((v >> 2) & 1) << x; p3 |= ((v >> 3) & 1) << x;
      }
      out[o++] = p1; out[o++] = p0; out[o++] = p3; out[o++] = p2;
    }
  }
}

/** 64 pixels (8 wide) -> 32 bytes of the S-ROM format */
export function encodeFix(px: Uint8Array): Uint8Array {
  const out = new Uint8Array(32);
  let o = 0;
  for (const [xa, xb] of [[4, 5], [6, 7], [0, 1], [2, 3]]) for (let y = 0; y < 8; y++) out[o++] = (px[y * 8 + xb] << 4) | px[y * 8 + xa];
  return out;
}

function quadrant(px32: Uint8Array, q: number): Uint8Array {
  const o = new Uint8Array(256), qy = q >> 1, qx = q & 1;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) o[y * 16 + x] = px32[(qy * 16 + y) * 32 + qx * 16 + x];
  return o;
}

export const BLANK = 24580;

/** the sprite tiles 0..24580 (GNGSPR0-2 and the start of GNGSPR3) as one block of 128-byte tiles */
export function spriteTiles(reg: Uint8Array): Uint8Array {
  const out = new Uint8Array((BLANK + 1) * 128);
  let t = 0;
  for (let n = 0; n < 16384; n++) encodeSpr(sw(decode16(reg, n * 128)), out, 128 * t++);          // bank 0, linear
  for (let b = 0; b < 1024; b++) {                                                                  // bank 1: scroll3 32x32 tiles as quadrants
    const px = decode32(reg, 0x200000 + b * 512);
    for (let q = 0; q < 4; q++) encodeSpr(sw(quadrant(px, q)), out, 128 * t++);
  }
  for (let n = 20480; n < 24576; n++) encodeSpr(sw(decode16(reg, n * 128)), out, 128 * t++);      // bank 2, linear
  const z = decode32(reg, bankMap('scroll3', 0));                                                   // scroll3 code 0
  for (let q = 0; q < 4; q++) encodeSpr(sw(quadrant(z, q)), out, 128 * t++);
  return out;                                                                                        // tile 24580: all transparent (zeros)
}

/** the front-layer variants (prio_build.py): scroll2 code `code` keeping only the pens in `eff` (gng.json "variants": [code, eff]) */
export function variantTiles(reg: Uint8Array, variants: [number, number][]): Uint8Array {
  const out = new Uint8Array(variants.length * 128);
  variants.forEach(([code, eff], i) => {
    const px = decode16(reg, code * 128);
    for (let j = 0; j < 256; j++) { const p = px[j]; px[j] = p !== 15 && (eff >> p) & 1 ? p : 15; }
    encodeSpr(sw(px), out, 128 * i);
  });
  return out;
}

/** the rain and Stage 2's ground fire as sprite tiles (neocd_build.py): each of the scroll1 units u, u+1, u+16, u+17 (left half, right half) */
export function blockTiles(reg: Uint8Array, units: number[]): Uint8Array {
  const out = new Uint8Array(units.length * 128);
  units.forEach((u, t) => {
    const px = new Uint8Array(256);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const c = sw(decode8(reg, bankMap('scroll1', u + 16 * j + i), i));
      for (let y = 0; y < 8; y++) px.set(c.subarray(y * 8, y * 8 + 8), (j * 8 + y) * 16 + i * 8);
    }
    encodeSpr(px, out, 128 * t);
  });
  return out;
}

const key = (b: Uint8Array) => String.fromCharCode(...b);

/** GNGFIX.FIX (4096 tiles) and GNGFMAP.TAB (8192 big-endian words: fix tile for scroll1 unit/half, unmirrored then mirrored) */
export function fixTiles(reg: Uint8Array): { fix: Uint8Array; fmap: Uint8Array } {
  const plain: Uint8Array[] = [], mirr: Uint8Array[] = [];
  let blank = -1;
  for (let unit = 0x2000; unit < 0x2800; unit++) {
    for (const half of [0, 1]) {
      const px = sw(decode8(reg, bankMap('scroll1', unit), half));
      plain.push(encodeFix(px));
      const m = new Uint8Array(64);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) m[y * 8 + x] = px[y * 8 + 7 - x];
      mirr.push(encodeFix(m));
      if (blank < 0 && px.every((v) => v === 0)) blank = plain.length - 1;
    }
  }
  if (blank < 0) throw new Error('no blank fix tile');
  const fix: (Uint8Array | null)[] = new Array(4096).fill(null);
  const slot = new Map<string, number>();
  const fmap = new Uint16Array(8192);
  plain.forEach((t, i) => {
    const k = key(t);
    if (!slot.has(k)) { slot.set(k, i); fix[i] = t; }
    fmap[i] = slot.get(k)!;
  });
  const free: number[] = [];
  for (let i = 0; i < 4096; i++) if (!fix[i]) free.push(i);
  mirr.forEach((t, i) => {
    const k = key(t);
    if (!slot.has(k)) {
      const n = free.shift();
      if (n === undefined) throw new Error('no room for the mirrored fix tiles');
      slot.set(k, n); fix[n] = t;
    }
    fmap[0x1000 + i] = slot.get(k)!;
  });
  for (const n of free) fix[n] = plain[blank];
  const out = new Uint8Array(4096 * 32);
  fix.forEach((t, i) => out.set(t!, i * 32));
  const fm = new Uint8Array(0x4000);
  fmap.forEach((v, i) => { fm[2 * i] = v >> 8; fm[2 * i + 1] = v & 255; });
  return { fix: out, fmap: fm };
}

// ------------------------------------------------------------------------------------------------------------------------ program

/** the arcade's 68000 program (ROM_LOAD16_BYTE dme_29/30 and dme_27/28, ROM_LOAD16_WORD dm-17), with the port's changes (prog-patch.bin) */
export function makeProg(files: Map<string, Uint8Array>, patch: Uint8Array): Uint8Array {
  const p = new Uint8Array(0x100000);
  for (const [name, off] of [['dme_29.10h', 0], ['dme_30.10j', 1], ['dme_27.9h', 0x40000], ['dme_28.9j', 0x40001]] as const) {
    const d = files.get(name)!;
    for (let i = 0; i < d.length; i++) p[off + 2 * i] = d[i];
  }
  p.set(files.get('dm-17.7j')!, 0x80000);
  const dv = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  let at = 0;
  for (;;) {
    const off = dv.getUint32(at);
    if (off === 0xffffffff) break;
    const n = dv.getUint16(at + 4);
    p.set(patch.subarray(at + 6, at + 6 + n), off);
    at += 6 + n;
  }
  return p;
}
