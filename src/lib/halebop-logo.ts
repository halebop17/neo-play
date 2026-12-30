// The "halebop" pixel lettering from the release intro (design/intro/), for the logo in the header.

const E10 = '..........';
const ASC = '##........';
const BODY: Record<string, string[]> = {
  o: ['..######..', '.########.', '##......##', '##......##', '##......##', '##......##', '.########.', '..######..'],
  h: ['##.#####..', '#########.', '###.....##', '##......##', '##......##', '##......##', '##......##', '##......##'],
  a: ['..#####.##', '.#########', '##.....###', '##......##', '##......##', '##.....###', '.#########', '..#####.##'],
  e: ['..######..', '.########.', '##......##', '##########', '##########', '##........', '.#########', '..########'],
  b: ['##.#####..', '#########.', '###.....##', '##......##', '##......##', '###.....##', '#########.', '##.#####..'],
};
BODY.p = BODY.b;

/** One letter as 16 rows of '#' (ink) and '.' (empty); 10 wide, 'l' 2 wide. */
function glyph(ch: string): string[] {
  if (ch === 'l') return [...Array(12).fill('##'), ...Array(4).fill('..')];
  const top = Array(4).fill(ch === 'h' || ch === 'b' ? ASC : E10);
  const bot = Array(4).fill(ch === 'p' ? ASC : E10);
  return [...top, ...BODY[ch], ...bot];
}

export const WORD = 'halebop';
export const GLYPHS = [...WORD].map(glyph);
const GAP = 3;
/** Left edge of each letter, in glyph pixels. */
export const LX: number[] = [];
{ let x = 0; for (const g of GLYPHS) { LX.push(x); x += g[0].length + GAP; } }
/** Width of the word in glyph pixels (its height is 16). */
export const WW = LX[LX.length - 1] + GLYPHS[GLYPHS.length - 1][0].length;

/** The word as runs of ink per row (x, y, width), for a small SVG. */
export function wordRuns(): { x: number; y: number; w: number }[] {
  const runs: { x: number; y: number; w: number }[] = [];
  GLYPHS.forEach((g, i) => g.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      if (row[x] !== '#') { x++; continue; }
      let e = x; while (e < row.length && row[e] === '#') e++;
      runs.push({ x: LX[i] + x, y, w: e - x }); x = e;
    }
  }));
  return runs;
}
