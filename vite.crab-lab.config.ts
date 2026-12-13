import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  base: process.env.VITE_BASE_PATH || '/',
  publicDir: false,
  plugins: [react()],
  resolve: {
    alias: { '@': root },
    dedupe: ['react', 'react-dom', 'three'],
  },
  build: {
    outDir: process.env.VITE_BUILD_OUT_DIR || 'dist',
    rollupOptions: {
      input: resolve(root, 'crab-lab.html'),
    },
  },
});
