---
title: Monster World IV Neo
blurb: Sega and Westone's 1994 Mega Drive adventure with Asha and her blue pet Pepelogoo, running natively on the Neo Geo.
platform: Neo Geo (AES / MVS)
source: Sega Mega Drive, 1994 (English version)
genre: Action adventure
status: beta1
statusDate: 2026-12-25
order: 6
origin: Mega Drive
released: true
tags: [neogeo, sega, westone, megadrive, recompilation, platformer]
builder: monster-world-iv
cover: images/games/monster-world-iv/cover.png
screenshots:
  - images/games/monster-world-iv/shot-1.png
  - images/games/monster-world-iv/shot-2.png
  - images/games/monster-world-iv/shot-3.png
  - images/games/monster-world-iv/shot-4.png
formats: [MAME, NeoSD, MiSTer, Darksoft]
---

The Mega Drive and the Neo Geo have the same main processor, so the original program runs on the Neo Geo directly.
New code redraws the picture with the Neo Geo hardware every frame. All the music and sound effects were
recorded from the game's own sound program and play on the Neo Geo's sound chip.

The game saves to the Neo Geo memory card. Each saved game takes only 192 bytes (3 blocks), so both save slots together need less
than 0.4 KB and fit easily on a standard 2 KB card. Without a card a saved game is lost when you switch the console off.

## Status

- Beta 1. Every room, boss, shop, menu and the ending was tested by automatic players in an emulator, next to the original.
- Nobody has played it from start to end yet, and it has not been tested on real hardware. Reports are welcome: your hardware,
  BIOS, what happened, a phone video.
- Cartridge (AES / MVS) only.

## Build it yourself

The builder on this page makes beta1 from your own Monster World IV ROM, in your browser. You need the official English version
(Virtual Console release). The Japanese cartridge and fan translations will not work.

## Controls

A: attack · B: jump · C: magic / use item · START: start, menu

No coins are needed on an MVS: START begins the game.

## Known issues

- A few rooms slow down for a moment, and so does the circle effect at doors. The original also drops frames at doors.
- The splash of a fountain is drawn in front of the player.
- In the revival scene the falling figure passes behind the status bar for a few frames.
- The frame around the chosen menu item is one pixel larger on each side.
- The sound is mono (the original is stereo).

<small>Monster World IV is © 1994 Sega / Westone. This is an unofficial fan conversion for the Neo Geo, not endorsed by Sega, Westone or SNK.</small>
