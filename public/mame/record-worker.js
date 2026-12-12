// MAME (WebAssembly, batch build: tools/mame-wasm) in a worker: runs a machine with a Lua script and returns MAME's -wavwrite recording.
// A classic worker, because the emscripten loader is a plain script (importScripts). The .wasm is compiled once per worker.
//   in:  {init: {js, wasm}}  then  {id, set, zip, lua, env}   (zip: the romset as bytes; env: variables the Lua script reads)
//   out: {id, wav} or {id, error}
let compiled;

function init({ js, wasm }) {
  importScripts(js);
  compiled = WebAssembly.compileStreaming(fetch(wasm)).catch(() =>
    fetch(wasm).then((r) => {
      if (!r.ok) throw new Error(`could not load ${wasm}: ${r.status}`);
      return r.arrayBuffer();
    }).then((b) => WebAssembly.compile(b)));
}

async function record({ set, zip, lua, env }) {
  const module = await compiled;
  const log = [];
  // emscripten waits for done() forever: a failed instantiation (out of memory, often on phones) must fail the job instead
  let failed;
  const failure = new Promise((_, reject) => { failed = reject; });
  const M = await Promise.race([failure, MameModule({
    print: (t) => log.push(t),
    printErr: (t) => log.push(t),
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(module, imports).then((inst) => done(inst, module),
        (e) => failed(new Error(`could not start MAME (${e?.message ?? e}); the browser may be out of memory`)));
      return {};
    },
    preRun: [(m) => {
      for (const [k, v] of Object.entries(env)) m.ENV[k] = String(v);
      m.FS.mkdir('/roms');
      m.FS.writeFile(`/roms/${set}.zip`, zip);
      m.FS.writeFile('/rec.lua', lua);
    }],
  })]);
  try {
    M.callMain([set, '-noreadconfig', '-rompath', '/roms', '-video', 'none', '-sound', 'none', '-nothrottle', '-skip_gameinfo',
      '-keyboardprovider', 'none', '-mouseprovider', 'none', '-joystickprovider', 'none', '-lightgunprovider', 'none',
      '-samplerate', '48000', '-wavwrite', '/rec.wav', '-autoboot_script', '/rec.lua']);
  } catch (e) {
    if (e?.name !== 'ExitStatus') throw e;
  }
  try {
    return M.FS.readFile('/rec.wav');
  } catch {
    throw new Error(`MAME made no recording: ${log.slice(-5).join(' / ')}`);
  }
}

onmessage = async ({ data }) => {
  if (data.init) { init(data.init); return; }
  try {
    const wav = await record(data);
    postMessage({ id: data.id, wav }, [wav.buffer]);
  } catch (e) {
    postMessage({ id: data.id, error: String(e?.message ?? e) });
  }
};
