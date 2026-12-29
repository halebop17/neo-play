// The itch.io upload in headless Chrome, shown as itch shows it: in an iframe of another site, from a subfolder.
//   node tools/itch/build.mjs <dir> && node tools/itch/browser-test.mjs <dir>/site <smashtv5.zip> <out folder>
// Drops the ROMs, builds, clicks the download and leaves the zip in <out folder>. CORES: how many the page sees (default 4). TOP=1: the
// builder in a tab of its own. QUICK=1: only up to "Ready to build".
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { spawn } from 'node:child_process';
const [site, rom, out] = process.argv.slice(2).map((p) => resolve(p)), folder = '/html/1234567/';
mkdirSync(out, { recursive: true });
const TYPE = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
const missing = [];
const server = createServer((q, a) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(site, path.replace(folder, '/'));
  if (path === '/page') {
    a.writeHead(200, { 'content-type': 'text/html' });
    a.end(`<iframe src="http://127.0.0.1:${server.address().port}${folder}index.html" allow="autoplay; fullscreen *; gamepad *" style="width:1000px;height:900px"></iframe>`);
  } else if (!path.startsWith(folder) || !existsSync(f) || !statSync(f).isFile()) {
    if (!path.endsWith('favicon.ico')) missing.push(path);
    a.writeHead(404); a.end();
  } else { a.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream' }); a.end(readFileSync(f)); }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const profile = mkdtempSync(join(out, 'chrome-'));
const chrome = spawn('nice', ['-n', '19', process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--mute-audio',
  '--site-per-process', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = new WebSocket(await new Promise((r) => { let t = ''; chrome.stderr.on('data', (d) => { t += d; const m = t.match(/ws:\S+/); if (m) r(m[0]); }); }));
await new Promise((r) => { ws.onopen = r; });
let id = 0, frame, download; const wait = new Map(), errors = [];
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'iframe') frame = m.params.sessionId;
  else if (m.method === 'Browser.downloadProgress') download = m.params;
};
const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId: tab } = await send('Target.attachToTarget', { targetId, flatten: true });
const page = (m, p) => send(m, p, process.env.TOP ? tab : frame);
const js = async (expression, userGesture) => { const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
const text = "document.querySelector('.builder .log').textContent + '\\n' + document.querySelector('.builder .status').textContent";
const until = async (e, s) => { for (const t = Date.now(); Date.now() - t < s * 1000;) { const v = await js(e).catch(() => 0); if (v) return v; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`timed out: ${e}\n${await js(text).catch(() => '')}`); };
let code = 1;
try {
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: out, eventsEnabled: true });
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, tab);
  const { port } = server.address();
  await send('Page.navigate', { url: process.env.TOP ? `http://127.0.0.1:${port}${folder}index.html` : `http://localhost:${port}/page` }, tab);
  for (let i = 0; i < 80 && !process.env.TOP && !frame; i++) await new Promise((r) => setTimeout(r, 250));
  await page('Runtime.enable'); await page('DOM.enable');
  await page('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: +(process.env.CORES ?? 4) }).catch((e) => console.log('cores:', e.message));
  await until("document.readyState==='complete'&&document.querySelector('.builder input[type=file]')&&1", 20);
  console.log('in a frame:', await js('window !== top'), ' cores:', await js('navigator.hardwareConcurrency'), ' box usable:', await js("!document.querySelector('.formats input').disabled"));
  const { root } = await page('DOM.getDocument'), { nodeId } = await page('DOM.querySelector', { nodeId: root.nodeId, selector: '.builder .drop input' });
  await page('DOM.setFileInputFiles', { nodeId, files: [rom] });
  await until("!document.querySelector('.builder .build').disabled", 20);
  console.log(await js(text));
  if (!process.env.QUICK) {
    const t = Date.now(); await js("document.querySelector('.builder .build').click()", true);
    await until("document.querySelector('.builder .outputs a') || document.querySelector('.builder .status.err')", 900);
    console.log(await js(text), `${((Date.now() - t) / 1000).toFixed(1)} s`);
    await js("document.querySelector('.builder .outputs a').click()", true);
    for (let i = 0; i < 480 && download?.state !== 'completed'; i++) await new Promise((r) => setTimeout(r, 250));
    console.log('download:', download?.state, download?.receivedBytes);
    if (download?.state !== 'completed') throw new Error('the download did not finish');
  }
  code = errors.length || missing.length ? 1 : 0;
} catch (e) { console.log(e.message); }
if (errors.length) console.log('page errors:', errors);
if (missing.length) console.log('not found:', missing);
ws.close(); chrome.kill(); await new Promise((r) => chrome.once('exit', r)); server.close(); rmSync(profile, { recursive: true, force: true }); process.exit(code);
