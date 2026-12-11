import { getCollection } from 'astro:content';

export async function allGames() {
  return (await getCollection('games')).sort((a, b) => a.data.order - b.data.order);
}

export async function allPosts() {
  return (await getCollection('devlog')).sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}
