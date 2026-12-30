-- Shadow Dancer (MAME shdancer): record one sound command of the arcade's sound board (Z80 + 2 x YM3438 + RF5C68), for the Neo Geo CD builder.
-- As neo-shadow-dancer recomp/tools/sound_probe.lua: the game boots until the mapper and the sound CPU are set up, then the 68000 is parked in
-- a loop (the game sends nothing more) and the command is written to the 315-5195 mapper's register 3 (the sound latch).
-- Env: SND_CMD = hex, SND_SECONDS = how long to record after it. Prints "CUE <seconds> <cmd>" when the command is written.
local cpu = manager.machine.devices[":maincpu"]
local mem = cpu.spaces["program"]
local cmd, secs = tonumber(os.getenv("SND_CMD"), 16), tonumber(os.getenv("SND_SECONDS"))
local PARK, SEND = 250, 430
local f, t0 = 0, nil
emu.register_frame_done(function()
  f = f + 1
  if f == PARK then
    mem:write_u16(0xFFE000, 0x60FE)                 -- bra.s * : park the 68000 (interrupts off)
    cpu.state["SR"].value = 0x2700
    cpu.state["PC"].value = 0xFFE000
  end
  if f == SEND then
    mem:write_u8(0xFE0007, cmd)
    t0 = manager.machine.time:as_double()
    print(string.format("CUE %.6f %02X", t0, cmd))
  end
  if t0 and manager.machine.time:as_double() >= t0 + secs then manager.machine:exit() end
end)
