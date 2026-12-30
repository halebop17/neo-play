#!/usr/bin/env python3
"""Export what the Shadow Dancer builder hosts, from a neo-shadow-dancer release build (recomp/tools/build_disc.sh), and check it.

Hosted (our own code and numbers only; the game's data comes from the player's shdancer.zip in the browser):
  prog-patch.bin  the bytes of SDPROG.PRG that differ from the arcade program (twice in it): the glue, the vectors, the address patches.
                  Records: u32 offset, u16 length, bytes; ends with offset 0xFFFFFFFF
  conv.prg        SDCNV.PRG (the video converter), intro.prg SDINTRO.PRG (intro player + script), pal.tab SDPAL.PRG (colour table, from
                  measurements of the Neo's levels), z80.bin SDZ80.Z80 (the port's driver + its table of sample addresses and levels)
  plan.bin        per background tile: 4 arcade tile numbers and the Neo pen of each of their pens (gfx_convert.py SDPLAN.BIN)
  tables.bin      the background tables of SDTAB.PRG, then P4T.PRG: hashes, tile numbers, palette entry numbers
  sdn.json        numbers: disc layout, the graphics plan, the sound plan, the checksums for the tests
Not hosted: SDFIX.FIX, SDSPR0-3.SPR, P3S / P4S.SPR, the sprite tables (graphics.ts makes them from the ROM), SDPCM.PCM and the CD tracks
(sound.ts, from MAME recordings of the player's ROM), SDINTRO.PCM (the shared intro sample).

The sound plan, as in tools/neo-ghouls/export.py: recordings made here with the same MAME (WebAssembly, under Node: arcrun.mjs) give the same
samples as the browser's; the release's own sounds (its cuts, levels and the album tracks' lengths, loudness and fades) say where to cut and how
loud. Writes <recordings dir>/reference/ (outside this repo: it is recorded game sound) for sound-test.ts.

usage: export.py <neo-shadow-dancer dir> <s18rec.js> <out dir> <recordings dir>        (its recomp/build/venv/bin/python)
"""
import hashlib, io, json, os, struct, subprocess, sys, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.signal import resample_poly

repo, MAMEJS, out, recdir = sys.argv[1:5]
HERE = os.path.dirname(os.path.abspath(__file__))
NEOPLAY = os.path.normpath(os.path.join(HERE, "..", ".."))
B = os.path.join(repo, "recomp", "build")
sys.path.insert(0, os.path.normpath(os.path.join(repo, "..", "ngdevkit", "tools")))
import adpcmtool
REF = os.path.join(recdir, "reference")
for d in (out, recdir, REF): os.makedirs(d, exist_ok=True)
sha = lambda b: hashlib.sha1(b).hexdigest()
rd = lambda *n: open(os.path.join(*n), "rb").read()
def write(name, b): open(os.path.join(out, name), "wb").write(b)
ROM = os.path.normpath(os.path.join(repo, "..", "arcade-rom-tools", "roms", "shdancer"))

# ---------------------------------------------------------------- the release disc's files, read back from the raw data track
raw = rd(B, "neocd_full", "sd.bin")
iso = b"".join(raw[n * 2352 + 16:n * 2352 + 16 + 2048] for n in range(len(raw) // 2352))
root, files, order, p = iso[20 * 2048:21 * 2048], {}, [], 0
while p < 2048 and root[p]:
    lba, size = struct.unpack_from("<I", root, p + 2)[0], struct.unpack_from("<I", root, p + 10)[0]
    name = root[p + 33:p + 33 + root[p + 32]]
    if len(name) > 1:
        nm = name.decode().split(";")[0]; files[nm] = iso[lba * 2048:lba * 2048 + size]; order.append((lba, nm))
    p += root[p]
order = [nm for _, nm in sorted(order)]
ipl = [l.split(",") for l in files["IPL.TXT"].rstrip(b"\x1a").decode().split("\r\n") if l]
print("disc files (in order on the disc):", order)

# ---------------------------------------------------------------- the program: what the port changes
a, b = rd(ROM, "epr-12774b.a6"), rd(ROM, "epr-12773b.a5")
prog = bytearray(2 * len(a)); prog[0::2], prog[1::2] = a, b
prog = bytes(prog) * 2
fin = files["SDPROG.PRG"]
assert len(fin) == len(prog)
runs, i = [], 0
while i < len(prog):
    if fin[i] == prog[i]: i += 1; continue
    j = i
    while j < len(prog) and fin[j] != prog[j]: j += 1
    runs.append((i, fin[i:j])); i = j
write("prog-patch.bin", b"".join(struct.pack(">IH", o, len(d)) + d for o, d in runs) + b"\xff\xff\xff\xff")
print(f"program patch: {len(runs)} runs, {sum(len(d) for _, d in runs)} bytes of {len(prog)}")

# ---------------------------------------------------------------- our own files and the graphics plan
for src, dst in (("SDCNV.PRG", "conv.prg"), ("SDINTRO.PRG", "intro.prg"), ("SDPAL.PRG", "pal.tab"), ("SDZ80.Z80", "z80.bin")):
    write(dst, files[src])
G = os.path.join(B, "gfx8")
meta, plan = json.loads(rd(G, "gfx_meta.json")), json.loads(rd(G, "SDPLAN.json"))
write("plan.bin", rd(G, "SDPLAN.BIN"))
write("tables.bin", files["SDTAB.PRG"][meta["common_table"] - meta["sprite_table"]:] + files["P4T.PRG"])
INTRO_TILE = json.loads(rd(B, "intro", "intro.json"))["tile_base"]

# ---------------------------------------------------------------- sound: recordings with the browser's MAME
LUA = os.path.join(NEOPLAY, "public", "mame", "sdn_sndcap.lua")
cmds = json.loads(rd(repo, "recomp", "docs", "sound_commands.json"))["commands"]
def record(jobs):
    """jobs: [(name, command, seconds)]: runs the missing ones, 4 at a time -> {name: (samples, the command's time)}"""
    def one(j):
        path = os.path.join(recdir, f"{j[0]}.wav")
        if not os.path.exists(path):
            env = dict(os.environ, SND_CMD=j[1], SND_SECONDS=str(j[2]))
            log = subprocess.check_output(["nice", "-n", "19", "node", os.path.join(HERE, "arcrun.mjs"), MAMEJS, ROM, LUA, path], env=env).decode()
            open(path[:-4] + ".txt", "w").write(log)
    with ThreadPoolExecutor(4) as ex: list(ex.map(one, jobs))
    res = {}
    for name, *_ in jobs:
        w = wave.open(os.path.join(recdir, f"{name}.wav")); assert (w.getnchannels(), w.getframerate()) == (1, 48000)
        t = [float(l.split()[1]) for l in open(os.path.join(recdir, f"{name}.txt")) if l.startswith("CUE")]; assert len(t) == 1, name
        res[name] = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float64), t[0]
    return res

# ---- effects: the release's table (driver 0x300: 8 bytes per command 0x80-0xFF), its cuts (sfx_pack.py cut_cmdXX.npy), levels
z80, RATE_A, GAIN = files["SDZ80.Z80"], 18518, 5.0
USED = {k for k, v in cmds.items() if v["use"] == "effect" and v.get("seen_in_use")}
index = json.loads(rd(B, "sfx", "index.json"))
effects = sorted(k for k, v in index.items() if "samples" in v)
assert not any("alias_of" in v for v in index.values())
entry = lambda k: z80[0x300 + 8 * (int(k, 16) - 0x80):][:8]
FX_S = 10.5
rec = record([(f"fx{k}", k, FX_S) for k in effects])
A48 = 7 * 48000                                           # the part of a recording that is resampled starts 7 s in (the command is at 7.5 s)
r18 = lambda x, n48: resample_poly(x[A48:A48 + n48], 9259, 24000)
def smooth(v, w): return np.sqrt(np.convolve(v * v, np.ones(w) / w, "same"))
plan_fx, pcm, corrs, lvls = [], bytearray(), [], []
for k in effects:
    x, t0 = rec[f"fx{k}"]
    cut, ext = np.load(os.path.join(B, "sfx_out", f"cut_cmd{k}.npy")).astype(np.float64), np.load(os.path.join(B, "sfx", f"cmd{k}.npy")).astype(np.float64)
    L = len(cut)
    mid = slice(L // 4, L // 4 + min(400, L // 2))         # where the cut is in the extracted effect (identical samples away from its fades)
    best = None
    for first in (o for o in range(0, len(ext) - L + 1) if np.array_equal(ext[o + mid.start:o + mid.stop], cut[mid])):
        fout = min(L, int((0.03 if k in USED else 0.08) * RATE_A)); fin_ = int(0.01 * RATE_A) if first else 0
        def fades(s, fout=fout, fin_=fin_):
            s = s.copy(); s[-fout:] *= np.linspace(1, 0, fout)
            if fin_: s[:fin_] *= np.linspace(0, 1, fin_)
            return s
        d = np.abs(fades(ext[first:first + L]) - cut).max()
        if best is None or d < best[0]: best = (d, first, fout, fin_, fades)
    d, first, fout, fin_, fades = best
    xf = min(L, int(0.02 * RATE_A)) if first + L == len(ext) else 0         # sfx_extract.py's own fade at the end of the effect
    assert d < 1e-6, f"effect {k}: the release's fades are not what sfx_pack.py does ({d})"
    # as sfx_extract.py: the sound starts 5 ms before the 10 ms RMS envelope first passes 0.0015; the release's cut began `first` samples after that
    y = r18(x, len(x) - A48) / 32768
    c18, win = int((t0 - A48 / 48000) * RATE_A), int(0.01 * RATE_A)
    onset = c18 + int(np.nonzero(smooth(y, win)[c18:] > 0.0015)[0][0])
    o = max(0, onset - int(0.005 * RATE_A)) + first
    n48 = min(len(x) - A48, int(np.ceil((o + L) * 24000 / 9259)) + 4800)
    s = (r18(x, n48) / 32768)[o:o + L]; assert len(s) == L, k
    if xf: s[-xf:] *= np.linspace(1, 0, xf)
    s = fades(s)
    ea, eb = smooth(s, win)[::win // 2], smooth(cut, win)[::win // 2]
    corrs.append((float(np.corrcoef(ea, eb)[0, 1]), k)); lvls.append((float(np.abs(s).max() / np.abs(cut).max()), k))
    want = min(0.95, GAIN * float(np.abs(cut).max())); stored = min(0.95, want * 14)
    sig = np.concatenate([s / max(1e-6, np.abs(s).max()) * stored, np.zeros((-L) % 512)])
    ad = adpcmtool.ym2610_adpcma().encode_s16([int(v * 32767) for v in sig])
    data = bytes((ad[i] << 4 | ad[i + 1]) for i in range(0, len(ad) - 1, 2))
    e, st = entry(k), len(pcm) // 256
    assert e[0] == 1 and (st, st + len(data) // 256 - 1) == (e[1] | e[2] << 8, e[3] | e[4] << 8), f"effect {k}: not where the driver's table says"
    pcm += data
    plan_fx.append({"cmd": k, "n48": n48, "at": o, "len": L, "fin": fin_, "fout": fout, "xf": xf, "peak": stored, "seconds": round((A48 + n48) / 48000 - t0 + 0.05, 3)})
assert len(pcm) == len(files["SDPCM.PCM"])
print(f"effects: {len(effects)}, {len(pcm)} bytes = the release's layout; envelopes against the release's: worst {sorted(corrs)[:4]}; peaks x{min(lvls)} .. x{max(lvls)}")
open(os.path.join(REF, "SDPCM.PCM"), "wb").write(pcm)

# ---- music: one recording per CD track, cut to the album track's length, at its loudness, with its fade
bytrack = {v["track"]: (k, v["loop"]) for k, v in cmds.items() if v.get("use") == "music"}
album = lambda t: wave.open(os.path.join(B, "music", f"track{t:02d}.wav"))
lens = {t: album(t).getnframes() for t in bytrack}
rec = record([(f"mu{t:02d}", bytrack[t][0], round(lens[t] / 44100 + 1.5, 2)) for t in sorted(bytrack)])
WIN = 11025                                               # 0.25 s at 44.1 kHz: the fade is kept as one gain value per window
rms = lambda v: float(np.sqrt((v * v).mean())) if len(v) else 0.0
def track_pcm(m, x):
    """the CD track (stereo int16, 44.1 kHz) from its recording (mono, 48 kHz): as sound.ts makes it"""
    z = resample_poly(x[m["at"]:m["at"] + m["n48"]], 147, 160)[:m["len"]] * m["gain"]
    if m["fade"]:
        f = np.array(m["fade"] + [0.0])
        z[m["fade_at"]:] *= np.interp((np.arange(m["fade_at"], m["len"]) - m["fade_at"]) / WIN, np.arange(len(f)), f)
    return np.repeat(np.clip(np.round(z), -32768, 32767).astype("<i2")[:, None], 2, axis=1)
def wavbytes(st):
    f = io.BytesIO(); w = wave.open(f, "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes(st.tobytes()); w.close()
    return f.getvalue()
plan_mu, ref_tracks = [], {}
for t in sorted(bytrack):
    cmd, loops = bytrack[t]
    (x, t0), w = rec[f"mu{t:02d}"], album(t)
    al = np.frombuffer(w.readframes(w.getnframes()), "<i2").reshape(-1, 2).astype(np.float64).mean(1); n = len(al)
    # both start where their 5 ms RMS first passes 5 % of the loudness of the first 2 s after it
    def onset(v, rate):
        e = smooth(v, rate // 200); i = int(np.argmax(e > 0.02 * e.max())); lim = 0.05 * rms(v[i:i + 2 * rate])
        return int(np.argmax(e > lim))
    c48 = int(t0 * 48000)
    at48 = c48 + onset(x[c48:c48 + 6 * 48000], 48000) - int(round(onset(al[:6 * 44100], 44100) * 160 / 147))
    n48 = int(np.ceil(n * 160 / 147)) + 480
    assert at48 + n48 <= len(x), f"track {t}: the recording is too short"
    z = resample_poly(x[at48:at48 + n48], 147, 160)[:n]
    nw = n // WIN
    ratio = np.array([rms(al[i * WIN:(i + 1) * WIN]) / max(1.0, rms(z[i * WIN:(i + 1) * WIN])) for i in range(nw)])
    loud = np.array([rms(z[i * WIN:(i + 1) * WIN]) for i in range(nw)]) > 100
    body = ratio[:max(1, int(nw * 0.8))][loud[:max(1, int(nw * 0.8))]]
    gain, fade = float(np.median(body)), []
    if loops and nw > 40:
        env = np.minimum(1.0, ratio / gain); sm = np.convolve(env, np.ones(8) / 8, "same")
        k0 = nw - 1
        while k0 > 0 and sm[k0] < 0.9: k0 -= 1
        k0 = max(k0, nw - 60)
        fade = [1.0] + [round(float(v), 3) for v in np.minimum.accumulate(np.clip(np.convolve(env, np.ones(4) / 4, "same")[k0:], 0, 1))][1:]
    m = {"track": t, "cmd": cmd, "at": at48, "n48": n48, "len": n, "gain": round(gain, 4), "fade_at": (nw - len(fade)) * WIN if fade else n, "fade": fade,
         "seconds": round((at48 + n48) / 48000 - t0 + 0.05, 3)}
    peak = np.abs(z * gain).max()
    st = track_pcm(m, x); ea, eb = smooth(st[:, 0] / 1.0, 2205)[::2205], smooth(al, 2205)[::2205]
    print(f"track {t:02d} cmd {cmd} {'loop' if loops else 'once'} {n / 44100:6.1f} s, starts {at48 / 48000 - t0:+.3f} s from the command, gain {gain:.2f}, peak {peak / 32768:.2f}, "
          f"fade {len(fade) * 0.25:.1f} s, envelope match {np.corrcoef(ea, eb)[0, 1]:.2f}")
    ref_tracks[f"track{t:02d}.wav"] = sha(wavbytes(np.concatenate([st, np.zeros((10 * 44100, 2), "<i2")])))
    open(os.path.join(REF, f"track{t:02d}.wav"), "wb").write(wavbytes(st))
    plan_mu.append(m)

# ---------------------------------------------------------------- sdn.json
info = {
    "release": {nm: sha(files[nm]) for nm in order}, "order": order, "ipl": ipl, "cue": rd(B, "neocd_full", "sd.cue").decode(),
    "graphics": plan, "at": {"p3t": meta["group_tables"][2] - meta["sprite_table"], "tabEnd": len(files["SDTAB.PRG"])}, "intro_tile": INTRO_TILE,
    "sound": {"a48": A48, "rate_a": RATE_A, "effects": plan_fx, "music": plan_mu, "fade_win": WIN},
    "reference": {"SDPCM.PCM": sha(bytes(pcm)), "tracks": ref_tracks},
}
write("sdn.json", json.dumps(info, separators=(",", ":")).encode())
print("written:", {n: os.path.getsize(os.path.join(out, n)) for n in sorted(os.listdir(out))})
