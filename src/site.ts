// Site-wide settings. Edit these.
export const SITE = {
  name: 'neo-play',
  tagline: 'Neo Geo recompilations and ports, with a builder that makes the ROM from your own copy of the original.',
  author: 'halebop',
  itch: 'https://halebop17.itch.io',
  github: 'https://github.com/halebop17/neo-play',
};

// giscus comments (GitHub Discussions). Fill in from https://giscus.app
// after enabling Discussions on the repo. Leave repoId empty to hide comments.
export const GISCUS = {
  repo: 'halebop17/neo-play',
  repoId: 'R_kgDOWP6C_Q',
  category: 'Announcements',
  categoryId: 'DIC_kwDOWP6C_c4DNVlX',
};

/** Prefix a site path with the configured base ("/neo-play/"). */
export function url(path = ''): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/${path.replace(/^\//, '')}`;
}
