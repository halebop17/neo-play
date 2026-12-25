// Monster World IV release packages, as neo-monster4 recomp/tools/release.py makes them (MAME, NeoSD / MiSTer, Darksoft), from the built cartridge
import { zip, type AsyncZippable } from 'fflate';
import { crc32, sha1 } from '../core/checksum';
import type { OutputFile } from '../core/types';
import { swap16 } from '../fantasy-zone/prom';

export interface Cart {
  /** program, 2 MB, in plain 68000 byte order */
  p: Uint8Array; s: Uint8Array; m: Uint8Array; v: Uint8Array; c1: Uint8Array; c2: Uint8Array;
}

const NAME = 'mwiv', MB = 1 << 20;
const text = (s: string) => new TextEncoder().encode(s);
const zipAsync = (files: AsyncZippable) => new Promise<Uint8Array>((resolve, reject) => zip(files, (err, data) => (err ? reject(err) : resolve(data))));

const CONTROLS = 'CONTROLS\n  A = attack   B = jump   C = magic / use item   START = start, menu\n  No coins are needed, on an MVS too: START begins the game.\n'
  + '  The memory card holds the saved games. Without one a saved game is lost at power off.\n';
const LEGAL = 'Monster World IV is (c) 1994 Sega / Westone. This is an unofficial fan conversion, not connected with the rights holders or SNK.\nNo Neo Geo BIOS is included.\n';

function interleave(x: Uint8Array, y: Uint8Array, w: number): Uint8Array {
  const o = new Uint8Array(x.length + y.length);
  if (w === 1) for (let i = 0; i < x.length; i++) { o[2 * i] = x[i]; o[2 * i + 1] = y[i]; }
  else for (let k = 0; k < x.length; k += 2) { o[2 * k] = x[k]; o[2 * k + 1] = x[k + 1]; o[2 * k + 2] = y[k]; o[2 * k + 3] = y[k + 1]; }
  return o;
}

async function softlist(f: Record<string, Uint8Array>): Promise<string> {
  const rom = async (k: string, at: number, flag = '') => {
    const v = f[`mwiv-${k}`];
    return `\t\t\t\t<rom ${flag}name="mwiv-${k}" offset="0x${at.toString(16)}" size="0x${v.length.toString(16)}" crc="${crc32(v)}" sha1="${await sha1(v)}" />\n`;
  };
  const area = (n: string, size: number, rows: string[], more = '') => `\t\t\t<dataarea name="${n}"${more} size="0x${size.toString(16)}">\n${rows.join('')}\t\t\t</dataarea>\n`;
  const L = 'loadflag="load16_byte" ', Q = 'loadflag="load16_word_swap" ';
  return '<?xml version="1.0"?>\n<!DOCTYPE softwarelist SYSTEM "softwarelist.dtd">\n<softwarelist name="neogeo" description="Monster World IV for Neo Geo">\n'
    + `\t<software name="${NAME}">\n\t\t<description>Monster World IV (Neo Geo conversion)</description>\n\t\t<year>2026</year>\n\t\t<publisher>homebrew</publisher>\n`
    + '\t\t<sharedfeat name="compatibility" value="MVS,AES" />\n\t\t<part name="cart" interface="neo_cart">\n'
    + area('maincpu', 2 * MB, [await rom('p1.p1', 0, Q), await rom('p2.p2', MB, Q)], ' width="16" endianness="big"')
    + area('fixed', 0x20000, [await rom('s1.s1', 0)]) + area('audiocpu', 0x20000, [await rom('m1.m1', 0)])
    + area('ymsnd:adpcma', 16 * MB, [await rom('v1.v1', 0), await rom('v2.v2', 8 * MB)])
    + area('sprites', 32 * MB, [await rom('c1.c1', 0, L), await rom('c2.c2', 1, L), await rom('c3.c3', 16 * MB, L), await rom('c4.c4', 16 * MB + 1, L)])
    + '\t\t</part>\n\t</software>\n</softwarelist>\n';
}

function neoFile(P: Uint8Array, c: Cart): Uint8Array {
  const parts = [P, c.s, c.m, c.v, new Uint8Array(0), interleave(c.c1, c.c2, 1)];
  const out = new Uint8Array(4096 + parts.reduce((s, x) => s + x.length, 0)), dv = new DataView(out.buffer);
  out.set(text('NEO\x01'), 0);
  parts.forEach((x, i) => dv.setUint32(4 + 4 * i, x.length, true));
  dv.setUint32(28, 2026, true);
  dv.setUint32(40, (c.p[0x108] << 8) | c.p[0x109], true);
  out.set(text('Monster World IV'), 44);
  out.set(text('homebrew'), 77);
  let o = 4096;
  for (const x of parts) { out.set(x, o); o += x.length; }
  return out;
}

export async function packageRelease(c: Cart, version: string, status: string, formats: string[]): Promise<OutputFile[]> {
  if (c.p.length !== 2 * MB || c.c1.length !== 16 * MB || c.c2.length !== 16 * MB || c.v.length !== 16 * MB || c.s.length !== 0x20000 || c.m.length !== 0x20000) throw new Error('cartridge files have the wrong sizes');
  const readme = (title: string, body: string) => text(`MONSTER WORLD IV for Neo Geo - ${title}\n\n${status}\n${body}\n${CONTROLS}\n${LEGAL}`);
  const P = swap16(c.p), stored = { level: 0 as const };
  const half = (b: Uint8Array, i: number) => b.subarray((i * b.length) / 2, ((i + 1) * b.length) / 2);
  const make: Record<string, () => Promise<OutputFile>> = {
    mame: async () => {
      const f = Object.fromEntries(Object.entries({ 'p1.p1': half(P, 0), 'p2.p2': half(P, 1), 's1.s1': c.s, 'm1.m1': c.m, 'v1.v1': half(c.v, 0), 'v2.v2': half(c.v, 1),
        'c1.c1': half(c.c1, 0), 'c2.c2': half(c.c2, 0), 'c3.c3': half(c.c1, 1), 'c4.c4': half(c.c2, 1) }).map(([k, v]) => [`mwiv-${k}`, v]));
      return { name: `MonsterWorld4_NeoGeo_MAME_${version}.zip`, data: await zipAsync({ MAME: {
        'README.txt': readme('MAME', `HOW TO RUN (MAME 0.289 or newer; neogeo = MVS, aes = home console)\n  Put ${NAME}.zip in a folder with ROMs, next to your neogeo.zip (Neo Geo BIOS). `
          + `Do not replace MAME's own hash/neogeo.xml, name this folder instead:\n    mame neogeo ${NAME} -rompath <ROM folder> -hashpath <this folder>/hash\n`
          + `    mame aes ${NAME} -rompath <ROM folder> -hashpath <this folder>/hash\n  Memory card: File Manager in MAME's menu.\n`),
        [`${NAME}.zip`]: [await zipAsync(f), stored],
        hash: { 'neogeo.xml': text(await softlist(f)) },
      } }) };
    },
    neosd: async () => ({ name: `MonsterWorld4_NeoGeo_NeoSD_MiSTer_${version}.zip`, data: await zipAsync({ NEO: {
      'README.txt': readme('.neo file', 'HOW TO RUN\n  NeoSD / NeoSD Pro, MiSTer: copy monsterworld4.neo to the SD card and choose it.\n'
        + '  RetroArch: core Geolith, with your Neo Geo BIOS (neogeo.zip or aes.zip) in the system folder.\n'),
      'monsterworld4.neo': neoFile(P, c),
    } }) }),
    darksoft: async () => ({ name: `MonsterWorld4_NeoGeo_Darksoft_${version}.zip`, data: await zipAsync({ Darksoft: {
      'README.txt': readme('Darksoft multi cartridge', `HOW TO RUN (not tested by anybody yet)\n  Copy the folder games/${NAME} to the folder games of the card.\n`),
      games: { [NAME]: { prom: P, srom: c.s, m1rom: c.m, vroma0: c.v, crom0: interleave(c.c1, c.c2, 2), fpga: text('10') } },
    } }) }),
  };
  const out: OutputFile[] = [];
  for (const id of ['mame', 'neosd', 'darksoft']) if (formats.includes(id)) out.push(await make[id]());      // one after the other: each needs a lot of memory
  return out;
}
