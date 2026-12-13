import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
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

export const collections = { games, devlog };
