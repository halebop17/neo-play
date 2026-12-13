// X68PROG.PRG, the 1 MB program the Neo Geo CD loads at address 0, as neo-bobble recomp/tools/x68k_neocd_build.py makes it:
//   0x000000  vectors, the port's glue and the file directory (hosted: prog-head.bin; the file names come from bobble.json)
//   0x001000  the game's data files, at the addresses the directory gives
//   0x05D000  the vblank converter's code (hosted: conv-code.bin) and its tables (made from the disk: playfield.ts)
//   0x07E070  the game program b.x, relocated to that address, with the port's patches (hosted: img-patch.bin)
// The largest file (pls.dt) is not in it: it is the disc's X68BIG.PRG, loaded at 0x190000.

export interface Hosted {
  head: Uint8Array;
  conv: Uint8Array;
  patch: Uint8Array;
}

export interface ProgInfo {
  base: number;
  files_at: number;
  conv_at: number;
  code_area: number;
  image_bytes: number;
  directory: [string, number, number][];
  big: string;
}

export function makeProg(files: Map<string, Uint8Array>, tables: Uint8Array, h: Hosted, info: ProgInfo): Uint8Array {
  const prg = new Uint8Array(0x100000);
  if (h.head.length !== info.files_at) throw new Error('prog-head.bin has the wrong size');
  prg.set(h.head);
  info.directory.forEach(([name], k) => {                // the directory's names (prog-head.bin has them blank): name[16], address, size
    for (let i = 0; i < 16; i++) prg[0x900 + 24 * k + i] = i < name.length ? name.charCodeAt(i) : 0;
  });
  for (const [name, at, size] of info.directory) {
    if (name === info.big) continue;
    const f = files.get(name);
    if (!f) throw new Error(`the disk image has no ${name}`);
    if (f.length !== size) throw new Error(`${name} on the disk image is ${f.length} bytes, the port expects ${size}`);
    prg.set(f, at);
  }
  if (h.conv.length !== info.code_area) throw new Error('conv-code.bin has the wrong size');
  prg.set(h.conv, info.conv_at);
  if (info.conv_at + info.code_area + tables.length > info.base) throw new Error('the converter tables run into the game');
  prg.set(tables, info.conv_at + info.code_area);
  const img = relocate(files.get('b.x'), info.base);
  if (img.length !== info.image_bytes) throw new Error(`b.x is not the expected program (${img.length} bytes)`);
  applyPatch(img, h.patch);
  prg.set(img, info.base);
  return prg;
}

/** a Human68k .x executable's text + data, loaded at base (every relocated long gets base added) */
export function relocate(x: Uint8Array | undefined, base: number): Uint8Array {
  if (!x || x[0] !== 0x48 || x[1] !== 0x55) throw new Error('the disk image has no b.x program');
  const dv = new DataView(x.buffer, x.byteOffset, x.byteLength);
  const tsz = dv.getUint32(12), dsz = dv.getUint32(16), rsz = dv.getUint32(24);
  const img = x.slice(64, 64 + tsz + dsz);
  const iv = new DataView(img.buffer);
  const rel = 64 + tsz + dsz;
  let pos = 0, off = 0;
  while (pos + 2 <= rsz) {
    let w = dv.getUint16(rel + pos); pos += 2;
    if (w === 1) { w = dv.getUint32(rel + pos); pos += 4; }
    off += w;
    iv.setUint32(off, (iv.getUint32(off) + base) >>> 0);
  }
  return img;
}

/** img-patch.bin: records of (u32 offset, u16 length, bytes), ended by offset 0xFFFFFFFF */
export function applyPatch(img: Uint8Array, patch: Uint8Array): void {
  const dv = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  let p = 0;
  for (;;) {
    const off = dv.getUint32(p);
    if (off === 0xffffffff) return;
    const n = dv.getUint16(p + 4);
    if (off + n > img.length) throw new Error('img-patch.bin does not fit the game program');
    img.set(patch.subarray(p + 6, p + 6 + n), off);
    p += 6 + n;
  }
}
