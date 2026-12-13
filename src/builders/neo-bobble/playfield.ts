// The playfield (walls and platforms) of every level as Neo Geo sprite tiles, and the converter's tables, made from the game's level
// data on the player's disk. A port of neo-bobble recomp/tools/x68k_playfield_model.py (the X68000 draw, fitted on real graphic-VRAM
// dumps) and x68k_pf_neo_data.py (16x16 tiles, per-level grids, tables); the same files give the same bytes.

export interface Playfield {
  /** X68SPR0.SPR before the band tile and the intro: the distinct 16x16 tiles, then their 'top half only' variants */
  spr: Uint8Array;
  /** pf_tables.bin: GRID, TOPT, PALIDX, PALARC, PLANE, WALLSIG */
  tables: Uint8Array;
  meta: { ntiles_total: number; nbase: number; blank: number; nlevels: number; grid_bytes: number; topt_bytes: number; plane_off: number; wallsig_off: number };
}

const NLV = 102;
const EDGE_OF = new Map([['0,0,1', 1], ['0,1,0', 5], ['1,0,0', 3], ['1,0,1', 4], ['1,1,0', 2], ['1,1,1', 0]]);

/** 32 bytes -> 8x8 pixels, high nibble first */
function tile8(b: Uint8Array, at: number): Uint8Array {
  const a = new Uint8Array(64);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
    const v = b[at + y * 4 + x];
    a[y * 8 + 2 * x] = v >> 4; a[y * 8 + 2 * x + 1] = v & 15;
  }
  return a;
}

export function makePlayfield(files: Map<string, Uint8Array>): Playfield {
  const need = (n: string) => {
    const f = files.get(n);
    if (!f) throw new Error(`the disk image has no ${n}`);
    return f;
  };
  const stage = need('stage.dat'), grd = need('stage_grd'), ram1 = need('ram1');
  const params = (lv: number) => ram1.subarray(0x273a + 43 * lv, 0x273a + 43 * lv + 43);
  const levelTiles = (lv: number) => [0, 1, 2, 3, 4].map((i) => tile8(grd, lv * 160 + i * 32));
  const edgeTiles = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => tile8(grd, 16160 + i * 32));
  const entry = (tbl: number, idx: number) => (ram1[tbl + idx] | (ram1[tbl + idx + 1] << 8)) - 0x8000;
  const unpack = (raw: Uint8Array) => {
    const cells: number[] = [];
    for (const b of raw) cells.push((b >> 4) & 7, b & 7);
    return cells;
  };

  /** 32 rows x 28 columns, 0 = platform */
  function cellMap(lv: number): Uint8Array {
    const hole = params(lv)[3];
    const T = 0x5a47e - 0x58ed4;
    const top = ram1.subarray(entry(T, (hole >> 3) & 0x1e)).subarray(0, 80);
    const bot = ram1.subarray(entry(T, (hole & 0x0f) * 2)).subarray(0, 48);
    const packed = stage.subarray(64 + lv * 288, 64 + lv * 288 + 288);
    const bits: number[] = [];
    for (const b of packed) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
    const rows: number[][] = [];
    for (let r = 0; r < 5; r++) rows.push(unpack(top.subarray(16 * r, 16 * r + 16)));
    for (let r = 0, k = 0; r < 24; r++) {
      const row: number[] = [];
      for (let c = 0; c < 32; c++, k += 3) row.push((bits[k] << 2) | (bits[k + 1] << 1) | bits[k + 2]);
      rows.push(row);
    }
    for (let r = 0; r < 3; r++) rows.push(unpack(bot.subarray(16 * r, 16 * r + 16)));
    const m = new Uint8Array(32 * 28);
    rows.forEach((row, r) => { for (let c = 0; c < 28; c++) m[r * 28 + c] = row[c + 2]; });
    return m;
  }

  /** the 256x256 buffer's low nibbles (pixel values 0-15) */
  function render(lv: number): Uint8Array {
    const m = cellMap(lv);
    const buf = new Uint8Array(256 * 256);
    const lt = levelTiles(lv);
    const put = (t: Uint8Array, x: number, y: number) => {
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) buf[(y + j) * 256 + x + i] = t[j * 8 + i];
    };
    const plat = (r: number, c: number) => (c < 0 || c > 27 || r > 31 || m[Math.max(r, 0) * 28 + c] === 0 ? 1 : 0);
    for (let r = 0; r < 32; r++) for (let c = 0; c < 28; c++) {
      const x = 16 + 8 * c, y = 8 * r;
      if (m[r * 28 + c] === 0) { put(lt[4], x, y); continue; }
      const e = EDGE_OF.get(`${plat(r - 1, c - 1)},${plat(r - 1, c)},${plat(r, c - 1)}`);
      if (e !== undefined) put(edgeTiles[e], x, y);
    }
    for (let r = 0; r < 32; r += 2) for (const x0 of [0, 240]) {
      put(lt[0], x0, 8 * r); put(lt[1], x0 + 8, 8 * r); put(lt[2], x0, 8 * r + 8); put(lt[3], x0 + 8, 8 * r + 8);
    }
    return buf;
  }

  const ids = new Map<string, number>();
  const list: Uint8Array[] = [];
  const tid = (t: Uint8Array) => {
    const k = String.fromCharCode(...t);
    let id = ids.get(k);
    if (id === undefined) { id = list.length; ids.set(k, id); list.push(t.slice()); }
    return id;
  };
  const blank = tid(new Uint8Array(256));
  const grids: number[][] = [];
  for (let lv = 0; lv < NLV; lv++) {
    const px = render(lv);
    const g: number[] = [];
    for (let ty = 0; ty < 16; ty++) for (let tx = 0; tx < 16; tx++) {
      const t = new Uint8Array(256);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t[y * 16 + x] = px[(16 * ty + y) * 256 + 16 * tx + x];
      g.push(tid(t));
    }
    grids.push(g);
  }
  const nbase = list.length;
  const topt: number[] = [];
  for (let i = 0; i < nbase; i++) {
    const t = list[i].slice(); t.fill(0, 128);
    topt.push(tid(t));
  }
  const spr = new Uint8Array(list.length * 128);
  list.forEach((t, i) => spr.set(encodeSprTile(t), i * 128));

  const gridBytes = NLV * 512, toptBytes = nbase * 2;
  const tables = new Uint8Array(gridBytes + toptBytes + 128 + 1024 + 1024 + 4 * NLV);
  const dv = new DataView(tables.buffer);
  grids.forEach((g, lv) => g.forEach((id, i) => dv.setUint16(lv * 512 + i * 2, id)));
  topt.forEach((id, i) => dv.setUint16(gridBytes + i * 2, id));
  let o = gridBytes + toptBytes;
  for (let lv = 0; lv < NLV; lv++) tables[o + lv] = params(lv)[0];
  o += 128;
  tables.set(ram1.subarray(0x200, 0x200 + 1024), o); o += 1024;
  for (let v = 0; v < 256; v++) {                                  // one source byte (two pixels) -> the four Neo plane bytes (p1, p0, p3, p2)
    const a = v >> 4, c = v & 15;
    const P = [0, 1, 2, 3].map((b) => ((a >> b) & 1) | (((c >> b) & 1) << 1));
    tables[o++] = P[1]; tables[o++] = P[0]; tables[o++] = P[3]; tables[o++] = P[2];
  }
  for (let lv = 0; lv < NLV; lv++) tables.set(levelTiles(lv)[0].subarray(0, 4), o + 4 * lv);
  const meta = {
    ntiles_total: list.length, nbase, blank, nlevels: NLV, grid_bytes: gridBytes, topt_bytes: toptBytes,
    plane_off: gridBytes + toptBytes + 128 + 1024, wallsig_off: gridBytes + toptBytes + 128 + 1024 + 1024,
  };
  return { spr, tables, meta };
}

/** 16x16 pixel values (0-15) -> 128 bytes of the Neo .SPR format (blocks top-right, bottom-right, top-left, bottom-left) */
function encodeSprTile(px: Uint8Array): Uint8Array {
  const o = new Uint8Array(128);
  let k = 0;
  for (const base of [8, 136, 0, 128]) for (let y = 0; y < 8; y++) {
    const p = [0, 0, 0, 0];
    for (let x = 0; x < 8; x++) {
      const v = px[base + y * 16 + x];
      for (let b = 0; b < 4; b++) p[b] |= ((v >> b) & 1) << x;
    }
    o[k++] = p[1]; o[k++] = p[0]; o[k++] = p[3]; o[k++] = p[2];
  }
  return o;
}

/** the band behind the score line: one 16x16 tile, top 8 lines pen 1, bottom 8 lines pen 2 */
export function bandTile(): Uint8Array {
  const pen1 = new Uint8Array(32), pen2 = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { pen1[4 * i + 1] = 0xff; pen2[4 * i] = 0xff; }
  const t = new Uint8Array(128);
  t.set(pen1, 0); t.set(pen2, 32); t.set(pen1, 64); t.set(pen2, 96);
  return t;
}

/** X68FIX.FIX: fix tile 1 solid pen 1, then the game's 8x8 font (stage.dat 0x7244) in every pen 1-15 (tile = pen * 256 + char) */
export function makeFix(stage: Uint8Array): Uint8Array {
  const fix = new Uint8Array(0x20000);
  fix.fill(0x11, 32, 64);
  const font = new Uint8Array(256 * 8);
  font.set(stage.subarray(0x7244, 0x7244 + 126 * 8));
  for (let mask = 1; mask < 16; mask++) for (let ch = 0; ch < 256; ch++) {
    const px = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[y * 8 + x] = (font[ch * 8 + y] >> (7 - x)) & 1 ? mask : 0;
    let o = (mask * 256 + ch) * 32;
    for (const [xa, xb] of [[4, 5], [6, 7], [0, 1], [2, 3]]) for (let y = 0; y < 8; y++) fix[o++] = (px[y * 8 + xb] << 4) | px[y * 8 + xa];
  }
  return fix;
}
