import { defineConfig } from 'astro/config';
export default defineConfig({ outDir: './site-dist', base: process.env.ASTRO_BASE_PATH || '/', trailingSlash: 'always' });
