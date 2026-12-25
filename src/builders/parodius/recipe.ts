import { sha1 } from '../core/checksum';
import type { Recipe } from '../core/types';
import { addIntroSound, addIntroTiles, loadIntro } from '../core/intro';

// The 0.9 release's cartridge files these steps must give (P1 as the MAME zip stores it: words swapped; the V-ROM may differ by a
// last bit: see sound.ts)
const RELEASE = {
  p1: '25b91b5cba161ad0311f4d48f5694b2a32bd4e99',
  m1: '471caecd6d66c537a89118a204b08139355958a9',
  c1: '03fdd5c11bb9cf99f35dc733f22b78f9b513944b',
  c2: '35ea7b129d4b24f727c5a3d9c435a04695ca6d08',
  s1: '9ac0d76074724ef6f3fbfea74cb88d1de2097ab4',
};

// where the release puts the halebop intro (parodiusaes recomp/tools/kxbuild.py): its tiles from tile 0x10C00, its sound in the V-ROM's free end
// (filled with 0 there); its script is in P1 (the patch) and its driver command in M1
const INTRO = { tileBase: 0x10C00, vromAt: 0xFD0000 };

/** the builder's data files (numbers and the port's own bytes only): public/data/parodius */
async function data(name: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/parodius/${name}`);
  if (!r.ok) throw new Error(`could not load ${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// MAME set "parodius" (Parodius Da! (World, set 1)). Checksums from the set the port was made from.
const rom = (name: string, crc: string, size: number) => ({ name, crc, size });

const recipe: Recipe = {
  id: 'parodius',
  version: '0.9',
  input: {
    label: 'parodius.zip',
    kind: 'MAME romset',
    drop: 'parodius.zip',
    hint: 'Drop the zip as it is. Files are matched by checksum, so names and folders do not matter.',
    about: [
      'Parodius Da!, Konami 1990: the main "parodius" set in MAME (World, set 1).',
    ],
    accept: '.zip',
    files: [
      // KONAMI CPU program
      rom('955l01.bin', '49a658eb', 0x20000), rom('955l02.bin', '161d7322', 0x20000),
      // sound Z80 program and K053260 samples (the music and effects are recorded from them)
      rom('955e03.bin', '940aa356', 0x10000), rom('955d04.bin', 'e671491a', 0x80000),
      // sprites
      rom('955d05.bin', '7a1e55e0', 0x80000), rom('955d06.bin', 'f4252875', 0x80000),
      // tiles
      rom('955d07.bin', '89473fec', 0x80000), rom('955d08.bin', '43d5cda1', 0x80000),
    ],
  },
  faq: [
    { q: 'Which files do I need?',
      a: 'Only parodius.zip (Parodius Da!, World set 1) from MAME. If a file shows ✗ after you drop the zip, '
        + 'your set is a different version or damaged: use the parodius set from a recent MAME romset.' },
    { q: 'Where do I put what I built?',
      a: 'MAME: put pdxneo.zip in your roms folder. NeoSD and MiSTer: copy parodius.neo to the SD card. '
        + 'Darksoft: copy the games/parodius folder to the card. Each download has a README with the details.' },
    { q: 'The build fails or gets stuck',
      a: 'Use Chrome on a computer and close heavy tabs: the build runs MAME to record the sound and needs a lot of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'mame', name: 'MAME', makes: 'pdxneo.zip + software list (also for BackBit)', ready: true, ticked: true },
    { id: 'neosd', name: 'NeoSD / MiSTer', makes: 'parodius.neo', toPlay: 'nothing else: the cart or core has its BIOS', ready: true },
    { id: 'darksoft', name: 'Darksoft', makes: 'games/parodius folder (untested)', toPlay: 'nothing else: the multicart has its BIOS', ready: true },
  ],
  uses: [
    { name: 'MAME 0.289', license: 'GPL-2.0-or-later', what: 'records the arcade sound board', source: 'mame/SOURCE.txt' },
    { name: 'ngdevkit adpcmtool', license: 'LGPL-3.0-or-later', what: 'ADPCM encoders, ported to JavaScript', source: 'https://github.com/dciabrin/ngdevkit' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx, formats) {
    if (!formats.length) throw new Error('Tick at least one format.');
    ctx.progress(0, 'Loading the build data…');
    const [{ buildProgram }, { buildGfx }, { makeVrom }, { packageRelease }, { swap16 }] = await Promise.all([
      import('./prom'), import('./gfx'), import('./sound-browser'), import('./package'), import('../fantasy-zone/prom'),
    ]);
    const [p1Patch, m1Patch, plan, intro] = await Promise.all([data('p1-patch.bin'), data('m1-patch.bin'), data('gfx-plan.bin'), loadIntro()]);
    const check = async (name: keyof typeof RELEASE, b: Uint8Array) => {
      if ((await sha1(b)) !== RELEASE[name]) throw new Error(`${name.toUpperCase()} came out different from the release: please report this`);
    };

    ctx.progress(0.01, 'Program…');
    const { p1, m1 } = await buildProgram(files, p1Patch, m1Patch);
    await check('p1', swap16(p1));
    await check('m1', m1);
    ctx.log('Program (P1) and sound driver (M1): identical to the release.');
    ctx.progress(0.02, 'Graphics…');
    const g = buildGfx(files, plan);
    addIntroTiles(g.c1, g.c2, intro, INTRO);
    for (const k of ['c1', 'c2', 's1'] as const) await check(k, g[k]);
    ctx.log('Graphics (C1, C2, S1) and the halebop intro: identical to the release.');

    const sound = await makeVrom(files, ctx, 0.04, 0.92);
    addIntroSound(sound.vrom, intro, INTRO, 0);

    ctx.progress(0.92, 'Packing…');
    const status = `VERSION ${recipe.version}, built in your browser by the Neo Play ROM builder from your parodius romset\n`
      + `  * The game is identical to the ${recipe.version} release${sound.identical ? ', sound included'
        : '; the sound differs from it by a last bit in a few places (inaudible)'}.\n`
      + '  * Tested in MAME: the whole game (every stage, boss and the ending) against the arcade original.\n'
      + '  * Not yet tested on real hardware. Reports are welcome (hardware, BIOS, what happened, a phone video).\n'
      + '\nKNOWN ISSUES\n'
      + '  * Speed: arcade speed within about 1 % (measured in MAME, average per stage); very busy moments can still dip.\n'
      + '  * In busy scenes of stages 1, 2 and 5 the sprites move in larger steps than on the arcade (about 16 updates a\n'
      + '    second at worst, at the big ship in stage 5).\n'
      + '  * At scene changes (a new stage, a story panel) some colours can appear 1-3 frames late.\n'
      + '  * A few sprites can show in front of or behind another sprite in the wrong order where they overlap.\n';
    const out = await packageRelease({ p1, s1: g.s1, m1, v1: sound.vrom, c1: g.c1, c2: g.c2 }, recipe.version, status, formats);
    ctx.log(`Done: ${out.map((o) => `${o.name} (${(o.data!.length / 1048576).toFixed(1)} MB)`).join(', ')}.`);
    return out;
  },
};

export default recipe;
