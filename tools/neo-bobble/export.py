#!/usr/bin/env python3
"""Export what the Neo Bobble builder hosts, from a neo-bobble release build (x68k_neocd_build.py ... --sound --conv), and check it.

Hosted (our own code and numbers only; the game's data comes from the player's disk image in the browser):
  prog-head.bin   X68PROG.PRG 0x000000-0x000FFF: vectors, glue (start-up, DOS/IOCS stand-ins), the file directory without the names
  conv-code.bin   X68PROG.PRG 0x05D000-0x05E3FF: the vblank converter's code (its tables are made from the disk: playfield.ts)
  img-patch.bin   the bytes of the game image (b.x at 0x7E070, relocated) that the port changes: hardware addresses -> shadow RAM,
                  jumps into the converter. Records: u32 offset in the image, u16 length, bytes; ends with offset 0xFFFFFFFF
  z80.bin         X68Z80.Z80 up to the intro's table entry (the port's Z80 driver), effect table (0x300-0x4FF) zeroed: made from the recordings
  intro.prg       X68INTRO.PRG (the intro player + its script)
  bobble.json     numbers: file layout, IPL, sound plan, and the release's checksums for the tests

usage: export.py <neo-bobble/recomp> <release build dir with x68.bin> <out dir>
"""
import hashlib, json, os, struct, sys

recomp, build, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
sha = lambda b: hashlib.sha1(b).hexdigest()

# ---- the disc's files, read back from the raw data track
raw = open(os.path.join(build, "x68.bin"), "rb").read()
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
print("disc files (in load order on the disc):", order)

prg = files["X68PROG.PRG"]
BASE, FILES_A, CONV, CODE_AREA = 0x7E070, 0x1000, 0x5D000, 0x1400
assert len(prg) == 0x100000

# ---- b.x relocated as the build does it
d = open(os.path.join(recomp, "work", "files2", "b.x"), "rb").read()
tsz, dsz, bss, rsz = struct.unpack(">IIII", d[12:28])
img = bytearray(d[64:64 + tsz + dsz]); rel = d[64 + tsz + dsz:64 + tsz + dsz + rsz]
pos = off = 0
while pos + 2 <= len(rel):
    w = struct.unpack(">H", rel[pos:pos + 2])[0]; pos += 2
    if w == 1: w = struct.unpack(">I", rel[pos:pos + 4])[0]; pos += 4
    off += w; img[off:off + 4] = struct.pack(">I", (struct.unpack(">I", img[off:off + 4])[0] + BASE) & 0xFFFFFFFF)
fin = prg[BASE:BASE + len(img)]
runs, i = [], 0
while i < len(img):
    if fin[i] == img[i]: i += 1; continue
    j = i
    while j < len(img) and (fin[j] != img[j] or (j + 1 < len(img) and fin[j + 1] != img[j + 1] and j + 1 - i < 8)): j += 1
    runs.append((i, bytes(fin[i:j]))); i = j
patch = b"".join(struct.pack(">IH", o, len(b)) + b for o, b in runs) + b"\xff\xff\xff\xff"
assert all(v == 0 for v in prg[BASE + len(img):]), "something after the game image"
print(f"image patch: {len(runs)} runs, {sum(len(b) for _, b in runs)} bytes")

# ---- the file directory in prog-head: name[16], address, size
dirent = []
for k in range(64):
    e = prg[0x900 + 24 * k:0x900 + 24 * k + 24]
    if not e[0]: break
    dirent.append((e[:16].rstrip(b"\0").decode(), *struct.unpack(">II", e[16:24])))
print("directory:", len(dirent), "files")

# ---- tables made from the disk: their extent (checked by playfield-test)
meta = json.load(open(os.path.join(recomp, "work", "pfneo", "pf_meta.json")))
tables = open(os.path.join(recomp, "work", "pfneo", "pf_tables.bin"), "rb").read()
assert prg[CONV + CODE_AREA:CONV + CODE_AREA + len(tables)] == tables
assert all(v == 0 for v in prg[CONV + CODE_AREA + len(tables):BASE]), "something after the tables"

# ---- Z80 driver
z = files["X68Z80.Z80"]
zend = 0x508
assert all(v == 0 for v in z[zend:]), "driver longer than expected"
zb = bytearray(z[:zend]); table = bytes(zb[0x300:0x500]); zb[0x300:0x500] = bytes(0x200)

# ---- sound plan (from the recordings' analysis in neo-bobble work/play: cut points and lengths, no audio)
segs = json.load(open(os.path.join(recomp, "work", "play", "snd4", "segments.json")))
summ = json.load(open(os.path.join(recomp, "work", "play", "snd3", "clean_summary.json")))
rep = json.load(open(os.path.join(recomp, "work", "sound", "report.json")))
effects = {c: round(summ[c]["dur"], 4) for c in rep["effects"]}
music = {h: {"type": v["type"], "a": v.get("a"), "b": v.get("b")} for h, v in sorted(segs.items())}
# the release's music gain (x68k_sound_build.py: the loudest part peaks at -1 dB); the builder uses this number, so each track can be
# written as soon as its recording is in
import re, wave
import numpy as np
peak = 0.0
for h, v in segs.items():
    w = wave.open(os.path.join(recomp, "work", "play", "snd4", f"c{h}.wav"))
    dd = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").reshape(-1, w.getnchannels())[:, 0].astype(np.float32)
    t = float(re.findall(r"INJ t=([\d.]+)", open(os.path.join(recomp, "work", "play", "snd4", f"c{h}.log")).read())[-1])
    dd = dd - np.median(dd[int((t - 3) * 48000):int(t * 48000)]); dd = dd[int(t * 48000):]
    for key in ("a", "b"):
        if v.get(key):
            a, b = v[key]
            tail = dd[b:b + 10 * 48000] if v["type"] == "loop" else np.zeros(1, np.float32)
            peak = max(peak, float(np.abs(dd[a:b]).max()), float(np.abs(tail).max()))
music_gain = 0.89 * 32767 / peak
print(f"music gain {music_gain:.6f}")

ipl = files["IPL.TXT"].decode().split("\r\n")[:-1]
head = bytearray(prg[:FILES_A])
for k in range(len(dirent)): head[0x900 + 24 * k:0x900 + 24 * k + 16] = bytes(16)   # the game's file names: the builder writes them from bobble.json
open(os.path.join(out, "prog-head.bin"), "wb").write(head)
open(os.path.join(out, "conv-code.bin"), "wb").write(prg[CONV:CONV + CODE_AREA])
open(os.path.join(out, "img-patch.bin"), "wb").write(patch)
open(os.path.join(out, "z80.bin"), "wb").write(bytes(zb))
open(os.path.join(out, "intro.prg"), "wb").write(files["X68INTRO.PRG"])
info = {
    "base": BASE, "files_at": FILES_A, "conv_at": CONV, "code_area": CODE_AREA, "image_bytes": len(img),
    "directory": dirent, "big": "pls.dt", "big_at": 0x190000,
    "playfield": meta, "tables_bytes": len(tables),
    "spr_bytes": len(files["X68SPR0.SPR"]), "intro_tile": 0xB00, "intro_pcm": 0x60000, "pcm_bytes": len(files["X68PCM.PCM"]),
    "ipl": [l.split(",") for l in ipl], "disc_order": order,
    "sound": {"effects": effects, "music": music, "gain": 2.4, "music_gain": music_gain, "cap": 4.0, "rate_a": 18518, "fps": 55.5, "boot_frame": 2700, "cue_frame": 2940},
    "release": {n: sha(b) for n, b in files.items()} | {"z80_table": sha(table), "tables": sha(tables), "x68.bin": sha(raw)},
}
json.dump(info, open(os.path.join(out, "bobble.json"), "w"), indent=1)
print("wrote", out, {n: os.path.getsize(os.path.join(out, n)) for n in os.listdir(out)})
