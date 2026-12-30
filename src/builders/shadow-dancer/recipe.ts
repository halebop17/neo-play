import { sha1 } from '../core/checksum';
import { loadIntro } from '../core/intro';
import type { Recipe } from '../core/types';

/** the builder's data files (the port's own code and numbers only): public/data/shadow-dancer */
async function data(name: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/shadow-dancer/${name}`);
  if (!r.ok) throw new Error(`could not load ${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// MAME set "shdancer" (Shadow Dancer, World). Checksums from MAME 0.289's segas18.cpp.
const rom = (name: string, size: number, crc: string) => ({ name, size, crc });

const recipe: Recipe = {
  id: 'shadow-dancer',
  version: 'beta1',
  input: {
    label: 'shdancer.zip (World)',
    kind: 'MAME romset',
    drop: 'shdancer.zip',
    hint: 'Drop the zip as it is. Files are matched by checksum, so names and folders do not matter.',
    about: ['Shadow Dancer, Sega 1989, the arcade game, World version: the "shdancer" set in MAME. The US and Japanese versions (shdancer1, shdancerj) and the bootlegs will not work.'],
    accept: '.zip',
    files: [
      // program
      rom('epr-12774b.a6', 0x40000, '3d5b3fa9'), rom('epr-12773b.a5', 0x40000, '2596004e'),
      // tiles
      rom('mpr-12712.b1', 0x40000, '9bdabe3d'), rom('mpr-12713.b2', 0x40000, '852d2b1c'), rom('mpr-12714.b3', 0x40000, '448226ce'),
      // sprites
      rom('mpr-12719.b11', 0x40000, 'd6888534'), rom('mpr-12726.a11', 0x40000, 'ff344945'), rom('mpr-12718.b10', 0x40000, 'ba2efc0c'), rom('mpr-12725.a10', 0x40000, '268a0c17'),
      rom('mpr-12717.b9', 0x40000, 'c81cc4f8'), rom('mpr-12724.a9', 0x40000, '0f4903dc'), rom('epr-12716.b8', 0x40000, 'a870e629'), rom('epr-12723.a8', 0x40000, 'c606cf90'),
      // sound program and samples (the music and the effects are recorded from them)
      rom('epr-12987.a4', 0x20000, 'd1c020cc'), rom('mpr-12715.b4', 0x40000, '07051a52'),
    ],
  },
  faq: [
    { q: 'Which files do I need?',
      a: 'Only shdancer.zip (Shadow Dancer, World) from MAME. If a file shows ✗ after you drop the zip, your set is a different version or damaged: '
        + 'use the shdancer set from a recent MAME romset.' },
    { q: 'Where do I put what I built?',
      a: 'The build saves a ShadowDancer_NeoGeoCD folder: open sd.cue in MAME (neocdz), copy the folder to your ODE (SD Loader, NeoSD Pro in CD mode, …), '
        + 'or burn sd.cue to a CD-R. The README in the folder has the details.' },
    { q: 'Where does the music come from?',
      a: 'From your ROM: the page runs the arcade\'s sound board in MAME, records each tune and makes the CD tracks from the recordings.' },
    { q: 'The build fails or gets stuck',
      a: 'Use Chrome on a computer and close heavy tabs: the build runs several copies of MAME at once and needs a lot of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'neocd', name: 'Neo Geo CD', makes: 'sd.cue + sd.bin + 22 CD-audio tracks (about 380 MB, saved into a folder you choose)',
      toPlay: 'MAME with neocdz.zip, a Neo Geo CD, or an ODE', ready: true, ticked: true, folder: true },
  ],
  uses: [
    { name: 'MAME 0.289', license: 'GPL-2.0-or-later', what: 'runs the arcade\'s sound board to record the music and sound effects', source: 'mame/SOURCE.txt' },
    { name: 'ngdevkit adpcmtool', license: 'LGPL-3.0-or-later', what: 'ADPCM-A encoder, ported to JavaScript', source: 'https://github.com/dciabrin/ngdevkit' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx, formats) {
    if (!formats.includes('neocd')) throw new Error('Tick Neo Geo CD.');
    if (!ctx.folder) throw new Error('Neo Geo CD: choose a folder to save it in (Chrome on a computer).');
    ctx.progress(0, 'Loading the build data…');
    const [g, snd, { makeSound }, cd, { saveFile }, info, patch, conv, introPrg, pal, z80, plan, tables, intro] = await Promise.all([
      import('./graphics'), import('./sound'), import('./sound-browser'), import('./cd'), import('../core/folder'),
      data('sdn.json').then((b) => JSON.parse(new TextDecoder().decode(b))), data('prog-patch.bin'), data('conv.prg'), data('intro.prg'), data('pal.tab'),
      data('z80.bin'), data('plan.bin'), data('tables.bin'), loadIntro(),
    ]);

    // 1. the program, the graphics and the port's own files: all identical to the release
    ctx.progress(0.01, 'Converting the graphics…');
    await new Promise((r) => setTimeout(r, 50));            // (so that the page shows it)
    const prog = g.program(files);
    const disc = new Map<string, Uint8Array>([
      ['SDPROG.PRG', g.makeProg(prog, patch)], ['SDCNV.PRG', conv], ['SDINTRO.PRG', introPrg], ['SDINTRO.PCM', intro.adpcm], ['SDPAL.PRG', pal], ['SDZ80.Z80', z80],
      ...g.makeGraphics(files, prog, info.graphics, plan, tables, info.at, cd.sprOf(intro.c1, intro.c2), info.intro_tile),
    ]);
    for (const [name, b] of disc) {
      if ((await sha1(b)) !== info.release[name]) throw new Error(`${name} came out different from the ${recipe.version} release: please report this`);
    }
    ctx.log('Program, graphics and intro: identical to the release.');

    const cdDir = await ctx.folder.getDirectoryHandle(cd.CD_FOLDER, { create: true });
    // an older build's disc must not be mixed with this one's tracks: the cue sheet comes back last, when everything is written
    for (const old of ['sd.cue', 'sd.bin', 'README.txt']) await cdDir.removeEntry(old).catch(() => {});
    ctx.log(`Saving the Neo Geo CD into ${ctx.folder.name}/${cd.CD_FOLDER}…`);

    // 2. sound: record, cut, encode; the CD tracks are saved as they come
    ctx.log('Recording the arcade\'s music and effects in MAME…');
    const effects = await makeSound(info.sound, files, (f) => ctx.progress(0.03 + 0.92 * f, 'Recording the music and effects in MAME…'), (name, wav) => saveFile(cdDir, name, wav));
    await saveFile(cdDir, 'trackend.wav', snd.lastTrack());
    disc.set('SDPCM.PCM', snd.makePcm(effects, z80));

    // 3. the disc
    ctx.progress(0.96, 'Writing the Neo Geo CD disc…');
    await saveFile(cdDir, 'sd.bin', cd.buildDisc(disc, info.order, info.ipl));
    await saveFile(cdDir, 'README.txt', cd.readme(recipe.version));
    await saveFile(cdDir, 'sd.cue', new TextEncoder().encode(info.cue));
    ctx.log(`Done: ${ctx.folder.name}/${cd.CD_FOLDER}.`);
    return [{ name: `${ctx.folder.name}/${cd.CD_FOLDER}`, saved: true }];
  },
};

export default recipe;
