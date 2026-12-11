import type { Recipe } from '../core/types';

// MAME set "fantzone" (Fantasy Zone, Rev A). Checksums from the set the port was made from.
const rom = (name: string, crc: string) => ({ name, crc, size: 0x8000 });

const recipe: Recipe = {
  id: 'fantasy-zone',
  version: '1.0',
  input: {
    label: 'MAME romset fantzone.zip (Fantasy Zone, Rev A)',
    hint: 'Drop the zip as it is. Files are matched by checksum, so names and folders do not matter.',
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
    'FantasyZone_Darksoft: games/fantzone folder',
    'FantasyZone_NeoGeoCD: CUE/BIN + CD audio',
  ],
  ready: false,
  async build() {
    throw new Error('The Fantasy Zone build step is not online yet.');
  },
};

export default recipe;
