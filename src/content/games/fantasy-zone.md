---
title: Fantasy Zone Neo
blurb: Sega's 1986 arcade classic, with the original arcade program running on the Neo Geo's own 68000.
platform: Neo Geo (AES / MVS / CD)
source: Sega System 16A arcade (MAME set fantzone)
genre: Shoot 'em up
status: "1.0.1"
statusDate: 2026-12-13
order: 1
origin: Sega System 16A
released: true
itch: https://halebop17.itch.io/fantasy-zone-neo-geo-port
counts: { views: 488, downloads: 297 }
tags: [neogeo, sega, system16, recompilation, shmup]
builder: fantasy-zone
cover: images/games/fantasy-zone/cover.png
screenshots:
  - images/games/fantasy-zone/shot-1.png
  - images/games/fantasy-zone/shot-2.png
  - images/games/fantasy-zone/shot-3.png
  - images/games/fantasy-zone/shot-4.png
formats: [MAME, NeoSD, MiSTer, Darksoft, Neo Geo CD]
---

This is not a remake or an emulator. The original arcade program runs directly on the Neo Geo's 68000 CPU.
New code redraws the picture with the Neo Geo hardware and plays the original music and sound effects,
recorded from the arcade sound board. The game logic is the arcade's own, so enemy patterns, shop prices and
scoring are the same as in the arcade.

## Features

- All 8 rounds with their bosses, the Parts Shop, and the high score table with name entry
- 1 or 2 players (taking turns, as in the arcade)
- The original music and effects from the arcade
- Runs on the AES (home console), the MVS (arcade) and the Neo Geo CD (with the music as CD audio)

## Formats

- **MAME**: for `neogeo` or `aes`, with its own software list; also for flash carts that load MAME sets, such as the BackBit (tested on a CMVS)
- **NeoSD**: `.neo` file for TerraOnion NeoSD / NeoSD Pro; also loads on the MiSTer Neo Geo core (untested on hardware)
- **Darksoft**: folder for the Darksoft multicart (untested)
- **Neo Geo CD**: CUE/BIN disc image with 29 CD-audio tracks (untested on hardware)

A Neo Geo BIOS is needed and is not included.

## Controls

A: shot · B: bomb · START: start

AES mode and Neo Geo CD: free play, just press START. MVS mode: insert a coin, then START, as on the arcade.
Settings are the arcade defaults: 1 coin 1 credit (MVS), 3 lives, extra ship at 5,000 points, normal difficulty.

## Known differences from the arcade

- In very busy moments (about 1 frame in 70) the picture can be one frame behind.
- A few background colours are slightly merged where the arcade uses more colours than the Neo Geo allows in one spot.
- Shadow sprites are drawn as a dark dither pattern.
- Neo Geo CD: about 45 seconds of loading at the start; music loops may have a tiny gap when the track restarts, and the game's music fades are not done.

The ending has not been reached in testing yet. If you get there, please say how it went in the comments.

<small>Fantasy Zone is © 1986 Sega. This is an unofficial fan conversion for the Neo Geo, not endorsed by Sega or SNK.</small>
