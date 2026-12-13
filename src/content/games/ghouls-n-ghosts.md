---
title: Ghouls'n Ghosts Neo
blurb: Capcom's 1988 arcade classic, with the original arcade program running on the Neo Geo CD.
platform: Neo Geo CD
source: Capcom CPS-1 arcade (MAME set ghouls)
genre: Platformer
status: "0.5"
order: 3
origin: Capcom CPS-1
released: true
itch: https://halebop17.itch.io/neo-ghouls
counts: { views: 4163, downloads: 1059 }
tags: [neogeocd, capcom, cps1, recompilation, platformer]
cover: images/games/ghouls-n-ghosts/cover.png
screenshots:
  - images/games/ghouls-n-ghosts/shot-1.png
  - images/games/ghouls-n-ghosts/shot-2.png
  - images/games/ghouls-n-ghosts/shot-3.png
  - images/games/ghouls-n-ghosts/shot-4.png
formats: [Neo Geo CD]
---

An unofficial port of the arcade Ghouls'n Ghosts to the Neo Geo CD. It is not a remake: the original arcade program
runs on the Neo Geo CD, and new code redraws its picture with the Neo Geo hardware every frame. The music is the
arcade soundtrack, played as CD audio. The sound effects are the arcade's own, played through the Neo Geo's sound chip.
Enemies, stages and timing are the arcade's.

## Features

- All five stages, the loop and the final fight
- The arcade music as CD audio, and the arcade sound effects
- 1 or 2 players, on standard Neo Geo CD pads

## Status

- Tested in MAME (`neocdz`). Earlier betas start and play on real Neo Geo CD consoles (SD Loader and NeoSD).
- Stages 1 to 3 have been played on the Neo Geo CD build. Stages 4 and 5, the loop, the final fight and the ending
  were checked against the arcade picture by picture, but nobody has played them through yet.
- The crashes found on real consoles are fixed. The latest one (the Stage 1 slope) is confirmed fixed in the emulator only.

## How to run

- Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, …): copy the folder and mount `gng.cue`.
- Burn it as a disc: one data track plus 27 audio tracks, see `gng.cue`.
- MAME: `mame neocdz -cdrom gng.cue` with your own Neo Geo CD BIOS.
- Loading takes a while: the BIOS reads the whole game into RAM.

## Controls (Neo Geo CD pad)

D-pad: move · A: attack · B: jump · SELECT: insert coin · START: start

Pad 2 works the same way (untested).

## Known issues

- Slight slowdown in very busy scenes, such as the Stage 1 rain and the start of Stage 3.
- Some testers heard loud random extra sound effects on real consoles. Version 0.5 tries to fix this; not confirmed yet.
- The Neo Geo screen is narrower than the arcade's, so the score bar is squeezed in and a few text screens are shrunk.
- Music loops restart with a short gap, and only the intro music fades out. A few rarely used effects are shortened.
- High scores are not saved. Game over, continue and the second loop have not been tested.

Reports from real hardware are very welcome: your console, how you load the game, and what happened where.

<small>Ghouls'n Ghosts is © 1988 Capcom. This is an unofficial fan conversion for the Neo Geo CD, not endorsed by Capcom or SNK.</small>
