#!/usr/bin/env python3
"""Writes the Smash TV builder's data (public/data/smash-tv) from the port's repository: our own converter, runtime and tables, never game data.
usage: recomp/build/venv/bin/python -I export.py <smash-tv repo> <public/data/smash-tv>
       (that Python has numpy; after recomp/neocd/neocd_build.py: its disc is the release to match)

converter.zip   the port's tools and 68000 sources as they are, the analysis' results the converter reads (addresses and kinds, no code),
                the intro's script (our own), driver.py, packs.py and packs.bin (the results of the search for few palettes), the
                assembled Z80 sound driver without its sample table, the list of the tunes' CD tracks
smash.json      the release's checksums; the settings memory as copies from the program ROM and single numbers"""
import contextlib, hashlib, io, json, os, struct, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
P, OUT = sys.argv[1], sys.argv[2]
rd = lambda *n: open(os.path.join(P, *n), "rb").read()
os.makedirs(OUT, exist_ok=True)
sha = lambda b: hashlib.sha1(b).hexdigest()
FILES = ["recomp/tools/" + n for n in ("tms2m68k.py", "gfx_build.py", "gfx_pack.py", "gfx_rom.py", "tms_runtime.s", "tms_lowconv.s")]
FILES += ["recomp/neocd/" + n for n in ("neocd_build.py", "neo_rt.s", "neo_hooks.s", "neo_hwhooks.s", "neo_obj.s", "neo_menu.s", "intro.s", "snd_build.py", "snd_z80.s")]
FILES += ["recomp/runtime/neo_disp.s", "recomp/build/routines_hw.json", "recomp/build/intro/intro.bin", "recomp/build/intro/intro.json"]

# the search for few palettes: what this build of the graphics asks for, in its order
sys.path[:0] = [HERE, os.path.join(P, "recomp", "tools")]
import gfx_build                                                                # noqa: E402
from packs import Packs, encode                                                  # noqa: E402
asked, whole, cached = {}, set(), gfx_build.pack_cached
def ask(cell_sets, known):
    key = tuple(sorted(set(cell_sets)))
    if sys._getframe(1).f_code.co_name != "families":
        whole.add(key)
    asked[key] = cell_sets, cached(cell_sets, known)
    return asked[key][1]
gfx_build.pack_cached = ask
with tempfile.TemporaryDirectory(dir=OUT) as t, contextlib.redirect_stdout(io.StringIO()):
    gfx_build.build(t)
packs = b"".join(encode(*a) if k in whole else bytes([255, len(a[1][0])]) for k, a in asked.items())
again = Packs(packs)
for k, (cells, result) in asked.items():
    got = again(cells)
    assert got == result if k in whole else len(got[0]) == len(result[0])
print("palettes: %d pictures and %d questions, %d KB" % (len(whole), len(asked) - len(whole), len(packs) >> 10))

z = io.BytesIO()
with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as f:
    def put(name, data):
        i = zipfile.ZipInfo(name, (2026, 12, 29, 12, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED
        f.writestr(i, data)
    for n in FILES:
        put(n, rd(n))
    fm = json.loads(rd("recomp/build/fieldmap_hw.json"))      # only what tms2m68k.py and neocd_build.py read
    put("recomp/build/fieldmap_hw.json", json.dumps({k: fm[k] for k in
        ("words", "sites", "narrow_typed_sites", "hw_sites", "byte_aligned_sites", "odd_sites", "even_sites")}, separators=(",", ":")))
    for n in ("driver.py", "packs.py"):
        put(n, open(os.path.join(HERE, n), "rb").read())
    put("packs.bin", packs)
    drv = bytearray(rd("recomp/build/snd/out/SMZ80.Z80"))      # the sound driver (snd_z80.s) without its table of the samples
    drv[0x1000:0x2000] = bytes(0x1000)
    put("snd_z80.bin", bytes(drv))
    put("snd68k.inc", rd("recomp/build/snd/out/snd68k.inc"))
open(os.path.join(OUT, "converter.zip"), "wb").write(z.getvalue())

# the settings memory (high scores, options): runs of the program ROM where there are any, else the numbers
rom = rd("recomp/build/rom/prog5.bin")
nv = rd("recomp/build/nvram/smashtv5/nvram")
words = [nv[0x2000 * p + 2 * k] | nv[0x2000 * p + 2 * k + 1] << 8 for p in range(4) for k in range(0x800)]
cm = bytes(w if w < 256 else 0 for w in words)            # (one byte a word but for the "initialized" mark)
cmos, i = [], 0
while i < len(cm):
    if not cm[i]:
        i += 1
        continue
    n = 3
    while i + n < len(cm) and rom.find(cm[i:i + n + 1]) >= 0 and cm[i + n - 1:i + n + 2] != b"\0\0\0":
        n += 1
    at = rom.find(cm[i:i + n])
    if n >= 4 and at >= 0 and any(cm[i + 1:i + n]):
        cmos.append([i, n, at]); i += n
    elif cmos and isinstance(cmos[-1][2], list) and cmos[-1][0] + cmos[-1][1] == i:
        cmos[-1][1] += 1; cmos[-1][2].append(cm[i]); i += 1
    else:
        cmos.append([i, 1, [cm[i]]]); i += 1

# the disc's files, from its directory
raw = rd("recomp/build/neocd/smash.bin")
img = b"".join(raw[s + 16:s + 16 + 2048] for s in range(0, len(raw), 2352))
files, o = {}, 20 * 2048
while img[o]:
    n = img[o + 33:o + 33 + img[o + 32]].decode("latin1")
    if len(n) > 1:
        lba, size = struct.unpack_from("<I", img, o + 2)[0], struct.unpack_from("<I", img, o + 10)[0]
        files[n.split(";")[0]] = sha(img[lba * 2048:lba * 2048 + size])
    o += img[o]
info = {"cmos": cmos, "cmosWords": [[k, w] for k, w in enumerate(words) if w > 255], "release": dict(files, **{"smash.bin": sha(raw), "smash.cue": sha(rd("recomp/build/neocd/smash.cue"))})}
json.dump(info, open(os.path.join(OUT, "smash.json"), "w"), separators=(",", ":"))
print("converter.zip %d KB; settings: %d copies, %d numbers; %d files on the disc" % (
    len(z.getvalue()) >> 10, sum(isinstance(c[2], int) for c in cmos), sum(c[1] for c in cmos if not isinstance(c[2], int)), len(files)))
