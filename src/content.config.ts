import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';

const games = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/games' }),
  schema: z.object({
    title: z.string(),
    blurb: z.string(),
    platform: z.string(),          // e.g. "Neo Geo (MVS/AES/CD)"
    source: z.string(),            // what it is ported from, e.g. "Sega System 16A arcade"
    genre: z.string(),
    status: z.string(),            // e.g. "1.0", "Beta 3"
    order: z.number().default(100),
    cover: z.string().optional(),  // path under public/, e.g. "images/games/fantasy-zone/cover.png"
    screenshots: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
    itch: z.string().url().optional(),
    builder: z.string().optional(), // id of a recipe in src/builders/<id>/
    formats: z.array(z.string()).default([]), // where it runs, shown as chips: MAME, NeoSD, …
    original: z.string().optional(), // the original game's name, for the tracker (default: the title without " Neo")
    origin: z.string().optional(),  // the original machine, short: shown as "<origin> → Neo Geo"
    released: z.boolean().default(false), // false: listed under "In the works"
    progress: z.object({           // games in the works: a bar and one line
      percent: z.number().min(0).max(100),
      note: z.string(),
    }).optional(),
    counts: z.object({             // starting numbers (e.g. from itch.io); live counts are added on top
      views: z.number().default(0),
      downloads: z.number().default(0),
    }).default({ views: 0, downloads: 0 }),
  }),
});

const devlog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/devlog' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    game: reference('games').optional(),
    summary: z.string(),
    version: z.string().optional(), // set on a release post: shown as a chip, and the game page's version links to it
  }),
});

const setting = z.object({ name: z.string(), value: z.string() });
const note = z.object({ title: z.string(), text: z.string(), items: z.array(z.string()).default([]) });

// Other people's Neo Geo fan projects, listed on the tracker page (src/content/projects.yaml).
const projects = defineCollection({
  loader: file('src/content/projects.yaml'),
  schema: z.object({
    name: z.string(),
    original: z.string(),
    from: z.string().optional(),
    type: z.enum(['Recomp / Port', 'Hack', 'Homebrew']), // a conversion to the Neo Geo, a patch to a Neo Geo game, or a new original game
    platform: z.string(),          // where it runs, as on the games: "Neo Geo (AES / MVS)", "Neo Geo CD", "Neo Geo (AES / MVS / CD)"
    link: z.string().url(),
    itch: z.string().url().optional(), // the project's itch.io page, when link goes to the author's own site
    thumb: z.string().optional(),
    author: z.string().optional(),
    authorLink: z.string().url().optional(),
    authorX: z.string().url().optional(), // the author's X account, as a second link next to authorLink
    status: z.enum(['available', 'in development']).default('available'), // in development: shown on the web, but nothing to play yet
    offline: z.boolean().default(false), // the project's own page is gone: the link is struck out, the sheet stays
    // The info sheet (its own page under /tracker/<id>/): facts in our own words, so they survive the project's site.
    sheet: z.object({
      checked: z.coerce.date(),                     // when the info was last checked against the project's page
      summary: z.string(),
      banner: z.string().optional(),                // a wide title picture, under public/ (or https://)
      poster: z.string().optional(),                // cover art, under public/ (or https://)
      formats: z.array(z.string()).default([]),     // what the download or builder gives you
      works: z.array(z.string()).default([]),       // in development: what already works
      todo: z.array(z.string()).default([]),        // in development: what the author still plans
      controls: z.array(z.object({ key: z.string(), action: z.string() })).default([]),
      build: z.array(z.string()).default([]),       // how the builder or download works: what it reads, where files go
      controlNotes: z.array(z.string()).default([]),  // starting a game, credits, pause…
      options: z.array(z.union([z.string(), setting])).default([]),  // settings the game offers: a line, or a name and its values
      optionNotes: z.array(z.string()).default([]), // how to open and use the options
      dip: z.object({ intro: z.string(), items: z.array(setting).default([]), notes: z.array(z.string()).default([]) }).optional(), // MVS BIOS soft DIP
      tips: z.array(note).default([]),
      changes: z.array(z.union([z.string(), note])).default([]),  // differences from the original
      known: z.array(z.union([z.string(), note])).default([]),    // known issues
      history: z.array(z.object({ version: z.string(), date: z.coerce.date().optional(), notes: z.array(z.string()).default([]) })).default([]),
      video: z.string().url().optional(),
      source: z.string().url().optional(),          // source code or repository
      archive: z.string().url().optional(),         // an archived copy of the project page (web.archive.org)
    }).optional(),
  }),
});

export const collections = { games, devlog, projects };
