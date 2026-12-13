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
  /** The files to bring, e.g. "fantzone.zip (Rev A) + neogeo.zip": shown in the intro and the sidebar. */
  label: string;
  /** What those files are, for "built from your own …", e.g. "MAME romsets". */
  kind: string;
  /** The same for the drop zone, e.g. "fantzone.zip + neogeo.zip". */
  drop: string;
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
  /** a download; absent when the build wrote it straight into the player's folder (saved) */
  data?: Uint8Array;
  /** written into the folder the player picked (BuildContext.folder): name is its path there */
  saved?: boolean;
}

export interface BuildContext {
  /** 0..1 */
  progress(fraction: number, message?: string): void;
  log(message: string): void;
  /** the folder the player picked for the formats with folder: true (Chrome and Edge only) */
  folder?: FileSystemDirectoryHandle;
}

export interface Format {
  id: string;
  /** e.g. "MAME" */
  name: string;
  /** What the download holds, e.g. "fzneo.zip + software list". */
  makes: string;
  /** What else the player needs to play it, e.g. "neogeo.zip (Neo Geo BIOS)". */
  toPlay: string;
  /** False: shown greyed out as "coming soon". */
  ready: boolean;
  /** Ticked when the page opens. */
  ticked?: boolean;
  /** Too big for a download: written straight into a folder the player picks (File System Access API: Chrome and Edge on a computer). */
  folder?: boolean;
}

export interface Recipe {
  id: string;
  version: string;
  input: InputSpec;
  /** Short questions and answers, shown below the builder. */
  faq?: { q: string; a: string }[];
  /** The formats the player can tick; the build makes only the ticked ones. */
  formats: Format[];
  /** Free software the build runs or ports, credited on the page: source is a URL, or a path under the site's base. */
  uses?: { name: string; license: string; what: string; source: string }[];
  /** False while the build step is still being written: the page can then only check files. */
  ready: boolean;
  /** Files are keyed by RequiredFile.name; formats are the ticked Format ids. */
  build(files: Map<string, Uint8Array>, ctx: BuildContext, formats: string[]): Promise<OutputFile[]>;
}
