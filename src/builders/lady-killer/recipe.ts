import { sha1 } from '../core/checksum';
import type { Recipe } from '../core/types';

/** the builder's data files (the port's own code and numbers only): public/data/lady-killer */
async function data(name: string): Promise<Uint8Array> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/lady-killer/${name}`);
  if (!r.ok) throw new Error(`could not load ${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// MAME set "ladykill" (Lady Killer, Japan). Checksums from MAME 0.289's metro/metro.cpp.
const rom = (name: string, size: number, crc: string) => ({ name, size, crc });
const MB = 1 << 20;

const recipe: Recipe = {
  id: 'lady-killer',
  version: 'beta1',
  input: {
    label: 'ladykill.zip',
    kind: 'MAME romset',
    drop: 'ladykill.zip (and ym2413.zip)',
    hint: 'Drop the zip as it is. Files are matched by checksum, so names and folders do not matter. If ym2413_instruments.bin shows ✗, '
      + 'also drop ym2413.zip from the same MAME romset.',
    about: ['Lady Killer, Yanyaka / Mitchell 1993, the arcade game: the "ladykill" set in MAME. Other versions of the game will not work.'],
    accept: '.zip',
    files: [
      // program
      rom('e2.8g', 0x40000, '211a4865'), rom('e3.10g', 0x40000, '581a55ea'),
      // sound program and samples (the music and the effects are recorded from them)
      rom('e1.1i', 0x20000, 'a4d95cfb'), rom('e8.1d', 0x40000, 'da88244d'),
      // graphics
      rom('ladyj-4.15f', MB, '65e5906c'), rom('ladyj-7.17d', MB, '56bd64a5'), rom('ladyj-5.17f', MB, 'a81ffaa3'), rom('ladyj-6.15d', MB, '3a34913a'),
      // the YM2413 sound chip's instrument table: MAME needs it to play the music. A non-merged ladykill.zip has it, split sets keep it in ym2413.zip
      rom('ym2413_instruments.bin', 0x90, '6f582d01'),
    ],
  },
  faq: [
    { q: 'Which files do I need?',
      a: 'ladykill.zip from MAME. MAME also needs the YM2413 sound chip\'s instrument table (ym2413_instruments.bin): a non-merged ladykill.zip has it, '
        + 'a split or merged romset keeps it in ym2413.zip, so drop that one too. If a game file shows ✗ after you drop the zip, your set is a different version '
        + 'or damaged: use the ladykill set from a recent MAME romset.' },
    { q: 'Which format should I tick?',
      a: 'MAME for the emulator, NeoSD for a NeoSD cartridge or the MiSTer, Darksoft for a Darksoft multicart (untested), Neo Geo CD for a CD console '
        + 'with an ODE or a burned CD-R. Each download has a README with the details.' },
    { q: 'The picture is on its side',
      a: 'Lady Killer is a vertical game: turn the monitor 90° clockwise, or start MAME with -ror.' },
    { q: 'Where does the music come from?',
      a: 'From your ROM: the page runs the arcade\'s sound board in MAME, records each tune and each effect, and makes the Neo Geo\'s sound from the recordings. '
        + 'That takes a while: about 18 minutes of music are recorded, several at once.' },
    { q: 'The build fails or gets stuck',
      a: 'Use Chrome on a computer and close heavy tabs: the build runs several copies of MAME at once and needs a lot of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'mame', name: 'MAME', makes: 'lkneo.zip + software list', toPlay: 'neogeo.zip (Neo Geo BIOS)', ready: true, ticked: true },
    { id: 'neosd', name: 'NeoSD / MiSTer', makes: 'ladykiller.neo', toPlay: 'nothing else: the cart or core has its BIOS', ready: true },
    { id: 'darksoft', name: 'Darksoft', makes: 'games/ladykill folder (untested)', toPlay: 'nothing else: the multicart has its BIOS', ready: true },
    { id: 'neocd', name: 'Neo Geo CD', makes: 'lk.cue + lk.bin + 33 CD-audio tracks (about 200 MB, saved into a folder you choose)',
      toPlay: 'MAME with neocdz.zip, a Neo Geo CD, or an ODE', ready: true, folder: true },
  ],
  uses: [
    { name: 'MAME 0.289', license: 'GPL-2.0-or-later', what: 'runs the arcade\'s sound board to record the music and sound effects', source: 'mame/SOURCE.txt' },
    { name: 'ngdevkit adpcmtool', license: 'LGPL-3.0-or-later', what: 'ADPCM-A and ADPCM-B encoders, ported to JavaScript', source: 'https://github.com/dciabrin/ngdevkit' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx, formats) {
    const cart = formats.some((f) => f !== 'neocd'), cd = formats.includes('neocd');
    if (!cart && !cd) throw new Error('Tick at least one format.');
    if (cd && !ctx.folder) throw new Error('Neo Geo CD: choose a folder to save it in (Chrome on a computer).');
    ctx.progress(0, 'Loading the build data…');
    const [g, snd, { makeSound }, disc, { packageRelease }, { saveFile }, info, p1Patch, prgPatch, p2Data, m1, z80, sndtab, pal, pcs, grp, groups, ic1, ic2, introPcm] = await Promise.all([
      import('./graphics'), import('./sound'), import('./sound-browser'), import('./cd'), import('./package'), import('../core/folder'),
      data('lk.json').then((b) => JSON.parse(new TextDecoder().decode(b))),
      data('p1-patch.bin'), data('prg-patch.bin'), data('p2.bin'), data('m1.bin'), data('z80.bin'), data('sndtab.prg'), data('pal.prg'), data('pcs.prg'), data('grp.prg'),
      data('groups.bin'), data('intro-c1.bin'), data('intro-c2.bin'), data('intro.pcm'),
    ]);
    const check = async (name: string, b: Uint8Array) => {
      if ((await sha1(b)) !== info.release[name]) throw new Error(`${name} came out different from the ${recipe.version} release: please report this`);
    };

    // 1. the program and the graphics: identical to the release
    ctx.progress(0.01, 'Converting the graphics…');
    await new Promise((r) => setTimeout(r, 50));            // (so that the page shows it)
    const prog = g.program(files), gr = g.gfxRom(files), tem = g.tileEmpty(gr);
    const tiles = g.makeTiles(prog, gr, groups);
    const s1 = new Uint8Array(0x20000);
    let cartFiles: { p: Uint8Array; c1: Uint8Array; c2: Uint8Array } | undefined;
    if (cart) {
      const p1 = g.makeP1(prog, gr, tem, p1Patch), p2 = new Uint8Array(MB).fill(0xff);
      p2.set(p2Data);
      const [c1, c2] = g.cromPair(tiles, ic1, ic2, info.cart.intro_tile);
      for (const [n, b] of [['p1.p1', p1], ['p2.p2', p2], ['c1.c1', c1], ['c2.c2', c2], ['m1.m1', m1], ['s1.s1', s1]] as const) await check(n, b);
      const p = new Uint8Array(2 * MB);
      p.set(p1); p.set(p2, MB);
      cartFiles = { p, c1, c2 };
    }
    const cdFiles = new Map<string, Uint8Array>();
    if (cd) {
      cdFiles.set('LKPROG.PRG', g.makePrg(prog, gr, prgPatch));
      cdFiles.set('LKTEM.PRG', tem); cdFiles.set('LKFIX.FIX', s1); cdFiles.set('LKZ80.Z80', z80); cdFiles.set('LKSND.PRG', sndtab);
      cdFiles.set('LKPAL.PRG', pal); cdFiles.set('LKPCS.PRG', pcs); cdFiles.set('LKGRP.PRG', grp); cdFiles.set('LKINTRO.PCM', introPcm);
      g.sprFiles(tiles, ic1, ic2, info.cart.intro_tile).forEach((b, i) => cdFiles.set(`LKSPR${i}.SPR`, b));
      for (const [n, b] of cdFiles) await check(n, b);
    }
    ctx.log('Program, graphics and intro: identical to the release.');

    let cdDir: FileSystemDirectoryHandle | undefined;
    if (cd) {
      cdDir = await ctx.folder!.getDirectoryHandle(disc.CD_FOLDER, { create: true });
      // an older build's disc must not be mixed with this one's tracks: the cue sheet comes back last, when everything is written
      for (const old of ['lk.cue', 'lk.bin', 'README.txt']) await cdDir.removeEntry(old).catch(() => {});
      ctx.log(`Saving the Neo Geo CD into ${ctx.folder!.name}/${disc.CD_FOLDER}…`);
    }

    // 2. sound: record, cut, encode (the CD tracks are saved as they come)
    ctx.log('Recording the arcade\'s music and effects in MAME…');
    const made = await makeSound(info.sound, info, files, { cart, cd },
      (f) => ctx.progress(0.03 + 0.87 * f, 'Recording the music and effects in MAME…'), (name, wav) => saveFile(cdDir!, name, wav));
    const pcm = snd.effectsPcm(info.sound, made.effects);
    const out = [];

    // 3. the Neo Geo CD
    if (cd) {
      ctx.progress(0.91, 'Writing the Neo Geo CD disc…');
      await saveFile(cdDir!, 'track02.wav', (await import('../core/neocd')).wavFile(snd.silentTrack()));
      cdFiles.set('LKPCM.PCM', pcm);
      const { bin, all } = disc.buildDisc(cdFiles, info.disc_order, info.ipl);
      for (const n of ['ABS.TXT', 'BIB.TXT', 'CPY.TXT', 'IPL.TXT']) await check(n, all.get(n)!);
      await saveFile(cdDir!, 'lk.bin', bin);
      await saveFile(cdDir!, 'README.txt', disc.readme(status(recipe.version)));
      await saveFile(cdDir!, 'lk.cue', new TextEncoder().encode(info.cue));
      ctx.log(`Saved ${ctx.folder!.name}/${disc.CD_FOLDER}.`);
      out.push({ name: `${ctx.folder!.name}/${disc.CD_FOLDER}`, saved: true });
    }

    // 4. the cartridge
    if (cart) {
      ctx.progress(0.95, 'Packing the cartridge…');
      const v = snd.makeV1(info.sound, pcm, made.music, introPcm, info.cart);
      out.push(...await packageRelease({ ...cartFiles!, s: s1, m: m1, v }, recipe.version, status(recipe.version), formats));
    }
    ctx.log('Done.');
    return out;
  },
};

function status(version: string): string {
  return `STATUS: ${version.toUpperCase()}, built in your browser by the neo-play ROM builder from your Lady Killer ROM\n`
    + '  * Tested in MAME 0.289 only: the whole game (all stages, bonus games, ending) runs without a crash.\n'
    + '  * Lady Killer is a vertical game: turn the monitor (or the emulator\'s picture) 90 degrees clockwise.\n'
    + '    It starts with the halebop intro (about 3 seconds; START or a button skips it).\n'
    + '  * The music and effects were recorded from your ROM in this build, so they can differ very slightly from the release\'s.\n'
    + '  * NOT tested on real hardware yet: reports are very welcome (hardware, BIOS, what happened, a phone video).\n'
    + '  * If the screen turns MAGENTA and stops, the game crashed: please report where it happened.\n';
}

export default recipe;
