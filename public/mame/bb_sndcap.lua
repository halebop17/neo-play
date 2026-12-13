-- Bubble Bobble (X68000) sound recorder for the Neo Bobble builder (from neo-bobble recomp/tools/x68k_sndcap.lua, injection mode).
-- The game's own sound calls are silenced (its `trap #1` at image offset 0x733C goes to a stub that skips the call); the script then plays
-- cues through the game's own sound driver at fixed frames:  X68K_PLAN = "frame:cue,frame:cue,..." (decimal frame, hex cue), and ends
-- the run at frame X68K_END. Every injection prints "INJ t=<emulated seconds> vf=<frame> cue=<hex>".
local sp = manager.machine.devices[":maincpu"].spaces["program"]
local cpu = manager.machine.devices[":maincpu"]
local BASE = 0x7E070
local STUB, ISTUB = 0x1F0000, 0x1F0200
local vf, installed = 0, false
local plan = {}
for f, c in string.gmatch(os.getenv("X68K_PLAN") or "", "(%d+):(%x+)") do plan[#plan + 1] = { tonumber(f), tonumber(c, 16) } end
local endf = tonumber(os.getenv("X68K_END") or "0")
local function install()
  -- stub for the game's own calls: drop the jsr's return address, restore d0-d2 and return without calling the driver
  local w = { 0x588F,            -- addq.l #4,sp
              0x4CDF, 0x0007,    -- movem.l (sp)+,d0-d2
              0x4E75 }           -- rts
  for i, v in ipairs(w) do sp:write_u16(STUB + (i - 1) * 2, v) end
  sp:write_u16(BASE + 0x733C, 0x4EB9); sp:write_u16(BASE + 0x733E, 0x001F); sp:write_u16(BASE + 0x7340, 0x0000)   -- jsr $1F0000
  installed = true
end
sp:write_u16(ISTUB, 0x4E41); sp:write_u16(ISTUB + 2, 0x60FE)        -- trap #1; bra.s * (the injected call)
local saved, k = nil, 1
emu.register_frame_done(function()
  vf = vf + 1
  if not installed and sp:read_u16(BASE + 0x733C) == 0x4E41 and sp:read_u16(BASE + 0x7342) == 0x4E75 then install() end
  if saved then
    local pc = cpu.state["PC"].value
    if pc >= ISTUB + 2 and pc <= ISTUB + 6 then
      for _, r in ipairs{"D0", "D1", "D2", "SR", "PC"} do cpu.state[r].value = saved[r] end
      saved = nil
    end
  elseif plan[k] and vf >= plan[k][1] then
    local cue = plan[k][2]; k = k + 1
    saved = {}
    for _, r in ipairs{"D0", "D1", "D2", "SR", "PC"} do saved[r] = cpu.state[r].value end
    cpu.state["D0"].value = 8; cpu.state["D1"].value = cue; cpu.state["D2"].value = 8; cpu.state["PC"].value = ISTUB
    print(string.format("INJ t=%.6f vf=%d cue=%02X", manager.machine.time:as_double(), vf, cue))
  end
  if endf > 0 and vf >= endf then manager.machine:exit() end
end)
