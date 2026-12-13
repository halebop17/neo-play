// The files of a Sharp X68000 2HD disk image (.dim / raw XDF: 1024-byte sectors, FAT12, Human68k names up to 18+3 characters).
// A port of neo-bobble recomp/tools/x68k_extract.py: only the root directory is needed (the game's files are all there).

const SECTOR = 1024;
const FAT_AT = 1 * SECTOR, ROOT_AT = 5 * SECTOR, ROOT_ENTRIES = 192, DATA_SECTOR = 11;

/** the root directory's files: lower-case name -> contents */
export function diskFiles(dim: Uint8Array): Map<string, Uint8Array> {
  // a .dim may carry a 256-byte header in front of the raw image (DIFC.X format); the plain 1,261,568-byte XDF has none
  const img = dim.length === 1261568 + 256 ? dim.subarray(256) : dim;
  const fat = img.subarray(FAT_AT, FAT_AT + 2 * SECTOR);
  const next = (c: number) => {
    const o = (c * 3) >> 1, v = fat[o] | (fat[o + 1] << 8);
    return c & 1 ? v >> 4 : v & 0xfff;
  };
  const read = (cluster: number, size: number) => {
    const out = new Uint8Array(size);
    let o = 0, c = cluster, guard = 0;
    while (c >= 2 && c < 0xff8 && o < size) {
      const at = (DATA_SECTOR + c - 2) * SECTOR;
      const n = Math.min(SECTOR, size - o);
      out.set(img.subarray(at, at + n), o);
      o += n; c = next(c);
      if (++guard > 2000) throw new Error('the disk image\'s file table loops');
    }
    if (o < size) throw new Error('a file on the disk image is cut short');
    return out;
  };
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder('ascii');
  for (let i = 0; i < ROOT_ENTRIES; i++) {
    const e = img.subarray(ROOT_AT + 32 * i, ROOT_AT + 32 * i + 32);
    if (e[0] === 0) break;
    if (e[0] === 0xe5 || e[11] & 0x18) continue;                     // deleted, directory or volume label
    const raw = new Uint8Array([...e.subarray(0, 8), ...e.subarray(0x0c, 0x16)]);
    const end = raw.indexOf(0);
    const base = dec.decode(end < 0 ? raw : raw.subarray(0, end)).replace(/ +$/, '');
    const ext = dec.decode(e.subarray(8, 11)).replace(/ +$/, '');
    const name = (ext ? `${base}.${ext}` : base).toLowerCase();
    const cluster = e[0x1a] | (e[0x1b] << 8);
    const size = e[0x1c] | (e[0x1d] << 8) | (e[0x1e] << 16) | (e[0x1f] << 24);
    files.set(name, read(cluster, size >>> 0));
  }
  return files;
}
