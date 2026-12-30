import { defineConfig } from 'vite';

// Relative base so the site works from a GitHub Pages project subpath
// (https://<user>.github.io/<repo>/) without rewriting asset URLs.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    cssMinify: true,
  },
});
