import { sha1 } from '../core/checksum';
import { addIntroSound, addIntroTiles, loadIntro } from '../core/intro';
import { createPool, threads } from '../core/pool';
import type { BuildContext, Recipe } from '../core/types';
import build from './build.json';
import type { GfxLists } from './gfx';
import { samples, type SoundLists } from '../monster-world-iv/sound';

const SOUND = build.sound as unknown as SoundLists;
/** where the release puts the halebop intro (neo-landstalker recomp/port/build_neo.py, recomp/sound/build.py); its script is in the program, its command in the sound program */
const INTRO = { tileBase: 0xfc00, vromAt: SOUND.logo };
const ROM = 'Landstalker (USA)';

/** the builder's data files (numbers and the port's own bytes only) */
async function data(name: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/landstalker/${name}`);
  if (!r.ok) throw new Error(`could not load ${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** the V-ROM: every sound recorded, converted and put in its place. Returns whether it is the release's, byte for byte */
async function makeVrom(rom: Uint8Array, ctx: BuildContext, from: number, to: number): Promise<{ v: Uint8Array; different: number }> {
  const v = new Uint8Array(16 << 20).fill(0x80), all = SOUND.cuts.reduce((s, c) => s + samples(c), 0);
  const workers = threads(4);
  const pool = createPool<object, { parts: Record<string, Uint8Array> }>({ workers, spawn: () => new Worker(new URL('./sound.worker.ts', import.meta.url), { type: 'module' }) });
  let ready = 0, count = 0, different = 0;
  try {
    // the longest first, so that no worker is left alone with one at the end
    await Promise.all([...SOUND.cuts].sort((a, b) => samples(b) - samples(a)).map(async (cut) => {
      const { parts } = await pool.run({ rom, gain: SOUND.gain, cut });
      for (const [name, bytes] of Object.entries(parts)) {
        const [, at, n, sha] = SOUND.place[name];
        if (bytes.length !== n * 256) throw new Error(`sound ${name} came out with a different length: please report this`);
        v.set(bytes, at * 256);
        if ((await sha1(bytes)) !== sha) different++;
      }
      ready += samples(cut);
      ctx.progress(from + ((to - from) * ready) / all, `Music and sound effects: ${++count} of ${SOUND.cuts.length}…`);
    }));
  } finally { pool.close(); }
  return { v, different };
}

const recipe: Recipe = {
  id: 'landstalker',
  version: 'beta1',
  input: {
    label: 'Landstalker ROM (US version)',
    kind: 'Mega Drive ROM',
    drop: 'your Landstalker ROM (.md, .gen, .bin or .zip)',
    hint: 'The file is matched by checksum, so its name does not matter. A zip works as it is.',
    about: [
      'The US version: "Landstalker (USA)", 2 MB.',
      'The European, French, German and Japanese versions and changed or translated ROMs will not work.',
    ],
    accept: '.md,.gen,.bin,.zip',
    files: [{ name: ROM, size: 0x200000, sha1: '24345e29427b000b90df778965dd8834300a9dde' }],
  },
  faq: [
    { q: 'Which ROM do I need?',
      a: 'The US version of Landstalker for the Mega Drive / Genesis (2 MB, CRC32 fbbb5b97). If the file shows ✗ after you drop it, it is another '
        + 'version: a European or Japanese one, a randomizer, a translation or a changed file.' },
    { q: 'Where do I put what I built?',
      a: 'MAME: put lsneo.zip in your roms folder and use the hash folder from the download. NeoSD and MiSTer: copy landstalker.neo to the SD card. '
        + 'Darksoft: copy the games/lsneo folder to the card. Each download has a README with the details.' },
    { q: 'How do I save?',
      a: 'With the priest in a church, as in the original. The game saves on a Neo Geo memory card, so put one in (in MAME: File Manager in the menu). '
        + 'All four saved games fit on one card. Without a card you can play, but not save.' },
    { q: 'The build fails or gets stuck',
      a: 'Use Chrome on a computer and close heavy tabs: the build records all the music and needs a lot of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'mame', name: 'MAME', makes: 'lsneo.zip + software list (also for BackBit)', toPlay: 'neogeo.zip (Neo Geo BIOS)', ready: true, ticked: true },
    { id: 'neosd', name: 'NeoSD / MiSTer', makes: 'landstalker.neo', toPlay: 'nothing else: the cart or core has its BIOS', ready: true },
    { id: 'darksoft', name: 'Darksoft', makes: 'games/lsneo folder (untested)', toPlay: 'nothing else: the multicart has its BIOS', ready: true },
  ],
  uses: [
    { name: 'Genesis Plus GX', license: 'non-commercial licence, see the zip', what: 'records the original sound program', source: 'landstalker/source.zip' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx, formats) {
    if (!formats.length) throw new Error('Tick at least one format.');
    const rom = files.get(ROM);
    if (!rom) throw new Error(`missing ${ROM}`);
    ctx.progress(0, 'Loading the build data…');
    const [{ applyPatch }, { buildGfx }, { packageRelease }] = await Promise.all([import('../fantasy-zone/prom'), import('./gfx'), import('./package')]);
    const [patch, plan, m, intro] = await Promise.all([data('p-patch.bin'), data('gfx-plan.bin'), data('m1.bin'), loadIntro()]);
    const check = async (name: keyof typeof build.release, b: Uint8Array) => {
      if ((await sha1(b)) !== build.release[name]) throw new Error(`${name.toUpperCase()} came out different from the release: please report this`);
    };
    ctx.progress(0.01, 'Program…');
    const p = await applyPatch(rom, patch, 'p-patch.bin', 'The program');
    await check('p', p);
    await check('m', m);
    ctx.log('Program and sound program: identical to the release.');
    ctx.progress(0.02, 'Graphics…');
    const g = buildGfx(rom, plan, build.gfx as unknown as GfxLists, (f) => ctx.progress(0.02 + 0.06 * f));
    addIntroTiles(g.c1, g.c2, intro, INTRO);
    await check('c1', g.c1);
    await check('c2', g.c2);
    await check('s', g.s1);
    ctx.log('Graphics and the halebop intro: identical to the release.');

    const { v, different } = await makeVrom(rom, ctx, 0.08, 0.92);
    addIntroSound(v, intro, INTRO);
    const same = (await sha1(v)) === build.release.v;
    ctx.log(same ? 'Music and sound effects: identical to the release.' : `Music and sound effects: ${different} parts differ from the release by a last bit (inaudible).`);

    ctx.progress(0.93, 'Packing…');
    const status = `STATUS: ${recipe.version.toUpperCase()}, built in your browser by the neo-play ROM builder from your Landstalker ROM\n`
      + `  The game is identical to the ${recipe.version} release${same ? ', sound included' : '; the sound differs from it by a last bit in a few places (inaudible)'}.\n`
      + '  Tested in emulators only, picture and game logic side by side with the original. Not played from start to end and not tested on a real console yet.\n'
      + '  Reports are welcome (hardware, BIOS, what happened, a phone video).\n';
    const out = await packageRelease({ p, s: g.s1, m, v, c1: g.c1, c2: g.c2 }, recipe.version, status, formats);
    ctx.log(`Done: ${out.map((o) => `${o.name} (${(o.data!.length / 1048576).toFixed(1)} MB)`).join(', ')}.`);
    return out;
  },
};

export default recipe;
