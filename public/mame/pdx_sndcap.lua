-- Record one sound command of Parodius Da!'s arcade sound board (Z80 + YM2151 + K053260) in MAME (parodius), for the Neo's V-ROM:
-- the web builder's copy of parodiusaes recomp/tools/kx_sndcap.lua (the recordings the beta1 release was made from), without its log.
-- The game boots normally until it has sent its two boot commands ($FA, then $FB after the ROM / RAM test); then the KONAMI CPU is
-- parked in a loop in work RAM that reads the watchdog ($1000: LDA $3FC0 / BRA *-4, interrupts off), so the game sends nothing more.
-- The command goes in as the game sends it: value to $3FCC (K053260 latch 0), any write to $3FC8 (Z80 IRQ).
-- Prints "CUE <command> <machine time of the command, s>": the cuts count from there.
-- Env: SND_CMD (hex), SND_SECONDS (length after the command), SND_WAIT (frames between parking and the command, 30)
local cpu = manager.machine.devices[":maincpu"]; local mem = cpu.spaces["program"]
local CMD = tonumber(os.getenv("SND_CMD") or "00", 16)
local SECS = tonumber(os.getenv("SND_SECONDS") or "20")
local WAIT = tonumber(os.getenv("SND_WAIT") or "30")
local f, nsend, tpark, tcmd, tend = 0, 0, nil, nil, nil
TAPS = {}
TAPS[1] = mem:install_write_tap(0x3FC8, 0x3FC8, "boot", function(off, data) nsend = nsend + 1 end)
emu.register_frame_done(function()
  f = f + 1
  if not tpark and nsend >= 2 then
    tpark = f
    mem:write_u8(0x1000, 0x12); mem:write_u8(0x1001, 0x07); mem:write_u8(0x1002, 0x3F); mem:write_u8(0x1003, 0xC0)   -- LDA $3FC0
    mem:write_u8(0x1004, 0x60); mem:write_u8(0x1005, 0xFA)                                                            -- BRA $1000
    cpu.state["CC"].value = cpu.state["CC"].value | 0x50                                                              -- I, F masked
    cpu.state["PC"].value = 0x1000
  elseif tpark and not tcmd and f >= tpark + WAIT then
    if mem:read_u8(0x3FCD) ~= 0 then return end
    mem:write_u8(0x3FCC, CMD); mem:write_u8(0x3FC8, 0)
    tcmd = f; tend = f + math.floor(SECS * 59.185 + 0.5)
    print(string.format("CUE %02X %.6f parked %d sent %d", CMD, manager.machine.time:as_double(), tpark, tcmd))
  elseif tcmd and f >= tend then
    manager.machine:exit()
  end
  if f > 20000 then print("LOG never parked"); manager.machine:exit() end
end)
