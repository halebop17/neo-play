#!/usr/bin/env python3
"""Lady Killer Neo beta 1: the ROM builder's data (public/data/lady-killer), from the release build in neo-lady-killer.
Only the port's own code and numbers go out; everything from the arcade ROMs is rebuilt in the browser from the player's ladykill.zip:

  p1-patch.bin    the cartridge's P1 over its ROM base (the arcade program, the graphics ROM's data area + directory, the empty-tile
                  bitmap), as records: offset.l, length.l, bytes (only where the release differs from that base: our code and tables)
  prg-patch.bin   the same for the CD's LKPROG.PRG (base: the arcade program, the data area + directory; zero elsewhere)
  p2.bin          the cartridge's P2 (piece table, group table, group index: our numbers), trailing 0xFF cut
  m1.bin          the cartridge's Z80 driver (nullsound + lkcart.s + tables + the intro command), z80.bin the CD's (LKZ80.Z80)
  sndtab.prg      LKSND.PRG (the CD's sound table), pal.prg / pcs.prg / grp.prg (LKPAL / LKPCS / LKGRP: colour, piece and group tables)
  groups.bin      the layer groups in the release's order (4 x u32 cell values each): with the sprite pieces (from the player's program
                  ROM, as gfx_build.py takes them) they give every Neo tile in the release's order
  intro-c1.bin, intro-c2.bin, intro.pcm   the halebop intro (vertical), tiles from 0x7480 and its ADPCM-A sample
  lk.json         checksums of the release's files, the sound plan, the disc's file order, IPL.TXT and cue sheet
usage: export.py <ladykill rom dir> <neo-lady-killer dir> <out dir>"""
import hashlib, json, os, re, struct, sys
import numpy as np

rom_dir, lkdir, out = sys.argv[1:4]
R = os.path.join(lkdir, "recomp")
W = os.path.join(R, "work")
sys.path.insert(0, os.path.join(R, "tools"))
import gfx_build as gb                              # noqa: E402
from render_i4100 import Gfx                        # noqa: E402
from scipy.signal import resample_poly              # noqa: E402

os.makedirs(out, exist_ok=True)
sha = lambda b: hashlib.sha1(b).hexdigest()
rd = lambda p: open(p, "rb").read()
def wr(name, b):
    open(os.path.join(out, name), "wb").write(b)
    print(f"{name}: {len(b)} bytes")

# ---------------------------------------------------------------- ROM base
ev, od = rd(os.path.join(rom_dir, "e2.8g")), rd(os.path.join(rom_dir, "e3.10g"))
prog = bytearray(len(ev) * 2); prog[0::2] = ev; prog[1::2] = od
assert bytes(prog) == rd(os.path.join(W, "prog.bin")), "work/prog.bin is not the plain arcade program"
gfx = Gfx(rom_dir)
G = gfx.rom.tobytes()
GDATA, GDIR, GDATA_SRC, GDATA_END, TILEEMPTY = 0x080000, 0x0C6000, 0x36B000, 0x3B0000, 0x0F0000
tile_empty = (gfx.tiles == 15).all((1, 2))
tem = np.packbits(tile_empty.astype(np.uint8), bitorder="big").tobytes()
assert tem == rd(os.path.join(W, "gfx_fl", "tileempty.bin"))


def records(final, base):
    """the bytes of final that differ from base, as records (offset.l, length.l, bytes): runs are never merged across equal bytes,
    so a record carries no byte of the base (the ROMs)"""
    f, b = np.frombuffer(final, np.uint8), np.frombuffer(base, np.uint8)
    out = bytearray()
    idx = np.nonzero(f != b)[0]
    k = 0
    while k < len(idx):
        s = int(idx[k]); e = s + 1; k += 1
        while k < len(idx) and idx[k] == e: e += 1; k += 1
        out += struct.pack(">II", s, e - s) + final[s:e]
    return bytes(out)


# ---------------------------------------------------------------- cartridge P1
rel = os.path.join(W, "cart", "roms", "lkneo")
p1 = rd(os.path.join(rel, "lk-p1.p1"))
base = bytearray(b"\xFF" * 0x100000)
base[0:0x80000] = prog
base[GDATA:GDATA + (GDATA_END - GDATA_SRC)] = G[GDATA_SRC:GDATA_END]
base[GDIR:GDIR + 0x20] = G[0:0x20]
base[TILEEMPTY:TILEEMPTY + len(tem)] = tem
p1patch = records(p1, bytes(base))
wr("p1-patch.bin", p1patch)

# ---------------------------------------------------------------- CD: the files of the release's disc (read back from lk.bin)
def iso_files(binp):
    raw = rd(binp)
    sec = lambda n: raw[n * 2352 + 16:n * 2352 + 16 + 2048]
    pvd = sec(16)
    root_lba = struct.unpack_from("<I", pvd, 156 + 2)[0]
    d = sec(root_lba); files, order, p = {}, [], 0
    while p < len(d) and d[p]:
        L = d[p]; lba = struct.unpack_from("<I", d, p + 2)[0]; size = struct.unpack_from("<I", d, p + 10)[0]; nl = d[p + 32]
        name = d[p + 33:p + 33 + nl].decode("latin1")
        if nl > 1:
            name = name.split(";")[0]
            files[name] = b"".join(sec(lba + k) for k in range((size + 2047) // 2048))[:size]
            order.append((lba, name))
        p += L
    return files, [n for _, n in sorted(order)]

cdf, cd_order = iso_files(os.path.join(W, "neocd", "lk.bin"))
prg = cdf["LKPROG.PRG"]
cbase = bytearray(len(prg))
cbase[0:0x80000] = prog
cbase[GDATA:GDATA + (GDATA_END - GDATA_SRC)] = G[GDATA_SRC:GDATA_END]
cbase[GDIR:GDIR + 0x20] = G[0:0x20]
wr("prg-patch.bin", records(prg, bytes(cbase)))

# ---------------------------------------------------------------- our own files
p2 = rd(os.path.join(rel, "lk-p2.p2"))
wr("p2.bin", p2.rstrip(b"\xFF"))
wr("m1.bin", rd(os.path.join(rel, "lk-m1.m1")))
wr("z80.bin", cdf["LKZ80.Z80"])
wr("sndtab.prg", cdf["LKSND.PRG"])
for n, f in (("pal.prg", "LKPAL.PRG"), ("pcs.prg", "LKPCS.PRG"), ("grp.prg", "LKGRP.PRG")):
    wr(n, cdf[f])
assert cdf["LKTEM.PRG"] == tem and cdf["LKFIX.FIX"] == bytes(len(cdf["LKFIX.FIX"]))
I = os.path.join(W, "intro")
wr("intro-c1.bin", rd(os.path.join(I, "c1.bin"))); wr("intro-c2.bin", rd(os.path.join(I, "c2.bin"))); wr("intro.pcm", rd(os.path.join(I, "adpcma.bin")))
assert cdf["LKINTRO.PCM"] == rd(os.path.join(I, "adpcma.bin"))
intro = json.load(open(os.path.join(I, "intro.json")))

# ---------------------------------------------------------------- graphics: the release's tiles, again (gfx_build.py with the same inputs)
cov = os.path.join(W, "cov")
import glob                                          # noqa: E402
logs = sorted(glob.glob(os.path.join(cov, "cv_*.blits"))) + sorted(glob.glob(os.path.join(cov, "camp", "*.blits"))) + [os.path.join(cov, "flight", "flight.blits")]
keys = sorted(glob.glob(os.path.join(cov, "*.keys")))
ts = gb.TileSet()
desc = gb.build_sprites(gfx, bytes(prog), ts)
nspr = len(ts.data)
groups, _ = gb.replay_groups(gfx, logs)
for hf in keys:
    for ln in open(hf):
        p = ln.split()
        if len(p) == 4: groups.add(tuple(int(x, 16) for x in p))
res = gb.build_groups(gfx, groups, ts)
tiles = b"".join(ts.data)
assert tiles == rd(os.path.join(W, "gfx_fl", "tiles.bin")), "the tiles came out different from the release's (gfx_fl)"
assert gb.piece_table(desc) == rd(os.path.join(W, "gfx_fl", "pieces.bin"))
order = list(res.keys())
wr("groups.bin", b"".join(struct.pack(">4I", *cs) for cs in order))
print(f"tiles: {len(ts.data)} ({nspr} from {len(desc)} sprite pieces, the rest from {len(order)} layer groups): identical to the release")

# ---------------------------------------------------------------- sound plan
FPS = 58.2328                                        # MAME's frames per emulated second for ladykill
RATE_A = 18518
idx = json.load(open(os.path.join(W, "snd", "index.json")))
eff_cmds = sorted(c for c, v in idx.items() if v["kind"] == "effect" and 0x15 <= int(c, 16) <= 0x81 and "alias_of" not in v)
def prep(s):
    s = resample_poly(s.astype(np.float64), RATE_A, 48000)
    win = int(0.01 * RATE_A)
    env = np.sqrt(np.convolve(s * s, np.ones(win) / win, "same"))
    on = np.nonzero(env > max(0.002, 0.03 * np.abs(s).max()))[0]
    return s[on[0]:on[-1] + int(0.03 * RATE_A)] if len(on) else s[:0]
gain, cap = 2.2, 10.0
sfx = rd(os.path.join(W, "sfx", "sfx.pcm"))
effects, at = [], 0
for c in eff_cmds:
    s = prep(np.load(os.path.join(W, "snd", f"cmd{c}.npy")))[:int(cap * RATE_A)]
    if len(s) == 0: continue
    want = min(0.95, gain * float(np.abs(s).max()))
    stored = min(0.95, want * 14)
    n = (len(s) + 511) // 512 * 256
    effects.append({"cmd": c, "len": len(s), "stored": stored, "at": at, "bytes": n, "seconds": round(len(s) / RATE_A + 0.5, 2)})
    at += n
assert at == len(sfx), f"effects {at} bytes, the release's {len(sfx)}"

music = json.load(open(os.path.join(W, "music", "music.json")))
mc = json.load(open(os.path.join(W, "cart_audio", "music_cart.json")))
mplan = []
for c, e in sorted(music.items()):
    m = {"cmd": c, "cart": mc["music"][c]}
    if e["loop_track"] == 0:
        m.update(once=int(e["seconds"] * 48000), track=e["intro_track"])
    else:
        m.update(s0=int(e["intro_s"] * 48000), p=int(round(e["loop_s"] * 48000)), intro_track=e["intro_track"], loop_track=e["loop_track"],
                 n_loop=int(round(int(round(e["loop_s"] * 48000)) / 48000 * mc["rate"] / 512)) * 512)
    need = (m.get("once", 0) or m["s0"] + m["p"]) / 48000 + 10.0 + 1.5        # what the tracks use, the 10 s pad, and the lead-in
    m["seconds"] = round(need, 1)
    mplan.append(m)

cue = open(os.path.join(W, "neocd", "lk.cue")).read()
ipl = [l.split(",") for l in cdf["IPL.TXT"].decode("latin1").rstrip("\x1a").split("\r\n") if l]

va = rd(os.path.join(W, "cart_audio", "vroma.bin")); vb = rd(os.path.join(W, "cart_audio", "vromb.bin"))
va_pad = 1 << max(16, (len(va) - 1).bit_length())
v1 = rd(os.path.join(rel, "lk-v1.v1"))
info = {
    "version": "beta1",
    "fps": FPS, "cmd_frame": 416,                    # the recording script sends the command at this frame (as the release's probes)
    "release": {**{n: sha(rd(os.path.join(rel, f"lk-{n}"))) for n in ("p1.p1", "p2.p2", "m1.m1", "s1.s1", "c1.c1", "c2.c2")},
                **{n: sha(b) for n, b in cdf.items()}},
    "cart": {"vrom_b_at": va_pad, "vrom_b_len": len(vb), "intro_at": 0x94F300, "v1_len": len(v1), "intro_tile": intro["tile_base"], "tiles": len(ts.data)},
    "sound": {"rate_a": RATE_A, "rate_b": mc["rate"], "effects": effects, "music": mplan},
    "disc_order": cd_order, "ipl": ipl, "cue": cue,
}
assert v1[va_pad + len(vb):0x94F300] == bytes(0x94F300 - va_pad - len(vb)) and v1[0x94F300:0x94F300 + 24320] == rd(os.path.join(I, "adpcma.bin"))
open(os.path.join(out, "lk.json"), "w").write(json.dumps(info, separators=(",", ":")))
print(f"lk.json: {len(effects)} effects ({at} bytes), {len(mplan)} pieces of music, {sum(m['seconds'] for m in mplan):.0f} s of music to record")
