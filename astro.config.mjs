import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://zharia.github.io',
  outDir: './site-dist',
  base: process.env.ASTRO_BASE_PATH || '/',
  trailingSlash: 'always',
});
