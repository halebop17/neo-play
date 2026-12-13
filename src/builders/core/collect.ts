import { unzipSync, zipSync } from 'fflate';
import { crc32, sha1 } from './checksum';
import type { InputSpec, OutputFile } from './types';

export interface Candidate { path: string; data: Uint8Array; }

/** Expand dropped files: zips (also zips inside zips) are opened, other files kept as they are. */
export async function expand(files: File[]): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const visit = (path: string, data: Uint8Array, depth: number) => {
    if (/(^|\/)__MACOSX\//.test(path) || /(^|\/)\._/.test(path)) return;
    if (depth < 2 && /\.zip$/i.test(path)) {
      try {
        const entries = unzipSync(data);
        for (const [name, bytes] of Object.entries(entries)) {
          if (!name.endsWith('/')) visit(`${path}/${name}`, bytes, depth + 1);
        }
        return;
      } catch {
        /* not a readable zip: treat as a plain file */
      }
    }
    out.push({ path, data });
  };
  for (const f of files) visit(f.name, new Uint8Array(await f.arrayBuffer()), 0);
  return out;
}

export interface MatchResult {
  found: Map<string, Uint8Array>;
  /** name -> where it was found */
  sources: Map<string, string>;
  missing: string[];
}

/** Find every required file among the candidates by size + checksum, ignoring names. */
export async function match(spec: InputSpec, candidates: Candidate[]): Promise<MatchResult> {
  const found = new Map<string, Uint8Array>();
  const sources = new Map<string, string>();
  const crcCache = new Map<Candidate, string>();
  const shaCache = new Map<Candidate, string>();
  for (const req of spec.files) {
    for (const c of candidates) {
      if (c.data.length !== req.size) continue;
      if (req.crc) {
        if (!crcCache.has(c)) crcCache.set(c, crc32(c.data));
        if (crcCache.get(c) !== req.crc) continue;
      }
      if (req.sha1) {
        if (!shaCache.has(c)) shaCache.set(c, await sha1(c.data));
        if (shaCache.get(c) !== req.sha1) continue;
      }
      found.set(req.name, c.data);
      sources.set(req.name, c.path);
      break;
    }
  }
  return { found, sources, missing: spec.files.filter((f) => !found.has(f.name)).map((f) => f.name) };
}

/** Pack outputs into one zip (stored, not compressed, for big binaries this is fast). */
export function packZip(files: OutputFile[], level: 0 | 6 = 0): Uint8Array {
  const tree: Record<string, Uint8Array> = {};
  for (const f of files) if (f.data) tree[f.name] = f.data;
  return zipSync(tree, { level });
}
