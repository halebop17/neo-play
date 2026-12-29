# Smash TV builder tools

The web builder (`src/builders/smash-tv`) makes the Neo Geo CD disc of the smash-tv repo (branch `recomp`) from the player's `smashtv5.zip`.
The port *translates* the arcade program, so neither the program nor a patch for it can be hosted. Instead the port's own Python build runs in the
browser (Pyodide), with the GNU assembler and MAME's disassembler as WebAssembly. The result is the release's, byte for byte; the sound is recorded
from the player's ROMs.

| File | Makes / does |
|---|---|
| `export.py <smash-tv repo> public/data/smash-tv` | `converter.zip` (the port's tools and 68000 sources, tables, `driver.py`), `smash.json` (checksums of the release, settings memory). Run it with the smash-tv venv's Python (`recomp/build/venv/bin/python -I`, numpy) after `neocd_build.py`: the disc in `recomp/build/neocd` is the release |
| `driver.py` | runs the port's build in Pyodide; its `subprocess` calls go to the WebAssembly tools |
| `packs.py` | the results of the slow search for few palettes, as numbers without colours or pixels (hours in a browser otherwise) |
| `convert-test.ts` | Node: every file of the disc, compared with the release |
| `sound-test.ts` | Node: the CD tracks from the release's recordings, compared with the release's (ffmpeg) |
| `browser-test.mjs` | headless Chrome: the whole builder on the built site, the disc copied out |
| `wasm/build.sh` | builds `public/smash-tv` (binutils 2.44, `dis`); `wasm/sync.py` makes emscripten's loaders synchronous |

The recorder `public/mame/stvrec` is built with `tools/mame-wasm/build.sh stvrec src/mame/williams/midyunit.cpp`. `public/pyodide` is the npm package
`pyodide` 314.0.8 (`pyodide.mjs`, `pyodide.asm.*`, `python_stdlib.zip`, `pyodide-lock.json`) and the numpy wheel its lock file names.

After every new release of the port: `neocd_build.py`, `export.py`, `convert-test.ts`, then the browser test.
The upload for itch.io is the same builder on a page of its own: `node tools/itch/build.mjs <dir>`, then `tools/itch/browser-test.mjs`.
Leak check: unpack `converter.zip` first and scan the folder. Three hits are plain English ("of the Smash TV", "tion takes place"), also in Python itself.
