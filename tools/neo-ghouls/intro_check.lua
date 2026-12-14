-- Ghouls'n Ghosts Neo CD with the halebop intro: find when the intro player runs (PC in 0x190000-0x19FFFF), take pictures during it and after,
-- optionally press A (NGCD_SKIP = frames after the intro starts). Pictures: /out/f<frame>.png. Ends NGCD_AFTER frames after the intro (default 900).
local cpu = manager.machine.devices[":maincpu"]
local screen = manager.machine.screens[":screen"]
local SKIP = tonumber(os.getenv("NGCD_SKIP") or "")
local AFTER = tonumber(os.getenv("NGCD_AFTER") or "900")
local fa
for _, port in pairs(manager.machine.ioport.ports) do for k, field in pairs(port.fields) do if k == "P1 A" then fa = field end end end
local f, start, stop = 0, nil, nil
local SHOTS = { [10] = 1, [30] = 1, [60] = 1, [90] = 1, [120] = 1, [150] = 1, [175] = 1 }
emu.register_frame_done(function()
  f = f + 1
  local pc = cpu.state["PC"].value
  local inintro = pc >= 0x190000 and pc < 0x1A0000
  if inintro and not start then start = f; print(string.format("LOG intro starts at frame %d", f)) end
  if start and not stop and not inintro and f > start + 2 then stop = f; print(string.format("LOG intro ends at frame %d (%d frames)", f, f - start)) end
  if start then
    local r = f - start
    if SHOTS[r] and not stop then screen:snapshot(string.format("i%03d.png", r)) end
    if fa then fa:set_value((SKIP and r >= SKIP and r < SKIP + 4) and 1 or 0) end
    if stop and (f - stop) % 150 == 0 then screen:snapshot(string.format("g%04d.png", f - stop)) end
    if stop and f - stop >= AFTER then manager.machine:exit() end
  end
  if f > 6000 and not start then print("LOG no intro after 6000 frames"); manager.machine:exit() end
end)
