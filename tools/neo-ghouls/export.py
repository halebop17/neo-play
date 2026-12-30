#!/usr/bin/env python3
"""Export what the Ghouls'n Ghosts builder hosts, from a neo-ghouls release build (recomp/tools/neocd_build.py), and check it.

Hosted (our own code and numbers only; the game's data comes from the player's ghouls.zip in the browser):
  prog-patch.bin  the bytes of GNGPROG.PRG that differ from the arcade program (dme_27..30 + dm-17): the glue, the vectors, the address
                  patches. Records: u32 offset, u16 length, bytes; ends with offset 0xFFFFFFFF
  conv.prg        GNGCONV.PRG (the vblank converter), intro.prg GNGINTRO.PRG (intro player + script), pal.tab GNGPAL.PRG (colour table,
                  from measurements of the Neo's levels), prio.tab GNGPRIO.PRG (tile numbers), z80.bin GNGZ80.Z80 (the port's driver + its table
                  of sample addresses and levels), beeps.bin (invincibility on / off: the last two samples of GNGINTRO.PCM, tones made by neocd_build.py)
  gng.json        numbers: disc layout, the front-layer tile variants (scroll2 code, pen mask), the sound plan, the checksums for the tests
Not hosted: GNGFIX.FIX, GNGFMAP.PRG, GNGSPR0-3.SPR (graphics.ts makes them from the ROM), GNGPCM.PCM and the CD tracks (sound.ts, from
MAME recordings of the player's ROM), GNGINTRO.PCM (the shared intro sample + the credit jingle, recorded).

The sound plan comes from recordings made here with the same MAME (WebAssembly, run under Node: arcrun.mjs), which give the same samples
as the browser's; the release's own sounds (its cuts, levels and the album tracks' lengths, loudness and fades) say where to cut and how loud.
Writes <recordings dir>/reference/ (outside this repo: it is recorded game sound) (what the browser must make from these recordings: GNGPCM.PCM, GNGINTRO.PCM, the CD tracks' checksums) for the tests.

usage: export.py <neo-ghouls dir> <release build dir (gng.bin, track*.wav)> <album music dir (track27.wav ..)> <out dir> <recordings dir>
"""
import hashlib, json, os, struct, subprocess, sys, wave
import numpy as np
from scipy.signal import resample_poly, resample, fftconvolve

repo, build, album, out, recdir = sys.argv[1:6]
HERE = os.path.dirname(os.path.abspath(__file__))
NEOPLAY = os.path.normpath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.normpath(os.path.join(repo, "..", "ngdevkit", "tools")))
import adpcmtool
os.makedirs(out, exist_ok=True); os.makedirs(recdir, exist_ok=True)
REF = os.path.join(recdir, "reference"); os.makedirs(REF, exist_ok=True)   # recorded game sound: kept out of this repo
sha = lambda b: hashlib.sha1(b).hexdigest()
ROM = os.path.join(repo, "rom", "ghouls")
rd = lambda n: open(os.path.join(ROM, n), "rb").read()

# ---------------------------------------------------------------- the release disc's files, read back from the raw data track
raw = open(os.path.join(build, "gng.bin"), "rb").read()
iso = b"".join(raw[n * 2352 + 16:n * 2352 + 16 + 2048] for n in range(len(raw) // 2352))
root = iso[20 * 2048:21 * 2048]
files, order = {}, []
p = 0
while p < 2048 and root[p]:
    n = root[p]; lba, size = struct.unpack("<I", root[p + 2:p + 6])[0], struct.unpack("<I", root[p + 10:p + 14])[0]
    name = root[p + 33:p + 33 + root[p + 32]]
    if name not in (b"\x00", b"\x01"):
        nm = name.decode().split(";")[0]; files[nm] = iso[lba * 2048:lba * 2048 + size]; order.append((lba, nm))
    p += n
order = [nm for _, nm in sorted(order)]
print("disc files (in order on the disc):", order)
ipl = [l.split(",") for l in files["IPL.TXT"].rstrip(b"\x1a").decode().split("\r\n") if l]
cue = open(os.path.join(build, "gng.cue")).read()

# ---------------------------------------------------------------- the program: the arcade's 68000 program and what the port changes
prog = bytearray(0x100000)
for name, off in (("dme_29.10h", 0), ("dme_30.10j", 1), ("dme_27.9h", 0x40000), ("dme_28.9j", 0x40001)):
    prog[off:off + 0x40000:2] = rd(name)
prog[0x80000:] = rd("dm-17.7j")
fin = files["GNGPROG.PRG"]
assert len(fin) == 0x100000
runs, i = [], 0
while i < len(prog):
    if fin[i] == prog[i]: i += 1; continue
    j = i
    while j < len(prog) and fin[j] != prog[j]: j += 1
    runs.append((i, bytes(fin[i:j]))); i = j
patch = b"".join(struct.pack(">IH", o, len(b)) + b for o, b in runs) + b"\xff\xff\xff\xff"
print(f"program patch: {len(runs)} runs, {sum(len(b) for _, b in runs)} bytes of {len(prog)}")
open(os.path.join(out, "prog-patch.bin"), "wb").write(patch)

# ---------------------------------------------------------------- our own files, as they are on the disc
for src, dst in (("GNGCONV.PRG", "conv.prg"), ("GNGINTRO.PRG", "intro.prg"), ("GNGPAL.PRG", "pal.tab"), ("GNGPRIO.PRG", "prio.tab"), ("GNGZ80.Z80", "z80.bin")):
    open(os.path.join(out, dst), "wb").write(files[src])

# ---------------------------------------------------------------- the front-layer tile variants in sprite bank 3 (prio_build.py), as (scroll2 code, mask)
sys.path.insert(0, os.path.join(repo, "recomp", "tools"))
import cps1_gfx as g, gfx_convert as gc
reg = g.load_region(ROM)
tab = files["GNGPRIO.PRG"]
nm = struct.unpack(">H", tab[:2])[0]
masks = struct.unpack(f">{nm}H", tab[2:2 + 2 * nm])
FIRST = 24581
var = {}
for i, M in enumerate(masks):
    t = struct.unpack(">16384H", tab[0x20 + 0x8000 * i:0x20 + 0x8000 * (i + 1)])
    for code, n in enumerate(t):
        if n >= FIRST:
            px = g.decode16(reg, code * 128)
            pens = sum(1 << p for p in set(px) if p != 15)
            key = (code, pens & M)
            assert var.get(n, key) == key; var[n] = key
nvar = len(var)
assert sorted(var) == list(range(FIRST, FIRST + nvar))
spr3 = files["GNGSPR3.SPR"]
for n in range(FIRST, FIRST + nvar):                        # check: the variant tiles made from the ROM are the disc's
    code, eff = var[n]
    px = g.decode16(reg, code * 128)
    kept = [p if (p != 15 and (eff >> p) & 1) else 15 for p in px]
    assert gc.encode_spr_tile(gc.sw(kept)) == spr3[(n - 24576) * 128:(n - 24575) * 128], f"variant {n}"
variants = [[var[n][0], var[n][1]] for n in range(FIRST, FIRST + nvar)]
print(f"front-layer variants: {nvar} (tiles {FIRST}..{FIRST + nvar - 1})")
INTRO_TILE = 0x6100
intro_c1 = open(os.path.join(NEOPLAY, "public", "data", "intro", "c1.bin"), "rb").read()
# the rain and Stage 2's ground fire as sprite tiles (neocd_build.py): 2 x 2 fix tiles each, made from these scroll1 units
RAIN_TILE, FIRE_TILE = 0x60E0, 0x6400
rain = [0x2200 + 32 * h + 2 * q for h in range(2) for q in range(8)]
fire = [base + 32 * r + 2 * q for base, rows in ((0x2280, 4), (0x2500, 4), (0x26E0, 1)) for r in range(rows) for q in range(8)]
assert FIRST + nvar <= RAIN_TILE and RAIN_TILE + len(rain) <= INTRO_TILE and (INTRO_TILE - 0x6000) * 128 + 2 * len(intro_c1) <= (FIRE_TILE - 0x6000) * 128
assert len(spr3) == (FIRE_TILE - 0x6000 + len(fire) + 1) * 128   # + a blank tile

# ---------------------------------------------------------------- sound: recordings with the browser's MAME
LUA = os.path.join(NEOPLAY, "public", "mame", "gng_sndcap.lua")
MAMEJS = os.path.expanduser("~/mame-wasm/cps1rec.js")
CMD_FRAME = 150

def record(name, seq, end):
    path = os.path.join(recdir, f"{name}.wav")
    if not os.path.exists(path):
        env = dict(os.environ, SND_SEQ=seq, SND_END=str(end))
        subprocess.check_call(["node", os.path.join(HERE, "arcrun.mjs"), MAMEJS, ROM, LUA, path], env=env, stdout=subprocess.DEVNULL)
    w = wave.open(path); assert (w.getnchannels(), w.getframerate()) == (1, 48000)
    return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float64)

def record_all(jobs):
    """jobs: [(name, seq, end)]: run the missing ones 6 at a time"""
    todo = [j for j in jobs if not os.path.exists(os.path.join(recdir, f"{j[0]}.wav"))]
    procs = []
    for name, seq, end in todo:
        env = dict(os.environ, SND_SEQ=seq, SND_END=str(end))
        procs.append(subprocess.Popen(["node", os.path.join(HERE, "arcrun.mjs"), MAMEJS, ROM, LUA, os.path.join(recdir, f"{name}.wav")], env=env, stdout=subprocess.DEVNULL))
        if len(procs) >= 6:
            for q in procs: assert q.wait() == 0
            procs = []
    for q in procs: assert q.wait() == 0

# ---- effects: the release's table (driver 0x300: 8 bytes per command 0x20-0x7F), its cuts (sfx_pack.py cut_cmdXX.npy), levels
z80 = files["GNGZ80.Z80"]
RATE_A = 18518
sfx_dir, ext_dir = os.path.join(repo, "recomp", "build", "sfx_out"), os.path.join(repo, "recomp", "build", "sfx")
USED = {"30", "54", "36", "3E", "3D", "32", "59", "4F", "6A", "4E", "67", "50", "45", "52", "6D", "6B", "65", "4C", "37",
        "20", "2B", "2C", "2D", "31", "34", "38", "55", "56", "64", "68", "71", "72", "73", "76"}     # sfx_pack.py
GAIN = 5.0
table = {}
for c in range(0x20, 0x80):
    e = z80[0x300 + 8 * (c - 0x20):0x300 + 8 * (c - 0x20) + 8]
    if e[0]: table[f"{c:02X}"] = (e[0], e[1] | e[2] << 8, e[3] | e[4] << 8, e[5])
own = {}                                                   # start block -> the command whose cut it is
for k in sorted(table):
    if os.path.exists(os.path.join(sfx_dir, f"cut_cmd{k}.npy")) and table[k][1] not in own: own[table[k][1]] = k
effects = sorted(own.values())
print(f"effects: {len(effects)} sounds for {len(table)} commands")
REC_END = CMD_FRAME + 10 * 60
record_all([(f"fx{k}", f"{CMD_FRAME}:{k}", REC_END) for k in effects])
A48 = 96000                                               # the part of a recording that is resampled starts 2 s in (the command is at 2.5 s)

def r18(x, n48):
    return resample_poly(x[A48:A48 + n48], 9259, 24000)

plan_fx, pcm = [], bytearray()
worst = 1.0
for k in effects:
    x = record(f"fx{k}", None, None)
    cut = np.load(os.path.join(sfx_dir, f"cut_cmd{k}.npy")).astype(np.float64)
    L = len(cut)
    ext = np.load(os.path.join(ext_dir, f"cmd{k}.npy")).astype(np.float64)
    # where the cut is in the extracted effect (identical samples away from its fades)
    mid = slice(L // 4, L // 4 + min(400, L // 2))
    best = None
    for first in (o for o in range(0, len(ext) - L + 1) if np.array_equal(ext[o + mid.start:o + mid.stop], cut[mid])):
        fout = min(L, int((0.03 if k in USED else 0.08) * RATE_A))
        fin_ = int(0.01 * RATE_A) if first else 0
        xf = int(0.02 * RATE_A) if first + L == len(ext) else 0
        def fades(s, fout=fout, fin_=fin_, xf=xf):
            s = s.copy()
            if xf: s[-min(xf, len(s)):] *= np.linspace(1, 0, min(xf, len(s)))
            s[-fout:] *= np.linspace(1, 0, fout)
            if fin_: s[:fin_] *= np.linspace(0, 1, fin_)
            return s
        d = np.abs(fades(ext[first:first + L]) - cut).max()
        if best is None or d < best[0]: best = (d, first, fout, fin_, xf, fades)
    d, first, fout, fin_, xf, fades = best
    assert d < 1e-6, f"effect {k}: the release's fades are not what sfx_pack.py does ({d})"
    # where the cut is in this recording: best match after resampling (whole recording to 10 s)
    y = r18(x, len(x) - A48) / 32768
    # as sfx_extract.py: the sound starts 5 ms before the 10 ms RMS envelope first passes 0.0015 (after the command); the release's cut began
    # `first` samples after that
    cmd18 = int((CMD_FRAME / 59.637 - A48 / 48000) * RATE_A) - 400          # a little before the command (frame 150, CPS-1 59.637 Hz)
    win = int(0.01 * RATE_A)
    env = np.sqrt(np.convolve(y * y, np.ones(win) / win, "same"))
    onset = cmd18 + int(np.nonzero(env[cmd18:] > 0.0015)[0][0])
    o = max(0, onset - int(0.005 * RATE_A)) + first
    n48 = int(np.ceil((o + L) * 24000 / 9259)) + 4800
    y = r18(x, n48) / 32768                               # the builder resamples just this much
    s = y[o:o + L]
    def envl(v):
        w = int(0.01 * RATE_A); return np.sqrt(np.convolve(v * v, np.ones(w) / w, "same"))[::w // 2]
    ea, eb = envl(fades(s)), envl(cut)
    corr = float(np.corrcoef(ea, eb)[0, 1]) if len(ea) > 2 else 1.0; worst = min(worst, corr)
    lvl = float(np.abs(fades(s)).max() / np.abs(cut).max())
    want = min(0.95, GAIN * float(np.abs(cut).max()))
    stored = min(0.95, want * 14)
    s = fades(s)
    sig = s / max(1e-6, np.abs(s).max()) * stored
    sig = np.concatenate([sig, np.zeros((-len(sig)) % 512)])
    ad = adpcmtool.ym2610_adpcma().encode_s16([int(v * 32767) for v in sig])
    data = bytes((ad[i] << 4 | ad[i + 1]) for i in range(0, len(ad) - 1, 2))
    st = len(pcm) // 256
    assert (st, st + len(data) // 256 - 1) == table[k][1:3], f"effect {k}: address {st:#x} / table {table[k][1]:#x}"
    pcm += data
    if corr < 0.9 or not 0.8 < lvl < 1.25: print(f"  effect {k}: envelope match {corr:.3f}, peak x{lvl:.2f}, {L / RATE_A:.2f} s, at {o}")
    plan_fx.append({"cmd": k, "n48": n48, "at": o, "onset": onset, "len": L, "fin": fin_, "fout": fout, "xf": xf, "peak": stored})
assert len(pcm) == len(files["GNGPCM.PCM"])
print(f"effects: sample memory {len(pcm)} bytes = the release's layout; worst match with the release's cuts {worst:.3f}; "
      f"identical to the release: {bytes(pcm) == files['GNGPCM.PCM']}")
open(os.path.join(REF, "GNGPCM.PCM"), "wb").write(bytes(pcm))

# ---- music: one recording per CD track, cut to the album track's length, at its loudness, with its fade
cmds = json.load(open(os.path.join(repo, "recomp", "docs", "sound_commands.json")))["music_commands"]
bytrack = {v["track_number_in_user_music_folder"]: (k, v["loops"]) for k, v in cmds.items()}
tracks = sorted(int(f[5:7]) for f in os.listdir(album) if f.startswith("track") and f.endswith(".wav") and f[5:7].isdigit())
assert tracks == list(range(27, 53)), tracks
def album_of(t):
    w = wave.open(os.path.join(album, f"track{t}.wav")); assert (w.getnchannels(), w.getframerate()) == (2, 44100)
    return np.frombuffer(w.readframes(w.getnframes()), "<i2").reshape(-1, 2).astype(np.float64).mean(1)
lens = {t: wave.open(os.path.join(album, f"track{t}.wav")).getnframes() for t in tracks}
record_all([(f"mu{t}", f"{CMD_FRAME}:{bytrack[t][0]}", CMD_FRAME + int(np.ceil((lens[t] / 44100 + 3) * 60))) for t in tracks])
WIN = 11025                                               # 0.25 s at 44.1 kHz: the fade is kept as one gain value per window
plan_mu, ref_tracks = [], {}
def rms(v): return float(np.sqrt((v * v).mean())) if len(v) else 0.0
for t in tracks:
    cmd, loops = bytrack[t]
    x = record(f"mu{t}", None, None)
    al = album_of(t); n = len(al)
    # the album track's start in the recording: cross-correlation over its first 4 s (48 kHz -> 44.1 kHz first)
    y = resample_poly(x, 147, 160)
    on = int(np.argmax(np.abs(al) > 100)); a0 = max(0, on - 2205); seg = al[a0:a0 + 4 * 44100]
    c = fftconvolve(y[:int(8 * 44100)], seg[::-1], mode="valid")
    st44 = int(np.argmax(c)) - a0
    at48 = int(round(st44 * 160 / 147))
    n48 = int(np.ceil(n * 160 / 147)) + 480
    z = resample_poly(x[at48:at48 + n48], 147, 160)[:n]
    assert len(z) == n, f"track {t}: the recording is too short"
    # loudness and fade: album / recording RMS per 0.25 s window; the gain = median over the first 80 % (or the whole track if short)
    nw = n // WIN
    ratio = np.array([rms(al[i * WIN:(i + 1) * WIN]) / max(1.0, rms(z[i * WIN:(i + 1) * WIN])) for i in range(nw)])
    loud = np.array([rms(z[i * WIN:(i + 1) * WIN]) for i in range(nw)]) > 200
    body = ratio[:max(1, int(nw * 0.8))][loud[:max(1, int(nw * 0.8))]]
    gain = float(np.median(body)) if len(body) else 1.0
    env = np.minimum(1.0, ratio / gain)
    fade = []
    if loops and nw > 40:
        sm = np.convolve(env, np.ones(8) / 8, "same")       # 2 s smoothing
        k0 = nw - 1
        while k0 > 0 and sm[k0] < 0.9: k0 -= 1
        k0 = max(k0, nw - 60)
        tail = np.minimum.accumulate(np.clip(np.convolve(env, np.ones(4) / 4, "same")[k0:], 0, 1))  # falls only
        fade = [round(float(v), 3) for v in tail]
        fade[0] = 1.0
    plan_mu.append({"track": t, "cmd": cmd, "end": CMD_FRAME + int(np.ceil((n / 44100 + 3) * 60)), "at": at48, "n48": n48, "len": n,
                    "gain": round(gain, 4), "fade_at": (nw - len(fade)) * WIN if fade else n, "fade": fade})
    print(f"track {t} cmd {cmd} {'loop' if loops else 'once'} {n / 44100:6.1f} s start {at48 / 48000:.3f} s gain {gain:.3f} "
          f"fade {len(fade) * 0.25:.1f} s" + (f" ({fade[len(fade) // 2]:.2f} halfway)" if fade else ""))

def track_pcm(m, x):
    """the CD track (stereo int16, 44.1 kHz, without the 10 s of silence) from its recording (mono int16, 48 kHz): as sound.ts makes it"""
    z = resample_poly(x[m["at"]:m["at"] + m["n48"]], 147, 160)[:m["len"]] * m["gain"]
    if m["fade"]:
        g_ = np.ones(m["len"])
        f = np.array(m["fade"] + [0.0])
        pos = (np.arange(m["fade_at"], m["len"]) - m["fade_at"]) / WIN
        g_[m["fade_at"]:] = np.interp(pos, np.arange(len(f)), f)
        z = z * g_
    v = np.clip(np.round(z), -32768, 32767).astype("<i2")
    return np.repeat(v[:, None], 2, axis=1)

def wavbytes(st):
    import io
    b = io.BytesIO(); w = wave.open(b, "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes(st.tobytes()); w.close()
    return b.getvalue()

pad = np.zeros((10 * 44100, 2), "<i2")
for m in plan_mu:
    st = track_pcm(m, record(f"mu{m['track']}", None, None))
    ref_tracks[f"track{m['track']}.wav"] = sha(wavbytes(np.concatenate([st, pad])))
    if m["track"] == 27: jingle_src = st
    if m["track"] in (28, 30): open(os.path.join(REF, f"track{m['track']}.wav"), "wb").write(wavbytes(st))   # to listen to
ref_tracks["trackend.wav"] = sha(wavbytes(np.zeros((2 * 44100, 2), "<i2")))

# ---- the credit jingle in PCM bank 1 after the intro's sample (neocd_build.py): track 27 from 5 ms before its onset, as ADPCM-A, through a soft
# limiter, peak -2 dB; as long as the release's, so that the driver's table fits. FFT-resampled (scipy.signal.resample here and in the browser;
# the release used a plain rfft cut). After it the release's two beeps (our own tones), as they are.
intro_a = open(os.path.join(NEOPLAY, "public", "data", "intro", "adpcma.bin"), "rb").read()
entry = lambda i: struct.unpack("<BHH", z80[0x600 + 8 * i:0x605 + 8 * i])                  # driver commands 0x10, 0x12-0x14: (type, first block, last block)
BANK1 = 0x800
assert entry(0) == (1, BANK1, BANK1 + len(intro_a) // 256 - 1)
assert entry(1)[:2] == (1, entry(0)[2] + 1) and entry(2)[:2] == (1, entry(1)[2] + 1) and entry(3)[:2] == (1, entry(2)[2] + 1)
beeps = files["GNGINTRO.PCM"][(entry(2)[1] - BANK1) * 256:]
assert len(beeps) == (entry(3)[2] - entry(2)[1] + 1) * 256
open(os.path.join(out, "beeps.bin"), "wb").write(beeps)
al = album_of(27) / 32768
trim = max(0, int(np.argmax(np.abs(al) > 10 ** (-50 / 20))) - 44100 // 200)
nj = int(round((len(al) - trim) * 18518.5 / 44100))
y = jingle_src[trim:, 0].astype(np.float64) / 32768      # both channels are the same
on = int(np.argmax(np.abs(y) > 10 ** (-50 / 20)))
print(f"jingle: from {trim / 44100:.3f} s, the recording's onset {on / 44.1:.1f} ms later, {nj / 18518.5:.2f} s")
y = resample(y, nj)
y = np.tanh(3 * y / np.abs(y).max()) / np.tanh(3) * 10 ** (-2 / 20)
q = np.round(y * 32767)
nib = adpcmtool.ym2610_adpcma().encode_s16([int(v) for v in q] + [0] * (-nj % 512))
jingle = bytes((nib[i] << 4) | nib[i + 1] for i in range(0, len(nib), 2))
assert len(jingle) == (entry(1)[2] - entry(1)[1] + 1) * 256
ipcm = intro_a + jingle + beeps
assert len(ipcm) == len(files["GNGINTRO.PCM"]) and ipcm[:len(intro_a)] == files["GNGINTRO.PCM"][:len(intro_a)]
open(os.path.join(REF, "GNGINTRO.PCM"), "wb").write(ipcm)

# ---------------------------------------------------------------- gng.json
info = {
    "release": {nm: sha(files[nm]) for nm in order},
    "release_tracks": {f: sha(open(os.path.join(build, f), "rb").read()) for f in sorted(os.listdir(build)) if f.endswith(".wav")},
    "order": order, "ipl": ipl, "cue": cue,
    "variants": variants, "intro_tile": INTRO_TILE, "rain_tile": RAIN_TILE, "rain": rain, "fire_tile": FIRE_TILE, "fire": fire,
    "sound": {"cmd_frame": CMD_FRAME, "rec_end": REC_END, "a48": A48, "rate_a": RATE_A, "effects": plan_fx, "music": plan_mu, "fade_win": WIN,
              "jingle_at": trim, "jingle_len": nj},
    "reference": {"GNGPCM.PCM": sha(bytes(pcm)), "GNGINTRO.PCM": sha(ipcm), "tracks": ref_tracks},
}
json.dump(info, open(os.path.join(out, "gng.json"), "w"), indent=1)

# ---------------------------------------------------------------- leak check: no 16 bytes of the ROMs in what is hosted (runs of 3+ distinct values)
romdata = b"".join(rd(f) for f in sorted(os.listdir(ROM)) if os.path.getsize(os.path.join(ROM, f)) > 1024)
hosted = {f: open(os.path.join(out, f), "rb").read() for f in sorted(os.listdir(out)) if not f.endswith(".json")}
grams = {}
for f, b in hosted.items():
    for i in range(0, max(0, len(b) - 15)):
        gm = b[i:i + 16]
        if len(set(gm)) > 2: grams.setdefault(gm, f)
hits = {}
for i in range(0, len(romdata) - 15):
    f = grams.get(romdata[i:i + 16])
    if f: hits[f] = hits.get(f, 0) + 1
for f, b in hosted.items(): print(f"leak check {f}: {len(b)} bytes, {hits.get(f, 0)} 16-byte runs also in the ROMs")
print("written:", sorted(os.listdir(out)))
