// Parodius P-ROM (3 MB) and M-ROM: the beta1 release's files from the arcade ROMs and the patches (p1-patch.bin, m1-patch.bin, made by
// tools/parodius/export_patch.py). The patches copy what the arcade ROMs hold (the program banks, the fixed ROM) and carry the port's
// own bytes (translated code, tables, the sound driver); the format is Fantasy Zone's (FZPP).
import { applyPatch } from '../fantasy-zone/prom';

/** the source of both patches: MAME's parodius set, one ROM after the other in this order */
export const SOURCES = ['955l01.bin', '955l02.bin', '955e03.bin', '955d04.bin', '955d05.bin', '955d06.bin', '955d07.bin', '955d08.bin'];

function source(files: Map<string, Uint8Array>): Uint8Array {
  const parts = SOURCES.map((n) => {
    const b = files.get(n);
    if (!b) throw new Error(`missing ${n}`);
    return b;
  });
  const out = new Uint8Array(parts.reduce((s, b) => s + b.length, 0));
  let o = 0;
  for (const b of parts) { out.set(b, o); o += b.length; }
  return out;
}

/** P1 (3 MB) in plain 68000 byte order and M1; each throws unless it matches its patch's SHA-1 */
export async function buildProgram(files: Map<string, Uint8Array>, p1Patch: Uint8Array, m1Patch: Uint8Array): Promise<{ p1: Uint8Array; m1: Uint8Array }> {
  const src = source(files);
  return { p1: await applyPatch(src, p1Patch, 'p1-patch.bin', 'P1'), m1: await applyPatch(src, m1Patch, 'm1-patch.bin', 'M1') };
}
