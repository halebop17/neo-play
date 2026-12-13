#!/usr/bin/env python3
"""Export the Fantasy Zone P-ROM patch for the web builder: how to make the release's P1 from the player's arcade ROMs.

The P1 (1 MB) is the arcade program relocated and patched (reloc.py), plus the port's own glue code and tables (neo_build.py: palette plans,
colour table, block / sprite hashes, sprite column layouts). The patch copies every stretch of at least MIN bytes that the arcade ROMs hold,
fills runs of one byte, and carries the rest (the port's own bytes) as literals. Before writing, it applies the patch and checks the result
is byte for byte the release's P1, and that no literal run holds MIN or more bytes in a row from any arcade ROM.

Source: the merged 68000 program (epr-7385a.43/epr-7382a.26, epr-7386a.42/epr-7383a.25, epr-7387.41/epr-7384.24, even/odd bytes
interleaved, 192 KB), then the other recipe ROMs one after the other in the order of SOURCES below.
Target: P1 in plain 68000 byte order (the release zip stores it with its words byte-swapped, MAME's load16_word_swap layout).

Patch format, p1-patch.bin:
  "FZPP" u32 version 1 | u32 target size | 20 bytes target SHA-1 | u32 op stream size | op stream, raw-deflated
  op stream, ops in target order until the end:
    0x00 varint n, n bytes              literal
    0x01 varint zigzag(src - last), varint n     copy n bytes from source offset src; last = end of the previous copy (starts at 0)
    0x02 u8 byte, varint n              fill
  varint: 7 bits per byte, low first, top bit set = more follows

usage: export_p1_patch.py <rom dir (the recipe ROMs, as named in the MAME set)> <release fz-p1.p1 (from fzneo.zip)> <out p1-patch.bin>

--base: the Neo Geo CD program (prog-patch.bin), made from the release's P1 instead of the arcade ROMs:
  export_p1_patch.py <rom dir> <FZPROG.PRG (from the release fz.bin, plain byte order)> <out prog-patch.bin> --base <release fz-p1.p1>
  The source is then P1 in plain byte order (the builder has it already, checked); the target is read as it is (not word-swapped).
  The CD program is P1 with other interrupt vectors and the CD glue, so the patch is mostly copies. Literals are still checked
  against the arcade ROMs.
"""
import collections, hashlib, os, struct, sys, zlib

PAIRS = [("epr-7385a.43", "epr-7382a.26"), ("epr-7386a.42", "epr-7383a.25"), ("epr-7387.41", "epr-7384.24")]
SOURCES = ["epr-7388.95", "epr-7389.94", "epr-7390.93", "epr-7396.11", "epr-7392.10", "epr-7397.18", "epr-7393.17",
           "epr-7398.24", "epr-7394.23", "epr-7535a.12"]
MIN = 6           # shortest copy; shorter stretches stay literals (also the leak bound checked below)
FILL = 12         # shortest fill run

args = sys.argv[1:]
base = None
if "--base" in args:
    k = args.index("--base"); base = args[k + 1]; del args[k:k + 2]
romdir, relp1, out = args
unswap = lambda z: bytes(b for pair in zip(z[1::2], z[0::2]) for b in pair)
rom = lambda n: open(os.path.join(romdir, n), "rb").read()
src = bytearray()
for hi, lo in PAIRS:
    for a, b in zip(rom(hi), rom(lo)):
        src += bytes((a, b))
for n in SOURCES:
    src += rom(n)
src = bytes(src)
z = open(relp1, "rb").read()
T = z if base else unswap(z)

leakidx = set(src[i:i + MIN] for i in range(len(src) - MIN + 1))    # the arcade ROMs: no literal may hold MIN bytes from them
if base:
    src = unswap(open(base, "rb").read())
idx = collections.defaultdict(list)
for i in range(len(src) - MIN + 1):
    idx[src[i:i + MIN]].append(i)


def match(i, p):
    n = 0
    while i + n < len(T) and p + n < len(src) and T[i + n] == src[p + n]:
        n += 1
    return n


ops = []          # ("L", bytes) | ("C", src, n) | ("F", byte, n)
lit = bytearray()
i, last = 0, 0
while i < len(T):
    j = i
    while j < len(T) and T[j] == T[i]:
        j += 1
    best, bp = 0, 0
    cands = idx.get(T[i:i + MIN], ())
    for p in cands[-400:]:
        n = match(i, p)
        if n > best or (n == best and p == last):          # on a tie, the copy that continues the previous one (cheaper offset)
            best, bp = n, p
    if j - i >= FILL and j - i >= best:
        if lit: ops.append(("L", bytes(lit))); lit = bytearray()
        ops.append(("F", T[i], j - i)); i = j
    elif best >= MIN:
        if lit: ops.append(("L", bytes(lit))); lit = bytearray()
        ops.append(("C", bp, best)); i += best; last = bp + best
    else:
        lit.append(T[i]); i += 1
if lit:
    ops.append(("L", bytes(lit)))


def varint(v):
    o = bytearray()
    while True:
        b = v & 0x7F; v >>= 7
        if v:
            o.append(b | 0x80)
        else:
            o.append(b); return bytes(o)


stream = bytearray()
last = 0
for op in ops:
    if op[0] == "L":
        stream += b"\x00" + varint(len(op[1])) + op[1]
    elif op[0] == "C":
        d = op[1] - last
        stream += b"\x01" + varint(d * 2 if d >= 0 else -d * 2 - 1) + varint(op[2]); last = op[1] + op[2]
    else:
        stream += b"\x02" + bytes((op[1],)) + varint(op[2])

# ---- check: apply the patch as the JS port does (src/builders/fantasy-zone/prom.ts)
got = bytearray()
last = 0
for op in ops:
    if op[0] == "L": got += op[1]
    elif op[0] == "C": got += src[op[1]:op[1] + op[2]]
    else: got += bytes((op[1],)) * op[2]
assert bytes(got) == T, "the patch does not rebuild P1"

# ---- leak check: no literal run holds MIN or more bytes in a row from the source
leaks = sum(1 for op in ops if op[0] == "L" for k in range(len(op[1]) - MIN + 1) if op[1][k:k + MIN] in leakidx)
assert not leaks, f"{leaks} literal windows found in the arcade ROMs"

c = zlib.compressobj(9, zlib.DEFLATED, -15)
body = c.compress(bytes(stream)) + c.flush()
with open(out, "wb") as f:
    f.write(b"FZPP" + struct.pack("<II", 1, len(T)) + hashlib.sha1(T).digest() + struct.pack("<I", len(stream)) + body)
n = collections.Counter()
for op in ops:
    n[op[0]] += len(op[1]) if op[0] == "L" else op[2]
print(f"{'CD program' if base else 'P1'} {hashlib.sha1(T).hexdigest()} (release zip {hashlib.sha1(z).hexdigest()}): copied {n['C']}, filled {n['F']}, literal {n['L']} bytes;"
      f" {len(ops)} ops, stream {len(stream)}, file {36 + len(body)} bytes -> {out}")
