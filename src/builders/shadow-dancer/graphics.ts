// Shadow Dancer's program and graphics for the Neo Geo CD, made from the player's ROMs: a port of the ROM-reading half of neo-shadow-dancer
// recomp/tools/gfx_convert.py (System 18 tiles and sprites: s18_gfx.py, from MAME's segas18 driver). What the backgrounds need (which arcade
// tiles make a Neo tile, and with which pens) was worked out by the port; it comes as numbers (plan.bin, sdn.json: tools/shadow-dancer/export.py).
import { encodeFix, encodeSpr } from '../neo-ghouls/graphics';

type Files = Map<string, Uint8Array>;

/** an overlay's fix tile: a cell of a sprite frame drawn over a text tile. frame, rows, mirrored, x and y in the sprite, its pens, text tile, its pens */
type OverlayTile = [number, number, number, number, number, number[], number, number[]];
export interface GfxPlan {
  /** tiles of the area for Mission 3's or Mission 4's backgrounds */
  slot: number;
  tiles: { m1: number; m2: number; m3: number; m4: number; common: number };
  /** [frame, rows]: frames the game also draws cut off at the bottom */
  cuts: [number, number][];
  overlays: OverlayTile[];
}

const FRAMES = 0x36b8c, NFRAMES = 1561;                    // the game's sprite frames: u16 offset of {u8 height, u8 width}, u16 bank, u16 address
const PLAN_TILE = 24;                                      // bytes of plan.bin per tile: 4 tile codes (u16), 4 x 8 pens (4 bits each)

const interleave = (even: Uint8Array, odd: Uint8Array) => {
  const o = new Uint8Array(2 * even.length);
  for (let i = 0; i < even.length; i++) { o[2 * i] = even[i]; o[2 * i + 1] = odd[i]; }
  return o;
};
const join = (parts: Uint8Array[]) => {
  const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { o.set(p, at); at += p.length; }
  return o;
};

/** the arcade's 68000 program */
export const program = (files: Files) => interleave(files.get('epr-12774b.a6')!, files.get('epr-12773b.a5')!);

/** SDPROG.PRG: the program twice (the low copy holds the vectors and the start-up code), with the port's changes (prog-patch.bin) */
export function makeProg(prog: Uint8Array, patch: Uint8Array): Uint8Array {
  const p = join([prog, prog]), dv = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  for (let at = 0; ;) {
    const off = dv.getUint32(at);
    if (off === 0xffffffff) return p;
    const n = dv.getUint16(at + 4);
    p.set(patch.subarray(at + 6, at + 6 + n), off);
    at += 6 + n;
  }
}

/** 8x8 tiles, 3 bit planes in 3 ROMs */
function tileReader(files: Files) {
  const planes = ['mpr-12712.b1', 'mpr-12713.b2', 'mpr-12714.b3'].map((n) => files.get(n)!);
  return (code: number) => {
    const px = new Uint8Array(64);
    for (let y = 0; y < 8; y++) {
      const [a, b, c] = planes.map((p) => p[code * 8 + y]);
      for (let x = 0; x < 8; x++) px[y * 8 + x] = ((a >> (7 - x)) & 1) | (((b >> (7 - x)) & 1) << 1) | (((c >> (7 - x)) & 1) << 2);
    }
    return px;
  };
}

/** sprites: 4 pixels a word, pen 15 in the last one ends a row; the address is stepped by the width before each row */
function spriteReader(files: Files) {
  const rom = join([['mpr-12726.a11', 'mpr-12719.b11'], ['mpr-12725.a10', 'mpr-12718.b10'], ['mpr-12724.a9', 'mpr-12717.b9'], ['epr-12723.a8', 'epr-12716.b8']]
    .map(([a, b]) => interleave(files.get(a)!, files.get(b)!)));
  return (key: number, width: number, rows: number) => {
    const base = (key & ~0xffff) % (rom.length / 2), out: number[][] = [];
    let addr = key & 0xffff;
    for (let y = 0; y < rows; y++) {
      addr = (addr + width) & 0xffff;
      const row: number[] = [];
      for (let k = 0; k < 128; k++) {
        const o = 2 * (base + ((addr + k) & 0xffff)), pix = [rom[o] >> 4, rom[o] & 15, rom[o + 1] >> 4, rom[o + 1] & 15];
        for (const p of pix) row.push(p === 15 ? 0 : p);
        if (pix[3] === 15) break;
      }
      out.push(row);
    }
    return out;
  };
}

/** the game's frames, each once, sorted by address: [bank << 16 | address, width in words, height] */
function frames(prog: Uint8Array): [number, number, number][] {
  const dv = new DataView(prog.buffer, prog.byteOffset), seen = new Map<string, [number, number, number]>();
  for (let n = 0; n < NFRAMES; n++) {
    const o = FRAMES + 6 * n, info = FRAMES + dv.getUint16(o);
    const f: [number, number, number] = [((dv.getUint16(o + 2) & 15) << 16) | dv.getUint16(o + 4), prog[info + 1], prog[info]];
    seen.set(f.join(), f);
  }
  return [...seen.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
}

/** all sprites -> their tiles (each once) and the table conv.s finds them by (the first part of SDTAB.PRG) */
function sprites(image: ReturnType<typeof spriteReader>, fr: ReturnType<typeof frames>, plan: GfxPlan, base: number) {
  const tiles: Uint8Array[] = [], index = new Map([['\0'.repeat(256), 0]]), data: number[] = [], lists: number[] = [];
  const cut = new Map(plan.cuts.map(([f], i) => [f, (fr.length + i) * 8]));
  [...fr, ...plan.cuts.map(([f, h]): [number, number, number] => [fr[f][0], fr[f][1], h])].forEach(([key, width, height], n) => {
    const im = image(key, width, height), cols = (Math.max(...im.map((r) => r.length)) + 15) >> 4, rows = (height + 15) >> 4;
    const at = lists.length, c = (n < fr.length && cut.get(n)) || 0;
    data.push(width, height, cols, rows, at >> 8, at & 255, c >> 8, c & 255);
    for (let cx = 0; cx < cols; cx++) {
      for (let cy = 0; cy < rows; cy++) {
        const t = new Uint8Array(256);
        for (let y = 0; y < 16 && cy * 16 + y < height; y++) t.set(im[cy * 16 + y].slice(cx * 16, cx * 16 + 16), y * 16);
        const k = String.fromCharCode(...t);
        if (!index.has(k)) { index.set(k, base + tiles.length); tiles.push(t); }
        lists.push(index.get(k)!);
      }
    }
  });
  const head = [16, 16 + 4 * fr.length, 16 + 4 * fr.length + data.length, fr.length];
  const table = new Uint8Array(head[2] + 2 * lists.length), dv = new DataView(table.buffer);
  head.forEach((v, i) => dv.setUint32(4 * i, v));
  fr.forEach(([key], i) => dv.setUint32(16 + 4 * i, key));
  table.set(data, head[1]);
  lists.forEach((v, i) => dv.setUint16(head[2] + 2 * i, v));
  return { tiles, table };
}

/** the disc's graphics files. planTiles: plan.bin; tables: the background tables (tables.bin: the rest of SDTAB.PRG, then P4T.PRG); p3t: where P3T.PRG
 *  is in SDTAB.PRG; tabEnd: SDTAB.PRG's length; introTiles: in the CD's .SPR format, from tile introTile */
export function makeGraphics(files: Files, prog: Uint8Array, plan: GfxPlan, planTiles: Uint8Array, tables: Uint8Array, at: { p3t: number; tabEnd: number },
  introTiles: Uint8Array, introTile: number): Map<string, Uint8Array> {
  const tile = tileReader(files), image = spriteReader(files), fr = frames(prog), dv = new DataView(planTiles.buffer, planTiles.byteOffset, planTiles.byteLength);
  let next = 0;                                              // plan.bin's packs: Mission 3, 1, 2, common, 4
  const background = (count: number) => {
    const out = new Uint8Array(128 * count), px = new Uint8Array(256);
    for (let n = 0; n < count; n++, next += PLAN_TILE) {
      for (let c = 0; c < 4; c++) {
        const t = tile(dv.getUint16(next + 2 * c)), pens = dv.getUint32(next + 8 + 4 * c), o = (c >> 1) * 128 + (c & 1) * 8;
        for (let i = 0; i < 64; i++) px[o + (i >> 3) * 16 + (i & 7)] = (pens >>> (4 * t[i])) & 15;
      }
      encodeSpr(px, out, 128 * n);
    }
    return out;
  };
  const p3 = background(plan.tiles.m3), rest = ['m1', 'm2', 'common'].map((n) => background(plan.tiles[n as 'm1'])), p4 = background(plan.tiles.m4);
  const spr = sprites(image, fr, plan, 1 + plan.slot), own = new Uint8Array(128 * spr.tiles.length);
  spr.tiles.forEach((t, i) => encodeSpr(t, own, 128 * i));
  const ram = join([new Uint8Array(128), p3, new Uint8Array(128 * (plan.slot - plan.tiles.m3)), own, ...rest]);
  if (ram.length > 128 * introTile) throw new Error('sprite memory: the game\'s tiles reach the intro\'s');
  const all = join([ram, new Uint8Array(128 * introTile - ram.length), introTiles]);

  const fix = new Uint8Array(4096 * 32);
  for (let n = 0; n < 512; n++) fix.set(encodeFix(tile(n)), 32 * n);
  plan.overlays.forEach(([frame, rows, mirrored, sx, sy, spens, code, tpens], i) => {
    const im = image(fr[frame][0], fr[frame][1], rows).map((r) => (mirrored ? r.reverse() : r)), px = tile(code).map((v) => tpens[v]);
    for (let j = 0; j < 64; j++) {
      const v = im[sy + (j >> 3)]?.[sx + (j & 7)];
      if (v) px[j] = spens[v];
    }
    fix.set(encodeFix(px), 32 * (512 + i));
  });

  const cut = at.tabEnd - spr.table.length, tab = join([spr.table, tables.subarray(0, cut)]);
  return new Map([
    ['SDFIX.FIX', fix],
    ...[0, 1, 2, 3].map((b): [string, Uint8Array] => [`SDSPR${b}.SPR`, all.slice(b << 20, (b + 1) << 20)]),
    ['SDTAB.PRG', tab], ['P3S.SPR', p3], ['P3T.PRG', tab.slice(at.p3t)], ['P4S.SPR', p4], ['P4T.PRG', tables.slice(cut)],
  ]);
}
