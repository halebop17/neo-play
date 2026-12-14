#!/usr/bin/env python3
"""Export a Parodius cartridge file patch for the web builder: how to make the beta1 release's P1 (or M1) from the player's
parodius.zip. A copy of tools/fantasy-zone/export_p1_patch.py with the Parodius ROMs as the source; the format (FZPP) and the checks
are the same: every stretch of at least MIN bytes the arcade ROMs hold is copied from them, runs of one byte are filled, the rest
(the port's own bytes: translated code, tables) is carried as literals. Before writing it rebuilds the target from the patch and
checks it byte for byte, and that no literal holds MIN bytes in a row from any arcade ROM.

Source: the ROMs of MAME's parodius set one after the other in the order of SOURCES below.
Target: pdx-p1.p1 from the release's MAME zip (words byte-swapped there: read back to plain 68000 order), or with --plain a
file as it is (pdx-m1.m1).

Patch format: see tools/fantasy-zone/export_p1_patch.py (src/builders/fantasy-zone/prom.ts applies it).

usage: export_patch.py <rom dir (parodius.zip unpacked)> <target> <out .bin> [--plain]
"""
import collections, hashlib, os, struct, sys, zlib

PAIRS = []
SOURCES = ["955l01.bin", "955l02.bin", "955e03.bin", "955d04.bin", "955d05.bin", "955d06.bin", "955d07.bin", "955d08.bin"]
MIN = 6           # shortest copy; shorter stretches stay literals (also the leak bound checked below)
FILL = 12         # shortest fill run

args = sys.argv[1:]
base = None
plain = "--plain" in args
if plain: args.remove("--plain")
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
T = z if base or plain else unswap(z)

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
