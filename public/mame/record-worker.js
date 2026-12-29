// MAME (WebAssembly, batch build: tools/mame-wasm) in a worker: runs a machine with a Lua script and returns MAME's -wavwrite recording.
// A classic worker, because the emscripten loader is a plain script (importScripts). The .wasm is compiled once per worker.
//   in:  {init: {js, wasm}}  then  {id, set, zip, lua, env, files?, args?, channel?, read?}
//        zip: the romset as bytes (as /roms/<set>.zip); env: variables the Lua script reads; files: more files {path: bytes} (e.g. a disk
//        image); args: more MAME arguments (e.g. ['-flop1', '/disk.dim']); channel: return only this channel of the recording;
//        read: files the script writes, to be returned too
//   out: {id, wav, log} or, with channel, {id, pcm (Int16Array, 48 kHz), log (the script's printed lines)}, each with files
//        {path: bytes} if read was given; or {id, error}
let compiled;

function init({ js, wasm }) {
  importScripts(js);
  compiled = WebAssembly.compileStreaming(fetch(wasm)).catch(() =>
    fetch(wasm).then((r) => {
      if (!r.ok) throw new Error(`could not load ${wasm}: ${r.status}`);
      return r.arrayBuffer();
    }).then((b) => WebAssembly.compile(b)));
}

async function record({ set, zip, lua, env, files, args, channel, read }) {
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
      for (const [path, data] of Object.entries(files ?? {})) m.FS.writeFile(path, data);
    }],
  })]);
  try {
    M.callMain([set, '-noreadconfig', '-rompath', '/roms', '-video', 'none', '-sound', 'none', '-nothrottle', '-skip_gameinfo',
      '-keyboardprovider', 'none', '-mouseprovider', 'none', '-joystickprovider', 'none', '-lightgunprovider', 'none',
      '-samplerate', '48000', '-wavwrite', '/rec.wav', '-autoboot_script', '/rec.lua', ...(args ?? [])]);
  } catch (e) {
    if (e?.name !== 'ExitStatus') throw e;
  }
  let wav;
  try {
    wav = M.FS.readFile('/rec.wav');
  } catch {
    throw new Error(`MAME made no recording: ${log.slice(-5).join(' / ')}`);
  }
  const extra = read && { files: Object.fromEntries(read.map((p) => [p, M.FS.readFile(p)])) };
  if (channel === undefined) return { wav, log, ...extra };
  M.FS.unlink('/rec.wav');
  return { pcm: oneChannel(wav, channel), log, ...extra };
}

// one channel of a 16-bit PCM WAV
function oneChannel(wav, ch) {
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let p = 12, channels = 0;
  while (p + 8 <= wav.length) {
    const id = String.fromCharCode(wav[p], wav[p + 1], wav[p + 2], wav[p + 3]), n = dv.getUint32(p + 4, true);
    if (id === 'fmt ') channels = dv.getUint16(p + 10, true);
    if (id === 'data') {
      const frames = Math.floor(Math.min(n, wav.length - p - 8) / (2 * channels));
      const out = new Int16Array(frames);
      for (let i = 0; i < frames; i++) out[i] = dv.getInt16(p + 8 + 2 * (i * channels + ch), true);
      return out;
    }
    p += 8 + n + (n & 1);
  }
  throw new Error('the recording is not a WAV file');
}

onmessage = async ({ data }) => {
  if (data.init) { init(data.init); return; }
  try {
    const r = await record(data);
    postMessage({ id: data.id, ...r }, [(r.wav ?? r.pcm).buffer]);
  } catch (e) {
    postMessage({ id: data.id, error: String(e?.message ?? e) });
  }
};
