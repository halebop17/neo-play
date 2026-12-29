"""Runs the Smash TV port's own build (recomp/neocd/neocd_build.py and the tools it calls, unchanged) inside Pyodide, on the player's ROMs.
The programs that the build starts are answered here: the GNU assembler tools and unidasm by WebAssembly versions of the same programs
(js: toolchain, disassemble), the Python tools in this interpreter. Files are below /stv, as in the port's repository."""
import contextlib, io, os, re, runpy, subprocess, sys, types, zipfile

R = "/stv/recomp"
sys.path.insert(0, R + "/tools")
from js import stvTool, stvDisassemble, stvEncode, stvProgress  # noqa: E402  (given by convert.ts)

FFE00000 = 0xFFE00000


def python_tool(args):
    """a tool of the port, as `python -I tool.py args`: its printed text"""
    if os.path.basename(args[0]) != "tms2m68k.py":
        raise RuntimeError("unexpected tool " + args[0])
    stvProgress("convert")
    old, out, err = sys.argv, io.StringIO(), io.StringIO()
    sys.argv = list(args)
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            runpy.run_path(args[0], run_name="__main__")
    except SystemExit as e:
        if e.code:
            raise RuntimeError("%s: %s %s" % (args[0], e.code, err.getvalue()[-500:]))
    finally:
        sys.argv = old
    stvProgress("assemble")
    return out.getvalue(), err.getvalue()


def run(cmd, cwd=None, check=False, **_):
    name = os.path.basename(cmd[0])
    if name == "unidasm":
        base = int(cmd[cmd.index("-basepc") + 1], 16)
        return subprocess.CompletedProcess(cmd, 0, stvDisassemble(open(cmd[1], "rb").read(), base), "")
    if name.startswith("python"):
        out, err = python_tool([a for a in cmd[1:] if a != "-I"])
        return subprocess.CompletedProcess(cmd, 0, out, err)
    tool, args = name.rsplit("-", 1)[1], list(cmd[1:])
    new = args[-1] + ".new" if tool == "objcopy" and (len(args) == 1 or args[-2].startswith("--")) else None
    r = stvTool(tool, args + [new] if new else args, cwd or "/stv")
    if new and not r.code:                             # (objcopy cannot write over its input here)
        os.replace(new, args[-1])
    if check and r.code:
        raise RuntimeError("%s: %s" % (name, r.stderr))
    return subprocess.CompletedProcess(cmd, r.code, r.stdout, r.stderr)


def check_call(cmd, cwd=None, **_):
    """snd_build.py's: the assembler of the Z80 driver. The driver comes assembled (snd_z80.bin); makebin's turn puts in the table it made"""
    if cmd[0] == "makebin":
        z = bytearray(open("/stv/snd_z80.bin", "rb").read())
        tab = [int(v, 16) for v in re.findall(r"0x(\w\w)", open(cwd + "/../snd_tab.inc").read())]
        z[0x1000:0x2000] = bytes(tab)
        open(cwd + "/" + cmd[-1], "wb").write(z)
    elif cmd[0] not in ("cp", "sdasz80", "sdldz80"):
        raise RuntimeError("unexpected program " + cmd[0])


subprocess.run, subprocess.check_call = run, check_call


def prepare(roms, plan):
    """the inputs that come from the ROMs: the program, its listing, the ROM set for the graphics, the settings memory"""
    os.makedirs(R + "/build/rom", exist_ok=True)
    os.makedirs("/stv/arcade-rom/mame", exist_ok=True)
    p = bytearray(0x40000)
    p[0::2], p[1::2] = roms["u105"], roms["u89"]
    open(R + "/build/rom/prog5.bin", "wb").write(p)
    open(R + "/build/dis5.txt", "w").write(stvDisassemble(bytes(p), FFE00000))
    with zipfile.ZipFile("/stv/arcade-rom/mame/smashtv5.zip", "w", zipfile.ZIP_STORED) as z:
        for k, v in roms.items():
            z.writestr("smashtv5." + k, v)
    cmos = bytearray(0x2000)
    for at, n, src in plan["cmos"]:                    # as the game sets them up: from its own tables, and single numbers
        cmos[at:at + n] = p[src:src + n] if isinstance(src, int) else bytes(src)
    nv = bytearray(0x8000)
    for i, v in enumerate(cmos):
        o = 0x2000 * (i >> 11) + 2 * (i & 0x7FF)
        nv[o] = v
    for i, v in plan["cmosWords"]:
        o = 0x2000 * (i >> 11) + 2 * (i & 0x7FF)
        nv[o:o + 2] = v.to_bytes(2, "little")
    os.makedirs(R + "/build/nvram/smashtv5", exist_ok=True)
    open(R + "/build/nvram/smashtv5/nvram", "wb").write(nv)


def graphics():
    stvProgress("graphics")
    import gfx_build
    from packs import Packs
    packs = gfx_build.pack_cached = Packs(open("/stv/packs.bin", "rb").read())
    with contextlib.redirect_stdout(io.StringIO()):
        gfx_build.build()
    if packs.at != len(packs.data):
        raise RuntimeError("not the pictures the numbers are for")


def sound(recordings):
    """snd_build.py on MAME's recordings of the effects (sfx, sus: .wav, .log, _ym.txt). The tunes are made by the page (sound.ts)"""
    stvProgress("effects")
    import numpy as np
    os.makedirs(R + "/build/snd/rec", exist_ok=True)
    for n, d in recordings.items():
        open(R + "/build/snd/rec/" + n, "wb").write(d)
    open(R + "/build/snd/rec/tunes.log", "w").close()
    sys.modules["adpcmtool"] = types.ModuleType("adpcmtool")              # the same encoder in JavaScript (core/adpcm.ts)
    sys.argv = ["snd_build.py"]
    main = runpy.run_path(R + "/neocd/snd_build.py", run_name="snd_build")["main"]
    def encode(x):
        return stvEncode(np.clip(x * 32767, -32768, 32767).astype("<i2").tobytes()).to_bytes()
    main.__globals__.update(TUNES=[], encode=encode)
    with contextlib.redirect_stdout(io.StringIO()):
        main()
    os.replace("/stv/snd68k.inc", R + "/build/snd/out/snd68k.inc")         # the tunes' tracks, as in the release


def program():
    """neocd_build.py: -> the files of the disc in their order, as (name, bytes)"""
    sys.argv = ["neocd_build.py"]
    m = runpy.run_path(R + "/neocd/neocd_build.py", run_name="neocd_build")
    disc = {}
    def write_disc(files, spr, fix, snd=()):
        disc["prg"] = [(n, 0, a, bytes(d)) for n, (a, d) in files.items()]
        disc["spr"] = [(n, b, 0, bytes(d)) for n, b, d in spr]
        disc["fix"] = [(n, 0, o, bytes(d)) for n, o, d in fix]
        disc["snd"] = [(n, b, 0, bytes(d)) for n, b, d in snd]
    m["main"].__globals__["write_disc"] = write_disc
    with contextlib.redirect_stdout(io.StringIO()):
        m["main"]()
    return disc["prg"] + disc["spr"] + disc["fix"] + disc["snd"]
