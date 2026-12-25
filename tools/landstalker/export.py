#!/usr/bin/env python3
"""export.py <neo-landstalker/recomp> : the data of the Landstalker builder, from the finished build in recomp/work (after sound/build.py and port/release.py).
  public/data/landstalker/p-patch.bin    the program: copies from the player's ROM + the port's own bytes (FZPP, as Fantasy Zone's; prom.ts applies it)
  public/data/landstalker/gfx-plan.bin   which piece of the original's graphics goes where (numbers only; gfx.ts)
  public/data/landstalker/m1.bin         the sound program (the port's own) with its table
  src/builders/landstalker/build.json    addresses of the graphics in the ROM, where the sounds are cut (sound/cuts.json), SHA-1 of the release's files
Run with the Python of recomp/work/venv. Checks: every tile is rebuilt from the plan; no literal of the patch holds MIN bytes in a row from the ROM."""
import collections, glob, hashlib, json, os, re, struct, sys, zlib
import numpy as np
os.nice(15)
R = os.path.realpath(sys.argv[1]); HERE = os.path.dirname(os.path.abspath(__file__)); N = os.path.normpath(HERE + '/../..')
OUT, SRC = N + '/public/data/landstalker', N + '/src/builders/landstalker'
for d in (OUT, SRC):
    os.makedirs(d, exist_ok=True)
sys.path[:0] = [R + '/port', R + '/tools/neotext', R + '/tools']
import frames, screens, gametext as G, sym
W = R + '/work'
D = W + '/rebuild/assets_packed/graphics/'
ROM = open(W + '/landstalker_us.bin', 'rb').read()
sha = lambda b: hashlib.sha1(b).hexdigest()
MIN, FILL = 6, 12
INTRO = 0xFC00


def cart():
    g = open(W + '/release/NEO/landstalker.neo', 'rb').read(); at = 4096; r = []
    for n in struct.unpack('<6I', g[4:28]):
        r.append(g[at:at + n]); at += n
    P, S, M, V, _, C = r; P = bytearray(P); P[0::2], P[1::2] = P[1::2], P[0::2]
    return bytes(P), S, M, V, C


P, S, M, V, C = cart()
C1, C2 = C[0::2], C[1::2]


# ---- program
def patch(src, T):
    idx = collections.defaultdict(list)
    for i in range(len(src) - MIN + 1):
        idx[src[i:i + MIN]].append(i)

    def match(i, p):
        n = 0
        while T[i + n:i + n + 64] == src[p + n:p + n + 64] and i + n + 64 <= len(T) and p + n + 64 <= len(src): n += 64
        while i + n < len(T) and p + n < len(src) and T[i + n] == src[p + n]: n += 1
        return n
    ops = []; lit = bytearray(); i = last = 0

    def flush():
        nonlocal lit
        if lit: ops.append(('L', bytes(lit))); lit = bytearray()
    while i < len(T):
        j = i
        while j < len(T) and T[j] == T[i]: j += 1
        best = bp = 0; c = idx.get(T[i:i + MIN], ()); c = c[-200:] if len(c) > 200 else c
        for p in ([last] if last + MIN <= len(src) else []) + list(c):
            n = match(i, p)
            if n > best: best, bp = n, p
        if j - i >= FILL and j - i >= best: flush(); ops.append(('F', T[i], j - i)); i = j
        elif best >= MIN: flush(); ops.append(('C', bp, best)); i += best; last = bp + best
        else: lit.append(T[i]); i += 1
    flush(); return ops


def varint(v):
    o = bytearray()
    while v > 127: o.append(v & 127 | 128); v >>= 7
    o.append(v); return bytes(o)


def deflate(b):
    z = zlib.compressobj(9, zlib.DEFLATED, -15); return z.compress(b) + z.flush()


def fzpp(ops, T):
    b = bytearray(); last = 0
    for o in ops:
        if o[0] == 'L': b += b'\0' + varint(len(o[1])) + o[1]
        elif o[0] == 'F': b += bytes([2, o[1]]) + varint(o[2])
        else: d = o[1] - last; b += b'\1' + varint(d * 2 if d >= 0 else -d * 2 - 1) + varint(o[2]); last = o[1] + o[2]
    return struct.pack('<4sII', b'FZPP', 1, len(T)) + hashlib.sha1(T).digest() + struct.pack('<I', len(b)) + deflate(bytes(b))


ops = patch(ROM, P)
have = {ROM[i:i + MIN] for i in range(len(ROM) - MIN + 1)}
lit = [o[1] for o in ops if o[0] == 'L']
bad = [x for x in lit for i in range(len(x) - MIN + 1) if x[i:i + MIN] in have and len(set(x[i:i + MIN])) > 1]
print('patch: own bytes', sum(map(len, lit)), 'copied', sum(o[2] for o in ops if o[0] == 'C'), 'literals that hold ROM bytes', len(bad))
assert not bad
open(OUT + '/p-patch.bin', 'wb').write(fzpp(ops, P))


# ---- graphics: the finished tiles
def neo16(C):
    a = np.frombuffer(C, np.uint8).reshape(-1, 2, 16, 4); o = np.zeros((len(a), 16, 16), np.uint8)
    for h, x0 in ((0, 8), (1, 0)):
        for k, pl in enumerate((0, 2, 1, 3)):
            o[:, :, x0:x0 + 8] |= ((a[:, h, :, k][:, :, None] >> np.arange(8) & 1) << pl).astype(np.uint8)
    return o


T = neo16(C[:INTRO * 128])
f = np.frombuffer(S, np.uint8).reshape(-1, 4, 8); F = np.zeros((4096, 8, 8), np.uint8)
for k, x in enumerate((4, 6, 0, 2)):
    F[:, :, x] = f[:, k] & 15; F[:, :, x + 1] = f[:, k] >> 4
E = {m[1]: int(m[2].replace('$', '0x'), 0) for m in re.finditer(r'^(\w+): equ (\$?[0-9A-Fa-f]+)$', open(W + '/port/neo-all.asm').read(), re.M)}
nib = lambda b: np.stack([np.frombuffer(b, np.uint8) >> 4, np.frombuffer(b, np.uint8) & 15], 1).reshape(-1)


# ---- the sources: every graphics file of the original by its address. kind 0 = 4 bit tiles (bytes), 1 = packed (LZ77), 2 = tiles of a figure, 3 = 1 bit (bytes), 4 = 2 bit (bytes)
def unpack(at, kind, n):
    if kind == 1: return nib(frames.lz77(ROM, at)[0])
    if kind == 2: return nib(frames.parse(ROM[at:at + 0x4000])[2])
    b = ROM[at:at + n]
    if kind == 0: return nib(b)
    x = np.unpackbits(np.frombuffer(b, np.uint8))
    return x if kind == 3 else x[0::2] * 2 + x[1::2]


def find(p):
    b = open(p, 'rb').read(); i = ROM.find(b); assert i >= 0, p
    return i, len(b)


sources, figures = [], []
for p in sorted(glob.glob(D + 'sprites/*.frm')):
    at, n = find(p); figures.append(at); sources.append((at, 2, 0))
for r, _, fs in sorted(os.walk(D)):
    for x in sorted(fs):
        p = r + '/' + x
        if x.endswith(('.frm', '.pal', '.cbs', '.rle', '.map')): continue
        at, n = find(p)
        if x.endswith('.lz77') or ('tilesets' in r and 'animated' not in r): sources.append((at, 1, 0))
        elif x.endswith('.1bpp'): sources.append((at, 3, n))
        elif x.endswith('.2bpp'): sources += [(at, 4, n), (at, 3, n)]
        else: sources.append((at, 0, n))
sources = sorted(set(sources))
parts = [unpack(*s) for s in sources]; parts = [p[:len(p) // 64 * 64] for p in parts]
pool = np.concatenate([np.repeat(np.arange(16, dtype=np.uint8), 64)] + parts).reshape(-1, 8, 8)
print('sources', len(sources), 'pool', len(pool), 'tiles')
FL = [lambda t: t, lambda t: t[..., ::-1], lambda t: t[..., ::-1, :], lambda t: t[..., ::-1, ::-1]]


# ---- quarters that are a piece of the original, perhaps mirrored, perhaps with other colour numbers
def canon(t):
    m = {}; return bytes(m.setdefault(v, len(m)) for v in t)


exact, shape = {}, {}
for fl in range(4):
    for i, t in enumerate(FL[fl](pool).reshape(-1, 64)):
        exact.setdefault(t.tobytes(), (i, fl))
for b, s in exact.items():
    shape.setdefault(canon(b), s)
IDENT = tuple(range(16)); luts = {IDENT: 0}
quarters, qlist = {}, []


def quarter(t):
    """number of this 8x8 piece in the plan, or None"""
    b = t.tobytes()
    if b not in quarters:
        s, l = exact.get(b), IDENT
        if s is None:
            s = shape.get(canon(b))
            if s is None: return None
            m = dict(zip(FL[s[1]](pool[s[0]]).ravel().tolist(), t.ravel().tolist())); l = tuple(m.get(i, 0) for i in range(16))
        quarters[b] = len(qlist); qlist.append((s[0] | s[1] << 30, luts.setdefault(l, len(luts))))
    return quarters[b]


NONE = 0xFFFFFFFF
plan = np.full((INTRO, 4), NONE, np.uint32); done = np.zeros(INTRO, bool)

# ---- figures: made from their pieces
n = E['OBJTILE']; first_figure = n
for at in figures:
    A, e, t = frames.parse(ROM[at:at + 0x4000])
    for x, y, ts in frames.columns(frames.picture(A, t)):
        k = len(ts); assert (T[n:n + k] == np.array(ts, np.uint8)).all(); done[n:n + k] = 1; n += k
assert n == first_figure + E['OBJTILES']
# ---- letters: all pairs, made from the font
font_at, font_n = find(D + 'fonts/mainfont.1bpp')
adv = [int(v) for v in G.ADV[:85]]


def letters():
    g = np.zeros((85, 15, 16), np.uint8)
    for c in range(1, 85):
        g[c] = np.array(struct.unpack_from('>15H', ROM, font_at + c * 30))[:, None] >> (15 - np.arange(16)) & 1; g[c, :, 12:] = 0
    o = np.zeros((2, 84, 85, 16, 32), np.uint8)
    for a in range(1, 85):
        o[:, a - 1, :, 1:, :16] = g[a]
        for b in range(1, 85):
            if adv[a] + adv[b] <= 18: o[:, a - 1, b, 1:, adv[a]:adv[a] + 16] |= g[b]
    o[1, :, :, :8] = 0
    return o[..., :16].reshape(-1, 16, 16) * 11


L = letters(); n = E['TEXTTILE'] + (E['TEXTATTR'] >> 4 & 15) * 65536
assert (T[n:n + len(L)] == L).all(); done[n:n + len(L)] = 1; text_tile = n


# ---- names of the towns on the map: the game's own letters and its own (odd) way to draw their outline
def town(s):
    x, a = 1, bytearray(0x400)
    for c in s:
        g = struct.unpack_from('>15H', ROM, font_at + c * 30)
        for y, w in enumerate(g):
            for i in range(12):
                if w >> 15 - i & 1:
                    p = (x + i >> 3) * 64 + y * 4 + (x + i & 7) // 2
                    if p < len(a): a[p] = a[p] & 0xF0 | 1 if x + i & 1 else 0x1A
        x += adv[c]
    o = bytearray(0x500); Z = 64                       # Z: room in front
    for p, v in enumerate(a[:512]):
        k = p & 3
        if v & 0xF0:
            o[Z + p - (0x3D if k == 0 else 1)] |= 0x0F; o[Z + p] |= 0x0F; o[Z + p - 4] |= 0xF0; o[Z + p + 4] |= 0xF0
        if v & 15:
            o[Z + p] |= 0xF0; o[Z + p + (0x3D if k == 3 else 1)] |= 0xF0; o[Z + p - 4] |= 0xF0; o[Z + p + 4] |= 0xF0
    for p, v in enumerate(a[:512]):
        if v & 0xF0: o[Z + p] = o[Z + p] & 15 | v & 0xF0
        if v & 15: o[Z + p] = o[Z + p] & 0xF0 | v & 15
    t = nib(bytes(o[Z:Z + 512])).reshape(8, 16, 8)
    return np.concatenate([np.concatenate([t[k], t[k + 1]], 1) for k in range(0, 8, 2)]).reshape(4, 16, 16)


p, names = sym.D['IslandMapLocations'], {}
q = sym.D['MenuStringTable']; strings = []
for _ in range(40):
    strings.append((q + 1, ROM[q])); q += 1 + ROM[q]
while not ROM[p + 2] & 0x80:
    names[ROM[p + 1]] = strings[ROM[p] - 0x40]; p += 4
towns = [names[k] for k in range(6)]
base = E['SCRTOWN'] + E['SCRATTR'] * 4096
for k, (at, n) in enumerate(towns):
    t, w = town(ROM[at:at + n]), T[base + 4 * k:base + 4 * k + 4]
    if (t != w).any(): print('town', k, 'dots that differ', int((t != w).sum()))
    done[base + 4 * k:base + 4 * k + 4] = 1

# ---- full pictures: canvases of 8x8 pieces; a tile is a window of 16x16 dots at any place
canv, crops = [], []
orig_columns = screens.Tiles.columns


def columns(s, px, pl):
    o = []
    for p in sorted(set(pl[px > 0].tolist())):
        q = np.where(pl == p, px, 0); k = len(canv); canv.append(q[:240, :336].copy())
        x0 = np.nonzero(q.any(0))[0].min()
        for x in range(x0, 320, 16):
            c = np.zeros((272, 16), np.uint8); c[:240, :min(16, 336 - x)] = q[:, x:x + 16]; r = np.nonzero(c.any(1))[0]
            if len(r):
                y, h = r[0], (r[-1] - r[0]) // 16 + 1; at = s.n
                o.append((h - 1, s.add(c[y:y + h * 16]), p << 8 | s.attr, (496 - y & 511) << 7 | h, x << 7))
                crops.extend((at + i, k, x, int(y) + 16 * i) for i in range(h))
    return o


screens.Tiles.columns = columns
menu = E['MENUTILE'] + (E['MENUATTR'] >> 4) * 65536 + 10 + 4 + 63 * 14 + 1
px, eq, _, _ = screens.make(menu)
assert (T[menu:menu + len(px)] == px).all() and 'SCRTOWN: equ %d' % (base & 0xFFFF) in eq
cells = []
for q in canv:
    c = np.zeros((30, 42), np.uint32)
    for y in range(30):
        for x in range(42):
            c[y, x] = quarter(q[y * 8:y * 8 + 8, x * 8:x * 8 + 8].copy()); assert c[y, x] is not None
    cells.append(c)
for t, k, x, y in crops:
    c = np.zeros((272, 352), np.uint8); c[:240, :336] = canv[k]; assert (c[y:y + 16, x:x + 16] == T[t]).all(); done[t] = 1

# ---- credits: one long picture; every line is made of columns (16 dots high, 2 bits) of the credits' font, in the order of the font, plus the two underlines, and logos of 8x8 pieces
c = np.load(W + '/port/credits.npy')
cf_at = find(D + 'fonts/credits.lz77')[0]; cf = frames.lz77(ROM, cf_at)[0]
shades = np.zeros((len(cf) - 3, 16), np.uint8)
for i in range(len(cf) - 3):
    v = int.from_bytes(cf[i:i + 4], 'big'); shades[i] = [v >> 30 - 2 * k & 3 for k in range(16)]
glyphs, i = [], 0
while i < len(cf) and cf[i]:
    glyphs.append((i + 1, cf[i])); i += 1 + 4 * cf[i]
valid = [a + 4 * k for a, n in glyphs for k in range(n)]
col = {}
for u in (1, 2, 0):
    for i in valid:
        s = shades[i].copy()
        if u == 1: s[15] = 2
        if u == 2: s[14], s[15] = 3, 2
        col[s.tobytes()] = i | u << 14
pair = {}                                                  # letters pushed into each other: two columns on top of each other
for u in (1, 2, 0):
    for n, i in enumerate(valid):
        for j in valid[:n]:
            s = shades[i] | shades[j]
            if u == 1: s[15] = 2
            if u == 2: s[14], s[15] = 3, 2
            pair[s.tobytes()] = (i | u << 14, j | u << 14)
rest = c.copy(); lines = []; logos = []


def text(rest):
    y = 0
    while y < len(rest) - 15:
        w = rest[y:y + 16]; x = np.nonzero(w.any(0))[0]
        if len(x):
            ok = [col.get(w[:, k].tobytes()) for k in x]
            if sum(q is None for q in ok) < 30:
                ok = [pair.get(w[:, k].tobytes()) if v is None else v for k, v in zip(x, ok)]
            if None not in ok:
                lines.append((y, [(int(a), v) for a, b in zip(x, ok) for v in (b if type(b) is tuple else (b,))])); rest[y:y + 16] = 0; y += 16; continue
        y += 1


# the logos at the end first: whole 8x8 pieces, some with text beside them
lt = nib(frames.lz77(ROM, find(D + 'static/ending/logos.lz77')[0])[0]).reshape(-1, 8, 8); lt = {g(t).tobytes() for t in lt if t.any() for g in FL}; best = []
for phase in range(8):
    k = [(y, x) for y in range(5000 // 8 * 8 + phase, len(rest) - 8, 8) for x in range(40) if rest[y:y + 8, x * 8:x * 8 + 8].tobytes() in lt]
    n = collections.Counter(y for y, x in k); k = [q for q in k if n[q[0]] > 2]
    if len(k) > len(best): best = k
logos = [(y, x, quarter(rest[y:y + 8, x * 8:x * 8 + 8].copy())) for y, x in best]
for y, x in best: rest[y:y + 8, x * 8:x * 8 + 8] = 0
text(rest)
print('credits: lines', len(lines), 'pieces of logos', len(logos), 'dots left', int((rest > 0).sum()))
if rest.any() and os.environ.get('SHOW'):
    y, x = np.nonzero(rest); print(y.min(), y.max(), x.min(), x.max(), best[0][0] % 8)
    for q in rest[y.min():y.max() + 1, x.min():x.max() + 1]: print(''.join(' .oX456789abcdef'[v] for v in q))
o = np.zeros_like(c)
for y, l in lines:
    for x, v in l:
        s = shades[v & 0x3FFF].copy()
        if v >> 14 == 1: s[15] = 2
        if v >> 14 == 2: s[14], s[15] = 3, 2
        o[y:y + 16, x] |= s
inv = {i: b for b, i in quarters.items()}
for y, x, k in logos: o[y:y + 8, x * 8:x * 8 + 8] |= np.frombuffer(inv[k], np.uint8).reshape(8, 8)
assert (o == c).all(), 'credits'
credit_tile = menu + len(px); seen = set(); ct = []
for y in range(0, len(c), 16):
    for x in range(0, 320, 16):
        q = c[y:y + 16, x:x + 16]
        if q.any() and q.tobytes() not in seen: seen.add(q.tobytes()); ct.append(q)
credit_tile -= len(ct); assert (T[credit_tile:credit_tile + len(ct)] == np.array(ct)).all(); done[credit_tile:credit_tile + len(ct)] = 1

# ---- sparkle of Nole's warp: five dots wide, drawn by build_neo.py itself
star = np.zeros((16, 16), np.uint8); star[0, 1:4] = star[2, 1:4] = 13; star[1, :5] = 13, 14, 14, 14, 13
assert (T[menu - 1] == star).all(); done[menu - 1] = 1

# ---- all other tiles: four quarters each
miss = 0
for t in np.nonzero(~done)[0]:
    for k in range(4):
        q = quarter(T[t][(k >> 1) * 8:(k >> 1) * 8 + 8, (k & 1) * 8:(k & 1) * 8 + 8].copy())
        if q is None: miss += 1
        else: plan[t, k] = q
print('tiles from quarters', int((~done).sum()), 'without source', miss); assert not miss

# ---- fix layer: pieces; some with an empty first line; scroll arrows of the menu: drawn over their ground
fix = np.zeros(4096, np.uint32); arrows = []
hud = screens.frames.lz77(ROM, find(D + 'static/hud/hud.lz77')[0])[0]
for i in range(4096):
    q = quarter(F[i].copy())
    if q is None:                                          # the piece whose first line is missing
        for (b, k) in list(quarters.items()):
            if b[8:] == F[i].tobytes()[8:] and not F[i][0].any(): q = k | 1 << 31; break
    if q is None and any(a <= i < a + 6 for a in (0x4A0, 0x4A6)): arrows.append(i); q = 0
    assert q is not None, ('fix tile', hex(i)); fix[i] = q
print('fix: first line empty', int((fix >> 31).sum()), 'arrows', [hex(a) for a in arrows])
# ground and arrow of 0x4A0-5 (up) and 0x4A6-B (down, mirrored): 3 x 2 cells, the arrow 6 dots from the left
ar_at = find(D + 'static/inventory/arrow.2bpp')[0]
ar = np.array((0, 11, 14, 15), np.uint8)[unpack(ar_at, 4, 64)[:256]].reshape(4, 8, 8); ar = np.concatenate([np.concatenate([ar[0], ar[1]]), np.concatenate([ar[2], ar[3]])], 1)
over = []
m = np.frombuffer(frames.lz77(ROM, find(D + 'static/inventory/invtilemap.lz77')[0])[0][4:4 + 19 * 80], '>u2').reshape(19, 40)
ht = nib(hud).reshape(-1, 8, 8)
for a, row in ((0x4A0, 0), (0x4A6, 17)):
    q = np.zeros((16, 24), np.uint8); g = []
    for y in (0, 1):
        for x in (0, 1, 2):
            v = int(m[row + y, 1 + x]); t = np.zeros((8, 8), np.uint8)
            if v != 0x6BC: t = ht[(v & 0x7FF) - 0x6B4][::-1 if v & 0x1000 else 1, ::-1 if v & 0x800 else 1].copy()
            g.append(quarter(t)); q[y * 8:y * 8 + 8, x * 8:x * 8 + 8] = t
    b = ar[::-1] if row else ar; q[:, 6:22] = np.where(b, b, q[:, 6:22]); over.append([a, g, 1 if row else 0])
    for x in (0, 1, 2):
        for y in (0, 1): assert (q[y * 8:y * 8 + 8, x * 8:x * 8 + 8] == F[a + x * 2 + y]).all()

# ---- write
used = np.nonzero(~done)[0]; runs = []
for t in used:                                             # tiles from quarters: runs of numbers
    if runs and runs[-1][0] + runs[-1][1] == t: runs[-1][1] += 1
    else: runs.append([int(t), 1])
b = struct.pack('<4s8I', b'LSGP', 1, len(qlist), len(luts), len(used), len(cells), len(crops), len(lines), len(logos))
b += np.array(list(luts), np.uint8).tobytes() + np.array([q[0] for q in qlist], '<u4').tobytes() + np.array([q[1] for q in qlist], '<u2').tobytes()
b += plan[used].astype('<u4').tobytes() + fix.astype('<u4').tobytes() + b''.join(k.astype('<u4').tobytes() for k in cells) + np.array(crops, '<u4').tobytes()
b += np.array(logos, '<u4').reshape(-1, 3).tobytes()
for y, l in lines: b += struct.pack('<HH', y, len(l)) + np.array(l, '<u2').tobytes()
open(OUT + '/gfx-plan.bin', 'wb').write(struct.pack('<I', len(b)) + deflate(b))
open(OUT + '/m1.bin', 'wb').write(M)
cuts = json.load(open(W + '/sound/cuts.json'))
json.dump(dict(release={k: sha(v) for k, v in dict(p=P, s=S, m=M, v=V, c1=C1, c2=C2).items()},
               gfx=dict(sources=sources, figures=figures, figureTile=first_figure, font=font_at, advance=adv, textTile=text_tile, towns=towns, townTile=base, star=menu - 1, runs=runs, credits=dict(font=cf_at, rows=len(c), tile=credit_tile), arrows=dict(at=ar_at, tiles=over)),
               sound=cuts), open(SRC + '/build.json', 'w'), separators=(',', ':'))
print({f: os.path.getsize(OUT + '/' + f) for f in os.listdir(OUT)}, 'build.json', os.path.getsize(SRC + '/build.json'), 'luts', len(luts), 'quarters', len(qlist), 'canvases', len(canv), 'runs', len(runs))
