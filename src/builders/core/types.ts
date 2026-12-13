/** One original file the builder needs, identified by checksum (never by name). */
export interface RequiredFile {
  /** Logical name used by the recipe, e.g. "epr-7385a.43" or "disk.dim". */
  name: string;
  size: number;
  /** CRC32 as 8 lowercase hex digits (MAME romsets) ... */
  crc?: string;
  /** ... or SHA-1 as 40 lowercase hex digits (disk images). */
  sha1?: string;
}

export interface InputSpec {
  /** Shown to the player, e.g. "MAME romset fantzone.zip". */
  label: string;
  /** Extra hint below the drop zone. */
  hint?: string;
  /** Which version of the original this must be, and which ones will not work. */
  about?: string[];
  /** File picker accept attribute. */
  accept: string;
  files: RequiredFile[];
}

export interface OutputFile {
  name: string;
  data: Uint8Array;
}

export interface BuildContext {
  /** 0..1 */
  progress(fraction: number, message?: string): void;
  log(message: string): void;
}

export interface Recipe {
  id: string;
  version: string;
  input: InputSpec;
  /** What the build produces, shown before building. */
  produces: string[];
  /** What the player needs besides the build to play it (BIOS files and so on). */
  toPlay?: string[];
  /** Free software the build runs or ports, credited on the page: source is a URL, or a path under the site's base. */
  uses?: { name: string; license: string; what: string; source: string }[];
  /** False while the build step is still being written: the page can then only check files. */
  ready: boolean;
  /** Files are keyed by RequiredFile.name. */
  build(files: Map<string, Uint8Array>, ctx: BuildContext): Promise<OutputFile[]>;
}
