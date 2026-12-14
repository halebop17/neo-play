#!/usr/bin/env python3
"""Export the Parodius sound cut list for the web builder: numbers only (sample offsets, lengths, gain, rates), no audio.

Mirrors parodiusaes/recomp/tools/snd_build.py sounds() and to_rate(): the same cuts from the same recordings (kx_sndcap.lua; the builder
records them again with public/mame/pdx_sndcap.lua), so the builder makes the same V-ROM layout (the M1 driver's table, compiled into
the release's M1, points into it). Offsets count from the command (the "time" in the capture's log; pdx_sndcap.lua prints it as CUE).

Per cut: cmd, part (fx | once | intro | loop), ch (A | B), from, to (samples at 48 kHz from the command), then
  loop:   n (samples after the FFT resample: whole 512-sample blocks), xfade (samples crossfaded into the stretch before 'from'),
          pow (1: equal-power crossfade, else linear)
  other:  up, down (resample_poly), pad 'start' (intro) or 'end'
and sha1 (its bytes in the release's V-ROM: the builder reports which sounds match).

It checks the cuts by making every part's samples as snd_build.py does and comparing them with snd_build.sounds(), then encodes them
(snd_build.py's encoding cache) and assembles the V-ROM: it must be the release's byte for byte.

usage: export_sound_cuts.py <parodiusaes/recomp> <out sound-cuts.json>
"""
import hashlib, json, math, os, sys

recomp, out = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(recomp, "tools"))
import snd_build as sb                                    # noqa: E402
import snd_loops as sl                                    # noqa: E402
import numpy as np                                        # noqa: E402

SND, SR = sb.SND, sb.SR
rep = json.load(open(os.path.join(SND, "snd.json")))
loops = json.load(open(os.path.join(SND, "loops.json")))
inv = {int(r["cmd"], 16): r for r in json.load(open(os.path.join(SND, "cap20.json")))}
gain, rate_b = rep["gain"], rep["rate_b"]
ref = sb.sounds()
cuts, record = [], {}

for v in sorted(inv):
    r = inv[v]; h = "%02X" % v
    if "parts" not in ref[v]:                           # control commands, the stop-only $00
        continue
    x, _ = sb.load(h)
    parts = []
    if v in sb.MUSIC:
        L = loops[h]
        if L["type"] == "once":
            parts.append(("once", L["a"][0], L["a"][1], "B"))
        else:
            if L["a"][1] - L["a"][0] >= SR // 100:
                parts.append(("intro", L["a"][0], L["a"][1], "B"))
            parts.append(("loop", L["b"][0], L["b"][1], "B", L.get("xfade", sl.XF)))
    elif h in loops:
        L = loops[h]; parts.append(("fx", L["a"][0], L["a"][1], "A"))
    else:
        on = max(0, int((r["onset"] - 0.005) * SR)); end = min(len(x), int((r["length"] + 0.05) * SR))
        parts.append(("fx", on, end, "A"))
    want = ref[v]["parts"]
    assert [p[0] for p in parts] == [p[0] for p in want], h
    for p, (name, pcm, ch) in zip(parts, want):
        part, a, b, c = p[:4]
        rate = sb.RATE_A if c == "A" else rate_b
        cut = {"cmd": h, "part": part, "ch": c, "from": a, "to": b}
        seg = x[a:b].copy()
        if part == "loop":
            n = p[4]
            if a >= n:
                cut.update(xfade=n, pow=int(n != sl.XF))
                t = np.linspace(0, 1, n)
                fo, fi = (1 - t, t) if n == sl.XF else (np.cos(t * np.pi / 2), np.sin(t * np.pi / 2))
                seg[-n:] = seg[-n:] * fo + x[a - n:a] * fi
            cut["n"] = max(1, int(round(len(seg) * rate / SR / 512))) * 512
        else:
            g = math.gcd(int(round(rate * 100)), SR * 100)
            cut.update(up=int(round(rate * 100)) // g, down=SR * 100 // g, pad="start" if part == "intro" else "end")
        assert np.array_equal(seg, pcm), f"{h} {part}: the cut does not give snd_build's samples"
        need = math.ceil(b / SR) + 1
        record[h] = max(record.get(h, 0), need)
        cuts.append(cut)

# ---- check: encode as snd_build.py main() (its cache) and assemble; then each cut's SHA-1 in the release's V-ROM
rom = {"A": bytearray(), "B": bytearray()}
for c in cuts:
    x, _ = sb.load(c["cmd"])
    seg = ref[int(c["cmd"], 16)]["parts"][[p[0] for p in ref[int(c["cmd"], 16)]["parts"]].index(c["part"])][1]
    y = sb.to_rate(seg * gain, sb.RATE_A if c["ch"] == "A" else rate_b, c["part"])
    if c["part"] == "loop": assert len(y) == c["n"]
    b = sb.encode(np.clip(np.round(y), -32768, 32767).astype(np.int16), c["ch"])
    t = rep["table"][c["cmd"]][c["part"]]
    assert t["start"] == len(rom[c["ch"]]) and t["bytes"] == len(b), f"{c['cmd']} {c['part']}: layout"
    c["sha1"] = hashlib.sha1(b).hexdigest()
    rom[c["ch"]] += b
b_base = (len(rom["A"]) + 0xFFFF) & ~0xFFFF
assert b_base == rep["b_base"]
vrom = bytes(rom["A"]) + bytes(b_base - len(rom["A"])) + bytes(rom["B"])
vrom += bytes(rep["vrom_size"] - len(vrom))
rel = open(os.path.join(SND, "vrom.bin"), "rb").read()
assert vrom == rel, "the cuts do not rebuild the release's V-ROM"
data = {"vrom_sha1": hashlib.sha1(rel).hexdigest(), "sr": SR, "gain": gain, "rate_a": sb.RATE_A, "rate_b": rate_b, "b_base": b_base,
        "vrom_size": rep["vrom_size"], "record_seconds": record, "cuts": cuts,
        "table": {h: {p: [v["start"], v["bytes"]] for p, v in parts.items() if isinstance(v, dict)} for h, parts in rep["table"].items()}}
json.dump(data, open(out, "w"), indent=None, separators=(",", ":"))
print(f"{len(cuts)} cuts ({sum(c['ch'] == 'A' for c in cuts)} A, {sum(c['ch'] == 'B' for c in cuts)} B), {len(record)} recordings, "
      f"{sum(record.values())} s to record; V-ROM identical to the release")
