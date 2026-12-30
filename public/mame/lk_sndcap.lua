-- Lady Killer (MAME ladykill): record one sound command of the arcade's sound CPU (uPD7810 + YM2413 + OKI M6295), for the Neo Geo builder.
-- As neo-lady-killer recomp/tools/snd_probe.lua (the release's recordings): the game boots 360 frames (it sets the sound CPU up), then the
-- 68000 is parked in a loop in RAM the game never uses and the command goes out with the game's protocol (latch 0xFF 0xFA = stop, then
-- 0xFF 0xFE <cmd>, 3 frames apart); the command byte is written at frame 416.
-- Env: SND_CMD = hex, SND_SECONDS = how long to record after it. Prints "CUE <frame> <cmd>".
local cpu = manager.machine.devices[":maincpu"]
local mem = cpu.spaces["program"]
local cmd, secs = tonumber(os.getenv("SND_CMD"), 16), tonumber(os.getenv("SND_SECONDS"))
local BOOT, FPS = 360, 58.2328
local f, q = 0, {}
local last = BOOT + 56 + math.ceil(secs * FPS)
emu.register_frame_done(function()
  f = f + 1
  if f == BOOT then
    mem:write_u16(0xF00000, 0x60FE)                 -- bra.s * : park the 68000
    cpu.state["SR"].value = 0x2700
    cpu.state["PC"].value = 0xF00000
    q = { [BOOT + 30] = 0xFF, [BOOT + 33] = 0xFA, [BOOT + 50] = 0xFF, [BOOT + 53] = 0xFE, [BOOT + 56] = cmd }
    print(string.format("CUE %d %02X", BOOT + 56, cmd))
  end
  if f > BOOT then mem:write_u16(0x400000, 1) end   -- the game's level-1 handler: acknowledge the sound CPU
  if q[f] then mem:write_u8(0x8788A9, q[f]) end
  if f >= last then manager.machine:exit() end
end)
