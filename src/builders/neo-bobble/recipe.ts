import type { Recipe } from '../core/types';

const recipe: Recipe = {
  id: 'neo-bobble',
  version: 'beta 3',
  input: {
    label: 'X68000 disk image: Bubble Bobble (1989)(Dempa).dim',
    hint: 'The Sharp X68000 floppy image (1,261,824 bytes). It can also be inside a zip.',
    accept: '.dim,.zip',
    files: [
      { name: 'disk.dim', size: 1261824, sha1: '4d53ebbf875d4d076e6554353bc5d2197ddb59e1' },
    ],
  },
  produces: ['Neo Geo CD disc: x68.cue + x68.bin + CD audio tracks (music_02..27.wav)'],
  ready: false,
  async build() {
    throw new Error('The Neo Bobble build step is not online yet.');
  },
};

export default recipe;
