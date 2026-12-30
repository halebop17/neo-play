---
title: Parodius Neo
blurb: Konami's 1990 arcade shooter Parodius Da!, translated to run on the Neo Geo's own 68000.
platform: Neo Geo (AES / MVS)
source: Konami arcade, 1990 (MAME set parodius)
genre: Shoot 'em up
status: "0.9"
statusDate: 2026-12-26
order: 5
origin: Konami arcade
released: true
itch: https://halebop17.itch.io/parodius-neo-geo-mvsaes-port
tags: [neogeo, konami, recompilation, shmup]
builder: parodius
cover: images/games/parodius/cover.png
screenshots:
  - images/games/parodius/shot-1.png
  - images/games/parodius/shot-2.png
  - images/games/parodius/shot-3.png
  - images/games/parodius/shot-4.png
formats: [MAME, NeoSD, MiSTer, Darksoft]
---

The arcade game runs on a Konami 8-bit processor. A translator turns its program into Neo Geo code, so the game logic
is the arcade's own. New code redraws the picture with the Neo Geo hardware every frame. All the arcade's music and
sound effects were recorded from the arcade sound board and play on the Neo Geo's sound chip.

## Status

- Version 0.9. The whole game (every stage, boss and the ending) was tested in MAME against the arcade original.
- Not yet tested on real hardware. Reports are welcome: your hardware, BIOS, what happened, a phone video.
- Cartridge (AES / MVS) first. A Neo Geo CD version is planned after that.

## Build it yourself

The builder on this page makes version 0.9 from your own `parodius.zip` (MAME), in your browser. The game and graphics are identical to
the release. The music and sound effects are recorded from your ROM with the same cuts as the release.

## Controls

A: shoot · B: missile · C or D: power-up · START: start

## Known issues

- Very busy moments can still run a little slower than the arcade.
- In busy scenes of stages 1, 2 and 5 the sprites move in larger steps than on the arcade.
- At scene changes (a new stage, a story panel) some colours can appear 1-3 frames late.
- A few sprites can show in front of or behind another sprite in the wrong order where they overlap.

<small>Parodius Da! is © 1990 Konami. This is an unofficial fan conversion for the Neo Geo, not endorsed by Konami or SNK.</small>
