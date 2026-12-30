---
title: Landstalker Neo
blurb: Climax and Sega's 1993 Mega Drive adventure about Nigel, Friday and the treasures of King Nole, running natively on the Neo Geo.
platform: Neo Geo (AES / MVS)
source: Sega Mega Drive, 1993 (US version)
genre: Action adventure
status: beta1
statusDate: 2026-12-25
order: 7
origin: Mega Drive
released: true
tags: [neogeo, sega, climax, megadrive, recompilation, isometric]
builder: landstalker
cover: images/games/landstalker/cover.png
screenshots:
  - images/games/landstalker/shot-1.png
  - images/games/landstalker/shot-2.png
  - images/games/landstalker/shot-3.png
  - images/games/landstalker/shot-4.png
formats: [MAME, NeoSD, MiSTer, Darksoft]
---

The Mega Drive and the Neo Geo have the same main processor, so the original program runs on the Neo Geo directly.
New code redraws the picture with the Neo Geo hardware every frame. All the music and sound effects were
recorded from the game's own sound program and play on the Neo Geo's sound chip. Entering a new room is faster than on the
Mega Drive: about 5 frames instead of 24.

The game saves to the Neo Geo memory card, with the priest in a church as in the original. Each saved game takes only 256 bytes
(4 blocks), so all four save slots fit on a standard 2 KB card. Without a card you can play, but not save.

## Status

- Beta 1. All 816 rooms and all but one of the 347 story scenes were run automatically in an emulator, next to the original. 98.7 % of the
  compared room pictures were identical to the last dot.
- Nobody has played it from start to end yet, and it has not been tested on real hardware. Reports are welcome: your hardware,
  BIOS, what happened, a phone video.
- Cartridge (AES / MVS) only.

## Build it yourself

The builder on this page makes beta1 from your own Landstalker ROM, in your browser. You need the US version. The European, French, German
and Japanese versions, translations and randomizers will not work.

## Controls

A, C: sword / action · B: jump · D, START: menu

No coins are needed on an MVS: START begins the game.

## Known issues

- A few moments take one frame longer than they should.
- In a few places some dots are wrong where a figure stands partly behind the scenery.
- On a real console, short lines of dots may show in the light of the warp pads.
- The music is mono (the original is stereo) and a little duller: tones above 7 kHz are missing.
- On some BIOS versions the console's own start screens look garbled before the game begins. The game is not affected.

## Thanks

Many thanks to lordmir for the [Landstalker disassembly](https://github.com/lordmir/landstalker_disasm). This port was made with its help.

<small>Landstalker is © 1993 Sega / Climax. This is an unofficial fan conversion for the Neo Geo, not endorsed by Sega, Climax or SNK.</small>
