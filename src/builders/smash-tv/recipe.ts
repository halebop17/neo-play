import { zipSync } from 'fflate';
import { sha1 } from '../core/checksum';
import type { Recipe } from '../core/types';
import type { ConverterInput, Loaded, Step } from './convert';
import type { RecordJob } from './sound';

const base = () => new URL(import.meta.env.BASE_URL, location.href).href;
async function get(path: string): Promise<Uint8Array> {
  const r = await fetch(base() + path);
  if (!r.ok) throw new Error(`could not load ${path}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// MAME set "smashtv5" (Smash T.V., rev 5.00). Checksums from MAME 0.289's midyunit.cpp. The PAL chips of the set are not needed.
const rom = (name: string, size: number, crc: string) => ({ name, size, crc });
const PALS = ['a_5346_3044_1.u8', 'a_5346_3044_5.u52', 'a_5346_3044_6.u53', 'a_5346_3044_7.u65'];

/** the converter's worker: the graphics start at once, the rest when the effects are recorded */
function startConverter(input: ConverterInput, onStep: (s: Step) => void) {
  const w = new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' });
  const files = new Promise<Loaded[]>((resolve, reject) => {
    w.onmessage = ({ data }) => {
      if (data.error) reject(new Error(data.error));
      else if (data.step) onStep(data.step);
      else resolve(data.files);
    };
    w.onerror = (e) => reject(new Error(e.message || 'the converter failed'));
  });
  files.catch(() => {});                                  // reported where it is awaited
  w.postMessage({ start: { base: base(), input } });
  return { files, effects: (recordings: Record<string, Uint8Array>) => w.postMessage({ recordings }), close: () => w.terminate() };
}

const STEPS: Record<Step, [number, string]> = {            // when each begins, as a part of the conversion's time
  graphics: [0.03, 'Converting the graphics…'], effects: [0.28, 'Encoding the sound effects…'],
  convert: [0.33, 'Translating the arcade program…'], assemble: [0.97, 'Assembling the program…'],
};

/** records the sound board in MAME: the effects go to onEffects, each tune is made into its CD track and saved */
async function recordSound(files: Map<string, Uint8Array>, show: (f: number) => void,
  onEffects: (r: Record<string, Uint8Array>) => void, onTrack: (i: number, wav: Uint8Array) => Promise<void>) {
  const [{ recordJobs, commandTime }, { createPool, runPool, threads }, { wavFile }, lua] = await Promise.all([
    import('./sound'), import('../core/pool'), import('../core/neocd'), get('mame/stv_sndcap.lua'),
  ]);
  const zip = zipSync({ ...Object.fromEntries(files), ...Object.fromEntries(PALS.map((n) => [n, new Uint8Array(815)])) }, { level: 0 });
  const jobs = recordJobs(), total = jobs.reduce((s, j) => s + j.seconds, 0), text = new TextEncoder();
  const encoder = createPool<object, { wav: Uint8Array }>({
    workers: 2, spawn: () => new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }),
  });
  const pending: Promise<void>[] = [], effects: Record<string, Uint8Array> = {};
  let done = 0;
  const took = async (j: RecordJob, r: { wav?: Uint8Array; pcm?: Int16Array; log: string[]; files?: Record<string, Uint8Array> }) => {
    if (j.name) {
      Object.assign(effects, { [`${j.name}.wav`]: r.wav!, [`${j.name}.log`]: text.encode(r.log.join('\n')), [`${j.name}_ym.txt`]: r.files!['/ym.txt'] });
      if (effects['sfx.wav'] && effects['sus.wav']) onEffects(effects);
    } else {
      const { wav } = await encoder.run({ pcm: r.pcm, t: commandTime(r.log) }, [r.pcm!.buffer]);
      await onTrack(j.track!, wav);
    }
    done += j.seconds;
    show(done / total);
  };
  try {
    await runPool<object, Parameters<typeof took>[1]>({
      jobs: jobs.map((j) => ({ set: 'smashtv5', zip, lua, env: j.env, ...(j.name ? { read: ['/ym.txt'] } : { channel: 0 }) })),
      workers: threads(4),
      spawn: () => {
        const w = new Worker(base() + 'mame/record-worker.js');
        w.postMessage({ init: { js: base() + 'mame/stvrec.js', wasm: base() + 'mame/stvrec.wasm' } });
        return w;
      },
      onResult: (i, r) => {
        const p = took(jobs[i], r);
        p.catch(() => {});                                // reported by the Promise.all below
        pending.push(p);
      },
    });
    await Promise.all(pending);
    await onTrack(jobs.length - 2, wavFile(new Int16Array(2 * 3 * 44100)));                  // the last track: 3 s of silence
  } finally {
    encoder.close();
  }
}

const recipe: Recipe = {
  id: 'smash-tv',
  version: 'beta1',
  input: {
    label: 'smashtv5.zip (rev 5.00)',
    kind: 'MAME romset',
    drop: 'smashtv5.zip',
    hint: 'If your smashtv5.zip is small, drop smashtv.zip too: the graphics and sound files may be in there. Files are matched by checksum, so names and folders do not matter.',
    about: [
      'Smash T.V., Williams 1990, revision 5.00: the "smashtv5" set in MAME. The program files of the other revisions (8.00, 6.00, 4.00 …) will not work; '
        + 'the graphics and sound files are the same in all of them.',
    ],
    accept: '.zip',
    files: [
      // program
      rom('la5.u105', 0x20000, '81f564b9'), rom('la5.u89', 0x20000, 'e5017d25'),
      // graphics
      rom('la1.u111', 0x20000, '72f0ba84'), rom('la1.u112', 0x20000, '436f0283'),
      rom('la1.u113', 0x20000, '4a4b8110'), rom('la1.u95', 0x20000, 'e864a44b'),
      rom('la1.u96', 0x20000, '15555ea7'), rom('la1.u97', 0x20000, 'ccac9d9e'),
      rom('la1.u106', 0x20000, '5c718361'), rom('la1.u107', 0x20000, '0fba1e36'),
      rom('la1.u108', 0x20000, 'cb0a092f'),
      // sound board
      rom('sl2.u4', 0x10000, '29d3f6c8'), rom('sl2.u19', 0x10000, 'ac5a402a'),
      rom('sl2.u20', 0x10000, '875c66d9'),
    ],
  },
  faq: [
    { q: 'Which files do I need?',
      a: 'smashtv5.zip (Smash T.V., rev 5.00) from MAME. In many romset collections it only holds the two program files; then drop smashtv.zip as well. '
        + 'If a file still shows ✗, your set is a different version or damaged.' },
    { q: 'Why revision 5 and not the last one?',
      a: 'The port was made from revision 5, and the builder translates exactly that program. Revision 8 added the Pleasure Domes.' },
    { q: 'Where do I put what I built?',
      a: 'The build saves a SmashTV_NeoGeoCD folder: open smash.cue in MAME (neocdz), copy the folder to your ODE (SD Loader, NeoSD Pro in CD mode, …), '
        + 'or burn smash.cue to a CD-R. The README in the folder has the details.' },
    { q: 'What does the builder do?',
      a: 'It translates the arcade program into Neo Geo code and converts the graphics, on your computer and from your ROMs. At the same time it runs the arcade\'s '
        + 'sound board in MAME and records the music for the CD tracks, the effects and the speech.' },
    { q: 'The build fails or gets stuck',
      a: 'Use Chrome on a computer and close heavy tabs: the build runs several copies of MAME at once and needs about 2 GB of memory. '
        + 'Reload the page and try again. If it still fails, post the message from the build log in the comments below.' },
    { q: 'Are my files sent anywhere?',
      a: 'No. Everything happens on your computer. The page only downloads its own build tools from this site.' },
  ],
  formats: [
    { id: 'neocd', name: 'Neo Geo CD', makes: 'smash.cue + smash.bin + 13 CD-audio tracks (about 770 MB, saved into a folder you choose)',
      toPlay: 'MAME with neocdz.zip, a Neo Geo CD, or an ODE', ready: true, ticked: true, folder: true },
  ],
  uses: [
    { name: 'MAME 0.289', license: 'GPL-2.0-or-later', what: 'runs the arcade\'s sound board to record the music and sound effects', source: 'mame/SOURCE.txt' },
    { name: 'MAME\'s TMS34010 disassembler', license: 'BSD-3-Clause', what: 'reads the arcade program', source: 'smash-tv/SOURCE.txt' },
    { name: 'GNU binutils 2.44', license: 'GPL-3.0-or-later', what: 'assembles the translated program', source: 'smash-tv/SOURCE.txt' },
    { name: 'Pyodide (Python) and NumPy', license: 'MPL-2.0, PSF-2.0, BSD-3-Clause', what: 'run the port\'s own conversion tools', source: 'pyodide/SOURCE.txt' },
    { name: 'ngdevkit adpcmtool', license: 'LGPL-3.0-or-later', what: 'ADPCM-A encoder, ported to JavaScript', source: 'https://github.com/dciabrin/ngdevkit' },
    { name: 'fflate', license: 'MIT', what: 'zip files', source: 'https://github.com/101arrowz/fflate' },
  ],
  ready: true,
  async build(files, ctx, formats) {
    if (!formats.includes('neocd')) throw new Error('Tick Neo Geo CD.');
    if (!ctx.folder) throw new Error('Neo Geo CD: choose a folder to save it in (Chrome on a computer).');
    ctx.progress(0, 'Loading the build tools…');
    const [cd, { trackName }, { saveFile }, converter, planBytes, c1, c2, adpcma] = await Promise.all([
      import('./cd'), import('./sound'), import('../core/folder'), get('data/smash-tv/converter.zip'), get('data/smash-tv/smash.json'),
      get('data/intro/c1.bin'), get('data/intro/c2.bin'), get('data/intro/adpcma.bin'),
    ]);
    const plan = JSON.parse(new TextDecoder().decode(planBytes)), release: Record<string, string> = plan.release;
    const cdDir = await ctx.folder.getDirectoryHandle(cd.CD_FOLDER, { create: true });
    // an older build's disc must not be mixed with this one's tracks: the cue sheet comes back last, when everything is written
    for (const old of ['smash.cue', 'smash.bin', 'README.txt']) await cdDir.removeEntry(old).catch(() => {});
    ctx.log(`Saving the Neo Geo CD into ${ctx.folder.name}/${cd.CD_FOLDER}…`);
    ctx.log('Translating the program and recording the arcade\'s sound in MAME, both at the same time…');

    const part = { convert: 0, sound: 0 };
    let doing = 'Starting the converter…';
    const show = () => ctx.progress(0.02 + 0.94 * (0.4 * part.convert + 0.6 * part.sound),
      part.convert < 1 ? doing : 'Recording the music in MAME…');
    const roms = Object.fromEntries([...files].map(([n, d]) => [n.split('.').pop()!, d]));
    const conv = startConverter({ converter, plan, roms, intro: { c1, c2, adpcma } }, (s) => { [part.convert, doing] = STEPS[s]; show(); });
    try {
      const made = conv.files.then(async (disc) => {
        for (const f of disc) {
          if (!/\.(PCM|Z80)$/.test(f.name) && (await sha1(f.data)) !== release[f.name]) throw new Error(`${f.name} came out different from the ${recipe.version} release: please report this`);
        }
        ctx.log('Program, graphics and intro: identical to the release.');
        part.convert = 1;
        show();
        return disc;
      });
      const [disc] = await Promise.all([made,
        recordSound(files, (f) => { part.sound = f; show(); }, conv.effects, (i, wav) => saveFile(cdDir, trackName(i), wav))]);
      ctx.log('Music, effects and speech: recorded from your ROMs.');
      ctx.progress(0.97, 'Writing the Neo Geo CD disc…');
      await saveFile(cdDir, 'smash.bin', cd.buildDisc(disc));
      await saveFile(cdDir, 'README.txt', cd.readme(recipe.version));
      await saveFile(cdDir, 'smash.cue', cd.cue());
    } finally {
      conv.close();
    }
    ctx.log(`Done: the ${cd.CD_FOLDER} folder is in the folder you chose.`);
    return [{ name: `${ctx.folder.name}/${cd.CD_FOLDER}`, saved: true }];
  },
};

export default recipe;
