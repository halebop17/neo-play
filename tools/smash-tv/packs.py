"""The results of gfx_build.py's search for few palettes (pack_cells: seconds a picture, hours in a browser), as plain numbers: for every
picture, in the order the build asks for them, how many groups its colours need and which group each colour of a cell went to. No colours,
no pixels: those come from the player's ROMs, and the numbers mean nothing without them. export.py writes them, driver.py reads them."""


def cells_of(cell_sets):
    """as pack_cells begins: the colours, the cells that count (as sets of bits, largest first), and which of them each cell follows"""
    colours = sorted({v for vs in cell_sets for v in vs})
    bit = {v: 1 << i for i, v in enumerate(colours)}
    mask = {vs: sum(bit[v] for v in vs) for vs in set(cell_sets)}
    layers = lambda c: -(-c.bit_count() // 15)
    cells, holder = [], {}
    for c in sorted(set(mask.values()), key=lambda c: (-c.bit_count(), c)):
        i = next((i for i, d in enumerate(cells) if not c & ~d and layers(c) == layers(d)), len(cells))
        holder[c] = i
        if i == len(cells):
            cells.append(c)
    return colours, mask, cells, holder


def bits(c):
    while c:
        yield c & -c
        c &= c - 1


def encode(cell_sets, result):
    members, uses = result
    colours, mask, cells, _ = cells_of(cell_sets)
    whole = {m: vs for vs, m in mask.items()}
    out = bytearray()
    for c in cells:
        of = {v: i for i, part in uses[whole[c]] for v in part}
        order = [i for i, _ in uses[whole[c]]]
        if c.bit_count() <= 15:
            out.append(order[0] if order else 0)
        else:
            out.append(len(order)); out += bytes(order)
            out += bytes(order.index(of[colours[b.bit_length() - 1]]) for b in bits(c))
    return bytes([len(members)]) + bytes(out)


def decode(cell_sets, data, at):
    """-> (what pack_cells gives, the place after it)"""
    colours, mask, cells, holder = cells_of(cell_sets)
    mem, use, at = [0] * data[at], [], at + 1
    for c in cells:
        if c.bit_count() <= 15:
            u = [(data[at], c)] if c else []; at += 1
        else:
            n = data[at]; order = data[at + 1:at + 1 + n]; at += 1 + n
            part = [0] * n
            for b in bits(c):
                part[data[at]] |= b; at += 1
            u = list(zip(order, part))
        for i, p in u:
            mem[i] |= p
        use.append(u)
    vals = lambda m: [colours[b.bit_length() - 1] for b in bits(m)]
    return ([vals(m) for m in mem], {vs: [(i, vals(p & c)) for i, p in use[holder[c]] if p & c] for vs, c in mask.items()}), at


class Packs:
    """stands in for gfx_build's pack_cached: the next picture's numbers. data: packs.bin; a picture that only families asks about is 255 and the number of groups"""
    def __init__(self, data):
        self.data, self.at, self.known = data, 0, {}

    def __call__(self, cell_sets, _known=None):
        key = tuple(sorted(set(cell_sets)))
        if key not in self.known:
            if self.data[self.at] == 255:
                self.known[key] = [None] * self.data[self.at + 1], None
                self.at += 2
            else:
                self.known[key], self.at = decode(cell_sets, self.data, self.at)
        return self.known[key]
