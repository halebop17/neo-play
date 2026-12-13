import type { Recipe } from '../core/types';

const recipe: Recipe = {
  id: 'neo-bobble',
  version: 'beta 3',
  input: {
    label: 'X68000 disk image: Bubble Bobble (1989)(Dempa).dim',
    hint: 'The Sharp X68000 floppy image (1,261,824 bytes). It can also be inside a zip.',
    about: [
      'Bubble Bobble for the Sharp X68000, published by Dempa in 1989 (Japan; the game text is in English).',
      'The disk image as a .dim file. Other versions of Bubble Bobble (arcade, other computers) will not work.',
    ],
    accept: '.dim,.zip',
    files: [
      { name: 'disk.dim', size: 1261824, sha1: '4d53ebbf875d4d076e6554353bc5d2197ddb59e1' },
    ],
  },
  produces: ['Neo Geo CD disc: x68.cue + x68.bin + CD audio tracks (music_02..27.wav)'],
  toPlay: [
    'MAME: neocdz.zip (the Neo Geo CDZ BIOS romset) in your roms folder.',
    'Other emulators and ODEs: a Neo Geo CD BIOS, as they ask for it.',
  ],
  ready: false,
  async build() {
    throw new Error('The Neo Bobble build step is not online yet.');
  },
};

export default recipe;
