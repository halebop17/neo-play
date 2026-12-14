// The halebop release intro ("halebop presents" after the BIOS; design/intro): its tiles and its sound, put into a game's C-ROM pair and
// V-ROM. The files in public/data/intro are our own work (no game data): made by neofantzone recomp/tools/intro_build.py. The script that
// plays it is in each game's own program (its P1 patch), and the Z80 driver command in its M1; each game says where the parts go.

export interface IntroPlace {
  /** first tile of the intro's tiles in the C-ROM pair */
  tileBase: number;
  /** byte address of the intro's ADPCM-A sample in the V-ROM */
  vromAt: number;
}

export interface IntroData { c1: Uint8Array; c2: Uint8Array; adpcm: Uint8Array }

export async function loadIntro(): Promise<IntroData> {
  const get = async (n: string) => {
    const r = await fetch(`${import.meta.env.BASE_URL}data/intro/${n}`);
    if (!r.ok) throw new Error(`could not load the intro's ${n}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };
  const [c1, c2, adpcm] = await Promise.all([get('c1.bin'), get('c2.bin'), get('adpcma.bin')]);
  return { c1, c2, adpcm };
}

/** the intro's tiles into the C-ROM pair (in place); the area must be empty */
export function addIntroTiles(c1: Uint8Array, c2: Uint8Array, it: IntroData, at: IntroPlace): void {
  const o = at.tileBase * 64, n = it.c1.length;
  if (it.c2.length !== n || o + n > c1.length || o + n > c2.length) throw new Error('the intro\'s tiles do not fit in the C-ROM');
  for (let i = o; i < o + n; i++) if (c1[i] || c2[i]) throw new Error('the intro\'s tiles would overwrite game tiles');
  c1.set(it.c1, o);
  c2.set(it.c2, o);
}

/** the intro's sample into the V-ROM (in place); the area must be blank (ADPCM silence 0x80, or the game's own fill, e.g. 0 in
 *  Parodius) and stay in one 1 MB bank */
export function addIntroSound(v1: Uint8Array, it: IntroData, at: IntroPlace, blank = 0x80): void {
  const o = at.vromAt, n = it.adpcm.length;
  if (o % 256 || o >> 20 !== (o + n - 1) >> 20 || o + n > v1.length) throw new Error('the intro\'s sound does not fit in the V-ROM');
  for (let i = o; i < o + n; i++) if (v1[i] !== blank) throw new Error('the intro\'s sound would overwrite game sound');
  v1.set(it.adpcm, o);
}
