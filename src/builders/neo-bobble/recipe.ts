import { sha1 } from '../core/checksum';
import { loadIntro } from '../core/intro';
import type { Recipe } from '../core/types';

/** the builder's data files (the port's own code and numbers only): public/data/neo-bobble */
async function data(name: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/neo-bobble/${name}`);
  if (!r.ok) throw new Error(`could not load ${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

const recipe: Recipe = {
  id: 'neo-bobble',
  version: '0.5',
  input: {
    label: 'Bubble Bobble (1989)(Dempa).dim + x68000.zip',
    kind: 'X68000 disk image and BIOS',
    drop: 'the .dim disk image and x68000.zip',
    hint: 'Drop both at once (or one after the other). Files are matched by checksum, so names and folders do not matter; zips are opened.',
    about: [
      'Bubble Bobble for the Sharp X68000, published by Dempa in 1989 (Japan; the game text is in English): the disk image as a .dim file '
        + '(1,261,824 bytes). Other versions of Bubble Bobble (arcade, other computers) will not work.',
      'x68000.zip from MAME (the X68000 BIOS). Only two files in it are used: iplromxv.dat (IPL-ROM 1.1) and cgrom.dat (the font), '
        + 'so the same two files from another X68000 emulator\'s BIOS folder work too.',
    ],
    accept: '.dim,.zip,.dat',
    files: [
      { name: 'disk.dim', size: 1261824, sha1: '4d53ebbf875d4d076e6554353bc5d2197ddb59e1' },
      { name: 'iplromxv.dat', size: 0x20000, crc: '00eeb408' },
      { name: 'cgrom.dat', size: 0xc0000, crc: '9f3195f1' },
    ],
  },
  faq: [
    { q: 'Which files do I need?',
      a: 'The Bubble Bobble X68000 disk image (.dim) and x68000.zip from MAME. The page uses the game\'s files from the disk image, '
        + 'and runs the X68000 in MAME (with the BIOS) to record the game\'s own music and sound effects.' },
    { q: 'Where do I put what I built?',
      a: 'The build saves a NeoBobble_NeoGeoCD folder: copy it to your ODE (SD Loader, NeoSD Pro in CD mode, …), burn x68.cue to a CD-R, '
        + 'or open x68.cue in MAME (neocdz). The README in the folder has the details.' },
    { q: 'Why does it take a few minutes?',
      a: 'Most of the time goes into recording: the page starts the X68000 in MAME 18 times (once for the sound effects, once for each piece of '
        + 'music) and records what the game plays. Everything runs on your computer.' },
    { q: 'The build fails or gets stuck',
      a: 'Use Chrome on a computer and close heavy tabs: the build runs several copies of MAME at once and needs a lot of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'neocd', name: 'Neo Geo CD', makes: 'x68.cue + x68.bin + 26 CD-audio tracks (about 250 MB, saved into a folder you choose)',
      toPlay: 'a Neo Geo CD, an ODE, or MAME with neocdz.zip', ready: true, ticked: true, folder: true },
  ],
  uses: [
    { name: 'MAME 0.289', license: 'GPL-2.0-or-later', what: 'runs the X68000 to record the game\'s music and sound effects', source: 'mame/SOURCE.txt' },
    { name: 'ngdevkit adpcmtool', license: 'LGPL-3.0-or-later', what: 'ADPCM-A encoder, ported to JavaScript', source: 'https://github.com/dciabrin/ngdevkit' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx, formats) {
    if (!formats.includes('neocd')) throw new Error('Tick Neo Geo CD.');
    if (!ctx.folder) throw new Error('Neo Geo CD: choose a folder to save it in (Chrome on a computer).');
    ctx.progress(0, 'Loading the build data…');
    const [{ diskFiles }, pf, { makeProg }, snd, { makeSound }, cd, { saveFile }, { wavFile }] = await Promise.all([
      import('./disk'), import('./playfield'), import('./prog'), import('./sound'), import('./sound-browser'), import('./cd'),
      import('../core/folder'), import('../core/neocd'),
    ]);
    const [infoBytes, head, conv, patch, z80drv, introPrg, intro] = await Promise.all([
      data('bobble.json'), data('prog-head.bin'), data('conv-code.bin'), data('img-patch.bin'), data('z80.bin'), data('intro.prg'), loadIntro(),
    ]);
    const info = JSON.parse(new TextDecoder().decode(infoBytes));
    const release: Record<string, string> = info.release;
    const check = async (name: string, b: Uint8Array) => {
      if ((await sha1(b)) !== release[name]) throw new Error(`${name} came out different from the ${recipe.version} release: please report this`);
    };

    // 1. the game's files, the program, the font and the playfield tiles: all identical to the release
    ctx.progress(0.01, 'Reading the disk image…');
    const dim = files.get('disk.dim')!;
    const disk = diskFiles(dim);
    const field = pf.makePlayfield(disk);
    await check('tables', field.tables);
    const prog = makeProg(disk, field.tables, { head, conv, patch }, info);
    await check('X68PROG.PRG', prog);
    const fix = pf.makeFix(disk.get('stage.dat')!);
    await check('X68FIX.FIX', fix);
    const big = disk.get(info.big)!;
    await check('X68BIG.PRG', big);
    const introTiles = cd.sprOf(intro.c1, intro.c2);
    const spr = new Uint8Array(info.intro_tile * 128 + introTiles.length);
    spr.set(field.spr); spr.set(pf.bandTile(), field.spr.length); spr.set(introTiles, info.intro_tile * 128);
    await check('X68SPR0.SPR', spr);
    await check('X68INTRO.PRG', introPrg);
    ctx.log('Program, graphics and intro: identical to the release.');

    const cdDir = await ctx.folder.getDirectoryHandle(cd.CD_FOLDER, { create: true });
    // an older build's disc must not be mixed with this one's tracks: the cue sheet comes back last, when everything is written
    for (const old of ['x68.cue', 'x68.bin', 'README.txt']) await cdDir.removeEntry(old).catch(() => {});
    ctx.log(`Saving the Neo Geo CD into ${ctx.folder.name}/${cd.CD_FOLDER}…`);

    // 2. sound: record, cut, encode; the music tracks are saved as they come
    const bios = new Map([...files].filter(([k]) => k !== 'disk.dim'));
    let nTracks = 0;
    const effects = await makeSound(info.sound, dim, bios, ctx, 0.03, 0.94, async (n, wav) => {
      await saveFile(cdDir, cd.trackName(n), wav);
      nTracks++;
    });
    const last = nTracks + 2;                               // 'stop' plays this short silent track
    await saveFile(cdDir, cd.trackName(last), wavFile(snd.silentTrack()));
    const pcm = snd.makePcm(effects.pcm, intro.adpcm, info.intro_pcm);
    const z80 = snd.makeZ80(z80drv, effects.table);

    // 3. the disc
    ctx.progress(0.95, 'Writing the Neo Geo CD disc…');
    const disc = cd.buildDisc({ prog, fix, pcm, z80, big, spr, intro: introPrg }, info.ipl, last - 1);
    const soundSame = (await sha1(pcm)) === release['X68PCM.PCM'] && (await sha1(z80)) === release['X68Z80.Z80'];
    const status = `STATUS: ${recipe.version}, built in your browser by the Neo Play ROM builder from your disk image and X68000 BIOS\n`
      + `  * The game is identical to the ${recipe.version} release. The music and sound effects were recorded from your copy of the game in MAME,\n`
      + `    so they can differ from the release's recordings in the last details (not audibly).\n`
      + '  * Reports are welcome (hardware, BIOS, what happened, a phone video).\n';
    await saveFile(cdDir, 'x68.bin', disc.bin);
    await saveFile(cdDir, 'README.txt', cd.readme(recipe.version, status));
    await saveFile(cdDir, 'x68.cue', disc.cue);
    ctx.log(`Neo Geo CD: game identical to the release; sound effects ${soundSame ? 'identical to the release' : 'recorded and encoded from your game (the release\'s own recordings differ in the last details)'}; `
      + `${last - 1} music tracks.`);
    ctx.log('Done: the NeoBobble_NeoGeoCD folder is in the folder you chose.');
    return [{ name: `${ctx.folder.name}/${cd.CD_FOLDER}`, saved: true }];
  },
};

export default recipe;
