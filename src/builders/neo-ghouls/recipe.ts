import { sha1 } from '../core/checksum';
import { loadIntro } from '../core/intro';
import type { Recipe } from '../core/types';

/** the builder's data files (the port's own code and numbers only): public/data/neo-ghouls */
async function data(name: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/neo-ghouls/${name}`);
  if (!r.ok) throw new Error(`could not load ${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// MAME set "ghouls" (Ghouls'n Ghosts, World). Checksums from MAME 0.289's cps1.cpp. The PAL chips of the set are not needed.
const rom = (name: string, size: number, crc: string) => ({ name, size, crc });

const recipe: Recipe = {
  id: 'neo-ghouls',
  version: '0.6.3',
  input: {
    label: 'ghouls.zip (World)',
    kind: 'MAME romset',
    drop: 'ghouls.zip',
    hint: 'Drop the zip as it is. Files are matched by checksum, so names and folders do not matter.',
    about: [
      'Ghouls\'n Ghosts, Capcom 1988, the World version: the "ghouls" set in MAME. Other versions (the US set ghoulsu, the Japanese '
        + 'Daimakaimura) will not work.',
    ],
    accept: '.zip',
    files: [
      // 68000 program
      rom('dme_29.10h', 0x20000, '166a58a2'), rom('dme_30.10j', 0x20000, '7ac8407a'),
      rom('dme_27.9h', 0x20000, 'f734b2be'), rom('dme_28.9j', 0x20000, '03d3e714'),
      rom('dm-17.7j', 0x80000, '3ea1b0f2'),
      // graphics
      rom('dm-05.3a', 0x80000, '0ba9c0b0'), rom('dm-07.3f', 0x80000, '5d760ab9'), rom('dm-06.3c', 0x80000, '4ba90b59'), rom('dm-08.3g', 0x80000, '4bdee9de'),
      rom('09.4a', 0x10000, 'ae24bb19'), rom('18.7a', 0x10000, 'd34e271a'), rom('13.4e', 0x10000, '3f70dd37'), rom('22.7e', 0x10000, '7e69e2e6'),
      rom('11.4c', 0x10000, '37c9b6c6'), rom('20.7c', 0x10000, '2f1345b4'), rom('15.4g', 0x10000, '3c2a212a'), rom('24.7g', 0x10000, '889aac05'),
      rom('10.4b', 0x10000, 'bcc0f28c'), rom('19.7b', 0x10000, '2a40166a'), rom('14.4f', 0x10000, '20f85c03'), rom('23.7f', 0x10000, '8426144b'),
      rom('12.4d', 0x10000, 'da088d61'), rom('21.7d', 0x10000, '17e11df0'), rom('16.4h', 0x10000, 'f187ba1c'), rom('25.7h', 0x10000, '29f79c78'),
      // sound Z80 program (music and effects are recorded from it)
      rom('26.10a', 0x10000, '3692f6e5'),
    ],
  },
  faq: [
    { q: 'Which files do I need?',
      a: 'Only ghouls.zip (Ghouls\'n Ghosts, World) from MAME. If a file shows ✗ after you drop the zip, your set is a different version '
        + 'or damaged: use the ghouls set from a recent MAME romset.' },
    { q: 'Where do I put what I built?',
      a: 'The build saves a GhoulsNGhosts_NeoGeoCD folder: copy it to your ODE (SD Loader, NeoSD Pro in CD mode, …), burn gng.cue to a CD-R, '
        + 'or open gng.cue in MAME (neocdz). The README in the folder has the details.' },
    { q: 'Where does the music come from?',
      a: 'From your ROM: the page runs the arcade\'s sound board in MAME and records each tune, then makes the CD tracks from those recordings '
        + '(the same lengths, loudness and fade-outs as the release\'s tracks).' },
    { q: 'The build fails or gets stuck',
      a: 'Use Chrome on a computer and close heavy tabs: the build runs several copies of MAME at once and needs a lot of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'neocd', name: 'Neo Geo CD', makes: 'gng.cue + gng.bin + 27 CD-audio tracks (about 380 MB, saved into a folder you choose)',
      toPlay: 'a Neo Geo CD, an ODE, or MAME with neocdz.zip', ready: true, ticked: true, folder: true },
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
    const [g, snd, { makeSound }, cd, { saveFile }, { wavFile }] = await Promise.all([
      import('./graphics'), import('./sound'), import('./sound-browser'), import('./cd'), import('../core/folder'), import('../core/neocd'),
    ]);
    const [infoBytes, patch, conv, introPrg, pal, prio, z80, beeps, intro] = await Promise.all([
      data('gng.json'), data('prog-patch.bin'), data('conv.prg'), data('intro.prg'), data('pal.tab'), data('prio.tab'), data('z80.bin'), data('beeps.bin'), loadIntro(),
    ]);
    const info = JSON.parse(new TextDecoder().decode(infoBytes));
    const release: Record<string, string> = info.release;
    const check = async (name: string, b: Uint8Array) => {
      if ((await sha1(b)) !== release[name]) throw new Error(`${name} came out different from the ${recipe.version} release: please report this`);
    };

    // 1. the program, the graphics and the port's own files: all identical to the release
    ctx.progress(0.01, 'Converting the graphics…');
    const disc = new Map<string, Uint8Array>();
    disc.set('GNGPROG.PRG', g.makeProg(files, patch));
    const reg = g.loadRegion(files);
    const { fix, fmap } = g.fixTiles(reg);
    disc.set('GNGFIX.FIX', fix);
    disc.set('GNGFMAP.PRG', fmap);
    const spr = g.spriteTiles(reg);
    for (let b = 0; b < 3; b++) disc.set(`GNGSPR${b}.SPR`, spr.slice(b << 20, (b + 1) << 20));
    disc.set('GNGSPR3.SPR', cd.sprBank3(spr.subarray(3 << 20), g.variantTiles(reg, info.variants), g.blockTiles(reg, info.rain), intro,
      g.blockTiles(reg, info.fire), info));
    disc.set('GNGCONV.PRG', conv);
    disc.set('GNGINTRO.PRG', introPrg);
    disc.set('GNGPAL.PRG', pal);
    disc.set('GNGPRIO.PRG', prio);
    disc.set('GNGZ80.Z80', z80);
    for (const [name, b] of disc) await check(name, b);
    ctx.log('Program, graphics and intro: identical to the release.');

    const cdDir = await ctx.folder.getDirectoryHandle(cd.CD_FOLDER, { create: true });
    // an older build's disc must not be mixed with this one's tracks: the cue sheet comes back last, when everything is written
    for (const old of ['gng.cue', 'gng.bin', 'README.txt']) await cdDir.removeEntry(old).catch(() => {});
    ctx.log(`Saving the Neo Geo CD into ${ctx.folder.name}/${cd.CD_FOLDER}…`);

    // 2. sound: record, cut, encode; the music tracks are saved as they come
    const plan = info.sound;
    const out = await makeSound(plan, files, ctx, 0.03, 0.94, (name, wav) => saveFile(cdDir, name, wav));
    await saveFile(cdDir, 'trackend.wav', wavFile(snd.endTrack()));
    disc.set('GNGPCM.PCM', snd.makePcm(out.effects, z80));
    disc.set('GNGINTRO.PCM', snd.introPcm(plan, intro.adpcm, out.track27, beeps));

    // 3. the disc
    ctx.progress(0.95, 'Writing the Neo Geo CD disc…');
    const bin = cd.buildDisc(disc, info.order, info.ipl);
    const refSame = (await sha1(disc.get('GNGPCM.PCM')!)) === info.reference['GNGPCM.PCM'];
    const status = `STATUS: ${recipe.version}, built in your browser by the Neo Play ROM builder from your ghouls.zip\n`
      + `  * The game, its graphics and the intro are identical to the ${recipe.version} release. The music and sound effects were recorded from\n`
      + '    your ROM in MAME (the release used the arcade soundtrack album for the music), with the same track lengths, loudness and fade-outs.\n'
      + '  * Reports are welcome (hardware, BIOS, what happened, a phone video).\n';
    await saveFile(cdDir, 'gng.bin', bin);
    await saveFile(cdDir, 'README.txt', cd.readme(recipe.version, status));
    await saveFile(cdDir, 'gng.cue', info.cue);
    ctx.log(`Neo Geo CD: game identical to the release; sound recorded from your ROM${refSame ? ' (exactly as on the builder\'s test machine)' : ''}; `
      + `${plan.music.length} music tracks.`);
    ctx.log(`Done: the ${cd.CD_FOLDER} folder is in the folder you chose.`);
    return [{ name: `${ctx.folder.name}/${cd.CD_FOLDER}`, saved: true }];
  },
};

export default recipe;
