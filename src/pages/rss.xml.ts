import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { allPosts } from '../lib';
import { SITE, url } from '../site';

export async function GET(context: APIContext) {
  const posts = await allPosts();
  return rss({
    title: `${SITE.name} devlog`,
    description: SITE.tagline,
    site: context.site!,
    items: posts.map((p) => ({
      title: p.data.title,
      pubDate: p.data.date,
      description: p.data.summary,
      link: url(`devlog/${p.id}/`),
    })),
  });
}
