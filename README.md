# neo-play

Website for my Neo Geo recompilations and ports: one page per game, a devlog, comments, and a ROM builder per game
that makes the release from the player's own copy of the original, in the browser. No original game data is hosted.

Live: https://halebop17.github.io/neo-play/

## Run locally

    npm install
    npm run dev        # http://localhost:4321/neo-play/

Pushing to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Add a game

1. `src/content/games/<id>.md`: frontmatter (see `src/content.config.ts`) and the page text in Markdown.
2. Images go in `public/images/games/<id>/` and are referenced as `images/games/<id>/cover.png`.
3. Builder: add `src/builders/<id>/recipe.ts` and register it in `src/builders/index.ts`, then set `builder: <id>`.

## Write a devlog post

`src/content/devlog/<yyyy-mm>-<slug>.md` with `title`, `date`, `summary` and optionally `game: <game id>`.
It shows on the devlog, on the game's page, on the home page and in the RSS feed.

## Comments (giscus)

1. Repo Settings → Features → enable **Discussions**; create a category "Game comments" (type: Announcement,
   so only giscus/you can create threads).
2. Install the giscus app: https://github.com/apps/giscus
3. On https://giscus.app enter the repo, copy `data-repo-id` and `data-category-id` into `GISCUS` in `src/site.ts`.

## ROM builders

A recipe (`src/builders/<id>/recipe.ts`) lists the original files by size and checksum (CRC32 for MAME romsets,
SHA-1 for disk images) and has a `build()` that turns them into the release files. Files are matched by checksum,
so the player's file names and folders don't matter, and zips inside zips are opened.

Rule: the site may only contain my own bytes (code, tables, recipes). Everything that comes from the original game
(code, graphics, sound) must be read from the player's files at build time.

**Never commit original game files** (put local test copies in `test-roms/`, which is ignored).

Before deploying a change to builder data (`public/data/`, `public/mame/`), check the built site for ROM data:

    npm run build
    npm run leak-check -- --roms <your fantzone.zip>

It scans every file in `dist/` for 16-byte runs from the ROMs (also byte-swapped, and the 68000 program's even/odd
chips interleaved) and exits with code 1 if it finds any.
