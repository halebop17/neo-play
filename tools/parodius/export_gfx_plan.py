#!/usr/bin/env python3
"""Export the Parodius graphics "plan" for the web builder: for every tile of the beta1 release's C1 / C2 and S1, how to make it from
the arcade ROMs. Numbers only: arcade tile codes, pen -> colour index tables, sprite codes and their scaled placements. No pixels.

It reads the outputs of parodiusaes/recomp/tools/gfx_build.py (recomp/build/gfx: c1.bin, c2.bin, s1.bin, blocks.bin, enl.bin, fixmap.bin,
gfx.json), finds one source for each tile, then rebuilds C1 / C2 / S1 from the plan and the ROMs and checks they are byte for byte the
built ones (and the release's).

C-ROM layout (gfx_build.py build): tile 0 empty; tiles 1 .. 8192 the K053245 sprite tiles as they are (pixel = pen); then the 16x16
blocks of layers A and B and the FIX patch blocks (four K052109 cells each, pens mapped to colour indexes); then the enlarged sprites,
pre-scaled (tiles column by column); the rest is zero.

Plan format (little-endian), gfx-plan.bin:
  "PDGP" u32 version 1 | u32 C-ROM size (each of c1, c2) | u32 sprite tiles S (tiles 1 .. S) | u32 block tiles B (tiles S+1 .. S+B)
  | u32 enlarged images E | u32 FIX codes F
  blocks: per tile 4 x (u16 cell: K052109 tile code | flip Y << 15, u32 lut lo, u32 lut hi: pen p -> colour index in bits 4p..4p+3)
          cells upper left, upper right, lower left, lower right
  enlarged: per image u8 columns, u8 rows, u8 draws, then per draw u16 sprite code, u8 flips (bit 0 x, bit 1 y), i16 x, i16 y,
            u16 width, u16 height (render_k.py sprite_geom tiles, relative to the image's top left; later draws on top)
  FIX: F x u16 K052109 tile code (S-ROM tile 2 + i; tile 0 empty, tile 1 solid pen 1)

usage: export_gfx_plan.py <parodiusaes/recomp> <rom dir (parodius.zip unpacked)> <out gfx-plan.bin>
"""
import hashlib, json, os, struct, sys
import numpy as np

recomp, romdir, out = sys.argv[1:4]
sys.path.insert(0, os.path.join(recomp, "tools"))
import gfx_build as gb                                    # noqa: E402
import render_k as R                                      # noqa: E402

G = os.path.join(recomp, "build", "gfx")
rd = lambda n: open(os.path.join(G, n), "rb").read()
c1, c2, s1 = rd("c1.bin"), rd("c2.bin"), rd("s1.bin")
rep = json.load(open(os.path.join(G, "gfx.json")))


class Z:                                                  # render_k.load_gfx reads a zip; give it the unpacked folder
    def __init__(self, d): self.d = d
    def read(self, n): return open(os.path.join(self.d, n), "rb").read()


R.zipfile.ZipFile = Z
gfx = R.load_gfx(romdir)
S = rep["sprite_tiles"]; BASE = rep["block_base"]; NB = rep["block_tiles"]; USED = rep["crom_tiles_used"]
assert BASE == 1 + S
tile_px = lambda n: gb.decode_crom_tile(c1[n * 64:n * 64 + 64], c2[n * 64:n * 64 + 64])

# ---- blocks: one source entry per tile, and per cell the pen -> index table the tile shows
bl = rd("blocks.bin")
src = {}
for o in range(0, len(bl), 24):
    k0, a, b, c, d, res = struct.unpack_from(">I4II", bl, o)
    t = res >> 12
    src.setdefault(t, (a, b, c, d))
assert sorted(src) == list(range(BASE, BASE + NB)), "block tiles are not one run"
blocks = bytearray()
for t in range(BASE, BASE + NB):
    px = tile_px(t)
    for i, ck in enumerate(src[t]):
        y, x = 8 * (i >> 1), 8 * (i & 1)
        pen = gb.cell_pixels(gfx, ck); got = px[y:y + 8, x:x + 8]
        lut = [0] * 16
        for p in range(16):
            v = set(got[pen == p].tolist())
            assert len(v) <= 1, f"tile {t}: pen {p} shows as {v}"
            if v: lut[p] = v.pop()
        assert lut[0] == 0
        L = sum(v << (4 * p) for p, v in enumerate(lut))
        blocks += struct.pack("<HII", ck & 0xFFFF, L & 0xFFFFFFFF, L >> 32)

# ---- enlarged sprites: the draws of each image, from the same geometry as gfx_build.py enl_render
enl = rd("enl.bin")
words = {k: w for k, w in gb.enumerate_enlarged([os.path.join(recomp, c) for c in rep["captures"]]).items()}
imgs = bytearray(); t_next = BASE + NB; E = 0
for o in range(0, len(enl), 20):
    code, sf, zx, zy, t0, ncol, nrow, dx, dy = struct.unpack_from(">4HI2H2h", enl, o)
    assert t0 == t_next, (t0, t_next)
    w0, cw, wzy, wzx, colw = words[(code, sf, zx, zy)]
    st = R.State(); spr = np.zeros(0x400, np.int64)
    spr[0:8] = [w0 | 0x8000, cw, 0x100, 0x100, wzy, wzx, colw, 0]
    st.spr = spr; st.r244 = [0, 0, 0, 0, 0, gb.SPR_R5] + [0] * 10
    g = R.sprite_geom(st, 0)
    tl = [x for x in g["tiles"] if x[5] >= 1 and x[6] >= 1]
    x0 = min(x[3] for x in tl); y0 = min(x[4] for x in tl)
    assert len(tl) < 256 and ncol < 256 and nrow < 256
    imgs += struct.pack("<3B", ncol, nrow, len(tl))
    for (c, fx, fy, sx, sy, zw, zh) in tl:
        imgs += struct.pack("<HBhhHH", c % gfx.sprites.shape[0], int(fx) | int(fy) << 1, sx - x0, sy - y0, zw, zh)
    t_next += ncol * nrow; E += 1
assert t_next == USED, (t_next, USED)

# ---- FIX: S-ROM tile 2 + i = K052109 code
fm = np.frombuffer(rd("fixmap.bin"), ">u2")
codes = [0] * int(fm.max() - 1)
for c in np.nonzero(fm)[0]: codes[int(fm[c]) - 2] = int(c)
assert all(codes)

plan = (b"PDGP" + struct.pack("<6I", 1, len(c1), S, NB, E, len(codes)) + bytes(blocks) + bytes(imgs)
        + struct.pack(f"<{len(codes)}H", *codes))
open(out, "wb").write(plan)

# ---- check: rebuild from the plan as the JS port does (src/builders/parodius/gfx.ts)
o1, o2 = bytearray(len(c1)), bytearray(len(c2))
put = lambda t, px: (o1.__setitem__(slice(t * 64, t * 64 + 64), gb.encode_crom_tile(px)[0]),
                     o2.__setitem__(slice(t * 64, t * 64 + 64), gb.encode_crom_tile(px)[1]))
for c in range(S): put(1 + c, gfx.sprites[c])
p = 0
for t in range(BASE, BASE + NB):
    px = np.zeros((16, 16), np.uint8)
    for i in range(4):
        ck, lo, hi = struct.unpack_from("<HII", blocks, p); p += 10
        L = lo | hi << 32
        lut = np.array([(L >> (4 * k)) & 15 for k in range(16)], np.uint8)
        y, x = 8 * (i >> 1), 8 * (i & 1)
        px[y:y + 8, x:x + 8] = lut[gb.cell_pixels(gfx, ck)]
    put(t, px)
p = 0; t = BASE + NB
for _ in range(E):
    ncol, nrow, nd = struct.unpack_from("<3B", imgs, p); p += 3
    img = np.zeros((nrow * 16, ncol * 16), np.uint8)
    for _ in range(nd):
        c, f, sx, sy, zw, zh = struct.unpack_from("<HBhhHH", imgs, p); p += 11
        src_ = gfx.sprites[c]
        dx = (16 << 16) // zw; dy = (16 << 16) // zh
        srcx, ddx, srcy, ddy = 0, dx, 0, dy
        if f & 1: srcx = (zw - 1) * dx; ddx = -dx
        if f & 2: srcy = (zh - 1) * dy; ddy = -dy
        xs = (srcx + ddx * np.arange(zw)) >> 16; ys = (srcy + ddy * np.arange(zh)) >> 16
        pen = src_[ys[:, None], xs[None, :]]
        D = img[sy:sy + zh, sx:sx + zw]
        D[pen != 0] = pen[pen != 0]
    for cx in range(ncol):
        for ry in range(nrow):
            put(t, img[ry * 16:ry * 16 + 16, cx * 16:cx * 16 + 16]); t += 1
assert bytes(o1) == c1 and bytes(o2) == c2, "the plan does not rebuild C1 / C2"
os1 = bytearray(len(s1)); os1[32:64] = gb.encode_srom_tile(np.ones((8, 8), np.uint8))
for i, c in enumerate(codes): os1[(2 + i) * 32:(3 + i) * 32] = gb.encode_srom_tile(gfx.tiles[c])
assert bytes(os1) == s1, "the plan does not rebuild S1"
sh = lambda b: hashlib.sha1(b).hexdigest()
print(f"plan {len(plan)} bytes: {S} sprite tiles, {NB} block tiles, {E} enlarged images, {len(codes)} FIX codes -> {out}")
print(f"c1 {sh(c1)}\nc2 {sh(c2)}\ns1 {sh(s1)}")
