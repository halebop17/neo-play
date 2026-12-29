-- Smash TV sound recorder for the ROM builder: MAME smashtv5 with -wavwrite, one run for each recording. After SND_BOOT frames the main
-- CPU is stopped for good (the attract mode sends sounds), then the commands of SND_LIST go to the sound board. A command is written to the
-- latch as SOUNDS.ASM SNDSND writes it: 0xFD00 | code, then a frame later 0xFF00 | code (bit 9 is the strobe).
-- From the Smash TV port (recomp/tools/snd_record.lua), where the same is described in full.
--   SND_LIST "code:seconds,..."  each after 00 (all off) and SND_GAP seconds; prints "SND code=XX t=<seconds>" at each
--   SND_PRE  "code,..."          sent once before the list, a frame apart (default 20,60: full volume)
--   SND_FADE=1                   the tune fades in as when a game starts (DEMO.ASM FADE_UP): right after each command the volume pairs
--                                2F/6F, 2E/6E .. 20/60, one pair every 2 frames. SND_LIST is then what the attract mode plays and
--                                the tune, "a0:5,9f:8,<tune>:<seconds>", sent without 00s between (the board's first fade after power-on
--                                is quieter otherwise)
--   SND_DEV=1                    which parts of the board a command drives: "DEV code=XX YM a-b n DAC a-b n CVSD a-b n"
--   SND_YMLOG file               the YM2151's register writes: "<seconds> <reg> <data>"
local sp = manager.machine.devices[":maincpu"].spaces["program"]
local ss = manager.machine.devices[":cvsd:cpu"].spaces["program"]
local SOUND = 0x01E00000
local boot = tonumber(os.getenv("SND_BOOT") or "1500")
local gap = tonumber(os.getenv("SND_GAP") or "0.5")
local fade = os.getenv("SND_FADE") == "1"
local list, pre = {}, {}
for c in (os.getenv("SND_PRE") or "20,60"):gmatch("%x+") do pre[#pre + 1] = tonumber(c, 16) end
for c, s in (os.getenv("SND_LIST") or ""):gmatch("(%x+):([%d.]+)") do list[#list + 1] = {tonumber(c, 16), tonumber(s)} end
local function now() return manager.machine.time:as_double() end
local devon, dev, dcode, dt0 = os.getenv("SND_DEV") == "1", nil, nil, 0
local function devhit(k)
  if not dev then return end
  local ms = (now() - dt0) * 1000
  local e = dev[k]
  if not e then dev[k] = {ms, ms, 1} else e[2] = ms; e[3] = e[3] + 1 end
end
local function devflush()
  if not dev then return end
  local out = {}
  for _, k in ipairs({"YM", "DAC", "CVSD"}) do
    local e = dev[k]
    if e then out[#out + 1] = string.format("%s %.0f-%.0f %d", k, e[1], e[2], e[3]) end
  end
  print(string.format("DEV code=%02x %s", dcode, table.concat(out, " ")))
  dev = nil
end
-- the tune and its volume pairs at the times the game sends them (its processor needs ~22 us from one command to the next, a step lasts 2 frames),
-- written whenever the sound CPU next uses its RAM (emu.wait does not work in the WebAssembly build)
local fadetap
local function fadeup(tune)
  local t = now()
  local steps, n, due = {{t, 0xFD00 | tune, 6e-6}, {t, 0xFF00 | tune, 151e-6}}, 1, 0
  for v = 15, 0, -1 do                                  -- time, value, seconds until the next one
    for _, s in ipairs({{0xFD20, 6e-6}, {0xFF20, 16e-6}, {0xFD60, 6e-6}, {0xFF60, 16e-6}}) do steps[#steps + 1] = {t, s[1] | v, s[2]} end
    t = t + 2 / 54.7068
  end
  fadetap = ss:install_read_tap(0x0000, 0x1FFF, "fade", function(o, d, m)
    local s = steps[n]
    if s and now() >= math.max(s[1], due) then
      n, due = n + 1, now() + s[3]
      sp:write_u16(SOUND, s[2])
    end
  end)
end
local hi
local function send(c) sp:write_u16(SOUND, 0xFD00 | c); hi = c end
local ym = os.getenv("SND_YMLOG") and io.open(os.getenv("SND_YMLOG"), "w")
local fr, i, phase, due = 0, 0, nil, 0
emu.register_frame_done(function()
  fr = fr + 1
  if hi then sp:write_u16(SOUND, 0xFF00 | hi); hi = nil; return end
  if fr == boot then
    sp:write_u16(0xC0000100, 0x8000)                   -- HSTCTLH, HLT: the 34010 stops
    if devon or ym then
      local reg = 0
      tap1 = ss:install_write_tap(0x2000, 0x3FFF, "ym", function(o, d, m)
        if o & 1 == 0 then reg = d & 0xFF
        elseif reg ~= 0x14 then
          devhit("YM")
          if ym then ym:write(string.format("%.7f %02x %02x\n", now(), reg, d & 0xFF)) end
        end
      end)
    end
    if devon then
      tap2 = ss:install_write_tap(0x4000, 0x5FFF, "dac", function(o, d, m) if o & 3 == 0 then devhit("DAC") end end)
      tap3 = ss:install_write_tap(0x6000, 0x67FF, "cvsd", function(o, d, m) devhit("CVSD") end)
    end
    if not fade then send(0) end
    phase, due = "gap", now() + 2
  elseif phase and not fade and (fr - boot) // 2 <= #pre and (fr - boot) % 2 == 0 then
    send(pre[(fr - boot) // 2]); return
  end
  if not phase or now() < due then return end
  if phase == "gap" then
    i = i + 1
    devflush()
    if i > #list then
      print("SND end"); if ym then ym:close() end
      io.stdout:flush(); manager.machine:exit(); phase = nil; return
    end
    if fade and i == #list then fadeup(list[i][1]) else send(list[i][1]) end
    print(string.format("SND code=%02x t=%.6f", list[i][1], now()))
    if devon then dev, dcode, dt0 = {}, list[i][1], now() end
    phase, due = "play", now() + list[i][2]
  else
    if not fade then send(0) end
    phase, due = "gap", now() + (fade and 0 or gap)
  end
end)
