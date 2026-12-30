---
title: Smash TV Neo
blurb: Williams' 1990 arena shooter, with the arcade program translated to run on the Neo Geo CD.
platform: Neo Geo CD
source: Williams arcade, 1990 (MAME set smashtv5)
genre: Arena shooter
status: beta2
statusDate: 2026-12-29
order: 7
origin: Williams arcade
released: true
builder: smash-tv
tags: [neogeocd, williams, recompilation, shooter]
cover: images/games/smash-tv/cover.png
screenshots:
  - images/games/smash-tv/shot-1.png
  - images/games/smash-tv/shot-2.png
  - images/games/smash-tv/shot-3.png
  - images/games/smash-tv/shot-4.png
formats: [Neo Geo CD]
---

An unofficial port of the arcade Smash TV to the Neo Geo CD. It is not a remake: the arcade program is translated into Neo Geo code,
so enemies, prizes, waves and bosses behave as in the arcade. New code redraws the picture every frame and fits the whole arena on the
Neo Geo's smaller screen. The music is the arcade's, played as CD audio. The effects and the speech are the arcade's too.

## Features

- The whole game: all three circuits, the bosses, the bonus rooms and the ending
- 1 or 2 players
- The arcade music as CD audio, all effects and the speech
- High scores, settings and the operator's menu, saved on the console
- About 98 % of the arcade's speed with one player, 95 % with two

## Status

- Tested in MAME (`neocdz`): test scripts ran through all arenas to the ending, and the pictures were compared with the arcade's. Nobody
  has played it all the way through by hand yet.
- **Not yet tested on a real Neo Geo CD.** Reports are welcome, also when it does not start.
- In the fullest fights, parts of some enemies flicker or are missing: the Neo Geo can only show 96 sprites on a line.
- It is revision 5 of the arcade game. The Pleasure Domes came with revision 8 and are not in it.

## Build it yourself

The builder on this page makes beta 2 from your own `smashtv5.zip` (MAME), in your browser. It translates the program, converts the
graphics and records the music, the effects and the speech from your ROMs. Use Chrome on a computer.

## How to run

- MAME: `mame neocdz -cdrom smash.cue` with your own Neo Geo CD BIOS.
- Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, …): copy the folder and mount `smash.cue`.
- Burn it as a disc: one data track plus 13 audio tracks, see `smash.cue`.

## Controls (Neo Geo CD pad)

D-pad: move · SELECT: insert coin · START: start

The four buttons fire in the direction where each one is on the pad: D up, A down, C left, B right. Two together fire diagonally.

Operator's menu: hold A and D and press START while no game is running.

<small>Smash TV is © 1990 Williams Electronics. This is an unofficial fan conversion for the Neo Geo CD, not endorsed by Williams or SNK.</small>
