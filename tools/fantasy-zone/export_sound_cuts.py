#!/usr/bin/env python3
"""Export the Fantasy Zone sound cut list for the web builder: numbers only (sample offsets, gain, rates), no audio.

Mirrors neofantzone/recomp/tools/snd_build.py segments(): the same cuts, from the same recordings, so the builder makes the same V-ROM layout
(the M1 driver's table, compiled into the release's M1, points into it).

Also the Neo Geo CD's numbers ("cd"), from the CD build (neocd_build.py, recomp/build/neocd): the address of cdtab in the CD program
(snd_cd.py's track table, from glue.sym), the SHA-1 of each CD-audio track and of fz.bin as the release has them (the builder reports which
match), and the size of the ADPCM-A part that the disc's PCM file holds.

usage: export_sound_cuts.py <neofantzone/recomp> <out cuts.json>
"""
import hashlib, json, os, sys

recomp, out = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(recomp, "tools"))
import snd_build as sb                                   # noqa: E402
import numpy as np                                       # noqa: E402

SND = sb.SND
rep = json.load(open(os.path.join(SND, "snd.json")))
seg = json.load(open(os.path.join(SND, "segments.json")))
rate_b = rep["rate_b"]
SR = sb.SR
cuts, record = [], {}

def need(h, long, end):
    secs = (end + SR - 1) // SR + 1
    record[h] = max(record.get(h, 0), secs)

for c in range(0x81, 0xC7):
    h = "%02X" % c
    if h in sb.SILENT:
        continue
    if h in sb.MUSIC_LOOP:
        s = seg[h]; on, P = s["a"][0], s["b"][1] - s["b"][0]
        if s["a"][1] - s["a"][0] > SR // 20:
            split, n, k, err = sb.aligned_split(on, s["a"][1], rate_b)
            cuts.append({"cmd": h, "part": "intro", "ch": "B", "from": on, "to": split, "blocks": n, "ticks": k})
            cuts.append({"cmd": h, "part": "loop", "ch": "B", "from": split, "to": split + P})
            need(h, True, split + P)
        else:
            cuts.append({"cmd": h, "part": "loop", "ch": "B", "from": s["b"][0], "to": s["b"][1]})
            need(h, True, s["b"][1])
    elif h in sb.MUSIC_ONCE:
        p = os.path.join(SND, "cap", "c%s.wav" % h)
        x = sb.load(p if os.path.exists(p) else os.path.join(SND, "cap20", "c%s.wav" % h))
        on, end = sb.onset_end(x)
        to = min(len(x), end + SR // 10)
        cuts.append({"cmd": h, "part": "once", "ch": "B", "from": on, "to": to})
        need(h, True, to)
    elif h in sb.NOISE_LOOP:
        x = sb.load(os.path.join(SND, "cap", "c%s.wav" % h))
        on, _ = sb.onset_end(x, 100)
        cuts.append({"cmd": h, "part": "loop", "ch": "B", "from": on + 2 * SR, "to": on + 10 * SR, "xfade": SR // 2})
        need(h, True, on + 10 * SR)
    else:
        x = sb.load(os.path.join(SND, "cap20", "c%s.wav" % h))
        on, end = sb.onset_end(x)
        if end > on:
            to = min(len(x), end + SR // 20)
            cuts.append({"cmd": h, "part": "fx", "ch": "A", "from": on, "to": to})
            need(h, False, to)

# per cut, the SHA-1 of its bytes in the release's V-ROM (build/snd/vrom.bin, the release's v1): the builder reports which sounds match
vrom = open(os.path.join(SND, "vrom.bin"), "rb").read()
for c in cuts:
    s, e = rep["table"][c["cmd"]][c["part"]]["start"], rep["table"][c["cmd"]][c["part"]]["end"]
    c["sha1"] = hashlib.sha1(vrom[s << 8:(e + 1) << 8]).hexdigest()
data = {"vrom_sha1": hashlib.sha1(vrom).hexdigest(), "sr": SR, "gain": rep["gain"], "rate_a": rep["rate_a"], "rate_b": rate_b, "b_base": rep["b_base"],
        "vrom_size": 16 << 20, "record_seconds": record, "cuts": cuts,
        "table": {h: {p: [v["start"], v["end"]] for p, v in parts.items()} for h, parts in rep["table"].items()}}
cdd = os.path.join(recomp, "build", "neocd")
sym = {l.split()[1]: int(l.split()[0], 16) for l in open(os.path.join(cdd, "glue.sym")) if len(l.split()) == 2}
disc = os.path.join(cdd, "disc")
wavs = sorted(f for f in os.listdir(disc) if f.startswith("track") and f.endswith(".wav"))
sha = lambda p: hashlib.sha1(open(p, "rb").read()).hexdigest()
data["cd"] = {"cdtab": sym["cdtab"], "loop_min": 120.0, "pad": 10.0, "rate": 44100,
              # the effects, and the halebop intro's sample after them (recomp/tools/intro_merge.py: V-ROM 0x60000)
              "pcm_bytes": max([(v["end"] + 1) << 8 for parts in rep["table"].values() for v in parts.values() if v["ch"] == "A"]
                               + [0x60000 + os.path.getsize(os.path.join(recomp, "build", "intro", "adpcma.bin"))]),
              "tracks": [sha(os.path.join(disc, f)) for f in wavs], "disc_sha1": sha(os.path.join(disc, "fz.bin"))}
assert [f"track{n:02d}.wav" for n in range(2, 2 + len(wavs))] == wavs
json.dump(data, open(out, "w"), indent=None, separators=(",", ":"))
print(f"{len(cuts)} cuts, {len(record)} recordings, {sum(record.values())} s to record")
