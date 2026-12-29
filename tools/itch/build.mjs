// The Smash TV builder as an upload for itch.io ("This file will be played in the browser"): one zip with index.html and only the files
// this builder needs, all addressed relative to the page.   node tools/itch/build.mjs <out folder>  ->  <out>/site, <out>/SmashTV-Builder-itch.zip
import { build } from 'astro';
import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { zipSync } from 'fflate';

const out = resolve(process.argv[2]), site = join(out, 'site'), repo = resolve(import.meta.dirname, '../..');
rmSync(site, { recursive: true, force: true });
const onlySmashTV = {
  name: 'only-smash-tv', enforce: 'pre',
  transform: (code, id) => (id.endsWith('/src/builders/index.ts') ? code.split('\n').filter((l) => !l.includes("import('./") || l.includes('smash-tv')).join('\n') : undefined),
};
await build({
  configFile: false, root: import.meta.dirname, outDir: site, base: '/ITCH', trailingSlash: 'always', logLevel: 'warn',
  publicDir: join(import.meta.dirname, 'none'), vite: { plugins: [onlySmashTV] },
});

const copy = (from) => { mkdirSync(join(site, from, '..'), { recursive: true }); cpSync(join(repo, 'public', from), join(site, from), { recursive: true }); };
for (const d of ['smash-tv', 'pyodide', 'data/smash-tv', 'data/intro']) copy(d);
for (const f of ['stvrec.js', 'stvrec.wasm', 'stv_sndcap.lua', 'record-worker.js', 'SOURCE.txt']) copy(`mame/${f}`);

const files = () => readdirSync(site, { recursive: true }).filter((f) => !basename(f).startsWith('.') && statSync(join(site, f)).isFile());
const edit = (f, change) => writeFileSync(join(site, f), change(readFileSync(join(site, f), 'utf8')));
// itch serves the page from a subfolder: a script's address is relative to the script that names it, all others to the page
for (const f of files()) if (/\.(js|css)$/.test(f) && f.startsWith('_astro/')) edit(f, (t) => t.replaceAll('"_astro/', '"').replaceAll('/ITCH/_astro/', './').replaceAll('/ITCH/', './'));
edit('index.html', (t) => t.replaceAll('/ITCH/', './'));
// .js instead of .mjs, so that every server sends it as a script
for (const n of ['pyodide', 'pyodide.asm']) renameSync(join(site, `pyodide/${n}.mjs`), join(site, `pyodide/${n}.js`));
for (const f of files()) if (/\.js$/.test(f) && /^(_astro|pyodide)\//.test(f)) edit(f, (t) => t.replaceAll('pyodide.asm.mjs', 'pyodide.asm.js').replaceAll('pyodide/pyodide.mjs', 'pyodide/pyodide.js').replace('//# sourceMappingURL=pyodide.mjs.map', ''));
edit('pyodide/SOURCE.txt', (t) => `${t}In this package pyodide.mjs and pyodide.asm.mjs are named .js.\n`);

for (const f of files()) if (/\.(js|css|html)$/.test(f) && /ITCH|pyodide(\.asm)?\.mjs/.test(readFileSync(join(site, f), 'utf8'))) throw new Error(`${f}: an address was not changed`);
const zip = zipSync(Object.fromEntries(files().map((f) => [f, new Uint8Array(readFileSync(join(site, f)))])), { level: 9 });
writeFileSync(join(out, 'SmashTV-Builder-itch.zip'), zip);
console.log(`${files().length} files, ${(zip.length / 1e6).toFixed(1)} MB`);
