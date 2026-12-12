-- Phase 4: record one sound command of Fantasy Zone's arcade sound board (Z80 + YM2151) in MAME (fantzone), for the Neo's V-ROM.
-- The 68000 is parked in a loop in work RAM that reads the watchdog (interrupts off), so the game sends nothing; this script sets up the 8255 as the game
-- does at boot (control word 0xC0: port A in mode 2, whose output-buffer-full line raises the Z80's NMI; port C 0x07: sound enabled), then writes the
-- master volume and the command into port A (the sound latch) like the game's queue does. MAME's -wavwrite records the output (run by fz_sndcap.sh).
-- Env: SND_CMD (hex, the command), SND_VOL (hex, default 70 = full volume), SND_SECONDS (length after the command), SND_LOG (log file),
--      SND_REPEAT (send the command again on each of that many following frames)
local cpu = manager.machine.devices[":maincpu"]
local mem = cpu.spaces["program"]
local CMD = tonumber(os.getenv("SND_CMD") or "81", 16)
local VOL = tonumber(os.getenv("SND_VOL") or "70", 16)
local SECS = tonumber(os.getenv("SND_SECONDS") or "20")
local REPEAT = tonumber(os.getenv("SND_REPEAT") or "0")
local log = io.open(os.getenv("SND_LOG") or "/dev/null", "a")
local f = 0
local T_VOL, T_CMD = 30, 40                       -- frames: the Z80 has initialised its YM2151 long before (it boots on its own)
local T_END = T_CMD + math.floor(SECS * 60 + 0.5)
emu.register_frame_done(function()
  f = f + 1
  if f == 1 then
    -- park the 68000: loop: tst.b $C60000 (watchdog) / bra.s loop, in work RAM at 0xFFF000
    mem:write_u16(0xFFF000, 0x4A39); mem:write_u16(0xFFF002, 0x00C6); mem:write_u16(0xFFF004, 0x0000); mem:write_u16(0xFFF006, 0x60F8)
    cpu.state["SR"].value = 0x2700
    cpu.state["PC"].value = 0xFFF000
    mem:write_u8(0xC40007, 0xC0)                  -- 8255 control word, as the game at old 0x1ED4
    mem:write_u8(0xC40005, 0x07)                  -- port C: as the game at old 0x1EDC (bit 0 = sound enabled)
  elseif f == T_VOL then
    mem:write_u8(0xC40001, VOL)
  elseif f == T_CMD then
    mem:write_u8(0xC40001, CMD)
    log:write(string.format("cmd %02X vol %02X at frame %d, until %d\n", CMD, VOL, f, T_END)); log:flush()
  elseif REPEAT > 0 and f > T_CMD and f < T_CMD + REPEAT then
    mem:write_u8(0xC40001, CMD)                   -- SND_REPEAT=n: the command again on each of the next n frames (as the game repeats some)
  elseif f >= T_END then
    manager.machine:exit()
  end
end)
