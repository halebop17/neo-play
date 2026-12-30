---
title: Shadow Dancer Neo
blurb: Sega's 1989 ninja arcade game, with the original arcade program running on the Neo Geo CD.
platform: Neo Geo CD
source: Sega System 18 arcade, 1989 (MAME set shdancer)
genre: Action / platformer
status: beta1
statusDate: 2026-12-30
order: 6
origin: Sega System 18
released: true
builder: shadow-dancer
tags: [neogeocd, sega, system18, recompilation, action]
cover: images/games/shadow-dancer/cover.png
screenshots:
  - images/games/shadow-dancer/shot-1.png
  - images/games/shadow-dancer/shot-2.png
  - images/games/shadow-dancer/shot-3.png
  - images/games/shadow-dancer/shot-4.png
formats: [Neo Geo CD]
---

An unofficial port of the arcade Shadow Dancer to the Neo Geo CD. It is not a remake: the original arcade program runs on the Neo Geo CD's
68000, so enemies, bosses and stages behave as in the arcade. New code redraws the picture with the Neo Geo hardware. The music is the
arcade's, played as CD audio, and the sound effects are the arcade's too.

## Features

- The whole game: all four missions, the bosses, the bonus stages and the ending
- 1 or 2 players (taking turns, as in the arcade)
- The arcade music as CD audio, and the arcade sound effects

## Status

- Tested in MAME (`neocdz`), mostly by a test script that cannot die, with the pictures compared with the arcade's. It finished 3-4 to the ending
  itself. It never found the exits of the stages from 1-1 to 3-3: it played each of them for over a minute and was then moved on. So the
  later parts and the exits of those stages are the least tested. Nobody has played the whole game by hand.
- **Not yet tested on a real Neo Geo CD.** Reports are welcome, also when it does not start.
- In busy scenes the picture is redrawn less often than in the arcade. The game itself keeps its speed.
- Some scene changes show a mixed picture for up to 0.3 seconds.
- There are about 6 seconds of loading when Mission 3 and Mission 4 replace each other.
- High scores are not saved.

## Build it yourself

The builder on this page makes beta 1 from your own `shdancer.zip` (MAME, the World version), in your browser. It converts the program and the
graphics, and records the music and the effects from your ROMs. Use Chrome on a computer.

## How to run

- MAME: `mame neocdz -cdrom sd.cue` with your own Neo Geo CD BIOS. Loading takes about a minute.
- Neo Geo CD / CDZ with an optical drive emulator (SD Loader, NeoSD Pro in CD mode, …): copy the folder and mount `sd.cue`.
- Burn it as a disc: one data track plus 22 audio tracks, see `sd.cue`.

## Controls (Neo Geo CD pad)

D-pad: move · A: attack · B: jump · C: ninja magic · SELECT: insert coin · START: start

<small>Shadow Dancer is © 1989 Sega. This is an unofficial fan conversion for the Neo Geo CD, not endorsed by Sega or SNK.</small>
