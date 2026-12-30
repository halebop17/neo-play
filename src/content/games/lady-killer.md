---
title: Lady Killer Neo
blurb: Mitchell's 1993 tile-flipping arcade game, with the original arcade program running on the Neo Geo.
platform: Neo Geo (AES / MVS / CD)
source: Mitchell arcade, 1993 (MAME set ladykill)
genre: Action / puzzle
status: beta1
order: 4
origin: Metro arcade
released: true
builder: lady-killer
tags: [neogeo, neogeocd, mitchell, recompilation, puzzle]
cover: images/games/lady-killer/cover.png
screenshots:
  - images/games/lady-killer/shot-1.png
  - images/games/lady-killer/shot-5.png
  - images/games/lady-killer/shot-6.png
  - images/games/lady-killer/shot-7.png
  - images/games/lady-killer/shot-2.png
  - images/games/lady-killer/shot-3.png
  - images/games/lady-killer/shot-4.png
formats: [MAME, NeoSD, Darksoft, Neo Geo CD]
---

An unofficial port of the arcade Lady Killer to the Neo Geo, as a cartridge and for the Neo Geo CD. It is not a remake: the original arcade
program runs on the Neo Geo's 68000, so the stages, the enemies and the bonus games behave as in the arcade. New code redraws the picture with
the Neo Geo hardware every frame. The music and the sound effects are the arcade's own, recorded from its sound chips.

## Features

- The whole game: all 8 stages, the bonus games, the ending and game over
- Cartridge (MAME, NeoSD / MiSTer, Darksoft) and Neo Geo CD
- The arcade music and sound effects (CD audio on the Neo Geo CD)
- A short "halebop presents" intro at the start (START or a button skips it)

## Status

- Tested in MAME 0.289: the whole game runs without a crash, on cartridge and on CD. A test script played it through many times, and it has
  been played by hand in MAME.
- **Not yet tested on real hardware or flash carts.** Reports are welcome, also when it does not start.
- The plane flying away after the girl select can stutter two or three times.
- On the Neo Geo CD a looping tune restarts through the drive, so there can be a tiny gap where it loops.
- High scores are not saved.

## Build it yourself

The builder on this page makes beta 1 from your own `ladykill.zip` (MAME), in your browser. It converts the program and the graphics, and
records the music and the effects from your ROMs. Use Chrome on a computer.

## How to run

Lady Killer is a vertical game: turn the monitor 90° clockwise. In MAME, add `-ror` to turn the picture.

- MAME: `mame neogeo lkneo -hashpath <folder>/hash -ror` with your own `neogeo.zip`. Each download's README has the details.
- NeoSD / NeoSD Pro, MiSTer: copy `ladykiller.neo` to the SD card.
- Darksoft (untested): copy `games/ladykill` to the card.
- Neo Geo CD: `mame neocdz -cdrom lk.cue -ror`, an ODE (mount `lk.cue`), or burn `lk.cue` to a CD-R. Loading takes about 50 seconds.

## Controls

D-pad: move · A: dive / surface · START: start · SELECT (or an MVS coin slot): insert coin

## Good to know

Like the arcade, the game shows pictures of women between stages, some of them with nudity.

<small>Lady Killer is © 1993 Yanyaka / Mitchell. This is an unofficial fan conversion for the Neo Geo, not endorsed by the rights holders or SNK.</small>
