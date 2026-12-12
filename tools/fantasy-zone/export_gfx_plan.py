#!/usr/bin/env python3
"""Export the Fantasy Zone C-ROM "plan" for the web builder: for every tile of the release's C1 / C2, how to make it from the arcade ROMs.
Numbers only: arcade tile codes, pen -> colour index tables, sprite ROM offsets / pitches / line counts, flips. No pixels.

It reads the outputs of neofantzone/recomp/tools/gfx_build.py (recomp/build/gfx: c1.bin, c2.bin, blocks.bin, sprites.bin, sprtiles.bin, logo.bin)
and recomp/build/s16a/logo/strips.txt, finds one source for each tile, then rebuilds C1 / C2 from the plan and the ROMs and checks they are
byte for byte the built ones (and so the release's).

Plan format (little-endian), gfx-plan.bin:
  "FZGP" u32 version 1 | u32 tile count N (tiles 0 and 1 fixed: empty, fallback checker) | u32 image count | u32 c-rom size (each of c1, c2)
  images: per image u8 kind
    kind 0 sprite: u8 bank (bit 7 = the shadow dither), u16 addr (offset word, bit 15 = flip), i16 pitch, u16 lines
    kind 1 logo:   u16 line count, then per line: u16 row, u8 bank, u16 addr, i16 pitch   (later lines on top; one sprite line each)
  tiles 2 .. N-1: per tile u8 kind
    kind 0 block: 4 x (u16 arcade tile code, u32 lut: pen p -> colour index in bits 4p..4p+3)   cells: upper left, upper right, lower left, lower right
    kind 1 image: u16 image, u8 column, u8 row, u8 flips (bit 0 h, bit 1 v)                      the 16x16 region, flipped

usage: export_gfx_plan.py <neofantzone/recomp> <out gfx-plan.bin>
"""
import hashlib, os, struct, sys
import numpy as np

recomp, out = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(recomp, "tools"))
import gfx_build as gb                                    # noqa: E402
import render_s16a as r                                   # noqa: E402

BUILD = os.path.join(recomp, "build")
G = os.path.join(BUILD, "gfx")
rd = lambda n: open(os.path.join(G, n), "rb").read()
c1, c2 = rd("c1.bin"), rd("c2.bin")
gfx = r.Gfx(os.path.normpath(os.path.join(recomp, "..", "rom", "fantzone")))
ntiles = None
src = {}                                                  # tile -> recipe

# ---- the tile count: the last non-empty tile + 1 (the C-ROM is zero-padded after the tiles)
used = len(c1) // 64
while used > 2 and not any(c1[(used - 1) * 64:used * 64]) and not any(c2[(used - 1) * 64:used * 64]):
    used -= 1
tile_px = lambda n: gb.decode_crom_tile(c1[n * 64:n * 64 + 64], c2[n * 64:n * 64 + 64])

# ---- block tiles: any block entry that uses the tile; the lut per cell from the ROM pens and the tile's indices
raw = rd("blocks.bin")
for o in range(0, len(raw), 12):
    k0, k1, k2, k3, v = struct.unpack(">4HI", raw[o:o + 12])
    t = v >> 12
    if t in src:
        continue
    px = tile_px(t)
    cells = []
    for i, w in enumerate((k0 & 0x7FFF, k1, k2, k3)):
        code = w & 0xFFF
        pens = gfx.tiles[code]
        got = px[(i // 2) * 8:(i // 2) * 8 + 8, (i % 2) * 8:(i % 2) * 8 + 8]
        lut = [0] * 8
        for p in range(8):
            m = pens == p
            if m.any():
                vals = set(got[m].tolist())
                assert len(vals) == 1, (t, i, p, vals)
                lut[p] = vals.pop()
        cells.append((code, sum(lut[p] << (4 * p) for p in range(8))))
    src[t] = ("block", cells)

# ---- images: sprite images (sprites.bin), then the logo's (logo.bin + strips.txt)
images = []                                               # ("spr", bank|shadow, addr, pitch, lines) or ("logo", [(row, bank, addr, pitch)])
image_tiles = []                                          # per image: the blob (sprtiles format) offset source

def walk_blob(blob, off, img_index):
    cols, rows = blob[off], blob[off + 1]; p = off + 2
    for c in range(cols):
        first, count = blob[p], blob[p + 1]; p += 2
        for k in range(count):
            v = struct.unpack(">I", blob[p:p + 4])[0]; p += 4
            t, fl = v & 0xFFFFF, (v >> 20) & 3
            if t >= 2 and t not in src:
                src[t] = ("image", img_index, c, first + k, fl)

si, stb = rd("sprites.bin"), rd("sprtiles.bin")
for o in range(0, len(si), 12):
    bank, _, addr, pitch, lines, off = struct.unpack(">BBHhHI", si[o:o + 12])
    images.append(("spr", bank, addr, pitch, lines))
    walk_blob(stb, off, len(images) - 1)

# logo images: rebuild the groups as gfx_build.py does, to know each key's lines
groups = {}
for line in open(os.path.join(BUILD, "s16a", "logo", "strips.txt")):
    ents = [tuple(int(v, 16) if k else int(v) for k, v in enumerate(e.split(":"))) for e in line.split()[1:]]
    for g in gb.strip_groups(ents):
        if len(g) < 4:
            continue
        k = gb.lkey(g)
        pitch = g[0][3] - 0x10000 if g[0][3] & 0x8000 else g[0][3]
        bank = (g[0][5] >> 4) & 7
        t0 = min(e[1] & 0xFF for e in g)
        groups[k] = [((e[1] & 0xFF) - t0, bank, e[4], pitch) for e in g]       # the last group with this key wins, as in gfx_build.py
logo = rd("logo.bin")
for h in range(gb.LSLOTS):
    k, off = struct.unpack(">II", logo[h * 8:h * 8 + 8])
    if k == 0xFFFFFFFF:
        continue
    images.append(("logo", groups[k]))
    walk_blob(logo, off, len(images) - 1)

missing = [t for t in range(2, used) if t not in src]
assert not missing, f"{len(missing)} tiles without a source, first {missing[:5]}"

# ---- rebuild from the plan and the ROMs, compare
def image_px(im):
    if im[0] == "spr":
        _, bank, addr, pitch, lines = im
        img = r.sprite_image(gfx, bank & 0x7F, addr, pitch, lines).astype(np.uint8)
        if bank & 0x80:
            yy, xx = np.indices(img.shape)
            img = ((img > 0) & ((xx + yy) % 2 == 0)).astype(np.uint8)
        return img
    lines = [(row, r.sprite_image(gfx, bank, addr, pitch, 1)[0]) for row, bank, addr, pitch in im[1]]
    img = np.zeros((max(t for t, _ in lines) + 1, max(len(px) for _, px in lines)), np.uint8)
    for t, px in lines:
        row = img[t, :len(px)]
        row[px > 0] = px[px > 0]
    return img

cache = {}
def tile_from(rec):
    if rec[0] == "block":
        px = np.zeros((16, 16), np.uint8)
        for i, (code, lut) in enumerate(rec[1]):
            l = np.array([(lut >> (4 * p)) & 15 for p in range(8)], np.uint8)
            px[(i // 2) * 8:(i // 2) * 8 + 8, (i % 2) * 8:(i % 2) * 8 + 8] = l[gfx.tiles[code]]
        return px
    _, ii, c, rw, fl = rec
    if ii not in cache:
        cache[ii] = image_px(images[ii])
    img = cache[ii]
    reg = np.zeros((16, 16), np.uint8)
    part = img[rw * 16:rw * 16 + 16, c * 16:c * 16 + 16]
    reg[:part.shape[0], :part.shape[1]] = part
    if fl & 1: reg = reg[:, ::-1]
    if fl & 2: reg = reg[::-1, :]
    return reg

t0 = [np.zeros((16, 16), np.uint8), ((np.indices((16, 16)).sum(0) // 4) % 2 + 1).astype(np.uint8)]
b1, b2 = bytearray(), bytearray()
for t in range(used):
    px = t0[t] if t < 2 else tile_from(src[t])
    a, b = gb.encode_crom_tile(px); b1 += a; b2 += b
b1 += bytes(len(c1) - len(b1)); b2 += bytes(len(c2) - len(b2))
ok = bytes(b1) == c1 and bytes(b2) == c2
print(f"tiles {used}, images {len(images)} ({sum(1 for i in images if i[0] == 'logo')} logo); rebuilt from the plan: {'IDENTICAL' if ok else 'DIFFERENT'}")
assert ok

# ---- write
o = bytearray(b"FZGP") + struct.pack("<IIII", 1, used, len(images), len(c1))
for im in images:
    if im[0] == "spr":
        o += struct.pack("<BBHhH", 0, *im[1:])
    else:
        o += struct.pack("<BH", 1, len(im[1]))
        for row, bank, addr, pitch in im[1]:
            o += struct.pack("<HBHh", row, bank, addr, pitch)
for t in range(2, used):
    rec = src[t]
    if rec[0] == "block":
        o += struct.pack("<B", 0) + b"".join(struct.pack("<HI", code, lut) for code, lut in rec[1])
    else:
        o += struct.pack("<BHBBB", 1, *rec[1:])
open(out, "wb").write(o)
print(f"{out}: {len(o)} bytes; c1 sha1 {hashlib.sha1(c1).hexdigest()}, c2 sha1 {hashlib.sha1(c2).hexdigest()}")
