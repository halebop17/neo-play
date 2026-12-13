import { sha1 } from '../core/checksum';
import type { Recipe } from '../core/types';
import { addIntroSound, addIntroTiles, loadIntro } from '../core/intro';

// The release's cartridge files these steps must give (the V-ROM may differ by a last bit: see sound.ts)
const RELEASE = {
  c1: 'b82248060e22008503a6ed01c229be03bad61d62',
  c2: 'b1d541ff949fdfb6c7d6c8e3fd70e6aed65fec52',
  s1: '2e778082974d1100da53420bfe8b70ea6c177c40',
  m1: '0be8b7ced819337975c35890dd4a95c823290e5e',
};

// where 1.0.1 puts the halebop intro (neofantzone recomp/tools/intro_merge.py): its tiles past the game's last tile, its sound between the
// effects and the music; its script is in P1 (the patch) and its driver command in M1
const INTRO = { tileBase: 0x6B00, vromAt: 0x60000 };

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
  version: '1.0.1',
  input: {
    label: 'fantzone.zip (Rev A)',
    kind: 'MAME romset',
    drop: 'fantzone.zip',
    hint: 'Drop the zip as it is. Files are matched by checksum, so names and folders do not matter.',
    about: [
      'Fantasy Zone, Sega 1986, Rev A: the main Fantasy Zone set in MAME.',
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
  faq: [
    { q: 'Which files do I need?',
      a: 'Only fantzone.zip (Fantasy Zone, Rev A) from MAME. If a file shows ✗ after you drop the zip, '
        + 'your set is a different version or damaged: use the fantzone set from a recent MAME romset.' },
    { q: 'Where do I put what I built?',
      a: 'MAME: put fzneo.zip in your roms folder. NeoSD and MiSTer: copy fantasyzone.neo to the SD card. '
        + 'Darksoft: copy the games/fantzone folder to the card. Neo Geo CD: the build saves a FantasyZone_NeoGeoCD folder; '
        + 'copy it to your ODE, burn fz.cue to a CD-R, or open fz.cue in MAME. Each download and folder has a README with the details.' },
    { q: 'Why does the Neo Geo CD need Chrome?',
      a: 'The CD version is 640 MB, mostly music. Chrome and Edge on a computer can save it straight into a folder you choose; '
        + 'other browsers would have to hold all of it in memory first. The cartridge versions work in any recent browser.' },
    { q: 'The build fails or gets stuck',
      a: 'Use a recent desktop browser (it is tested in Chrome) and close heavy tabs: the build runs MAME to record the sound and needs a lot of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'mame', name: 'MAME', makes: 'fzneo.zip + software list (also for BackBit)', ready: true, ticked: true },
    { id: 'neosd', name: 'NeoSD / MiSTer', makes: 'fantasyzone.neo', toPlay: 'nothing else: the cart or core has its BIOS', ready: true },
    { id: 'darksoft', name: 'Darksoft', makes: 'games/fantzone folder (untested)', toPlay: 'nothing else: the multicart has its BIOS', ready: true },
    { id: 'neocd', name: 'Neo Geo CD', makes: 'disc image with CD-audio music (640 MB, saved into a folder you choose)', ready: true, folder: true },
  ],
  uses: [
    { name: 'MAME 0.289', license: 'GPL-2.0-or-later', what: 'records the arcade sound board', source: 'mame/SOURCE.txt' },
    { name: 'ngdevkit adpcmtool', license: 'LGPL-3.0-or-later', what: 'ADPCM encoders, ported to JavaScript', source: 'https://github.com/dciabrin/ngdevkit' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx, formats) {
    if (!formats.length) throw new Error('Tick at least one format.');
    const wantCd = formats.includes('neocd');
    if (wantCd && !ctx.folder) throw new Error('Neo Geo CD: choose a folder to save it in (Chrome or Edge).');
    ctx.progress(0, 'Loading the build data…');
    const [{ buildP1, buildCdProgram }, { buildGfx }, { makeVrom }, { packageRelease }, cd, cdTracks, { saveFile }] = await Promise.all([
      import('./prom'), import('./gfx'), import('./sound-browser'), import('./package'), import('./cd'), import('./cd-tracks'), import('../core/folder'),
    ]);
    const [patch, plan, m1, intro, progPatch] = await Promise.all([data('p1-patch.bin'), data('gfx-plan.bin'), data('fz-m1.m1'), loadIntro(),
      wantCd ? data('prog-patch.bin') : undefined]);
    const check = async (name: keyof typeof RELEASE, b: Uint8Array) => {
      if ((await sha1(b)) !== RELEASE[name]) throw new Error(`${name.toUpperCase()} came out different from the release: please report this`);
    };

    ctx.progress(0.01, 'Program…');
    const p1 = await buildP1(files, patch);
    ctx.log('Program (P1): identical to the release.');
    let prog: Uint8Array | undefined, cdDir: FileSystemDirectoryHandle | undefined;
    if (wantCd) {
      prog = await buildCdProgram(p1, progPatch!);
      cdTracks.checkCdtab(prog);
      ctx.log('Neo Geo CD program: identical to the release.');
      cdDir = await ctx.folder!.getDirectoryHandle(cd.CD_FOLDER, { create: true });
      // an older build's disc must not be mixed with this one's tracks: the cue sheet comes back last, when everything is written
      for (const old of ['fz.cue', 'fz.bin', 'README.txt']) await cdDir.removeEntry(old).catch(() => {});
      ctx.log(`Saving the Neo Geo CD into ${ctx.folder!.name}/${cd.CD_FOLDER}…`);
    }
    ctx.progress(0.02, 'Graphics…');
    const g = buildGfx(files, plan);
    addIntroTiles(g.c1, g.c2, intro, INTRO);
    for (const k of ['c1', 'c2', 's1'] as const) await check(k, g[k]);
    await check('m1', m1);
    ctx.log('Graphics (C1, C2, S1) and sound driver (M1): identical to the release.');

    let tracksSame = 0;
    const sound = await makeVrom(files, ctx, 0.04, wantCd ? 0.9 : 0.92, cdDir && (async (n, wav) => {
      if ((await sha1(wav)) === cdTracks.SOUND_CD.tracks[n - 2]) tracksSame++;
      await saveFile(cdDir, cdTracks.trackName(n), wav);
    }));

    addIntroSound(sound.vrom, intro, INTRO);

    ctx.progress(0.92, 'Packing…');
    const status = (same: boolean, what: string) => `STATUS: ${recipe.version}, built in your browser by the Neo Play ROM builder from your fantzone romset\n`
      + `  * The game is identical to the ${recipe.version} release${same ? `, ${what} included`
        : `; the ${what} ${what.includes(' and ') ? 'differ' : 'differs'} from it by a last bit in a few places (inaudible)`}.\n`
      + '  * Reports are welcome (hardware, BIOS, what happened, a phone video).\n';
    const out = await packageRelease({ p1, s1: g.s1, m1, v1: sound.vrom, c1: g.c1, c2: g.c2 }, recipe.version, status(sound.identical, 'sound'), formats);
    if (cdDir) {
      ctx.progress(0.96, 'Writing the Neo Geo CD disc…');
      const disc = cd.buildDisc({ prog: prog!, s1: g.s1, m1, v1: sound.vrom, c1: g.c1, c2: g.c2 });
      const discSame = (await sha1(disc.bin)) === cdTracks.SOUND_CD.disc_sha1;
      // everything else on the disc was checked above: only the sound effects (the V-ROM's ADPCM-A part) may make it differ
      const fx = sound.differs.filter((d) => d.endsWith(' fx')).length;
      if (!discSame && !fx) throw new Error('The Neo Geo CD disc came out different from the release: please report this');
      const n = cdTracks.TRACKS.length;
      await saveFile(cdDir, 'fz.bin', disc.bin);
      await saveFile(cdDir, 'README.txt', cd.cdReadme(status(discSame && tracksSame === n, 'sound and music')));
      await saveFile(cdDir, 'fz.cue', disc.cue);
      ctx.log(`Neo Geo CD: ${discSame ? 'disc identical to the release' : `game identical to the release, ${fx === 1 ? 'one sound effect differs' : `${fx} sound effects differ`} by a last bit (as on the cartridge)`}; `
        + `music: ${tracksSame === n ? `all ${n} tracks identical to the release` : `${tracksSame} of ${n} tracks identical to the release, the others differ by a last bit in a few samples (inaudible)`}.`);
      out.push({ name: `${ctx.folder!.name}/${cd.CD_FOLDER}`, saved: true });
    }
    ctx.log(`Done: ${out.map((o) => (o.data ? `${o.name} (${(o.data.length / 1048576).toFixed(1)} MB)` : `${o.name} (saved in your folder)`)).join(', ')}.`);
    return out;
  },
};

export default recipe;
