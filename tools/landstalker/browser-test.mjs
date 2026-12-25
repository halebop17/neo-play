// The whole builder in headless Chrome, on the built site:  npm run build && node tools/landstalker/browser-test.mjs <rom or zip> <download folder> [mame,neosd,darksoft]
// Serves dist/ under the site's base path, drops the ROM on the game's page, builds, saves the downloads and prints the build log.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
const [rom, out, formats = 'mame,neosd,darksoft'] = process.argv.slice(2), base = '/neo-play', dist = resolve(process.env.DIST ?? join(import.meta.dirname, '../../dist'));
mkdirSync(out, { recursive: true });
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = createServer((q, a) => {
  let f = join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(base, ''));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream' }); a.end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const chrome = spawn('nice', ['-n', '19', process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--mute-audio',
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'lsneo-'))}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = new WebSocket(await new Promise((r) => { let t = ''; chrome.stderr.on('data', (d) => { t += d; const m = t.match(/ws:\S+/); if (m) r(m[0]); }); }));
await new Promise((r) => { ws.onopen = r; });
let id = 0; const wait = new Map(), errors = [];
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const page = (m, p) => send(m, p, sessionId), js = async (expression) => { const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
let code = 1;
try {
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: resolve(out), eventsEnabled: true });
  await page('Runtime.enable'); await page('Page.enable'); await page('DOM.enable');
  await page('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await page('Page.navigate', { url: `http://127.0.0.1:${server.address().port}${base}/games/landstalker/` });
  const until = async (e, s) => { for (const t = Date.now(); Date.now() - t < s * 1000;) { const v = await js(e).catch(() => 0); if (v) return v; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`timed out: ${e}\n${await js("document.querySelector('.builder .status').textContent + '\\n' + document.querySelector('.builder .log').textContent")}`); };
  await until("document.readyState==='complete'&&document.querySelector('.builder input[type=file]')&&1", 20);
  const { root } = await page('DOM.getDocument'), { nodeId } = await page('DOM.querySelector', { nodeId: root.nodeId, selector: '.builder .drop input' });
  await js(`for (const b of document.querySelectorAll('.builder .formats input')) { b.checked = ${JSON.stringify(formats.split(','))}.includes(b.value); b.dispatchEvent(new Event('change')); }`);
  await page('DOM.setFileInputFiles', { nodeId, files: [resolve(rom)] });
  await until("!document.querySelector('.builder .build').disabled", 20);
  const t = Date.now(); await js("document.querySelector('.builder .build').click()");
  const n = formats.split(',').length;
  await until("document.querySelector('.builder .outputs').children.length || document.querySelector('.builder .status.err')", 600);
  console.log(await js("document.querySelector('.builder .log').textContent + '\\n' + document.querySelector('.builder .status').textContent"), `${((Date.now() - t) / 1000).toFixed(1)} s`);
  await js("document.querySelectorAll('.builder .outputs a').forEach((a, i) => setTimeout(() => a.click(), i * 1500))");
  for (let i = 0; i < 80 && readdirSync(out).filter((f) => f.endsWith('.zip')).length < n; i++) await new Promise((r) => setTimeout(r, 500));
  console.log(readdirSync(out)); code = errors.length ? 1 : 0;
} catch (e) { console.log(e.message); }
if (errors.length) console.log('page errors:', errors);
ws.close(); chrome.kill(); server.close(); process.exit(code);
