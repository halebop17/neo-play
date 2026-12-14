-- Ghouls'n Ghosts (MAME ghouls): record sound commands of the arcade's sound board (Z80 + YM2151 + OKI), for the Neo Geo CD builder.
-- As neo-ghouls recomp/tools/sound_probe.lua: the 68000 is parked in a loop (the game sends nothing), the sound CPU starts on its own, and the
-- commands are written to the sound latch (0x800180). Env: SND_SEQ = "frame:hexcmd,frame:hexcmd,..." (frames after the start), SND_END = last frame.
-- Prints "CUE <frame> <cmd>" for each command written.
local cpu = manager.machine.devices[":maincpu"]
local mem = cpu.spaces["program"]
local seq = {}
for t, c in string.gmatch(os.getenv("SND_SEQ") or "", "(%d+):(%x+)") do seq[tonumber(t)] = tonumber(c, 16) end
local fin = tonumber(os.getenv("SND_END") or "600")
local f = 0
emu.register_frame_done(function()
  f = f + 1
  if f == 1 then
    for i = 0, 7 do cpu.state["D" .. i].value = 0 end
    mem:write_u16(0xFF0000, 0x60FE)                 -- bra.s * : park the 68000
    cpu.state["SR"].value = 0x2700
    cpu.state["SP"].value = 0xFF8000
    cpu.state["PC"].value = 0xFF0000
  end
  if seq[f] then mem:write_u16(0x800180, seq[f]); print(string.format("CUE %d %02X", f, seq[f])) end
  if f >= fin then manager.machine:exit() end
end)
