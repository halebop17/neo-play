import { getCollection } from 'astro:content';
import { SITE, url } from './site';

export async function allGames() {
  return (await getCollection('games')).sort((a, b) => a.data.order - b.data.order);
}

export async function allPosts() {
  return (await getCollection('devlog')).sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

type GameData = { platform: string };
/** Which Neo Geo systems a game runs on, read from its platform line. */
export function systemsOf(d: GameData) {
  return { cart: /AES|MVS/.test(d.platform), cd: /\bCD\b/.test(d.platform) };
}

/** One row of the Fan Projects Tracker: one of our games, or another project from projects.yaml. */
export type TrackerRow = {
  id: string;
  name: string;
  original: string;
  from?: string;
  type: string;
  platform: string;
  link: string;
  /** Its itch.io page, when link goes to the author's own site. */
  itch?: string;
  thumb?: string;
  author?: string;
  own: boolean;
  /** Our info sheet about it, when there is one. */
  info?: string;
  offline?: boolean;
  /** Still being made: nothing to download yet. */
  wip?: boolean;
  /** The newest version, as its author writes it, and when it came out. */
  version?: string;
  versionDate?: Date;
};

/** All tracker rows, ours included, sorted by name. */
export async function trackerRows(): Promise<TrackerRow[]> {
  const posts = await allPosts();
  // only games people can get now: with a builder or a download
  const own: TrackerRow[] = (await allGames()).filter((g) => g.data.builder || g.data.itch).map((g) => ({
    id: g.id,
    name: g.data.title,
    original: g.data.original ?? g.data.title.replace(/ Neo$/, ''),
    from: g.data.origin,
    type: 'Recomp / Port',
    platform: g.data.platform,
    link: g.data.itch ?? url(`games/${g.id}/`),
    info: url(`games/${g.id}/`),
    thumb: g.data.cover && url(g.data.cover),
    author: SITE.author,
    own: true,
    version: g.data.status,
    versionDate: posts.find((p) => p.data.game?.id === g.id && p.data.version === g.data.status)?.data.date,
  }));
  const others: TrackerRow[] = (await getCollection('projects')).map((p) => ({
    id: p.id,
    name: p.data.name,
    original: p.data.original,
    from: p.data.from,
    type: p.data.type,
    platform: p.data.platform,
    link: p.data.link,
    itch: p.data.itch,
    thumb: p.data.thumb && pic(p.data.thumb),
    author: p.data.author,
    own: false,
    info: p.data.sheet && url(`tracker/${p.id}/`),
    offline: p.data.offline,
    wip: p.data.status === 'in development',
    version: p.data.sheet?.history[0]?.version, // the history lists the newest version first
    versionDate: p.data.sheet?.history[0]?.date,
  }));
  return [...own, ...others].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** A picture path from the content: a full address as is, else a file under public/. */
export function pic(path: string) {
  return /^https?:/.test(path) ? path : url(path);
}
