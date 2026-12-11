// @ts-check
import { defineConfig } from 'astro/config';

// Project site on GitHub Pages: https://halebop17.github.io/neo-play/
// If you move to a custom domain or a <user>.github.io repo, set base to '/'.
export default defineConfig({
  site: 'https://halebop17.github.io',
  base: '/neo-play',
  trailingSlash: 'always',
});
