---
title: Parodius Neo
blurb: Konami's 1990 arcade shooter Parodius Da!, translated to run on the Neo Geo's own 68000.
platform: Neo Geo (AES / MVS)
source: Konami arcade, 1990 (MAME set parodius)
genre: Shoot 'em up
status: In progress
order: 5
origin: Konami arcade
progress: { percent: 45, note: "Stages 1-2 playable, sound done" }
tags: [neogeo, konami, recompilation, shmup]
cover: images/games/parodius/cover.png
screenshots:
  - images/games/parodius/shot-1.png
  - images/games/parodius/shot-2.png
  - images/games/parodius/shot-3.png
  - images/games/parodius/shot-4.png
formats: [MAME]
---

Work in progress, not released yet. The arcade game runs on a Konami 8-bit processor. A translator turns its program
into Neo Geo code, so the game logic is the arcade's own. New code redraws the picture with the Neo Geo hardware every
frame. All the arcade's music and sound effects were recorded and play on the Neo Geo's sound chip.

## Status

- The intro, the title, the attract demo and stages 1 and 2 play on the Neo Geo (in MAME). The graphics are almost identical to the arcade.
- Sound is done: all 140 sounds match the arcade.
- Still to do: a bit more speed (stages 1 and 2 still slow down a little), some flicker, the rest of the stages and bosses, then tests on real hardware.
- Cartridge (AES / MVS) first. A Neo Geo CD version is planned after that.

<small>Parodius Da! is © 1990 Konami. This is an unofficial fan conversion for the Neo Geo, not endorsed by Konami or SNK.</small>
