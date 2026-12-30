---
title: Neo Bobble
blurb: The Sharp X68000 version of Bubble Bobble, running its original 68000 program on the Neo Geo CD.
platform: Neo Geo CD
source: Sharp X68000 (Dempa, 1989), disk image
genre: Platform / puzzle
status: "0.5"
statusDate: 2026-12-13
order: 2
original: Bubble Bobble
origin: Sharp X68000
released: true
itch: https://halebop17.itch.io/neo-bobble
counts: { views: 351, downloads: 100 }
tags: [neogeocd, x68000, taito, recompilation, platformer]
builder: neo-bobble
cover: images/games/neo-bobble/cover.png
screenshots:
  - images/games/neo-bobble/shot-1.png
  - images/games/neo-bobble/shot-2.png
  - images/games/neo-bobble/shot-3.png
  - images/games/neo-bobble/shot-4.png
formats: [Neo Geo CD, MAME, FBNeo]
---

An unofficial port of the X68000 version of Bubble Bobble to the Neo Geo CD. It runs the original X68000 68000
program on the Neo Geo CD and converts its video every frame (playfield, sprites, text, palettes). The music is the
X68000's own FM music, recorded and played as CD audio; the sound effects are the X68000's effects, played through
the Neo Geo's ADPCM-A.

## Status: 0.5 (beta)

- New in 0.5: a short "halebop presents" intro after loading (about 3 seconds). Press A, B, C, D or START to skip it.

- Tested in MAME (`neocdz`) and FBNeo (Neo Geo CDZ). Real Neo Geo CD reports are very welcome.
- Played through the title, story screen and levels 1-5.
- Not play-tested yet: levels 6-100, bonus and secret rooms, the endings, game over and name entry, two players.
  A 2-hour randomised-play test in MAME reached level 13 without a crash.
- If the game ever stops on a **red screen with white numbers**, please post a photo of it: it says where it crashed.

## How to run

- Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, …): copy the folder and mount `x68.cue`.
- Burn it as a disc: open `x68.cue` in the burning program (data track `x68.bin`, MODE1/2352, plus the audio tracks).
- MAME: `mame neocdz -cdrom x68.cue` with your own Neo Geo CD BIOS.
- Loading takes a while: the BIOS reads the whole game into RAM.

## Controls (Neo Geo CD pad)

D-pad: move · A: blow bubble (also coin / start) · B: jump · START: pause

The X68000's start menu is skipped (1 PLAYER is chosen by itself). Pad 2 joins with START or A (untested).

## Known issues

- A short sprite flicker on Bub can happen now and then.
- Music loops restart through the CD drive, so a loop can have a tiny gap. Stop cues cut the music instead of fading it.
- The game's second sound set plays the normal sounds instead; effects longer than 4 seconds are cut short.
- The game runs at the X68000's speed (55.5 frames per second): one Neo Geo frame in 16 is skipped on purpose.
- High scores are not saved.

<small>Bubble Bobble is © Taito. The X68000 version was developed by Dempa. This is an unofficial fan project, not endorsed by Taito, Dempa or SNK.</small>
