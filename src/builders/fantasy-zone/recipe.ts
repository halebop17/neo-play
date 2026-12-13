import { sha1 } from '../core/checksum';
import type { Recipe } from '../core/types';

// The release's cartridge files these steps must give (the V-ROM may differ by a last bit: see sound.ts)
const RELEASE = {
  c1: 'f9e151fac1c6c525d2cc24ddcf63b4457cec8903',
  c2: '2bf699e1bff39adaa582bb66cb83c067f73358f6',
  s1: '2e778082974d1100da53420bfe8b70ea6c177c40',
  m1: 'a58a023636449c0500c8230fdba30136276b0665',
};

/** the builder's data files (numbers only, and the port's own M1): public/data/fantasy-zone */
async function data(name: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/fantasy-zone/${name}`);
  if (!r.ok) throw new Error(`could not load ${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// MAME set "fantzone" (Fantasy Zone, Rev A). Checksums from the set the port was made from.
const rom = (name: string, crc: string) => ({ name, crc, size: 0x8000 });

const recipe: Recipe = {
  id: 'fantasy-zone',
  version: '1.0',
  input: {
    label: 'fantzone.zip, the MAME romset of Fantasy Zone (Rev A)',
    hint: 'Drop the zip as it is. Files are matched by checksum, so names and folders do not matter.',
    about: [
      'Fantasy Zone, Sega 1986, Rev A: the main Fantasy Zone set in MAME.',
      'There are no separate US, Japan or World versions: the game is in English.',
      'Split, merged and non-merged romsets all work.',
      'Other Fantasy Zone sets in MAME have a different program and will not match.',
    ],
    accept: '.zip',
    files: [
      // 68000 program
      rom('epr-7385a.43', '4091af42'), rom('epr-7382a.26', '77d67bfd'),
      rom('epr-7386a.42', 'b0a67cd0'), rom('epr-7383a.25', '5f79b2a9'),
      rom('epr-7387.41', '0acd335d'), rom('epr-7384.24', 'fd909341'),
      // tiles
      rom('epr-7388.95', '8eb02f6b'), rom('epr-7389.94', '2f4f71b8'), rom('epr-7390.93', 'd90609c6'),
      // sprites
      rom('epr-7396.11', '74ae4b57'), rom('epr-7392.10', '5bb7c8b6'),
      rom('epr-7397.18', 'e05a1e25'), rom('epr-7393.17', '14fc7e82'),
      rom('epr-7398.24', '68807b49'), rom('epr-7394.23', '531ca13f'),
      // sound Z80 program (music and effects are made from it)
      rom('epr-7535a.12', 'bc1374fa'),
    ],
  },
  produces: [
    'FantasyZone_MAME: fzneo.zip + software list (MAME, BackBit)',
    'FantasyZone_NeoSD: fantasyzone.neo (NeoSD, MiSTer)',
    'FantasyZone_Darksoft: games/fantzone folder (untested)',
    'Neo Geo CD: later',
  ],
  toPlay: [
    'MAME: neogeo.zip (the Neo Geo BIOS romset) in your roms folder, next to fzneo.zip.',
    'NeoSD, MiSTer and Darksoft use the BIOS that is already set up on the cart or core.',
  ],
  uses: [
    { name: 'MAME 0.289', license: 'GPL-2.0-or-later', what: 'records the arcade sound board', source: 'mame/SOURCE.txt' },
    { name: 'ngdevkit adpcmtool', license: 'LGPL-3.0-or-later', what: 'ADPCM encoders, ported to JavaScript', source: 'https://github.com/dciabrin/ngdevkit' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx) {
    ctx.progress(0, 'Loading the build data…');
    const [{ buildP1 }, { buildGfx }, { makeVrom }, { packageRelease }] = await Promise.all([
      import('./prom'), import('./gfx'), import('./sound-browser'), import('./package'),
    ]);
    const [patch, plan, m1] = await Promise.all([data('p1-patch.bin'), data('gfx-plan.bin'), data('fz-m1.m1')]);
    const check = async (name: keyof typeof RELEASE, b: Uint8Array) => {
      if ((await sha1(b)) !== RELEASE[name]) throw new Error(`${name.toUpperCase()} came out different from the release: please report this`);
    };

    ctx.progress(0.01, 'Program…');
    const p1 = await buildP1(files, patch);
    ctx.log('Program (P1): identical to the release.');
    ctx.progress(0.02, 'Graphics…');
    const g = buildGfx(files, plan);
    for (const k of ['c1', 'c2', 's1'] as const) await check(k, g[k]);
    await check('m1', m1);
    ctx.log('Graphics (C1, C2, S1) and sound driver (M1): identical to the release.');

    const sound = await makeVrom(files, ctx, 0.04, 0.92);

    ctx.progress(0.93, 'Packing the zips…');
    const status = `STATUS: ${recipe.version}, built in your browser by the Neo Play ROM builder from your fantzone romset\n`
      + `  * The game is identical to the ${recipe.version} release${sound.identical ? ', sound included' : '; the sound differs from it by a last bit in a few places (inaudible)'}.\n`
      + '  * Reports are welcome (hardware, BIOS, what happened, a phone video).\n';
    const out = await packageRelease({ p1, s1: g.s1, m1, v1: sound.vrom, c1: g.c1, c2: g.c2 }, recipe.version, status);
    ctx.log(`Done: ${out.map((o) => `${o.name} (${(o.data.length / 1048576).toFixed(1)} MB)`).join(', ')}.`);
    return out;
  },
};

export default recipe;
